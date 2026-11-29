/**
 * The 0.x API, kept as thin wrappers over {@link createTranscripts} so upgrading is not a rewrite.
 * Everything here is deprecated and will be removed in 2.0.
 */
import type { APIMessage } from 'discord-api-types/v10';
import type { DiscordJSClientLike, DiscordJSFile } from './adapters/discordjs';
import { discordjs } from './adapters/discordjs';
import type { SeyfertClientLike, SeyfertFile } from './adapters/seyfert';
import { seyfert } from './adapters/seyfert';
import type { AdapterFile, TranscriptAdapter, TranscriptCache } from './adapters/types';
import type { ResolveImageCallback } from './fetch/images';
import { render } from './render';
import { createTranscripts } from './transcripts';
import type { FetchOptions, MessageInput } from './fetch';

/**
 * What the 0.x functions return.
 *
 * @deprecated Use `transcripts.attachment()`, `transcripts.html()` or `transcripts.buffer()`.
 */
export enum ExportReturnType {
  /**
   * A `Buffer` with the HTML.
   */
  Buffer = 'buffer',

  /**
   * The HTML as a string.
   */
  String = 'string',

  /**
   * The library's file type, ready to send.
   */
  Attachment = 'attachment',
}

/**
 * Hooks into a 0.x export.
 */
interface LegacyCallbacks {
  /**
   * Decide each image source yourself.
   *
   * @type {ResolveImageCallback | undefined}
   */
  resolveImageSrc?: ResolveImageCallback;
}

/**
 * The options of the 0.x functions.
 *
 * @template T - What the function returns.
 * @deprecated Use the options of {@link createTranscripts}.
 */
export interface LegacyOptions<T extends ExportReturnType = ExportReturnType.Attachment> {
  /**
   * What to return.
   *
   * @type {T | undefined}
   * @default ExportReturnType.Attachment
   */
  returnType?: T;

  /**
   * Download images and inline them as data URLs.
   *
   * @type {boolean | undefined}
   * @default false
   */
  saveImages?: boolean;

  /**
   * Hooks into the export.
   *
   * @type {LegacyCallbacks | undefined}
   */
  callbacks?: LegacyCallbacks;

  /**
   * The attachment's file name.
   *
   * @type {string | undefined}
   * @default `transcript-${channelId}.html`
   */
  filename?: string;

  /**
   * Show the "Powered by" line.
   *
   * @type {boolean | undefined}
   * @default true
   */
  poweredBy?: boolean;

  /**
   * The footer text, with `{number}` and `{s}` placeholders.
   *
   * @type {string | undefined}
   */
  footerText?: string;

  /**
   * `'guild'` for the guild icon, or an icon URL.
   *
   * @type {'guild' | string | undefined}
   * @default 'guild'
   */
  favicon?: 'guild' | (string & {});

  /**
   * How many messages to fetch.
   *
   * @type {number | undefined}
   * @default Infinity
   */
  limit?: number;

  /**
   * Only keep messages for which this returns true.
   *
   * @type {((message: APIMessage) => boolean) | undefined}
   */
  filter?: (message: APIMessage) => boolean;
}

/**
 * The channel a 0.x export reads.
 */
interface LegacyChannel {
  /**
   * The channel ID.
   *
   * @type {string}
   */
  id: string;
}

/**
 * A channel with the client that sees it, as the 0.x entry points take it.
 *
 * @template C - The client.
 */
interface LegacyClientChannel<C> extends LegacyChannel {
  /**
   * The client.
   *
   * @type {C}
   */
  client: C;
}

/**
 * The options of {@link createTranscript} and {@link generateFromMessages}.
 *
 * @template T - What the function returns.
 * @template A - The adapter.
 */
interface LegacyExportOptions<T extends ExportReturnType, A> extends LegacyOptions<T> {
  /**
   * The adapter.
   *
   * @type {A}
   */
  adapter: A;

  /**
   * The channel to export.
   *
   * @type {LegacyChannel}
   */
  channel: LegacyChannel;
}

/**
 * The options of `DiscordJSTranscript.create` and `SeyfertTranscript.create`.
 *
 * @template T - What the function returns.
 * @template C - The client.
 */
