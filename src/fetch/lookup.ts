import type { APIGuild, APIGuildMember, APIRole, APIUser } from 'discord-api-types/v10';
import type { Awaitable, TranscriptAdapter } from '../adapters/types';
import { httpStatus } from '../adapters/types';
import type { TranscriptChannel, TranscriptGuild } from '../model';

/**
 * The channel fields the model keeps, from any raw-shaped channel.
 *
 * @param {TranscriptChannel & Record<string, unknown>} channel - A raw channel.
 * @returns {TranscriptChannel} Only the fields a transcript needs.
 */
export function pickChannel(channel: TranscriptChannel & Record<string, unknown>): TranscriptChannel {
  return {
    id: channel.id,
    type: channel.type,
    name: channel.name,
    topic: channel.topic,
    guild_id: channel.guild_id,
    parent_id: channel.parent_id,
    owner_id: channel.owner_id,
    recipients: channel.recipients,
  };
}

/**
 * The guild fields the model keeps.
 *
 * @param {Pick<APIGuild, 'id' | 'name' | 'icon'>} guild - A raw guild.
 * @returns {TranscriptGuild} Only the fields a transcript needs.
 */
export const pickGuild = (guild: Pick<APIGuild, 'id' | 'name' | 'icon'>): TranscriptGuild => ({
  id: guild.id,
  name: guild.name,
  icon: guild.icon,
});

/**
 * Run an adapter lookup. What it cannot answer (undefined, an empty list) is a miss, and REST is
 * asked instead. If it fails with an HTTP status, the library already asked the API, so the error is
 * the answer (a 404 stays a 404) and is not retried. Any other failure (a broken cache) is a miss.
 *
 * @template T - What the lookup returns.
 * @param {(() => Awaitable<T | undefined>) | undefined} read - The lookup, if the adapter has one.
 * @returns {Promise<T | undefined>} The value, or `undefined` for a miss.
 */
async function fromCache<T>(read: (() => Awaitable<T | undefined>) | undefined): Promise<T | undefined> {
  if (!read) return undefined;
  try {
    const value = await read();
    return Array.isArray(value) && value.length === 0 ? undefined : (value ?? undefined);
  } catch (error) {
    if (httpStatus(error) !== undefined) throw error;
    return undefined;
  }
}

/**
 * How many lookups each source answered.
 */
interface LookupStats {
  /**
   * Answered by the adapter.
   *
   * @type {number}
   */
  cache: number;

  /**
   * Sent to REST.
   *
   * @type {number}
   */
  rest: number;
}

/**
 * A guild and its roles, as {@link Lookup.guild} returns them.
 */
interface GuildWithRoles {
  /**
   * The guild.
   *
   * @type {TranscriptGuild}
   */
  guild: TranscriptGuild;

  /**
   * The guild's roles.
   *
   * @type {APIRole[]}
   */
  roles: APIRole[];
}

/**
 * Every lookup the fetch phase makes, each one trying the adapter (the library's cache, or its
 * cache-then-fetch methods) before REST. Counts what came from where.
 */
export class Lookup {
  /**
   * How many lookups the adapter answered, and how many went to REST.
   *
   * @type {LookupStats}
   */
  public readonly stats: LookupStats = { cache: 0, rest: 0 };

  /**
   * Creates the lookups for one fetch.
   *
   * @param {TranscriptAdapter} adapter - Where data comes from.
   */
  public constructor(private readonly adapter: TranscriptAdapter) {}

  /**
   * Tries the adapter's lookup, then REST, and counts which one answered.
   *
   * @template T - What is looked up.
   * @param {(() => Awaitable<T | undefined>) | undefined} cached - The adapter's lookup, if it has one.
   * @param {() => Promise<T>} rest - The REST request for the same data.
   * @returns {Promise<T>} The value.
   */
  private async read<T>(cached: (() => Awaitable<T | undefined>) | undefined, rest: () => Promise<T>) {
    const hit = await fromCache(cached);
    if (hit !== undefined) {
      this.stats.cache++;
      return hit;
    }
    this.stats.rest++;
    return rest();
  }

