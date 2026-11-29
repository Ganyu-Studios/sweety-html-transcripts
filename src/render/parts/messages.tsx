import { name as packageName, repository } from '../../../package.json';
import type { RenderContext } from '../context';
import type { Child } from '../jsx';
import { SWEETY_MARK } from '../icon';
import { h, raw } from '../jsx';
import { fill, plural } from '../locales';
import { Header } from './header';
import { Message } from './message';

/**
 * The repository URL, for the "Powered by" link.
 */
const REPOSITORY = repository.url.replace(/^git\+/, '').replace(/\.git$/, '');

/**
 * The props of {@link Messages} and {@link Footer}.
 */
interface MessagesProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;
}

/**
 * Everything inside `<body>`: header, messages and footer.
 *
 * @param {MessagesProps} props - The transcript.
 * @returns {Child} The messages.
 */
export function Messages({ ctx }: MessagesProps): Child {
  const { transcript, options } = ctx;

  return (
    <discord-messages light-theme={options.theme === 'light'}>
      <Header ctx={ctx} />
      {transcript.messages.map((message) => (
        <Message ctx={ctx} message={message} />
      ))}
      <Footer ctx={ctx} />
    </discord-messages>
  );
}

/**
 * The footer: the text and export date, and the "Powered by" line, as `options.footer` asks.
 *
 * @param {MessagesProps} props - The transcript.
 * @returns {Child} The footer, or nothing when every part is off.
 */
function Footer({ ctx }: MessagesProps): Child {
  const { options, locale } = ctx;
  if (options.footer === false) return null;

  const footer = typeof options.footer === 'string' ? { text: options.footer } : (options.footer ?? {});
  const poweredBy = footer.poweredBy ?? options.poweredBy ?? true;
  const count = ctx.transcript.messages.length;

  const text =
    footer.text === false
      ? null
      : footer.text !== undefined
        ? footer.text
            .replaceAll('{count}', String(count))
            // The 0.x placeholders.
            .replaceAll('{number}', String(count))
            .replaceAll('{s}', count === 1 ? '' : 's')
        : plural(locale.footer, count);

  const exportedAt = new Date(ctx.transcript.exportedAt);
  const date =
    footer.date === false || Number.isNaN(exportedAt.getTime()) ? null : (
      // Written in UTC, then shown in the reader's time zone by LOCAL_TIME_SCRIPT.
      <time datetime={exportedAt.toISOString()} data-local>
        {exportedAt.toLocaleString(ctx.localeName, { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' })} UTC
      </time>
    );

  if (text === null && date === null && !poweredBy) return null;

  return (
    <footer class="sweety-footer">
      {(text !== null || date !== null) && (
        <p class="sweety-footer-summary">
          {text}
          {text !== null && date !== null && <span aria-hidden="true"> · </span>}
          {date}
        </p>
      )}
      {poweredBy && (
        <p class="sweety-footer-brand">
          {fill(locale.poweredBy, {
            name: (
              <a href={REPOSITORY}>
                {raw(SWEETY_MARK)}
                {packageName}
              </a>
            ),
          })}
        </p>
      )}
    </footer>
  );
}
