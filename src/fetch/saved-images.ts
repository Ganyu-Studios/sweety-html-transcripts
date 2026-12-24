import type {
  APIComponentInCollapsibleItem,
  APIComponentInContainer,
  APIEmbed,
  APIMessage,
  APIMessageSnapshotFields,
  APIMessageTopLevelComponent,
  APIUnfurledMediaItem,
} from 'discord-api-types/v10';
import { ComponentType, EmbedType } from 'discord-api-types/v10';
import type { Transcript } from '../model';
import { avatarURL, cdn, SAVED_AVATAR_SIZE, SAVED_ICON_SIZE, savedImageKey } from '../utils/cdn';
import type { ImageKind, MediaSource, ResolveImageCallback, SaveImagesOptions } from './images';
import { TranscriptImageDownloader } from './images';

/**
 * The prefix of this module's console messages.
 */
const TAG = '[sweety-html-transcripts]';

/**
 * Every kind of image `saveImages` can save.
 */
const IMAGE_KINDS: readonly ImageKind[] = ['messages', 'avatars', 'icon', 'thumbnails'];

/**
 * What to save, and how.
 */
export interface ImageSaving {
  /**
   * Decides each image's source.
   *
   * @type {ResolveImageCallback}
   */
  resolve: ResolveImageCallback;

  /**
   * The kinds to save.
   *
   * @type {ReadonlySet<ImageKind>}
   */
  kinds: ReadonlySet<ImageKind>;
}

/**
 * Works out what `saveImages` and `resolveImageSrc` ask for.
 *
 * @param {object} options - The fetch options.
 * @param {boolean | TranscriptImageDownloader | SaveImagesOptions} [options.saveImages] - What to save.
 * @param {ResolveImageCallback} [options.resolveImageSrc] - A resolver of the caller's own.
 * @returns {ImageSaving | undefined} What to save, or `undefined` for nothing.
 */
export function imageSaving(options: {
  saveImages?: boolean | TranscriptImageDownloader | SaveImagesOptions;
  resolveImageSrc?: ResolveImageCallback;
}): ImageSaving | undefined {
  const { saveImages, resolveImageSrc } = options;
  const picked = typeof saveImages === 'object' && !(saveImages instanceof TranscriptImageDownloader);

  if (resolveImageSrc && saveImages && !picked) {
    console.warn(`${TAG} Both saveImages and resolveImageSrc were given; resolveImageSrc is used.`);
  }

  const kinds = new Set<ImageKind>(
    picked ? IMAGE_KINDS.filter((kind) => saveImages[kind] === true) : saveImages || resolveImageSrc ? ['messages'] : []
  );
  if (kinds.size === 0) return undefined;

  const downloader =
    saveImages instanceof TranscriptImageDownloader
      ? saveImages
      : picked && saveImages.downloader
        ? saveImages.downloader
        : new TranscriptImageDownloader();

  return { resolve: resolveImageSrc ?? downloader.build(), kinds };
}

/**
 * Collects the images to save, each one once, and saves them into `transcript.assets`.
 */
export class ImageQueue {
  /**
   * The urls already queued, by the url they are saved under.
   *
   * @type {Set<string>}
   */
  private readonly seen = new Set<string>();

  /**
   * Creates a queue for a transcript.
   *
   * @param {Transcript} transcript - The transcript, whose `assets` are filled in.
   * @param {ImageSaving} saving - What to save, and how.
   */
  constructor(
    private readonly transcript: Transcript,
    private readonly saving: ImageSaving
  ) {}

  /**
   * Whether a kind is saved.
   *
   * @param {ImageKind} kind - The kind.
   * @returns {boolean} `true` when it is.
   */
  public wants(kind: ImageKind): boolean {
    return this.saving.kinds.has(kind);
  }

  /**
   * A job that saves one image, or `undefined` when it is not wanted or already queued.
   *
   * @param {ImageKind} kind - What the image is.
   * @param {string} url - The url the renderer looks it up by; saved under {@link savedImageKey}.
   * @param {MediaSource} media - What to download, and what the resolver is told.
   * @param {APIMessage} message - The message it belongs to.
   * @returns {(() => Promise<void>) | undefined} The job.
   */
  public job(kind: ImageKind, url: string, media: MediaSource, message: APIMessage): (() => Promise<void>) | undefined {
    const key = savedImageKey(url);
    if (!this.wants(kind) || this.seen.has(key)) return undefined;
    this.seen.add(key);

    return async () => {
      const source = await Promise.resolve(this.saving.resolve(media, message, kind)).catch((error: unknown) => {
        console.error(`${TAG} resolveImageSrc failed, keeping the original url:`, error);
        return undefined;
      });
      if (source !== undefined) this.transcript.assets[key] = source;
    };
  }
}

/**
 * An image the renderer shows, and the url it looks the saved copy up by.
 */
interface ImageSource {
  /**
   * The url the renderer looks it up by.
   *
   * @type {string}
   */
  key: string;

  /**
   * What to download.
   *
   * @type {MediaSource}
   */
  media: MediaSource;
}

