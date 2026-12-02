import type { APIRole, APIUser } from 'discord-api-types/v10';
import { UserFlags } from 'discord-api-types/v10';
import type { Transcript, TranscriptGuild, TranscriptMember } from '../model';
import type { CDNUrlOptions } from '../utils/cdn';
import { avatarURL, cdn, SAVED_AVATAR_SIZE, SAVED_ICON_SIZE, savedImageKey } from '../utils/cdn';
import { hasFlag, toHex } from '../utils/utils';
import type { DeepPartial, Locale, LocaleName } from './locales';

/**
 * The parts of the footer. Each one can be turned off on its own.
 */
export interface FooterOptions {
  /**
   * The text, or `false` to leave it out. Use `{count}` for the number of messages.
   *
   * @type {string | false | undefined}
   * @default the locale's footer, "Exported {count} messages"
   */
  text?: string | false;

  /**
   * When the transcript was exported, after the text, in the reader's time zone.
   *
   * @type {boolean | undefined}
   * @default true
   */
  date?: boolean;

  /**
   * The "Powered by" line with the Sweety logo.
   *
   * @type {boolean | undefined}
   * @default true
   */
  poweredBy?: boolean;
}

/**
 * Which data user, role and channel select menus show as options.
 */
interface SelectMenuOptions {
  /**
   * Every user of the transcript, for user and mentionable menus.
   *
   * @type {boolean | undefined}
   * @default true
   */
  users?: boolean;

  /**
   * The guild's roles, for role and mentionable menus.
   *
   * @type {boolean | undefined}
   * @default true
   */
  roles?: boolean;

  /**
   * The guild's channels, for channel menus.
   *
   * @type {boolean | undefined}
   * @default true
   */
  channels?: boolean;

  /**
   * How many channels at most.
   *
   * @type {number | undefined}
   * @default 25
   */
  channelLimit?: number;
}

/**
 * Which kinds of entity select menus a render came across.
 */
interface SelectMenuUsage {
  /**
   * A user or mentionable menu appeared.
   *
   * @type {boolean}
   */
  users: boolean;

  /**
   * A role or mentionable menu appeared.
   *
   * @type {boolean}
   */
  roles: boolean;

  /**
   * A channel menu appeared.
   *
   * @type {boolean}
   */
  channels: boolean;
}

/**
 * How a transcript is rendered.
 */
export interface RenderOptions {
  /**
   * The color theme.
   *
   * @type {'dark' | 'light' | undefined}
   * @default 'dark'
   */
  theme?: 'dark' | 'light';

  /**
   * The document title.
   *
   * @type {string | undefined}
   * @default the channel name
   */
  title?: string;

  /**
   * A built-in locale (`'en'`, `'es'`) or overrides on top of English.
   *
   * @type {LocaleName | DeepPartial<Locale> | undefined}
   * @default 'en'
   */
  locale?: LocaleName | DeepPartial<Locale>;

  /**
   * `'client'`: components render in the viewer's browser from the CDN bundle (smallest file).
   * `'server'`: components are pre-rendered to declarative shadow DOM, so the transcript paints
   * immediately and is readable without JavaScript. Several times larger; needs the optional
   * `@penwin/discord-components-core` dependency.
   *
   * @type {'client' | 'server' | undefined}
   * @default 'client'
   */
  mode?: 'client' | 'server';

  /**
   * `'guild'` uses the guild icon, or the Sweety logo when there is none (DMs, guilds without an
   * icon). A string is used as the icon URL, `false` sets none.
   *
   * @type {'guild' | false | string | undefined}
   * @default 'guild'
   */
  favicon?: 'guild' | false | (string & {});

  /**
   * What the footer shows. A string is the same as `{ text }`, and `false` hides the footer.
   *
   * @type {FooterOptions | string | false | undefined}
   * @default every part on
   */
  footer?: FooterOptions | string | false;

  /**
   * Show the "Powered by" line.
   *
   * @type {boolean | undefined}
   * @deprecated Use `footer: { poweredBy }`.
   */
  poweredBy?: boolean;

  /**
   * Which data user, role and channel select menus show as options.
   *
   * @type {SelectMenuOptions | undefined}
   */
  selectMenus?: SelectMenuOptions;

  /**
   * Where the component bundle is loaded from. Must serve `dist/bundle/index.mjs` and
   * `dist/bundle/styles/base.css` of `@penwin/discord-components-core`.
   *
   * @type {string | undefined}
   * @default jsDelivr, pinned to the version this package was built against
   */
  cdn?: string;
}

/**
 * The profile the components read from `$discordMessage.profiles`.
 */
export interface Profile {
  /**
   * The name shown next to the message.
   *
   * @type {string}
   */
  author: string;

  /**
   * The avatar URL.
   *
   * @type {string | undefined}
   */
  avatar?: string;

