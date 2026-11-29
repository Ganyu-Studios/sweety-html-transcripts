import twemoji from 'twemoji';

/**
 * Whether a value is neither `undefined` nor `null`, as a type guard.
 *
 * @template T - The value's type.
 * @param {T | undefined | null} value - The value.
 * @returns {boolean} `true` when the value is defined.
 */
export function isDefined<T>(value: T | undefined | null): value is T {
  return value !== undefined && value !== null;
}

/**
 * Whether every bit of `flag` is set in `bitfield`.
 *
 * @param {number | undefined | null} bitfield - The flags.
 * @param {number} flag - The bits to check.
 * @returns {boolean} `true` when all of them are set.
 */
export const hasFlag = (bitfield: number | undefined | null, flag: number): boolean =>
  ((bitfield ?? 0) & flag) === flag;

/**
 * A Discord color integer as `#rrggbb`. Zero means "no color" to Discord, so it maps to undefined.
 *
 * @param {number | null} [color] - The color integer.
 * @returns {string | undefined} The hex color, or `undefined` for no color.
 */
export const toHex = (color?: number | null): string | undefined =>
  color ? `#${color.toString(16).padStart(6, '0')}` : undefined;

/**
 * The character that joins emojis into one sequence.
 */
const ZERO_WIDTH_JOINER = String.fromCharCode(0x200d);

/**
 * The character that asks for the emoji presentation of a symbol.
 */
const VARIATION_SELECTOR = String.fromCharCode(0xfe0f);

/**
 * The emoji fields {@link parseDiscordEmoji} reads.
 */
interface EmojiRef {
  /**
   * The custom emoji ID.
   *
   * @type {string | null | undefined}
   */
  id?: string | null;

  /**
   * The Unicode emoji, or the custom emoji's name.
   *
   * @type {string | null | undefined}
   */
  name?: string | null;

  /**
   * Whether the custom emoji is animated.
   *
   * @type {boolean | undefined}
   */
  animated?: boolean;
}

/**
 * The image URL of an emoji: Discord's CDN for custom emojis, Twemoji for Unicode ones.
 *
 * @param {EmojiRef} emoji - The emoji.
 * @returns {string} The image URL.
 */
export function parseDiscordEmoji(emoji: EmojiRef): string {
  if (emoji.id) return `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? 'gif' : 'png'}`;

  // Twemoji drops the variation selector from file names unless the emoji is a ZWJ sequence.
  const name = emoji.name ?? '';
  const codepoints = twemoji.convert
    .toCodePoint(name.includes(ZERO_WIDTH_JOINER) ? name : name.replaceAll(VARIATION_SELECTOR, ''))
    .toLowerCase();

  return `https://cdnjs.cloudflare.com/ajax/libs/twemoji/14.0.2/svg/${codepoints}.svg`;
}

/**
 * The characters escaped by {@link stringifyForScript}. Built from char codes: a raw U+2028 would
 * end a regular expression literal.
 */
const SCRIPT_UNSAFE = new RegExp(`[<>&${String.fromCharCode(0x2028, 0x2029)}]`, 'g');

/**
 * Serialize a value as JSON that is safe to inline into a `<script>` element.
 *
 * The HTML parser reads a script element as raw text, so the first `</script>` inside any string
 * closes the element early and everything after it is parsed as markup. `<!--<script` reaches the
 * same end by another route, through the script data double escaped state. Every exit from the
 * script data state starts with a `<`, so escaping that one character is what closes both.
 * `>` and `&` are escaped as well. Neither is special in raw text, so neither is needed for the
 * tokenizer, but escaping them keeps the output safe if it is ever moved inside a comment or served
 * as XHTML, where the script body is parsed as XML. This is the set Next.js escapes.
 * U+2028 and U+2029 are escaped because they are legal in JSON but were line terminators in
 * JavaScript before ES2019, and this output is read as a JavaScript expression.
 * The parameter is a record or an array rather than `object`, which also admits functions and
 * classes. JSON.stringify returns undefined for those, and the replace would throw on it.
 *
 * @param {Record<string, unknown> | readonly unknown[]} value - The value to serialize.
 * @returns {string} The JSON representation of the value, safe to inline.
 */
export const stringifyForScript = (value: Record<string, unknown> | readonly unknown[]): string =>
  JSON.stringify(value).replace(SCRIPT_UNSAFE, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);

/**
 * Map over items with at most `limit` promises in flight.
 *
 * @template T - The input type.
 * @template R - The result type.
 * @param {readonly T[]} items - The inputs.
 * @param {number} limit - Maximum concurrency.
 * @param {(item: T) => Promise<R>} fn - The async mapper.
 * @returns {Promise<R[]>} The results, in the order of the inputs.
 */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!);
    }
  };

  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}