  /**
   * A REST request that has no lookup, such as a page of messages.
   *
   * @template T - The shape of the response body.
   * @param {`/${string}`} route - The API route.
   * @param {Parameters<TranscriptAdapter['get']>[1]} [query] - Query parameters.
   * @returns {Promise<T>} The response body.
   */
  public get<T>(route: `/${string}`, query?: Parameters<TranscriptAdapter['get']>[1]): Promise<T> {
    this.stats.rest++;
    return this.adapter.get<T>(route, query);
  }

  /**
   * A channel or thread.
   *
   * @param {string} id - The channel ID.
   * @returns {Promise<TranscriptChannel>} The channel.
   */
  public async channel(id: string): Promise<TranscriptChannel> {
    const cache = this.adapter.cache;
    const channel = await this.read(cache?.channel && (() => cache.channel!(id)), () =>
      this.adapter.get<TranscriptChannel>(`/channels/${id}`)
    );
    return pickChannel(channel as TranscriptChannel & Record<string, unknown>);
  }

  /**
   * Every channel of a guild.
   *
   * @param {string} guildId - The guild ID.
   * @returns {Promise<TranscriptChannel[]>} The channels.
   */
  public async guildChannels(guildId: string): Promise<TranscriptChannel[]> {
    const cache = this.adapter.cache;
    const channels = await this.read(cache?.channels && (() => cache.channels!(guildId)), () =>
      this.adapter.get<TranscriptChannel[]>(`/guilds/${guildId}/channels`)
    );
    return channels.map((channel) => pickChannel(channel as TranscriptChannel & Record<string, unknown>));
  }

  /**
   * The guild and its roles: from the adapter when it has both, otherwise one REST request.
   *
   * @param {string} id - The guild ID.
   * @returns {Promise<GuildWithRoles>} The guild and its roles.
   */
  public async guild(id: string): Promise<GuildWithRoles> {
    const cache = this.adapter.cache;
    // One after the other: a library that has to fetch the guild usually caches its roles with it.
    const guild = await fromCache(cache?.guild && (() => cache.guild!(id)));
    const roles = guild ? await fromCache(cache?.roles && (() => cache.roles!(id))) : undefined;

    if (guild && roles) {
      this.stats.cache++;
      return { guild: pickGuild(guild), roles };
    }

    this.stats.rest++;
    const full = await this.adapter.get<APIGuild>(`/guilds/${id}`);
    return { guild: pickGuild(full), roles: full.roles };
  }

  /**
   * Just the guild (name and icon), for guilds other messages were forwarded from.
   *
   * @param {string} id - The guild ID.
   * @returns {Promise<TranscriptGuild>} The guild.
   */
  public async guildInfo(id: string): Promise<TranscriptGuild> {
    const cache = this.adapter.cache;
    const guild = await this.read<Pick<APIGuild, 'id' | 'name' | 'icon'>>(
      cache?.guild && (() => cache.guild!(id)),
      () => this.adapter.get<APIGuild>(`/guilds/${id}`)
    );
    return pickGuild(guild);
  }

  /**
   * A guild member. Rejects when the user is not a member (REST answers 404).
   *
   * @param {string} guildId - The guild ID.
   * @param {string} userId - The member's user ID.
   * @returns {Promise<APIGuildMember | Omit<APIGuildMember, 'user'>>} The member.
   */
  public member(guildId: string, userId: string): Promise<APIGuildMember | Omit<APIGuildMember, 'user'>> {
    const cache = this.adapter.cache;
    return this.read(cache?.member && (() => cache.member!(guildId, userId)), () =>
      this.adapter.get<APIGuildMember>(`/guilds/${guildId}/members/${userId}`)
    );
  }

  /**
   * A user.
   *
   * @param {string} id - The user ID.
   * @returns {Promise<APIUser>} The user.
   */
  public user(id: string): Promise<APIUser> {
    const cache = this.adapter.cache;
    return this.read(cache?.user && (() => cache.user!(id)), () => this.adapter.get<APIUser>(`/users/${id}`));
  }
}