  /**
   * The avatar decoration URL.
   *
   * @type {string | undefined}
   */
  avatarDecoration?: string;

  /**
   * The color of the member's highest colored role, as a hex string.
   *
   * @type {string | undefined}
   */
  roleColor?: string;

  /**
   * The icon URL of that role.
   *
   * @type {string | undefined}
   */
  roleIcon?: string;

  /**
   * The name of that role.
   *
   * @type {string | undefined}
   */
  roleName?: string;

  /**
   * Whether the user is a bot.
   *
   * @type {boolean | undefined}
   */
  bot?: boolean;

  /**
   * Whether the bot is verified.
   *
   * @type {boolean | undefined}
   */
  verified?: boolean;

  /**
   * The guild tag the user shows.
   *
   * @type {string | undefined}
   */
  clanTag?: string;

  /**
   * The badge URL of that guild tag.
   *
   * @type {string | undefined}
   */
  clanIcon?: string;
}

/**
 * Everything a render needs, shared by every part: the transcript, the options, the locale, and
 * the profiles and select menu data collected while rendering.
 */
export class RenderContext {
  /**
   * The profiles registered so far, by user ID, written into the page for the components.
   *
   * @type {Record<string, Profile>}
   */
  public readonly profiles: Record<string, Profile> = {};

  /**
   * Which kinds of entity select menus appeared, so only their option data is embedded.
   *
   * @type {SelectMenuUsage}
   */
  public readonly selectMenus: SelectMenuUsage = { users: false, roles: false, channels: false };

  /**
   * The saved images the page shows, as data URLs by {@link savedImageKey} of the URL the markup
   * uses for them. The page holds each one once, and a script puts it in place of every URL with
   * that key (see `SAVED_IMAGES_SCRIPT`).
   *
   * @type {Record<string, string>}
   */
  public readonly savedImages: Record<string, string> = {};

  /**
   * Each user's highest colored role, once worked out.
   *
   * @type {Map<string, APIRole | null>}
   */
  private readonly highestRoles = new Map<string, APIRole | null>();

  /**
   * Creates the context for one render.
   *
   * @param {Transcript} transcript - The transcript being rendered.
   * @param {RenderOptions} options - How it is rendered.
   * @param {Locale} locale - The strings, already resolved from `options.locale`.
   */
  public constructor(
    public readonly transcript: Transcript,
    public readonly options: RenderOptions,
    public readonly locale: Locale
  ) {}

  /**
   * The document language: the built-in locale's name, or English for custom locales.
   *
   * @returns {string} The language tag.
   */
  public get localeName(): string {
    return typeof this.options.locale === 'string' ? this.options.locale : 'en';
  }

  /**
   * The transcript's guild ID.
   *
   * @returns {string | undefined} The ID, or `undefined` for DMs.
   */
  public get guildId(): string | undefined {
    return this.transcript.guild?.id;
  }

  /**
   * A user from the transcript.
   *
   * @param {string} id - The user ID.
   * @returns {APIUser | undefined} The user, if the transcript has it.
   */
  public user(id: string): APIUser | undefined {
    return this.transcript.users[id];
  }

  /**
   * A guild member from the transcript.
   *
   * @param {string} id - The member's user ID.
   * @returns {TranscriptMember | undefined} The member, if the user is one.
   */
  public member(id: string): TranscriptMember | undefined {
    return this.transcript.members[id];
  }

  /**
   * The member's highest role that has a color, as Discord colors names.
   *
   * @param {string} userId - The member's user ID.
   * @returns {APIRole | null} The role, or `null` when no role has a color.
   */
  public colorRole(userId: string): APIRole | null {
    if (this.highestRoles.has(userId)) return this.highestRoles.get(userId)!;

    let best: APIRole | null = null;
    for (const id of this.member(userId)?.roles ?? []) {
      const role = this.transcript.roles[id];
      if (!role || !(role.colors?.primary_color ?? role.color)) continue;
      if (!best || role.position > best.position) best = role;
    }

    this.highestRoles.set(userId, best);
    return best;
  }

  /**
   * The color of the member's name.
   *
   * @param {string} userId - The member's user ID.
   * @returns {string | undefined} A hex color, or `undefined` for the default color.
   */
  public roleColor(userId: string): string | undefined {
    const role = this.colorRole(userId);
    return toHex(role?.colors?.primary_color ?? role?.color);
  }

  /**
   * Nickname, then global name, then username — what Discord shows next to a message. Discord no
   * longer shows the discriminator that bots and older accounts still have.
   *
   * @param {Pick<APIUser, 'id' | 'username' | 'global_name'>} user - The user.
   * @returns {string} The name to show.
   */
  public displayName(user: Pick<APIUser, 'id' | 'username' | 'global_name'>): string {
    return this.member(user.id)?.nick || user.global_name || user.username;
  }

