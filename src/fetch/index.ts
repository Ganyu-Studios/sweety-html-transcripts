import type {
  APIAttachment,
  APIGuildMember,
  APIMessage,
  APIMessageSnapshotFields,
  APIUser,
} from 'discord-api-types/v10';
import { ChannelType, ComponentType, MessageReferenceType } from 'discord-api-types/v10';
import type { TranscriptAdapter } from '../adapters/types';
import type { Transcript, TranscriptChannel, TranscriptMember } from '../model';
import { TRANSCRIPT_VERSION } from '../model';
import { attachmentKind, attachmentLanguage } from '../utils/files';
import { mapLimit } from '../utils/utils';
import type { ResolveImageCallback, SaveImagesOptions, TranscriptImageDownloader } from './images';
import { Lookup } from './lookup';
import { avatarSources, iconSources, ImageQueue, imageSaving, thumbnailSources } from './saved-images';

/**
 * The prefix of this module's console messages.
 */
const TAG = '[sweety-html-transcripts]';

/**
 * How text attachments are previewed.
 */
interface FilePreviewOptions {
  /**
   * The biggest attachment, in bytes, that is downloaded.
   *
   * @type {number | undefined}
   * @default 512 * 1024
   */
  maxSize?: number;
}

/**
 * What to fetch, and how.
 */
export interface FetchOptions {
  /**
   * How many messages to fetch, newest first. `Infinity` (or `-1`) fetches the whole channel.
   *
   * @type {number | undefined}
   * @default Infinity
   */
  limit?: number;

  /**
   * Only fetch messages before this message ID.
   *
   * @type {string | undefined}
   */
  before?: string;

  /**
   * Only keep messages for which this returns true. Filtered messages do not count towards `limit`.
   *
   * @type {((message: APIMessage) => boolean) | undefined}
   */
  filter?: (message: APIMessage) => boolean;

  /**
   * Download images and inline them as data URLs, so the transcript survives Discord's expiring
   * attachment URLs. `true` or a configured {@link TranscriptImageDownloader} (for size limits or
   * compression) saves image and video attachments. An object picks which kinds to save: also
   * avatars, server icons, and images in embeds and components.
   *
   * @type {boolean | TranscriptImageDownloader | SaveImagesOptions | undefined}
   * @default false
   */
  saveImages?: boolean | TranscriptImageDownloader | SaveImagesOptions;

  /**
   * Decide each image source yourself (e.g. upload to your own storage). Wins over the downloader of
   * `saveImages`. It gets attachments, plus the kinds a `saveImages` object turns on.
   *
   * @type {ResolveImageCallback | undefined}
   */
  resolveImageSrc?: ResolveImageCallback;

  /**
   * Fetch the latest message of each thread started in the channel, for the thread preview.
   *
   * @type {boolean | undefined}
   * @default true
   */
  threads?: boolean;

  /**
   * Download small text attachments (code, logs…) to show them inline. `false` disables it.
   *
   * @type {boolean | FilePreviewOptions | undefined}
   * @default { maxSize: 512 * 1024 }
   */
  filePreviews?: boolean | FilePreviewOptions;

  /**
   * Maximum parallel requests in each step of resolving members, users, channels and files. Steps
   * that do not depend on each other (the guild, members, channels and files) run at the same time,
   * each within this limit.
   *
   * @type {number | undefined}
   * @default 4
   */
  concurrency?: number;
}

/**
 * A message, or anything with an ID to refetch it by (e.g. a discord.js or seyfert Message).
 */
export type MessageInput = APIMessage | { id: string };

/**
 * Whether a message is a raw API object, or a library structure that has to be refetched.
 *
 * @param {MessageInput} message - The message.
 * @returns {boolean} `true` for a raw API message.
 */
const isRawMessage = (message: MessageInput): message is APIMessage =>
  'channel_id' in message && 'author' in message && 'timestamp' in message;

/**
 * Mention syntax, to find IDs that are only referenced in text.
 */
const MENTION_PATTERNS = {
  user: /<@!?(\d{15,25})>/g,
  role: /<@&(\d{15,25})>/g,
  channel: /<#(\d{15,25})>/g,
};

/**
 * Every message shape the transcript renders: the messages, their forwards and their replies.
 *
 * @param {APIMessage} message - The message.
 * @yields {APIMessage | APIMessageSnapshotFields} The message, its reply and its forwarded snapshots.
 * @returns {Generator<APIMessage | APIMessageSnapshotFields>} The bodies.
 */
function* messageBodies(message: APIMessage): Generator<APIMessage | APIMessageSnapshotFields> {
  yield message;
  if (message.referenced_message) yield message.referenced_message;
  for (const snapshot of message.message_snapshots ?? []) yield snapshot.message;
}

