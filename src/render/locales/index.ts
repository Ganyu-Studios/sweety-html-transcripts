import type { Child } from '../jsx';
import { en } from './en';
import { es } from './es';
import type { Locale } from './types';

export type { Locale } from './types';

/**
 * The built-in locales, by name.
 */
export const locales = { en, es } satisfies Record<string, Locale>;

/**
 * The name of a built-in locale.
 */
export type LocaleName = keyof typeof locales;

/**
 * A built-in locale by name, or your own, optionally overriding parts of English.
 *
 * @param {LocaleName | DeepPartial<Locale> | undefined} locale - A name, or overrides on top of English.
 * @returns {Locale} The complete locale.
 */
export function resolveLocale(locale: LocaleName | DeepPartial<Locale> | undefined): Locale {
  if (locale === undefined) return en;
  if (typeof locale === 'string') return locales[locale] ?? en;
  return merge(en, locale);
}

/**
 * `T` with every property optional, at every depth. Arrays are replaced, not merged.
 *
 * @template T - The object type.
 */
export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends string[] ? string[] : T[K] extends object ? DeepPartial<T[K]> : T[K];
};

/**
 * Deep-merges overrides onto a base object. Arrays and other values replace what is there.
 *
 * @template T - The object type.
 * @param {T} base - The complete object.
 * @param {DeepPartial<T>} override - What to change.
 * @returns {T} A new object; neither argument is modified.
 */
function merge<T>(base: T, override: DeepPartial<T>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(override as Record<string, unknown>)) {
    if (value === undefined) continue;
    const current = out[key];
    out[key] =
      value && typeof value === 'object' && !Array.isArray(value) && current && typeof current === 'object'
        ? merge(current, value as DeepPartial<typeof current>)
        : value;
  }
  return out as T;
}

/**
 * Pick a plural form, and fill `{count}` in it.
 *
 * @param {Locale['footer']} forms - The forms.
 * @param {number} count - The number.
 * @returns {string} The text.
 */
export const plural = (forms: Locale['footer'], count: number): string =>
  (count === 1 ? forms.one : forms.other).replaceAll('{count}', String(count));

/**
 * Fill `{name}` placeholders in a locale template with rendered children.
 *
 * @param {string} template - The locale string.
 * @param {Record<string, Child>} values - What each placeholder becomes.
 * @returns {Child[]} The text and the values, in order. Unknown placeholders stay as text.
 */
export function fill(template: string, values: Record<string, Child>): Child[] {
  return template.split(/(\{\w+\})/).map((part) => {
    const key = /^\{(\w+)\}$/.exec(part)?.[1];
    return key !== undefined && key in values ? values[key] : part;
  });
}
