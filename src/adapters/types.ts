import type { APIGuildMember, APIRole, APIUser } from 'discord-api-types/v10';
import type { TranscriptChannel, TranscriptGuild } from '../model';

/**
 * A value, or a promise of it.
 *
 * @template T - The value's type.
 */
export type Awaitable<T> = Promise<T> | T;

/**
 * Query parameters for a REST request. Undefined values are left out.
 */
export type Query = Record<string, string | number | boolean | undefined>;

/**
 * Lookups through a library, tried before the REST request for the same data so a transcript does
 * not hit the API for what the bot already knows. The built-in adapters use the library's own
 * cache-then-fetch methods (seyfert's `raw` shorters, discord.js's `fetch()`), so what they request
 * is cached for the next transcript.
 *
 * Every method is optional and may return `undefined` (not cached, cache disabled): the REST
 * request is made instead. A method that throws an error with an HTTP status (the library already
 * asked the API) fails the lookup without a second request; any other error counts as `undefined`.
 * Shapes are the raw API ones; only the fields listed on the model types are read.
 */
export interface TranscriptCache {
  /**
   * A channel or thread.
   *
   * @param {string} id - The channel ID.
   * @returns {Awaitable<TranscriptChannel | undefined>} The channel, or `undefined` when not cached.
   */
  channel?(id: string): Awaitable<TranscriptChannel | undefined>;

  /**
   * Every channel of a guild. An empty list counts as "not cached".
   *
   * @param {string} guildId - The guild ID.
   * @returns {Awaitable<TranscriptChannel[] | undefined>} The channels, or `undefined` when not cached.
   */
  channels?(guildId: string): Awaitable<TranscriptChannel[] | undefined>;

  /**
   * The guild without its roles, which come from {@link TranscriptCache.roles}.
   *
   * @param {string} id - The guild ID.
   * @returns {Awaitable<TranscriptGuild | undefined>} The guild, or `undefined` when not cached.
   */
  guild?(id: string): Awaitable<TranscriptGuild | undefined>;

  /**
   * Every role of a guild. An empty list counts as "not cached".
   *
   * @param {string} guildId - The guild ID.
   * @returns {Awaitable<APIRole[] | undefined>} The roles, or `undefined` when not cached.
   */
  roles?(guildId: string): Awaitable<APIRole[] | undefined>;

  /**
   * A guild member, with its user when the cache has it.
   *
   * @param {string} guildId - The guild ID.
   * @param {string} userId - The member's user ID.
   * @returns {Awaitable<APIGuildMember | Omit<APIGuildMember, 'user'> | undefined>} The member, or `undefined` when not cached.
   */
  member?(guildId: string, userId: string): Awaitable<APIGuildMember | Omit<APIGuildMember, 'user'> | undefined>;

  /**
   * A user.
   *
   * @param {string} id - The user ID.
   * @returns {Awaitable<APIUser | undefined>} The user, or `undefined` when not cached.
   */
  user?(id: string): Awaitable<APIUser | undefined>;
}

/**
 * Everything the package needs from a Discord library: a way to GET raw API objects, optionally a
 * cache to read first, and optionally a way to wrap the finished HTML as that library's file type.
 *
 * Messages always come from REST as raw API objects, so nothing in them is converted from library
 * structures. Rate limits stay with the library's own REST manager. Write your own for any library
 * (or none) by implementing `get`.
 *
 * @template File - What {@link TranscriptAdapter.file} returns, so `attachment()` is typed for your library.
 */
export interface TranscriptAdapter<File = unknown> {
  /**
   * GET a Discord API route and resolve with the raw JSON body.
   * Must reject when the request fails (for example a 403 or 404).
   *
   * @template T - The shape of the response body.
   * @param {`/${string}`} route - The route, starting with a slash, e.g. `/channels/123/messages`.
   * @param {Query} [query] - Query parameters.
   * @returns {Promise<T>} The response body.
   */
  get<T>(route: `/${string}`, query?: Query): Promise<T>;

  /**
   * Lookups into the library's cache, tried before REST.
   *
   * @type {TranscriptCache | undefined}
   */
  cache?: TranscriptCache;

  /**
   * Wrap file data as something the library can send.
   *
   * @param {Buffer} data - The file contents.
   * @param {string} name - The file name.
   * @returns {File} The library's file type.
   */
  file?(data: Buffer, name: string): File;
}

/**
 * The file type an adapter produces.
 *
 * @template A - The adapter.
 */
export type AdapterFile<A> = A extends TranscriptAdapter<infer File> ? File : never;

/**
 * The HTTP status of a failed API request: `status` on discord.js errors and ours, `metadata.status`
 * on seyfert's.
 *
 * @param {unknown} error - What a request or lookup threw.
 * @returns {number | undefined} The status, or `undefined` for anything that is not an API response.
 */
export function httpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const { status, metadata } = error as { status?: unknown; metadata?: { status?: unknown } };
  const value = typeof status === 'number' ? status : metadata?.status;
  return typeof value === 'number' ? value : undefined;
}

/**
 * How long a 403 or 404 from a lookup is remembered, in milliseconds.
 */
const MISS_TTL = 5 * 60_000;

/**
 * Remember lookups the API answered with 403 or 404 (a member who left, a forwarded message's
 * channel the bot cannot see) for a few minutes. Libraries do not cache those, so without this
 * every transcript would ask again.
 *
 * @param {TranscriptCache} lookups - The lookups to wrap.
 * @param {number} [ttl] - How long a miss is remembered, in milliseconds.
 * @returns {TranscriptCache} The same lookups, rethrowing remembered misses without calling the library.
 */
export function rememberMisses(lookups: TranscriptCache, ttl = MISS_TTL): TranscriptCache {
  const misses = new Map<string, { error: unknown; until: number }>();
  const wrapped: Record<string, (...args: string[]) => Promise<unknown>> = {};

  for (const [name, lookup] of Object.entries(lookups) as [string, (...args: string[]) => Awaitable<unknown>][]) {
    wrapped[name] = async (...args) => {
      const key = `${name}:${args.join(':')}`;
      const now = Date.now();
      const miss = misses.get(key);
      if (miss && miss.until > now) throw miss.error;

      try {
        return await lookup(...args);
      } catch (error) {
        const status = httpStatus(error);
        if (status === 403 || status === 404) {
          if (misses.size >= 1000) for (const [k, v] of misses) if (v.until <= now) misses.delete(k);
          misses.set(key, { error, until: now + ttl });
        }
        throw error;
      }
    };
  }

  return wrapped as TranscriptCache;
}

/**
 * Drop undefined values so they are not sent as the string "undefined".
 *
 * @param {Query | undefined} query - The query parameters.
 * @returns {Record<string, string> | undefined} The parameters as strings, or `undefined` when there are none.
 */
export function cleanQuery(query: Query | undefined): Record<string, string> | undefined {
  if (!query) return undefined;

  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) if (value !== undefined) out[key] = String(value);

  return out;
}