/**
 * Fetch pages of messages, newest first, until `limit` is reached or the channel runs out.
 *
 * @param {Lookup} lookup - Where requests go.
 * @param {string} channelId - The channel.
 * @param {FetchOptions} options - `limit`, `before` and `filter`.
 * @returns {Promise<APIMessage[]>} The kept messages, oldest first.
 */
async function listMessages(lookup: Lookup, channelId: string, options: FetchOptions): Promise<APIMessage[]> {
  const limit = options.limit === undefined || options.limit < 0 ? Infinity : options.limit;
  const kept: APIMessage[] = [];
  let before = options.before;

  while (kept.length < limit) {
    const page = await lookup.get<APIMessage[]>(`/channels/${channelId}/messages`, { limit: 100, before });
    if (page.length === 0) break;

    for (const message of page) {
      if (options.filter && !options.filter(message)) continue;
      kept.push(message);
      if (kept.length >= limit) break;
    }

    // Paginate on the raw page, not the filtered one, or filtered messages would be fetched again.
    before = page[page.length - 1]!.id;
    if (page.length < 100) break;
  }

  return kept.reverse();
}

/**
 * Fetch a channel's messages and everything needed to render them.
 *
 * @param {TranscriptAdapter} adapter - How to reach the Discord API.
 * @param {string} channelId - The channel to export.
 * @param {FetchOptions} [options] - What to fetch, and how.
 * @returns {Promise<Transcript>} The transcript.
 */
export async function fetchTranscript(
  adapter: TranscriptAdapter,
  channelId: string,
  options: FetchOptions = {}
): Promise<Transcript> {
  const lookup = new Lookup(adapter);
  const channel = await lookup.channel(channelId);
  const messages = await listMessages(lookup, channelId, options);

  return resolveWith(lookup, channel, messages, options);
}

/**
 * Build a transcript from messages you already have. Raw API messages are used as they are;
 * anything else with an `id` (a library Message object) is refetched as raw.
 *
 * @param {TranscriptAdapter} adapter - How to reach the Discord API.
 * @param {string} channelId - The channel the messages are from.
 * @param {Iterable<MessageInput>} input - The messages.
 * @param {FetchOptions} [options] - `filter`, `concurrency` and what else to fetch.
 * @returns {Promise<Transcript>} The transcript.
 */
export async function transcriptFromMessages(
  adapter: TranscriptAdapter,
  channelId: string,
  input: Iterable<MessageInput>,
  options: FetchOptions = {}
): Promise<Transcript> {
  const lookup = new Lookup(adapter);
  const channel = await lookup.channel(channelId);
  const items = [...input];

  const messages = (
    await mapLimit(items, options.concurrency ?? 4, (message) =>
      isRawMessage(message)
        ? Promise.resolve(message)
        : lookup.get<APIMessage>(`/channels/${channelId}/messages/${message.id}`).catch(() => null)
    )
  ).filter((message): message is APIMessage => message !== null && (!options.filter || options.filter(message)));

  messages.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));

  return resolveWith(lookup, channel, messages, options);
}

/**
 * Resolve every lookup the renderer needs, each one requested once, from the adapter's cache
 * when it has the data and from REST otherwise.
 *
 * @param {TranscriptAdapter} adapter - How to reach the Discord API.
 * @param {TranscriptChannel} channel - The channel the messages are from.
 * @param {APIMessage[]} messages - Raw messages, oldest first.
 * @param {FetchOptions} [options] - What else to fetch, and how.
 * @returns {Promise<Transcript>} The transcript.
 */
export function resolveTranscript(
  adapter: TranscriptAdapter,
  channel: TranscriptChannel,
  messages: APIMessage[],
  options: FetchOptions = {}
): Promise<Transcript> {
  return resolveWith(new Lookup(adapter), channel, messages, options);
}

/**
 * Builds the transcript: users, members, roles, channels, guilds, thread previews and files.
 *
 * @param {Lookup} lookup - Where lookups go, shared with the message requests so stats add up.
 * @param {TranscriptChannel} channel - The channel the messages are from.
 * @param {APIMessage[]} messages - Raw messages, oldest first.
 * @param {FetchOptions} options - What else to fetch, and how.
 * @returns {Promise<Transcript>} The transcript.
 */
