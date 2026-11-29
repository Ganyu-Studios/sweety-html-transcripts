/**
 * A tiny JSX runtime that renders straight to HTML strings.
 *
 * The transcript is static markup for web components, so React only ever served as an expensive
 * string builder here. This keeps the TSX authoring style with none of the runtime: no virtual DOM,
 * no async components, no streams. Components are plain synchronous functions.
 *
 * Text children and attribute values are escaped. The only way to emit markup unescaped is
 * {@link raw}, which is reserved for content the renderer builds itself (inline scripts and styles).
 */

/**
 * Markup that is already safe to place in the document.
 */
export class SafeHtml {
  /**
   * Wraps markup that needs no escaping.
   *
   * @param {string} value - The markup.
   */
  public constructor(public readonly value: string) {}

  /**
   * The markup, so a `SafeHtml` can be used where a string is expected.
   *
   * @returns {string} The markup.
   */
  public toString(): string {
    return this.value;
  }
}

/**
 * Anything a component can return or take as children. `null`, `undefined` and booleans render nothing.
 */
export type Child = SafeHtml | string | number | boolean | null | undefined | Child[];

/**
 * The attributes of an element, and its children.
 */
export type Props = Record<string, unknown> & { children?: Child };

/**
 * A component: a synchronous function from props to markup.
 *
 * @template P - The props it takes.
 * @param {P} props - The props.
 * @returns {Child} What it renders.
 */
export type Component<P = Props> = (props: P) => Child;

/**
 * Elements written without a closing tag.
 */
const VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source']);

/**
 * The characters escaped in text and attribute values, and their entities.
 */
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/**
 * Escape text for use in element content or a double-quoted attribute value.
 *
 * @param {string} value - The text to escape.
 * @returns {string} The escaped text.
 */
export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => ESCAPES[char]!);

/**
 * Emit markup without escaping it. Never pass it user content.
 *
 * @param {string} value - Markup the renderer itself produced.
 * @returns {SafeHtml} The markup, marked as safe.
 */
export const raw = (value: string): SafeHtml => new SafeHtml(value);

/**
 * Turns a camelCase style property into its CSS name.
 *
 * @param {string} key - The property, e.g. `backgroundColor`.
 * @returns {string} The CSS name, e.g. `background-color`.
 */
const kebab = (key: string): string => key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);

/**
 * Writes a style object as a `style` attribute value. Empty values are left out.
 *
 * @param {Record<string, unknown>} style - The style properties.
 * @returns {string} The declarations.
 */
function styleToString(style: Record<string, unknown>): string {
  let out = '';
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined || value === null || value === false) continue;
    out += `${kebab(key)}:${String(value)};`;
  }
  return out;
}

/**
 * Writes the attributes of an element. `true` writes a boolean attribute; `false`, `null` and
 * `undefined` leave it out.
 *
 * @param {Props} props - The element's props.
 * @returns {string} The attributes, each with a leading space.
 */
function renderAttributes(props: Props): string {
  let out = '';

  for (const [key, value] of Object.entries(props)) {
    if (key === 'children' || key === 'key') continue;
    if (value === undefined || value === null || value === false) continue;

    const name = key === 'className' ? 'class' : key;

    if (value === true) {
      out += ` ${name}`;
    } else if (name === 'style' && typeof value === 'object') {
      out += ` style="${escapeHtml(styleToString(value as Record<string, unknown>))}"`;
    } else {
      out += ` ${name}="${escapeHtml(String(value))}"`;
    }
  }

  return out;
}

/**
 * Render any child to an HTML string.
 *
 * @param {Child} child - The child to render.
 * @returns {string} The HTML.
 */
export function renderChild(child: Child): string {
  if (child === null || child === undefined || child === false || child === true) return '';
  if (child instanceof SafeHtml) return child.value;
  if (Array.isArray(child)) {
    let out = '';
    for (const item of child) out += renderChild(item);
    return out;
  }
  return escapeHtml(String(child));
}

/**
 * The JSX factory (`jsxFactory` in tsconfig).
 *
 * @param {string | Component} tag - An element name, or a component to call.
 * @param {Props | null} props - The attributes or props.
 * @param {...Child} children - The children.
 * @returns {SafeHtml} The rendered markup.
 */
export function h(tag: string | Component, props: Props | null, ...children: Child[]): SafeHtml {
  const allProps: Props = props ?? {};
  const kids: Child = children.length === 0 ? allProps.children : children.length === 1 ? children[0] : children;

  if (typeof tag === 'function') {
    return new SafeHtml(renderChild(tag({ ...allProps, children: kids })));
  }

  const open = `<${tag}${renderAttributes(allProps)}>`;
  if (VOID_ELEMENTS.has(tag)) return new SafeHtml(open);

  return new SafeHtml(`${open}${renderChild(kids)}</${tag}>`);
}

/**
 * The props of {@link Fragment}.
 */
interface FragmentProps {
  /**
   * What the fragment groups.
   *
   * @type {Child | undefined}
   */
  children?: Child;
}

/**
 * The JSX fragment factory (`jsxFragmentFactory` in tsconfig).
 *
 * @param {FragmentProps} props - The fragment's props.
 * @returns {SafeHtml} The children's markup.
 */
export function Fragment(props: FragmentProps): SafeHtml {
  return new SafeHtml(renderChild(props.children));
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export declare namespace h {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    /**
     * What a JSX expression evaluates to.
     */
    type Element = SafeHtml;

    /**
     * What can be used as a tag. Components may return any child (a string, null, an array), not
     * only an element.
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type ElementType = string | ((props: any) => Child);

    /**
     * Tells TypeScript which prop holds the children.
     */
    interface ElementChildrenAttribute {
      /**
       * The children.
       *
       * @type {unknown}
       */
      children: unknown;
    }

    /**
     * Every element name is allowed, with any attributes: the custom elements are not typed.
     */
    interface IntrinsicElements {
      [tag: string]: Props;
    }
  }
}
