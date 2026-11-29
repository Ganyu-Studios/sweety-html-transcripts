import type { AdapterFile, TranscriptAdapter } from './adapters/types';
import type { FetchOptions, MessageInput } from './fetch';
import { fetchTranscript, transcriptFromMessages } from './fetch';
import type { Transcript } from './model';
import type { RenderOptions } from './render';
import { render } from './render';

/**
 * A channel ID, or any channel object with an `id` (raw, discord.js or seyfert).
 */
export type ChannelInput = string | { id: string };

/**
 * The options of `html()` and `buffer()`: what to fetch and how to render it.
 */
export type HtmlOptions = FetchOptions & RenderOptions;

/**
 * The options of `attachment()`.
 */
export interface AttachmentOptions extends HtmlOptions {
  /**
   * The file name.
   *
   * @type {string | undefined}
   * @default 'transcript-{channelId}.html'
   */
  filename?: string;
}

/**
 * Options applied to every call, under the options each call passes.
 */
export interface TranscriptsDefaults {
  /**
   * Defaults for `fetch()`, `fromMessages()` and the fetch half of `html()`.
   *
   * @type {FetchOptions | undefined}
   */
  fetch?: FetchOptions;

  /**
   * Defaults for `render()` and the render half of `html()`.
   *
   * @type {RenderOptions | undefined}
   */
  render?: RenderOptions;
}

/**
 * The ID of a channel input.
 *
 * @param {ChannelInput} channel - An ID or a channel object.
 * @returns {string} The channel ID.
 */
const channelIdOf = (channel: ChannelInput): string => (typeof channel === 'string' ? channel : channel.id);

/**
 * The keys of {@link HtmlOptions} that go to `render`; the rest go to `fetch`.
 */
const RENDER_KEYS = [
  'theme',
  'title',
  'locale',
  'mode',
  'favicon',
  'footer',
  'poweredBy',
  'selectMenus',
  'cdn',
] as const satisfies readonly (keyof RenderOptions)[];

/**
 * The two halves of {@link HtmlOptions}.
 */
interface SplitOptions {
  /**
   * What to fetch.
   *
   * @type {FetchOptions}
   */
  fetch: FetchOptions;

  /**
   * How to render it.
   *
   * @type {RenderOptions}
   */
  render: RenderOptions;
}

/**
 * Splits `html()` options into fetch and render options.
 *
 * @param {HtmlOptions} options - The combined options.
 * @returns {SplitOptions} The two halves.
 */
function split(options: HtmlOptions): SplitOptions {
  const fetch: Record<string, unknown> = {};
  const renderOptions: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(options)) {
    if ((RENDER_KEYS as readonly string[]).includes(key)) renderOptions[key] = value;
    else fetch[key] = value;
  }

  return { fetch: fetch as FetchOptions, render: renderOptions as RenderOptions };
}

/**
 * Transcript methods bound to one adapter.
 *
 * @template A - The adapter, so `attachment()` returns its file type.
 * @param {A} adapter - How to reach the Discord API.
 * @param {TranscriptsDefaults} [defaults] - Options applied to every call.
 * @returns {Transcripts<A>} The methods.
 * @example
 * const transcripts = createTranscripts(seyfert(client));
 *
 * // A file ready to send
 * const file = await transcripts.attachment(channelId, { filename: 'ticket-42.html' });
 * await client.messages.write(logChannelId, { content: 'Transcript:', files: [file] });
 *
 * // Just the HTML (store it, serve it…)
 * const html = await transcripts.html(channelId, { theme: 'light', title: 'Ticket #42' });
 *
 * // The data model (save it, render it later or somewhere else)
 * const transcript = await transcripts.fetch(channelId);
 * const again = transcripts.render(transcript, { locale: 'en' });
 */
