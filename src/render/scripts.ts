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