/**
 * An embed image as the renderer shows it: by its proxy url when it has one.
 *
 * @param {object | undefined} image - The embed image, thumbnail or icon.
 * @param {string} [image.url] - Its url.
 * @param {string} [image.proxy_url] - Its proxied url.
 * @param {number} [image.width] - Its width.
 * @param {number} [image.height] - Its height.
 * @returns {ImageSource | undefined} The image, if it has a url.
 */
function embedImage(
  image: { url?: string; proxy_url?: string; width?: number; height?: number } | undefined
): ImageSource | undefined {
  const url = image?.proxy_url ?? image?.url;
  return url ? { key: url, media: { url, width: image?.width, height: image?.height } } : undefined;
}

/**
 * The images an embed shows. Video and GIF link previews are videos, so they are left out.
 *
 * @param {APIEmbed} embed - The embed.
 * @returns {(ImageSource | undefined)[]} The images.
 */
function embedImages(embed: APIEmbed): (ImageSource | undefined)[] {
  if (embed.type === EmbedType.Video || embed.type === EmbedType.GIFV) return [];
  if (embed.type === EmbedType.Image) return [embedImage(embed.thumbnail ?? embed.image)];

  return [
    embedImage(embed.thumbnail),
    embedImage(embed.image),
    embedImage(embed.author && { url: embed.author.icon_url, proxy_url: embed.author.proxy_icon_url }),
    embedImage(embed.footer && { url: embed.footer.icon_url, proxy_url: embed.footer.proxy_icon_url }),
  ];
}

/**
 * The media of the thumbnails and galleries in a component tree.
 *
 * @param {(APIMessageTopLevelComponent | APIComponentInContainer | APIComponentInCollapsibleItem)[]} components - The components.
 * @yields {APIUnfurledMediaItem} Each media item.
 * @returns {Generator<APIUnfurledMediaItem>} The media.
 */
function* componentMedia(
  components: readonly (APIMessageTopLevelComponent | APIComponentInContainer | APIComponentInCollapsibleItem)[]
): Generator<APIUnfurledMediaItem> {
  for (const component of components) {
    switch (component.type) {
      case ComponentType.Container:
        yield* componentMedia(component.components);
        break;
      case ComponentType.Collapsible:
        for (const item of component.items) yield* componentMedia(item.components);
        break;
      case ComponentType.Section:
        if (component.accessory.type === ComponentType.Thumbnail) yield component.accessory.media;
        break;
      case ComponentType.MediaGallery:
        for (const item of component.items) yield item.media;
        break;
      default:
        break;
    }
  }
}

/**
 * The images in a message's embeds and components that were not uploaded with it, including those
 * of its forwarded snapshots.
 *
 * @param {APIMessage} message - The message.
 * @yields {ImageSource} Each image.
 * @returns {Generator<ImageSource>} The images.
 */
export function* thumbnailSources(message: APIMessage): Generator<ImageSource> {
  const bodies: (APIMessage | APIMessageSnapshotFields)[] = [
    message,
    ...(message.message_snapshots ?? []).map((snapshot) => snapshot.message),
  ];

  for (const body of bodies) {
    for (const embed of body.embeds) {
      for (const image of embedImages(embed)) if (image) yield image;
    }

    // Components show uploads by their attachment url, which `messages` saves.
    const uploads = new Set(body.attachments.map((attachment) => savedImageKey(attachment.url)));
    const components = [...(body.components ?? []), ...body.embeds.flatMap((embed) => embed.components ?? [])];
    for (const media of componentMedia(components as APIMessageTopLevelComponent[])) {
      if (uploads.has(savedImageKey(media.url)) || media.content_type?.startsWith('video/')) continue;
      yield {
        key: media.url,
        media: {
          url: media.proxy_url ?? media.url,
          width: media.width ?? undefined,
          height: media.height ?? undefined,
        },
      };
    }
  }
}

/**
 * Every user's avatar, as the renderer looks it up.
 *
 * @param {Transcript} transcript - The transcript, with its users and members resolved.
 * @yields {ImageSource & { userId: string }} Each avatar, with whose it is.
 * @returns {Generator<ImageSource & { userId: string }>} The avatars.
 */
export function* avatarSources(transcript: Transcript): Generator<ImageSource & { userId: string }> {
  for (const user of Object.values(transcript.users)) {
    const url = avatarURL(user, transcript.members[user.id]?.avatar, transcript.guild?.id, SAVED_AVATAR_SIZE);
    yield { userId: user.id, key: url, media: { url, width: SAVED_AVATAR_SIZE, height: SAVED_AVATAR_SIZE } };
  }
}

/**
 * The icons of the transcript's server and of the servers forwards came from.
 *
 * @param {Transcript} transcript - The transcript, with its guilds resolved.
 * @yields {ImageSource} Each icon.
 * @returns {Generator<ImageSource>} The icons.
 */
export function* iconSources(transcript: Transcript): Generator<ImageSource> {
  for (const guild of [transcript.guild, ...Object.values(transcript.guilds)]) {
    if (!guild?.icon) continue;
    const url = cdn.guildIcon(guild.id, guild.icon, { size: SAVED_ICON_SIZE });
    yield { key: url, media: { url, width: SAVED_ICON_SIZE, height: SAVED_ICON_SIZE } };
  }
}