export function createTranscripts<A extends TranscriptAdapter<unknown>>(
  adapter: A,
  defaults: TranscriptsDefaults = {}
) {
  const fetchDefaults = defaults.fetch ?? {};
  const renderDefaults = defaults.render ?? {};

  /**
   * Renders with the defaults, always as a promise.
   *
   * @param {Transcript} transcript - The transcript.
   * @param {RenderOptions} options - The call's render options.
   * @returns {Promise<string>} The HTML.
   */
  const toHtml = async (transcript: Transcript, options: RenderOptions): Promise<string> =>
    render(transcript, { ...renderDefaults, ...options });

  const api = {
    /**
     * The adapter the methods use.
     */
    adapter,

    /**
     * Fetch a channel into a JSON-serializable {@link Transcript}.
     *
     * @param {ChannelInput} channel - The channel to export.
     * @param {FetchOptions} [options] - What to fetch, and how.
     * @returns {Promise<Transcript>} The transcript.
     */
    fetch(channel: ChannelInput, options: FetchOptions = {}): Promise<Transcript> {
      return fetchTranscript(adapter, channelIdOf(channel), { ...fetchDefaults, ...options });
    },

    /**
     * Build a {@link Transcript} from messages you already have (raw, or library objects to refetch).
     *
     * @param {ChannelInput} channel - The channel the messages are from.
     * @param {Iterable<MessageInput>} messages - The messages.
     * @param {FetchOptions} [options] - What else to fetch, and how.
     * @returns {Promise<Transcript>} The transcript.
     */
    fromMessages(
      channel: ChannelInput,
      messages: Iterable<MessageInput>,
      options: FetchOptions = {}
    ): Promise<Transcript> {
      return transcriptFromMessages(adapter, channelIdOf(channel), messages, { ...fetchDefaults, ...options });
    },

    /**
     * Render a transcript to HTML. Synchronous unless `mode: 'server'`.
     *
     * @param {Transcript} transcript - The transcript.
     * @param {RenderOptions} [options] - How it is rendered, over the defaults.
     * @returns {string | Promise<string>} The HTML; a promise in server mode.
     */
    render: ((transcript: Transcript, options: RenderOptions = {}) =>
      render(transcript, { ...renderDefaults, ...options })) as typeof render,

    /**
     * Fetch and render a channel.
     *
     * @param {ChannelInput} channel - The channel to export.
     * @param {HtmlOptions} [options] - What to fetch and how to render it.
     * @returns {Promise<string>} The HTML.
     */
    async html(channel: ChannelInput, options: HtmlOptions = {}): Promise<string> {
      const parts = split(options);
      return toHtml(await api.fetch(channel, parts.fetch), parts.render);
    },

    /**
     * Fetch and render a channel to a Buffer.
     *
     * @param {ChannelInput} channel - The channel to export.
     * @param {HtmlOptions} [options] - What to fetch and how to render it.
     * @returns {Promise<Buffer>} The HTML as a buffer.
     */
    async buffer(channel: ChannelInput, options: HtmlOptions = {}): Promise<Buffer> {
      return Buffer.from(await api.html(channel, options));
    },

    /**
     * Fetch and render a channel, wrapped as the adapter's file type, ready to send.
     *
     * @param {ChannelInput} channel - The channel to export.
     * @param {AttachmentOptions} [options] - What to fetch, how to render it and the file name.
     * @returns {Promise<AdapterFile<A>>} The file.
     */
    async attachment(channel: ChannelInput, options: AttachmentOptions = {}): Promise<AdapterFile<A>> {
      if (!adapter.file) throw new TypeError('[sweety-html-transcripts] This adapter does not implement file().');

      const { filename, ...rest } = options;
      const data = await api.buffer(channel, rest);
      return adapter.file(data, filename ?? `transcript-${channelIdOf(channel)}.html`) as AdapterFile<A>;
    },
  };

  return api;
}

/**
 * The methods {@link createTranscripts} returns.
 *
 * @template A - The adapter.
 */
export type Transcripts<A extends TranscriptAdapter<unknown> = TranscriptAdapter<unknown>> = ReturnType<
  typeof createTranscripts<A>
>;