async function resolveWith(
  lookup: Lookup,
  channel: TranscriptChannel,
  messages: APIMessage[],
  options: FetchOptions
): Promise<Transcript> {
  const concurrency = options.concurrency ?? 4;
  const transcript: Transcript = {
    version: TRANSCRIPT_VERSION,
    exportedAt: new Date().toISOString(),
    channel,
    guild: null,
    messages,
    users: {},
    members: {},
    roles: {},
    channels: { [channel.id]: channel },
    guilds: {},
    threads: {},
    files: {},
    assets: {},
  };

  const saving = imageSaving(options);
  const images = saving && new ImageQueue(transcript, saving);
  // The message each avatar is reported with to resolveImageSrc.
  const firstByUser = new Map<string, APIMessage>();

  const addUser = (user: APIUser | undefined): void => {
    if (user && !transcript.users[user.id]) transcript.users[user.id] = user;
  };

  // Ids that are only known by mention syntax, collected from every string in the messages.
  const mentioned = { user: new Set<string>(), role: new Set<string>(), channel: new Set<string>() };
  let needsGuildChannels = channel.type === ChannelType.PublicThread || channel.type === ChannelType.PrivateThread;

  for (const recipient of channel.recipients ?? []) addUser(recipient);

  for (const message of messages) {
    if (!firstByUser.has(message.author.id)) firstByUser.set(message.author.id, message);
    for (const body of messageBodies(message)) {
      if ('author' in body) addUser(body.author);
      for (const user of body.mentions ?? []) addUser(user);
    }
    addUser(message.interaction_metadata?.user);
    // A user command names who it was run on, shown after the command name.
    if (message.interaction_metadata && 'target_user' in message.interaction_metadata) {
      addUser(message.interaction_metadata.target_user);
    }

    const text = JSON.stringify([message.content, message.embeds, message.components, message.message_snapshots]);
    for (const [kind, pattern] of Object.entries(MENTION_PATTERNS) as [keyof typeof mentioned, RegExp][]) {
      for (const match of text.matchAll(pattern)) mentioned[kind].add(match[1]!);
    }

    if (JSON.stringify(message.components ?? []).includes(`"type":${ComponentType.ChannelSelect}`)) {
      needsGuildChannels = true;
    }
  }

  const guildId = channel.guild_id;

  // Guild and its roles.
  const resolveGuild = async (): Promise<void> => {
    if (!guildId) return;
    const found = await lookup.guild(guildId).catch((error: unknown) => {
      console.warn(`${TAG} Could not fetch guild ${guildId}:`, error);
      return null;
    });

    if (found) {
      transcript.guild = found.guild;
      for (const role of found.roles) transcript.roles[role.id] = role;
    }
  };

  // Members, for nicknames, guild avatars and role colors. Users that left the guild 404.
  const resolveMember = async (id: string): Promise<void> => {
    if (!guildId) return;
    const member = await lookup.member(guildId, id).catch(() => null);
    if (!member) return;

    const { user, ...rest } = member as APIGuildMember;
    if (user) transcript.users[id] = { ...transcript.users[id], ...user };
    transcript.members[id] = rest as TranscriptMember;
  };

  // Users and their members. The members of the users the messages already name are asked for
  // right away; thread previews and mentions add users whose members follow once they are known.
  const resolveUsersAndMembers = async (): Promise<void> => {
    const known = Object.keys(transcript.users);
    const knownMembers = mapLimit(known, concurrency, resolveMember);

    // Thread previews. Their authors need profiles too.
    if (options.threads !== false) {
      const threads = messages
        .map((message) => message.thread as { id: string; last_message_id?: string | null } | undefined)
        .filter((thread): thread is { id: string; last_message_id: string } => Boolean(thread?.last_message_id));

      await mapLimit(threads, concurrency, async (thread) => {
        const last = await lookup
          .get<APIMessage>(`/channels/${thread.id}/messages/${thread.last_message_id}`)
          .catch(() => null);
        if (!last) return;

        transcript.threads[thread.id] = last;
        addUser(last.author);
      });
    }

    // Users mentioned only by syntax (e.g. inside an embed) are not in `mentions`.
    const unknownUsers = [...mentioned.user].filter((id) => !transcript.users[id]);
    await mapLimit(unknownUsers, concurrency, async (id) => {
      addUser(await lookup.user(id).catch(() => undefined));
    });

    const added = Object.keys(transcript.users).filter((id) => !known.includes(id));
    await Promise.all([knownMembers, mapLimit(added, concurrency, resolveMember)]);
  };

  const forwards = messages.filter(
    (message) => message.message_reference?.type === MessageReferenceType.Forward && message.message_reference.guild_id
  );

  // Channels: one request for the whole guild when anything needs it, then the stragglers
  // (threads and channels of other guilds are not in that list).
  const resolveChannels = async (): Promise<void> => {
    if (guildId && (needsGuildChannels || mentioned.channel.size > 0)) {
      const channels = await lookup.guildChannels(guildId).catch(() => []);
      for (const item of channels) transcript.channels[item.id] ??= item;
    }

    const missingChannels = new Set(
      [
        ...mentioned.channel,
        ...forwards.map((message) => message.message_reference!.channel_id),
        channel.parent_id ?? undefined,
      ].filter((id): id is string => id !== undefined && !transcript.channels[id])
    );

    await mapLimit([...missingChannels], concurrency, async (id) => {
      const item = await lookup.channel(id).catch(() => null);
      if (item) transcript.channels[id] = item;
    });
  };

  // Guilds forwarded messages came from. The bot is often not in them, which is fine.
  const resolveOtherGuilds = async (): Promise<void> => {
    const otherGuilds = new Set(
      forwards.map((message) => message.message_reference!.guild_id!).filter((id) => id !== guildId)
    );
    await mapLimit([...otherGuilds], concurrency, async (id) => {
      const guild = await lookup.guildInfo(id).catch(() => null);
      if (guild) transcript.guilds[id] = guild;
    });
  };

  const guildDone = resolveGuild();
  const usersDone = resolveUsersAndMembers();
  const otherGuildsDone = resolveOtherGuilds();

  // Avatars and icons, once the users, members and guilds they depend on are known.
  const resolveProfileImages = async (): Promise<void> => {
    const first = messages[0];
    if (!images || !first) return;

    const run = (jobs: ((() => Promise<void>) | undefined)[]): Promise<unknown> =>
      mapLimit(
        jobs.filter((job) => job !== undefined),
        concurrency,
        (job) => job()
      );

    await Promise.all([
      images.wants('avatars') &&
        Promise.all([guildDone, usersDone]).then(() =>
          run(
            [...avatarSources(transcript)].map((avatar) =>
              images.job('avatars', avatar.key, avatar.media, firstByUser.get(avatar.userId) ?? first)
            )
          )
        ),
      images.wants('icon') &&
        Promise.all([guildDone, otherGuildsDone]).then(() =>
          run([...iconSources(transcript)].map((icon) => images.job('icon', icon.key, icon.media, first)))
        ),
    ]);
  };

  // Each of these only needs the messages, so they run at the same time instead of one after
  // another: the first transcript of a channel waits for a few round trips instead of one per step.
  await Promise.all([
    guildDone,
    usersDone,
    resolveChannels(),
    otherGuildsDone,
    resolveFiles(transcript, options, concurrency, images),
    resolveProfileImages(),
  ]);

  return transcript;
}

