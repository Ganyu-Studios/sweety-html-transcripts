/**
 * Inline scripts written into the transcript. They are small, so they ship as readable source.
 */

/**
 * Clicking anything with `data-goto` (reply previews, pins) scrolls to and flashes that message.
 *
 * A forward has it too, but only the link in its footer (inside the forward's shadow root) jumps,
 * and only on a plain click: a link in the forwarded text, or a click meant for a new tab, keeps
 * its usual behavior. When the original is not in the transcript, the link opens Discord.
 */
export const GOTO_SCRIPT = `document.addEventListener('click', (event) => {
  const path = event.composedPath();
  const target = path.find((node) => node instanceof Element && node.hasAttribute('data-goto'));
  const id = target?.getAttribute('data-goto');
  if (target?.tagName === 'DISCORD-FORWARDED-MESSAGE') {
    const plain = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
    const footer = path.some((node) => node instanceof HTMLAnchorElement && node.getRootNode() === target.shadowRoot);
    if (!plain || !footer) return;
  }
  const message = id && document.getElementById('m-' + id);
  if (!message) return;
  event.preventDefault();
  message.scrollIntoView({ behavior: 'smooth', block: 'center' });
  message.animate([{ backgroundColor: 'rgba(148,156,247,.1)' }, { backgroundColor: 'transparent' }], 1500);
});`;

/**
 * The End key goes all the way to the end. Messages off screen have an estimated height (see the
 * `content-visibility` rule in the page styles), and a smooth scroll, as Firefox does for End, aims
 * at the end it saw when it started: the messages it passes render, the page grows, and it stops
 * short. Once that scroll settles, finish it.
 */
export const END_KEY_SCRIPT = `document.addEventListener('keydown', (event) => {
  if (event.key !== 'End' || event.defaultPrevented) return;
  const inField = event.composedPath().some((node) => node instanceof HTMLDialogElement || (node instanceof HTMLElement && (node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName))));
  if (inField) return;
  addEventListener('scrollend', () => {
    const bottom = document.documentElement.scrollHeight - innerHeight;
    if (scrollY < bottom - 1) scrollTo({ top: bottom, behavior: 'instant' });
  }, { once: true });
});`;

/**
 * Shows `<time data-local>` (the export date, written in UTC) in the reader's time zone.
 */
export const LOCAL_TIME_SCRIPT = `document.addEventListener('DOMContentLoaded', () => {
  for (const time of document.querySelectorAll('time[data-local]')) {
    const date = new Date(time.dateTime);
    if (!isNaN(date)) time.textContent = date.toLocaleString(document.documentElement.lang, { dateStyle: 'long', timeStyle: 'short' });
  }
});`;

/**
 * Puts saved images in place. The page holds each saved image once, as a data URL in
 * `#sweety-images` keyed by the URL the markup uses for it, and this swaps it in: in the attributes
 * the components read, in the profiles and select menu data, in the page icon and, in server mode,
 * in the images already rendered into shadow roots. Each image becomes one blob URL that every use
 * shares: setting a data URL on each use costs a copy and a decode per element.
 *
 * It runs at the end of the body, before the component bundle, which is a module and waits for
 * the document to be parsed. Without scripts the markup keeps the original Discord URLs.
 */
export const SAVED_IMAGES_SCRIPT = `(() => {
  const images = JSON.parse(document.getElementById('sweety-images').textContent);
  const blobs = new Map();
  const decode = (base64) => {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64);
    const text = atob(base64);
    const bytes = new Uint8Array(text.length);
    for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index);
    return bytes;
  };
  // Discord attachments are saved without their signature, as savedImageKey() does.
  const key = (url) => {
    if (!url || Object.hasOwn(images, url)) return url;
    try {
      const parsed = new URL(url);
      const host = parsed.hostname === 'cdn.discordapp.com' || parsed.hostname === 'media.discordapp.net';
      const path = parsed.pathname.startsWith('/attachments/') || parsed.pathname.startsWith('/ephemeral-attachments/');
      const signature = ['ex', 'is', 'hm'];
      if (!host || !path || !signature.some((name) => parsed.searchParams.has(name))) return url;
      for (const name of signature) parsed.searchParams.delete(name);
      return parsed.toString();
    } catch {
      return url;
    }
  };
  const saved = (original) => {
    const url = key(original);
    if (!url || !Object.hasOwn(images, url)) return undefined;
    if (!blobs.has(url)) {
      const data = images[url];
      const comma = data.indexOf(',');
      const type = data.slice(5, comma).replace(/;base64$/, '');
      blobs.set(url, URL.createObjectURL(new Blob([decode(data.slice(comma + 1))], { type })));
    }
    return blobs.get(url);
  };
  const swap = (element, name) => {
    const url = saved(element.getAttribute(name));
    if (url) element.setAttribute(name, url);
  };
  const names = ['media', 'avatar', 'icon', 'guild-icon', 'thumbnail', 'image', 'author-image', 'footer-image'];
  const selector = names.map((name) => '[' + name + ']').join(',');
  const server = document.getElementById('sweety-styles') !== null;
  const visit = (root) => {
    for (const element of root.querySelectorAll(selector)) for (const name of names) swap(element, name);
    if (!server) return;
    for (const image of root.querySelectorAll('img[src]')) swap(image, 'src');
    for (const element of root.querySelectorAll('*')) if (element.shadowRoot) visit(element.shadowRoot);
  };
  visit(document);
  const icon = document.querySelector('link[rel="icon"]');
  if (icon) swap(icon, 'href');
  for (const profile of Object.values(window.$discordMessage?.profiles ?? {})) profile.avatar = saved(profile.avatar) ?? profile.avatar;
  for (const user of window.$discordSelectMenu?.users ?? []) user.avatarUrl = saved(user.avatarUrl) ?? user.avatarUrl;
})();`;
