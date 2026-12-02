import type { APIChannel, APIGuildMember, APIMessage, APIRole, APIUser, ChannelType } from 'discord-api-types/v10';

/**
 * Bumped whenever the shape below changes in a way an older renderer cannot read.
 */
export const TRANSCRIPT_VERSION = 1;

/**
 * The guild fields a transcript needs.
 */
export interface TranscriptGuild {
  /**
   * The guild ID.
   *
   * @type {string}
   */
  id: string;

  /**
   * The guild name.
   *
   * @type {string}
   */
  name: string;

  /**
   * The icon hash, or `null` when the guild has no icon.
   *
   * @type {string | null}
   */
  icon: string | null;
}

/**
 * The channel fields a transcript needs, for the transcript channel and any channel it mentions.
 */
export interface TranscriptChannel {
  /**
   * The channel ID.
   *
   * @type {string}
   */
  id: string;

  /**
   * The channel type.
   *
   * @type {ChannelType}
   */
  type: ChannelType;

  /**
   * The channel name. DMs have none.
   *
   * @type {string | null | undefined}
   */
  name?: string | null;

  /**
   * The channel topic.
   *
   * @type {string | null | undefined}
   */
  topic?: string | null;

  /**
   * The guild the channel belongs to.
   *
   * @type {string | undefined}
   */
  guild_id?: string;

  /**
   * The category of a channel, or the channel of a thread.
   *
   * @type {string | null | undefined}
   */
  parent_id?: string | null;

  /**
   * Who started the thread.
   *
   * @type {string | undefined}
   */
  owner_id?: string;

  /**
   * The other users of a DM.
   *
   * @type {APIUser[] | undefined}
   */
  recipients?: APIUser[];
}

/**
 * A guild member without its user, which lives in {@link Transcript.users}.
 */
export type TranscriptMember = Omit<APIGuildMember, 'user'>;

/**
 * Everything needed to render a transcript, gathered once by `fetch`.
 *
 * It is plain JSON on purpose: store it, send it elsewhere, and render it later with `render`,
 * without a bot or a network connection. Messages are the raw Discord API objects, untouched.
 */
export interface Transcript {
  /**
   * The version of this shape, {@link TRANSCRIPT_VERSION}.
   *
   * @type {typeof TRANSCRIPT_VERSION}
   */
  version: typeof TRANSCRIPT_VERSION;

  /**
   * ISO timestamp of when the transcript was fetched.
   *
   * @type {string}
   */
  exportedAt: string;

  /**
   * The exported channel.
   *
   * @type {TranscriptChannel}
   */
  channel: TranscriptChannel;

  /**
   * The channel's guild, or `null` for DMs.
   *
   * @type {TranscriptGuild | null}
   */
  guild: TranscriptGuild | null;

  /**
   * Raw API messages, oldest first.
   *
   * @type {APIMessage[]}
   */
  messages: APIMessage[];

  /**
   * Every user the transcript references, by ID.
   *
   * @type {Record<string, APIUser>}
   */
  users: Record<string, APIUser>;

  /**
   * Guild members by user ID. Users that are no longer members are absent.
   *
   * @type {Record<string, TranscriptMember>}
   */
  members: Record<string, TranscriptMember>;

  /**
   * Guild roles by ID.
   *
   * @type {Record<string, APIRole>}
   */
  roles: Record<string, APIRole>;

  /**
   * Channels referenced by mentions, threads, select menus or forwards, by ID.
   *
   * @type {Record<string, TranscriptChannel>}
   */
  channels: Record<string, TranscriptChannel>;

  /**
   * Other guilds referenced by forwarded messages, by ID.
   *
   * @type {Record<string, TranscriptGuild>}
   */
  guilds: Record<string, TranscriptGuild>;

  /**
   * The latest message of each thread started in the channel, by thread ID.
   *
   * @type {Record<string, APIMessage>}
   */
  threads: Record<string, APIMessage>;

  /**
   * Contents of small text attachments, shown as inline previews, by attachment ID.
   *
   * @type {Record<string, string>}
   */
  files: Record<string, string>;

  /**
   * Replacement sources for media, by original URL (an attachment's without its signature, see
   * `savedImageKey`): a data URL when images were saved, `null` to drop the attachment from the
   * transcript.
   *
   * @type {Record<string, string | null>}
   */
  assets: Record<string, string | null>;
}

export type { APIChannel, APIGuildMember, APIMessage, APIRole, APIUser };
