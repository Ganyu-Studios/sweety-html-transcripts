import type { PluginContextInteraction, SeyfertPlugin } from 'seyfert';
import { name, version } from '../package.json';
import type { SeyfertAdapterOptions, SeyfertClientLike, SeyfertFile } from './adapters/seyfert';
import { seyfert } from './adapters/seyfert';
import type { TranscriptAdapter } from './adapters/types';
import type { FetchOptions, MessageInput } from './fetch';
import type { Transcript } from './model';
import type { AttachmentOptions, HtmlOptions, Transcripts, TranscriptsDefaults } from './transcripts';
import { createTranscripts } from './transcripts';

/**
 * `createTranscripts` bound to a seyfert client, as the plugin installs it on `client.transcripts`.
 */
export type SeyfertTranscripts = Transcripts<TranscriptAdapter<SeyfertFile>>;

/**
 * The transcript methods for the channel a command, component or modal runs in, as the plugin
 * installs them on `ctx.transcripts`. For any other channel, use `ctx.client.transcripts`.
 */
export interface ChannelTranscripts {
  /**
   * The channel these methods work on: the one the interaction or message came from.
   *
   * @type {string}
   */
  readonly channelId: string;

  /**
   * Fetch and render this channel, wrapped as a file ready to send.
   *
   * @param {AttachmentOptions} [options] - What to fetch, how to render it and the file name.
   * @returns {Promise<SeyfertFile>} The file.
   */
  attachment(options?: AttachmentOptions): Promise<SeyfertFile>;

  /**
   * Fetch and render this channel.
   *
   * @param {HtmlOptions} [options] - What to fetch and how to render it.
   * @returns {Promise<string>} The HTML.
   */
  html(options?: HtmlOptions): Promise<string>;

  /**
   * Fetch and render this channel to a Buffer.
   *
   * @param {HtmlOptions} [options] - What to fetch and how to render it.
   * @returns {Promise<Buffer>} The HTML as a buffer.
   */
  buffer(options?: HtmlOptions): Promise<Buffer>;

  /**
   * Fetch this channel into a JSON-serializable {@link Transcript}.
   *
   * @param {FetchOptions} [options] - What to fetch, and how.
   * @returns {Promise<Transcript>} The transcript.
   */
  fetch(options?: FetchOptions): Promise<Transcript>;

  /**
   * Build a {@link Transcript} of this channel from messages you already have.
   *
   * @param {Iterable<MessageInput>} messages - The messages.
   * @param {FetchOptions} [options] - What else to fetch, and how.
   * @returns {Promise<Transcript>} The transcript.
   */
  fromMessages(messages: Iterable<MessageInput>, options?: FetchOptions): Promise<Transcript>;
}

/**
 * Defaults for every transcript (`fetch` and `render`), and whether to look things up through
 * seyfert's cache before the API (`cache`, on by default).
 */
export interface TranscriptsPluginOptions extends TranscriptsDefaults, SeyfertAdapterOptions {}

/**
 * What the plugin adds to the client.
 */
export interface TranscriptsPluginExtension {
  /**
   * The transcript methods, bound to the client.
   *
   * @type {SeyfertTranscripts}
   */
  transcripts: SeyfertTranscripts;
}

/**
 * What the plugin adds to command, component and modal contexts.
 */
export interface TranscriptsPluginContext {
  /**
   * The transcript methods, bound to the context's channel.
   *
   * @type {ChannelTranscripts}
   */
  transcripts: ChannelTranscripts;
}

/**
 * The channel a context runs in. `channel` means different things depending on the source:
 *
 * - An interaction carries the channel itself as a `channel` property.
 * - A message (prefix commands) has `channelId`, and `channel()` is a method that fetches the
 *   channel. That method is never called here, since binding a context must not hit the API.
 *
 * @param {PluginContextInteraction} source - The interaction or message the context is for.
 * @returns {string | undefined} The channel ID, or `undefined` when the source has none.
 */
function contextChannelId(source: PluginContextInteraction): string | undefined {
  if ('channelId' in source && typeof source.channelId === 'string') return source.channelId;
  return typeof source.channel === 'object' ? source.channel.id : undefined;
}

/**
 * Bind the client's transcript methods to one channel.
 *
 * @param {SeyfertTranscripts} transcripts - The client's methods.
 * @param {string | undefined} channelId - The channel, if the context has one.
 * @returns {ChannelTranscripts} The bound methods. Without a channel, each one rejects.
 */
function forChannel(transcripts: SeyfertTranscripts, channelId: string | undefined): ChannelTranscripts {
  const channel = (): string => {
    if (!channelId)
      throw new TypeError('[sweety-html-transcripts] This context has no channel; use ctx.client.transcripts.');
    return channelId;
  };

  // async, so a missing channel rejects like any other failure instead of throwing synchronously.
  return {
    channelId: channelId ?? '',
    attachment: async (options) => transcripts.attachment(channel(), options),
    html: async (options) => transcripts.html(channel(), options),
    buffer: async (options) => transcripts.buffer(channel(), options),
    fetch: async (options) => transcripts.fetch(channel(), options),
    fromMessages: async (messages, options) => transcripts.fromMessages(channel(), messages, options),
  };
}

/**
 * A seyfert plugin that adds:
 *
 * - `client.transcripts` (also `ctx.client.transcripts`): the methods of `createTranscripts`, bound
 *   to the client's REST and cache.
 * - `ctx.transcripts` in commands, components and modals: the same methods for the channel the
 *   context runs in, so no channel id is needed.
 *
 * Needs seyfert 5 or later. The package never imports seyfert at runtime; this module only uses
 * its types.
 *
 * @param {TranscriptsPluginOptions} [options] - Defaults for every transcript, and `cache`.
 * @returns {SeyfertPlugin<TranscriptsPluginExtension, TranscriptsPluginContext>} The plugin, for `definePlugins`.
 * @example
 * import { Client, definePlugins } from 'seyfert';
 * import { transcriptsPlugin } from 'sweety-html-transcripts/plugin';
 *
 * const plugins = definePlugins(transcriptsPlugin({ render: { theme: 'dark' } }));
 * const client = new Client({ plugins });
 *
 * declare module 'seyfert' {
 *   interface SeyfertRegistry {
 *     plugins: typeof plugins;
 *   }
 * }
 *
 * // In a command: this channel
 * await ctx.write({ files: [await ctx.transcripts.attachment({ filename: 'ticket.html' })] });
 *
 * // Any channel
 * const html = await ctx.client.transcripts.html(channelId);
 */
export function transcriptsPlugin(
  options: TranscriptsPluginOptions = {}
): SeyfertPlugin<TranscriptsPluginExtension, TranscriptsPluginContext> {
  const { cache, ...defaults } = options;

  return {
    name,
    version,
    client: {
      // seyfert calls this once, while constructing the client. The adapter reads the client's
      // REST, cache and shorters on each request, so services the client sets up later are used.
      transcripts: (client) => createTranscripts(seyfert(client as unknown as SeyfertClientLike, { cache }), defaults),
    },
    ctx: {
      // seyfert calls this for every context it creates, so it only binds, it fetches nothing.
      transcripts: (source, client) => forChannel(client.transcripts, contextChannelId(source)),
    },
  };
}