interface LegacyClientOptions<T extends ExportReturnType, C> extends LegacyOptions<T> {
  /**
   * The channel to export, with the client that sees it.
   *
   * @type {LegacyClientChannel<C>}
   */
  channel: LegacyClientChannel<C>;
}

/**
 * What a 0.x function returns for a `returnType`.
 *
 * @template T - The `returnType`.
 * @template A - The adapter, for its file type.
 * @deprecated
 */
export type LegacyResult<T extends ExportReturnType, A> = T extends ExportReturnType.Buffer
  ? Buffer
  : T extends ExportReturnType.String
    ? string
    : AdapterFile<A>;

/**
 * The fetch options inside the 0.x options.
 *
 * @param {LegacyOptions<ExportReturnType>} options - The 0.x options.
 * @returns {FetchOptions} The equivalent fetch options.
 */
function toFetchOptions(options: LegacyOptions<ExportReturnType>): FetchOptions {
  return {
    limit: options.limit,
    filter: options.filter,
    saveImages: options.saveImages,
    resolveImageSrc: options.callbacks?.resolveImageSrc,
  };
}

/**
 * Wraps the HTML in what `returnType` asks for.
 *
 * @template T - The `returnType`.
 * @template A - The adapter.
 * @param {A} adapter - The adapter, for its file type.
 * @param {string} channelId - The channel, for the default file name.
 * @param {string} html - The rendered transcript.
 * @param {LegacyOptions<T>} options - `returnType` and `filename`.
 * @returns {Promise<LegacyResult<T, A>>} The HTML, a buffer, or the library's file.
 */
async function output<T extends ExportReturnType, A extends TranscriptAdapter<unknown>>(
  adapter: A,
  channelId: string,
  html: string,
  options: LegacyOptions<T>
): Promise<LegacyResult<T, A>> {
  if (options.returnType === ExportReturnType.String) return html as LegacyResult<T, A>;

  const buffer = Buffer.from(html);
  if (options.returnType === ExportReturnType.Buffer || !adapter.file) return buffer as LegacyResult<T, A>;

  return adapter.file(buffer, options.filename ?? `transcript-${channelId}.html`) as LegacyResult<T, A>;
}

/**
 * Renders with the render options inside the 0.x options.
 *
 * @param {Parameters<typeof render>[0]} transcript - The transcript.
 * @param {LegacyOptions<ExportReturnType>} options - The 0.x options.
 * @returns {string} The HTML.
 */
const renderLegacy = (transcript: Parameters<typeof render>[0], options: LegacyOptions<ExportReturnType>): string =>
  render(transcript, { footer: { text: options.footerText, poweredBy: options.poweredBy }, favicon: options.favicon });

/**
 * Exports a channel, the 0.x way.
 *
 * @template A - The adapter.
 * @template T - What to return.
 * @param {LegacyExportOptions<T, A>} options - The channel, the adapter and the 0.x options.
 * @returns {Promise<LegacyResult<T, A>>} The transcript, as `returnType` asks.
 * @deprecated Use `createTranscripts(adapter).attachment(channel)` (or `.html` / `.buffer`).
 */
export async function createTranscript<
  A extends TranscriptAdapter<unknown>,
  T extends ExportReturnType = ExportReturnType.Attachment,
>(options: LegacyExportOptions<T, A>): Promise<LegacyResult<T, A>> {
  const transcripts = createTranscripts(options.adapter);
  const transcript = await transcripts.fetch(options.channel, toFetchOptions(options));
  return output(options.adapter, options.channel.id, renderLegacy(transcript, options), options);
}

/**
 * Builds a transcript from messages you already have, the 0.x way.
 *
 * @template A - The adapter.
 * @template T - What to return.
 * @param {Iterable<MessageInput>} messages - The messages.
 * @param {LegacyExportOptions<T, A>} options - The channel, the adapter and the 0.x options.
 * @returns {Promise<LegacyResult<T, A>>} The transcript, as `returnType` asks.
 * @deprecated Use `createTranscripts(adapter).fromMessages(channel, messages)` and `.render()`.
 */
export async function generateFromMessages<
  A extends TranscriptAdapter<unknown>,
  T extends ExportReturnType = ExportReturnType.Attachment,