  /**
   * The avatar Discord shows for a user here: the guild avatar, the user avatar, or a default one.
   * A saved copy wins, whatever the size.
   *
   * @param {Pick<APIUser, 'id' | 'avatar' | 'discriminator'>} user - The user.
   * @param {32 | 64 | 128} [size] - The image size, in pixels.
   * @returns {string} The avatar URL.
   */
  public avatar(user: Pick<APIUser, 'id' | 'avatar' | 'discriminator'>, size: 32 | 64 | 128 = 64): string {
    const memberAvatar = this.member(user.id)?.avatar;
    // An avatar is never dropped: `null` keeps the original too.
    return (
      this.saved(avatarURL(user, memberAvatar, this.guildId, SAVED_AVATAR_SIZE)) ??
      avatarURL(user, memberAvatar, this.guildId, size)
    );
  }

  /**
   * A server's icon. A saved copy wins, whatever the size.
   *
   * @param {Pick<TranscriptGuild, 'id' | 'icon'> | null | undefined} guild - The server.
   * @param {CDNUrlOptions} options - Size and format.
   * @returns {string | undefined} The icon URL, or `undefined` when the server has none.
   */
  public guildIcon(
    guild: Pick<TranscriptGuild, 'id' | 'icon'> | null | undefined,
    options: CDNUrlOptions
  ): string | undefined {
    if (!guild?.icon) return undefined;
    return (
      this.saved(cdn.guildIcon(guild.id, guild.icon, { size: SAVED_ICON_SIZE })) ??
      cdn.guildIcon(guild.id, guild.icon, options)
    );
  }

  /**
   * Where the page shows a saved image from.
   *
   * A data URL is written once into the page (see {@link RenderContext.savedImages}) and the markup
   * keeps the original URL, which a script swaps for the copy: an image used many times, like an
   * avatar or the server icon, is not repeated, nor a file signed differently in a forward. A URL of
   * the caller's own is used as it is.
   *
   * @param {string} url - The URL the image is shown from.
   * @returns {string | null | undefined} The URL to write, `null` when it was dropped, or `undefined` when nothing was saved.
   */
  private saved(url: string): string | null | undefined {
    // Transcripts from earlier versions keep attachments under their signed URL.
    const key = savedImageKey(url);
    const { assets } = this.transcript;
    const found = Object.hasOwn(assets, url) ? url : Object.hasOwn(assets, key) ? key : undefined;
    if (found === undefined) return undefined;

    const source = assets[found]!;
    if (source === null || !source.startsWith('data:')) return source;

    this.savedImages[key] = source;
    return url;
  }

  /**
   * The avatar decoration a user shows here: the member's own, else the user's.
   *
   * @param {Pick<APIUser, 'id' | 'avatar_decoration_data'>} user - The user.
   * @returns {string | undefined} The decoration URL, if the user has one.
   */
  public avatarDecoration(user: Pick<APIUser, 'id' | 'avatar_decoration_data'>): string | undefined {
    const asset = (this.member(user.id)?.avatar_decoration_data ?? user.avatar_decoration_data)?.asset;
    return asset ? cdn.avatarDecoration(asset) : undefined;
  }

  /**
   * Register a user as a profile, so components can reference it by ID.
   *
   * @param {string} userId - The user ID.
   * @returns {string} The profile key to put in the `profile` attribute, the user ID.
   */
  public profile(userId: string): string {
    if (this.profiles[userId]) return userId;

    const user = this.user(userId);
    if (!user) return userId;

    const role = this.colorRole(userId);
    const tag = user.primary_guild;

    this.profiles[userId] = {
      author: this.displayName(user),
      avatar: this.avatar(user),
      avatarDecoration: this.avatarDecoration(user),
      roleColor: this.roleColor(userId),
      roleIcon: role?.icon ? cdn.roleIcon(role.id, role.icon, { size: 32 }) : undefined,
      roleName: role?.name,
      bot: user.bot,
      verified: hasFlag(user.public_flags ?? user.flags, UserFlags.VerifiedBot),
      clanTag: tag?.tag ?? undefined,
      clanIcon:
        tag?.identity_guild_id && tag.badge
          ? cdn.guildTagBadge(tag.identity_guild_id, tag.badge, { size: 32, extension: 'png' })
          : undefined,
    };

    return userId;
  }

  /**
   * The source for a media URL: the saved copy if there is one, `null` when it was dropped.
   *
   * @param {string} url - The original URL.
   * @param {string} [fallback] - What to use when nothing replaced it.
   * @returns {string | null} The source, or `null` to leave the media out.
   */
  public media(url: string, fallback = url): string | null {
    const saved = this.saved(url);
    return saved === undefined ? fallback : saved;
  }
}