/**
 * Every attachment of a message, including those of its forwarded snapshots.
 *
 * @param {APIMessage} message - The message.
 * @yields {APIAttachment} Each attachment.
 * @returns {Generator<APIAttachment>} The attachments.
 */
function* attachmentsOf(message: APIMessage): Generator<APIAttachment> {
  yield* message.attachments;
  for (const snapshot of message.message_snapshots ?? []) yield* snapshot.message.attachments;
}

/**
 * Text previews, and the images saved from the messages themselves: attachments, and images in
 * embeds and components.
 *
 * @param {Transcript} transcript - The transcript, whose `files` and `assets` are filled in.
 * @param {FetchOptions} options - `filePreviews`.
 * @param {number} concurrency - Maximum parallel downloads.
 * @param {ImageQueue} [images] - The images to save, if any.
 * @returns {Promise<void>} Resolves when every download is done.
 */
async function resolveFiles(
  transcript: Transcript,
  options: FetchOptions,
  concurrency: number,
  images?: ImageQueue
): Promise<void> {
  const previews = options.filePreviews ?? true;
  const maxSize = (typeof previews === 'object' ? previews.maxSize : undefined) ?? 512 * 1024;

  const jobs: (() => Promise<void>)[] = [];
  const push = (job: (() => Promise<void>) | undefined): void => {
    if (job) jobs.push(job);
  };

  for (const message of transcript.messages) {
    for (const attachment of attachmentsOf(message)) {
      const kind = attachmentKind(attachment);

      if (images && (kind === 'image' || kind === 'video')) {
        push(images.job('messages', attachment.url, attachment, message));
      }

      if (previews && kind === 'file' && attachment.size <= maxSize && attachmentLanguage(attachment)) {
        jobs.push(async () => {
          const response = await fetch(attachment.url).catch(() => null);
          if (response?.ok) transcript.files[attachment.id] = await response.text();
        });
      }
    }

    if (images?.wants('thumbnails')) {
      for (const image of thumbnailSources(message)) push(images.job('thumbnails', image.key, image.media, message));
    }
  }

  await mapLimit(jobs, concurrency, (job) => job());
}
