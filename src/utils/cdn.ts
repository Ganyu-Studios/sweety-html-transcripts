import type { ImageSize } from 'discord-api-types/v10';
import { ImageFormat } from 'discord-api-types/v10';

/**
 * Discord's CDN.
 */
export const CDN_URL = 'https://cdn.discordapp.com';

/**
 * The formats a sticker can be served in.
 */
export enum StickerExtension {
  /**
   * A still or APNG sticker.
   */
  PNG = 'png',

  /**
   * A Lottie sticker.
   */
  JSON = 'json',

  /**
   * A GIF sticker.
   */
  GIF = 'gif',
}

/**
 * How a CDN image is requested.
 */
export interface CDNUrlOptions {
  /**
   * The file format. Animated assets default to GIF, everything else to PNG.
   *
   * @type {ImageFormat | string | undefined}
   */
  extension?: ImageFormat | (string & {});

  /**
   * The image size, in pixels.
   *
   * @type {ImageSize | undefined}
   */
  size?: ImageSize;

  /**
   * Serve an animated asset as a still PNG.
   *
   * @type {boolean | undefined}
   */
  forceStatic?: boolean;
}

/**
 * Builds Discord CDN URLs.
 */
export class BaseCDN {
  /**
   * Creates a builder for a CDN.
   *
   * @param {string} baseURL - The CDN's base URL.
   */
  constructor(public readonly baseURL: string) {}

  /**
   * Builds a URL from route segments. The last segment is the asset hash, which says whether it is animated.
   *
   * @param {string[]} route - The path segments.
   * @param {CDNUrlOptions} [options] - Format and size.
   * @returns {string} The URL.
   */
  makeURL(route: string[], options: CDNUrlOptions = {}): string {
    // Work on a copy so a caller that reuses the same options object does not get its extension
    // pinned to gif/png by the first animated asset it happens to build.
    options = { ...options };

    const lastRoute: string = route.at(-1)!;
    const isAnimated: boolean = lastRoute.startsWith('a_');

    if (isAnimated) {
      if (options.forceStatic) options.extension = ImageFormat.PNG;
      else if (!options.extension) options.extension = ImageFormat.GIF;
    }

    options.extension ??= ImageFormat.PNG;

    const url = new URL(`${this.baseURL}/${route.join('/')}.${options.extension}`);

    if (options.size) url.searchParams.set('size', `${options.size}`);

    return url.toString();
  }

  /**
   * A user's avatar.
   *
   * @param {string} userId - The user ID.
   * @param {string} avatar - The avatar hash.
   * @param {CDNUrlOptions} [options] - Format and size.
   * @returns {string} The URL.
   */
  userAvatar(userId: string, avatar: string, options?: CDNUrlOptions): string {
    return this.makeURL(['avatars', userId, avatar], options);
  }

  /**
   * One of Discord's default avatars.
   *
   * @param {number} index - Which one: `0` to `5`.
   * @returns {string} The URL.
   */
  defaultUserAvatar(index: number): string {
    return this.makeURL(['embed', 'avatars', index.toString()], { extension: ImageFormat.PNG });
  }

  /**
   * A member's guild avatar.
   *
   * @param {string} guildId - The guild ID.
   * @param {string} userId - The member's user ID.
   * @param {string} avatar - The avatar hash.
   * @param {CDNUrlOptions} [options] - Format and size.
   * @returns {string} The URL.
   */
  memberAvatar(guildId: string, userId: string, avatar: string, options?: CDNUrlOptions): string {
    return this.makeURL(['guilds', guildId, 'users', userId, 'avatars', avatar], options);
  }

  /**
   * A guild's icon.
   *
   * @param {string} guildId - The guild ID.
   * @param {string} icon - The icon hash.
   * @param {CDNUrlOptions} [options] - Format and size.
   * @returns {string} The URL.
   */
  guildIcon(guildId: string, icon: string, options?: CDNUrlOptions): string {
    return this.makeURL(['icons', guildId, icon], options);
  }

  /**
   * An avatar decoration, as the still image Discord shows until the avatar is hovered.
   *
   * @param {string} avatarDecorationDataAsset - The decoration's asset hash.
   * @param {ImageSize} [size] - The size in pixels.
   * @returns {string} The URL.
   */
  avatarDecoration(avatarDecorationDataAsset: string, size: ImageSize = 96): string {
    const url = new URL(
      this.makeURL(['avatar-decoration-presets', avatarDecorationDataAsset], { extension: ImageFormat.PNG, size })
    );
    // Animated decorations are APNGs; passthrough=false asks for their first frame.
    url.searchParams.set('passthrough', 'false');
    return url.toString();
  }

  /**
   * A sticker.
   *
   * @param {string} stickerId - The sticker ID.
   * @param {StickerExtension} extension - The sticker's format.
   * @returns {string} The URL.
   */
  sticker(stickerId: string, extension: StickerExtension): string {
    return this.makeURL(['stickers', stickerId], { extension });
  }

  /**
   * A role's icon.
   *
   * @param {string} roleId - The role ID.
   * @param {string} icon - The icon hash.
   * @param {CDNUrlOptions} [options] - Format and size.
   * @returns {string} The URL.
   */
  roleIcon(roleId: string, icon: string, options?: CDNUrlOptions): string {
    return this.makeURL(['role-icons', roleId, icon], options);
  }

  /**
   * A custom emoji.
   *
   * @param {string} emojiId - The emoji ID.
   * @param {CDNUrlOptions} [options] - Format and size.
   * @returns {string} The URL.
   */
  emoji(emojiId: string, options?: CDNUrlOptions): string {
    return this.makeURL(['emojis', emojiId], options);
  }

  /**
   * The badge of a guild tag.
   *
   * @param {string} guildId - The guild the tag belongs to.
   * @param {string} guildTagBadge - The badge hash.
   * @param {CDNUrlOptions} [options] - Format and size.
   * @returns {string} The URL.
   */
  guildTagBadge(guildId: string, guildTagBadge: string, options?: CDNUrlOptions): string {
    return this.makeURL(['guild-tag-badges', guildId, guildTagBadge], options);
  }
}

/**
 * The URL builder for Discord's CDN.
 */
export const cdn = new BaseCDN(CDN_URL);
