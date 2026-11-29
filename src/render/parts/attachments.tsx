import type { APIAttachment, APIMessage, APIMessageSnapshotFields } from 'discord-api-types/v10';
import { AttachmentFlags, MessageFlags } from 'discord-api-types/v10';
import type { Child } from '../jsx';
import { h } from '../jsx';
import { attachmentKind, attachmentLanguage, formatBytes } from '../../utils/files';
import { hasFlag } from '../../utils/utils';
import type { RenderContext } from '../context';

/**
 * One image or video of a media gallery.
 */
export interface GalleryItem {
  /**
   * The media URL, already replaced when images were saved.
   *
   * @type {string}
   */
  media: string;

  /**
   * The media type, so videos play as videos.
   *
   * @type {string | null | undefined}
   */
  mimeType?: string | null;

  /**
   * The width in pixels.
   *
   * @type {number | null | undefined}
   */
  width?: number | null;

  /**
   * The height in pixels.
   *
   * @type {number | null | undefined}
   */
  height?: number | null;

  /**
   * The alt text.
   *
   * @type {string | null | undefined}
   */
  description?: string | null;

  /**
   * Whether it is hidden behind a spoiler.
   *
   * @type {boolean | undefined}
   */
  spoiler?: boolean;
}

/**
 * The props of {@link MediaGallery}.
 */
interface MediaGalleryProps {
  /**
   * The images and videos.
   *
   * @type {GalleryItem[]}
   */
  items: GalleryItem[];

  /**
   * The slot of the parent component it goes in.
   *
   * @type {string | undefined}
   */
  slot?: string;
}

/**
 * A media gallery. `size` and each item's slot are written into the markup, so the layout is right
 * before (or without) the component counting its children in the browser.
 *
 * @param {MediaGalleryProps} props - The gallery.
 * @returns {Child} The gallery, or nothing without items.
 */
export function MediaGallery({ items, slot }: MediaGalleryProps): Child {
  const shown = items.slice(0, 10);
  if (shown.length === 0) return null;

  return (
    <discord-media-gallery slot={slot} size={shown.length}>
      {shown.map((item, index) => (
        <discord-media-gallery-item
          slot={`media-${index + 1}`}
          media={item.media}
          mime-type={item.mimeType ?? undefined}
          width={item.width ?? undefined}
          height={item.height ?? undefined}
          description={item.description ?? undefined}
          spoiler={item.spoiler}
        />
      ))}
    </discord-media-gallery>
  );
}

/**
 * The props of {@link Attachments}.
 */
interface AttachmentsProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The message or forwarded snapshot.
   *
   * @type {APIMessage | APIMessageSnapshotFields}
   */
  message: APIMessage | APIMessageSnapshotFields;
}

/**
 * A message's attachments: images and videos as a gallery, then audio, voice messages and files.
 *
 * @param {AttachmentsProps} props - The message.
 * @returns {Child} The attachments, or nothing without any.
 */
export function Attachments({ ctx, message }: AttachmentsProps): Child {
  if (message.attachments.length === 0) return null;

  const gallery: GalleryItem[] = [];
  const others: Child[] = [];
  const voice = hasFlag(message.flags, MessageFlags.IsVoiceMessage);

  for (const attachment of message.attachments) {
    const kind = attachmentKind(attachment);

    if (kind === 'image' || kind === 'video') {
      const media = ctx.media(attachment.url);
      if (media === null) continue;

      gallery.push({
        media,
        mimeType: attachment.content_type,
        width: attachment.width,
        height: attachment.height,
        description: attachment.description,
        spoiler: hasFlag(attachment.flags, AttachmentFlags.IsSpoiler) || attachment.filename.startsWith('SPOILER_'),
      });
    } else {
      others.push(<Attachment ctx={ctx} attachment={attachment} voice={voice} />);
    }
  }

  return (
    <discord-attachments slot="attachments">
      <MediaGallery items={gallery} />
      {others}
    </discord-attachments>
  );
}

/**
 * The props of {@link Attachment}.
 */
interface AttachmentProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The attachment.
   *
   * @type {APIAttachment}
   */
  attachment: APIAttachment;

  /**
   * Whether the message is a voice message.
   *
   * @type {boolean}
   */
  voice: boolean;
}

/**
 * One attachment that is not an image or video.
 *
 * @param {AttachmentProps} props - The attachment.
 * @returns {Child} A voice message, an audio player, a text preview or a file.
 */
function Attachment({ ctx, attachment, voice }: AttachmentProps): Child {
  if (voice) {
    return (
      <discord-voice-message href={attachment.url} waveform={attachment.waveform} duration={attachment.duration_secs} />
    );
  }

  const { size, unit } = formatBytes(attachment.size);

  if (attachmentKind(attachment) === 'audio') {
    return <discord-audio-attachment href={attachment.url} name={attachment.filename} bytes={size} bytes-unit={unit} />;
  }

  const preview = ctx.transcript.files[attachment.id];
  const language = attachmentLanguage(attachment);

  if (preview !== undefined && language) {
    return (
      <discord-text-file-attachment-previewer
        href={attachment.url}
        name={attachment.filename}
        language={language}
        bytes={size}
        bytes-unit={unit}
        content={preview}
      />
    );
  }

  return (
    <discord-file-attachment
      href={attachment.url}
      name={attachment.filename}
      bytes={size}
      bytes-unit={unit}
      type="file"
      spoiler={hasFlag(attachment.flags, AttachmentFlags.IsSpoiler)}
    />
  );
}