>(messages: Iterable<MessageInput>, options: LegacyExportOptions<T, A>): Promise<LegacyResult<T, A>> {
  const transcripts = createTranscripts(options.adapter);
  const transcript = await transcripts.fromMessages(options.channel, messages, toFetchOptions(options));
  return output(options.adapter, options.channel.id, renderLegacy(transcript, options), options);
}

/**
 * The 0.x discord.js adapter class.
 *
 * @deprecated Use `discordjs(client)`.
 */
export class DiscordJSTranscriptAdapter implements TranscriptAdapter<DiscordJSFile> {
  /**
   * GETs an API route through `client.rest`.
   *
   * @type {TranscriptAdapter['get']}
   */
  public readonly get: TranscriptAdapter['get'];

  /**
   * Wraps the HTML as a discord.js file.
   *
   * @type {(data: Buffer, name: string) => DiscordJSFile}
   */
  public readonly file: (data: Buffer, name: string) => DiscordJSFile;

  /**
   * Lookups through the client's managers.
   *
   * @type {TranscriptCache | undefined}
   */
  public readonly cache: TranscriptCache | undefined;

  /**
   * Creates the adapter.
   *
   * @param {DiscordJSClientLike} client - The discord.js client.
   */
  public constructor(client: DiscordJSClientLike) {
    const adapter = discordjs(client);
    this.get = adapter.get;
    this.file = adapter.file!;
    this.cache = adapter.cache;
  }
}

/**
 * The 0.x seyfert adapter class.
 *
 * @deprecated Use `seyfert(client)`.
 */
export class SeyfertTranscriptAdapter implements TranscriptAdapter<SeyfertFile> {
  /**
   * GETs an API route through `client.rest`.
   *
   * @type {TranscriptAdapter['get']}
   */
  public readonly get: TranscriptAdapter['get'];

  /**
   * Wraps the HTML as a seyfert file.
   *
   * @type {(data: Buffer, name: string) => SeyfertFile}
   */
  public readonly file: (data: Buffer, name: string) => SeyfertFile;

  /**
   * Lookups through seyfert's shorters.
   *
   * @type {TranscriptCache | undefined}
   */
  public readonly cache: TranscriptCache | undefined;

  /**
   * Creates the adapter.
   *
   * @param {SeyfertClientLike} client - The seyfert client.
   */
  public constructor(client: SeyfertClientLike) {
    const adapter = seyfert(client);
    this.get = adapter.get;
    this.file = adapter.file!;
    this.cache = adapter.cache;
  }
}

/**
 * The 0.x discord.js entry point.
 *
 * @deprecated Use `createTranscripts(discordjs(client)).attachment(channel)`.
 */
export const DiscordJSTranscript = {
  /**
   * Exports a discord.js channel.
   *
   * @template T - What to return.
   * @param {LegacyClientOptions<T, DiscordJSClientLike>} options - The channel and the 0.x options.
   * @returns {Promise<LegacyResult<T, TranscriptAdapter<DiscordJSFile>>>} The transcript, as `returnType` asks.
   */
  create<T extends ExportReturnType = ExportReturnType.Attachment>(
    options: LegacyClientOptions<T, DiscordJSClientLike>
  ): Promise<LegacyResult<T, TranscriptAdapter<DiscordJSFile>>> {
    return createTranscript({ ...options, adapter: discordjs(options.channel.client) });
  },
};

/**
 * The 0.x seyfert entry point.
 *
 * @deprecated Use `createTranscripts(seyfert(client)).attachment(channel)`.
 */
export const SeyfertTranscript = {
  /**
   * Exports a seyfert channel.
   *
   * @template T - What to return.
   * @param {LegacyClientOptions<T, SeyfertClientLike>} options - The channel and the 0.x options.
   * @returns {Promise<LegacyResult<T, TranscriptAdapter<SeyfertFile>>>} The transcript, as `returnType` asks.
   */
  create<T extends ExportReturnType = ExportReturnType.Attachment>(
    options: LegacyClientOptions<T, SeyfertClientLike>
  ): Promise<LegacyResult<T, TranscriptAdapter<SeyfertFile>>> {
    return createTranscript({ ...options, adapter: seyfert(options.channel.client) });
  },
};
