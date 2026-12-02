import type { APIAttachment, APIMessage } from 'discord-api-types/v10';
import type { WebpOptions } from 'sharp';
import type { Awaitable } from '../adapters/types';

/**
 * The prefix of this module's console messages.
 */
const TAG = '[sweety-html-transcripts]';

/**
 * The media fields an image resolver gets: an attachment, or an embed/gallery media item.
 */
export type MediaSource = Pick<APIAttachment, 'url'> &
  Partial<Pick<APIAttachment, 'content_type' | 'size' | 'width' | 'height' | 'proxy_url'>>;

/**
 * The kinds of images a transcript can save, as named in {@link SaveImagesOptions}.
 *
 * - `messages`: image and video attachments
 * - `avatars`: user and member avatars
 * - `icon`: server icons, of this server and of the servers forwards came from
 * - `thumbnails`: images in embeds and components that were not uploaded with the message
 */
export type ImageKind = 'messages' | 'avatars' | 'icon' | 'thumbnails';

/**
 * Which images the `saveImages` fetch option saves. Each kind is off unless set to `true`.
 */
export interface SaveImagesOptions {
  /**
   * Image and video attachments, as `saveImages: true` saves them.
   *
   * @type {boolean | undefined}
   * @default false
   */
  messages?: boolean;

  /**
   * The avatar of every user in the transcript (server avatar when the member has one), at the
   * 64px size messages show.
   *
   * @type {boolean | undefined}
   * @default false
   */
  avatars?: boolean;

  /**
   * The server icon in the header and the page icon, and the icons of the servers forwarded
   * messages came from, at 128px.
   *
   * @type {boolean | undefined}
   * @default false
   */
  icon?: boolean;

  /**
   * Images in embeds (thumbnail, image, author and footer icons, image link previews) and in
   * components (thumbnails and gallery items) that were not uploaded with the message. Videos are
   * left out.
   *
   * @type {boolean | undefined}
   * @default false
   */
  thumbnails?: boolean;

  /**
   * How images are downloaded, for size limits or compression.
   *
   * @type {TranscriptImageDownloader | undefined}
   * @default new TranscriptImageDownloader()
   */
  downloader?: TranscriptImageDownloader;
}

/**
 * Decides the source used for a media item in the transcript.
 *
 * - `string`: use it instead (a data url, or your own hosted copy)
 * - `undefined`: keep the original Discord url
 * - `null`: leave the item out of the transcript (attachments, embed and component images only)
 *
 * @param {MediaSource} media - The attachment or media item. Avatars and icons carry their size as `width` and `height`.
 * @param {APIMessage} message - The message it belongs to. For an avatar, the user's first message (or the first
 * message, for users only shown elsewhere); for a server icon, the first message.
 * @param {ImageKind} kind - What the image is. Only `messages` unless {@link SaveImagesOptions} asks for more.
 * @returns {Awaitable<string | null | undefined>} The source to use, `undefined` to keep it, or `null` to drop it.
 */
export type ResolveImageCallback = (
  media: MediaSource,
  message: APIMessage,
  kind: ImageKind
) => Awaitable<string | null | undefined>;

/**
 * How {@link TranscriptImageDownloader} recompresses images.
 */
interface Compression {
  /**
   * 1 (smallest) to 100 (best).
   *
   * @type {number}
   */
  quality: number;

  /**
   * Also convert to WebP.
   *
   * @type {boolean}
   */
  convertToWebP: boolean;

  /**
   * Other `sharp` WebP options.
   *
   * @type {Omit<WebpOptions, 'quality' | 'force'>}
   */
  options: Omit<WebpOptions, 'quality' | 'force'>;
}

/**
 * Builds a {@link ResolveImageCallback} that downloads images and inlines them as data urls, so the
 * transcript keeps working after Discord's signed attachment urls expire.
 */
export class TranscriptImageDownloader {
  /**
   * Images bigger than this many kilobytes are not downloaded.
   *
   * @type {number | undefined}
   */
  private maxFileSize?: number;

  /**
   * How images are recompressed, when they are.
   *
   * @type {Compression | undefined}
   */
  private compression?: Compression;

  /**
   * Skip images bigger than this.
   *
   * @param {number} size - Maximum size in kilobytes.
   * @returns {this} The downloader, for chaining.
   */
  public withMaxSize(size: number): this {
    this.maxFileSize = size;
    return this;
  }

  /**
   * Recompress still images with `sharp` (an optional dependency you must install).
   *
   * @param {number} [quality] - 1 (smallest) to 100 (best).
   * @param {boolean} [convertToWebP] - Also convert to WebP, which is usually smaller.
   * @param {Omit<WebpOptions, 'quality' | 'force'>} [options] - Other `sharp` WebP options.
   * @returns {this} The downloader, for chaining.
   */
  public withCompression(
    quality = 80,
    convertToWebP = false,
    options: Omit<WebpOptions, 'quality' | 'force'> = {}
  ): this {
    if (quality < 1 || quality > 100) throw new RangeError('Quality must be between 1 and 100');
    this.compression = { quality, convertToWebP, options };
    return this;
  }

  /**
   * Builds the callback to pass as `resolveImageSrc`.
   *
   * @returns {ResolveImageCallback} A resolver that inlines images as data URLs.
   */
  public build(): ResolveImageCallback {
    return async (media, _message, kind = 'messages') => {
      // Only attachments with dimensions are images or videos; leave files alone. The other kinds
      // are images by construction, and embed icons come without dimensions.
      if (kind === 'messages' && (!media.width || !media.height)) return undefined;
      if (this.maxFileSize && media.size && media.size > this.maxFileSize * 1024) return undefined;

      const response = await fetch(media.url).catch((error: unknown) => {
        console.error(`${TAG} Failed to download image for transcript:`, error);
        return null;
      });
      if (!response?.ok) return undefined;

      const mimetype = response.headers.get('content-type') ?? media.content_type ?? 'application/octet-stream';
      const buffer = Buffer.from(await response.arrayBuffer());

      // Videos and gifs carry dimensions too, so gate sharp on the actual mime type. If sharp is
      // missing or cannot decode this image, embed it uncompressed rather than dropping it.
      if (this.compression && mimetype.startsWith('image/')) {
        try {
          const sharp = (await import('sharp')).default;
          const result = await sharp(buffer)
            .webp({
              quality: this.compression.quality,
              force: this.compression.convertToWebP,
              effort: 2,
              ...this.compression.options,
            })
            .toBuffer({ resolveWithObject: true });

          return `data:image/${result.info.format};base64,${result.data.toString('base64')}`;
        } catch (error) {
          console.error(`${TAG} Failed to compress image, embedding it uncompressed:`, error);
        }
      }

      return `data:${mimetype};base64,${buffer.toString('base64')}`;
    };
  }
}
