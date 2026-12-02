import { devDependencies, name as packageName } from '../../package.json';
import { isDM } from '../utils/channels';
import { stringifyForScript } from '../utils/utils';
import type { RenderContext } from './context';
import { SWEETY_ICON } from './icon';
import type { Child } from './jsx';
import { h, raw, renderChild } from './jsx';
import { END_KEY_SCRIPT, GOTO_SCRIPT, LOCAL_TIME_SCRIPT, SAVED_IMAGES_SCRIPT } from './scripts';
import { STYLES } from './styles';

/**
 * The core version this package was built against, whose bundle client mode loads.
 */
const CORE_VERSION = devDependencies['@penwin/discord-components-core'].replace(/^[\^~]/, '');

/**
 * The jsDelivr URL of a core version.
 *
 * @param {string} version - The `@penwin/discord-components-core` version.
 * @returns {string} The package's base URL.
 */
const cdnFor = (version: string): string => `https://cdn.jsdelivr.net/npm/@penwin/discord-components-core@${version}`;

/**
 * The props of {@link Document}.
 */
interface DocumentProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The rendered messages.
   *
   * @type {string}
   */
  body: string;

  /**
   * Option data for select menus, if any appeared.
   *
   * @type {Record<string, unknown[]> | null}
   */
  selectMenus: Record<string, unknown[]> | null;

  /**
   * Extra markup at the end of the body.
   *
   * @type {Child[] | undefined}
   */
  afterBody?: Child[];

  /**
   * The core version whose bundle the page loads.
   *
   * @type {string | undefined}
   */
  coreVersion?: string;
}

/**
 * The HTML document around the rendered messages.
 *
 * @param {DocumentProps} props - What goes in the document.
 * @returns {string} The complete document.
 */
export function Document({
  ctx,
  body,
  selectMenus,
  afterBody = [],
  coreVersion = CORE_VERSION,
}: DocumentProps): string {
  const { transcript, options } = ctx;
  const { channel, guild } = transcript;
  const base = (options.cdn ?? cdnFor(coreVersion)).replace(/\/$/, '');

  const favicon =
    options.favicon === false
      ? undefined
      : options.favicon && options.favicon !== 'guild'
        ? options.favicon
        : (ctx.guildIcon(guild, { size: 32, extension: 'png' }) ?? SWEETY_ICON);

  // After the favicon, the last saved image the page uses.
  const savedImages = Object.keys(ctx.savedImages).length > 0 ? ctx.savedImages : null;

  const config = {
    profiles: ctx.profiles,
    defaultTheme: options.theme === 'light' ? 'light' : 'dark',
  };

  return `<!DOCTYPE html>${renderChild(
    <html lang={ctx.localeName}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="generator" content={packageName} />
        <title>
          {options.title ?? (isDM(channel.type) ? ctx.locale.directMessages : (channel.name ?? channel.id))}
        </title>
        {favicon && <link rel="icon" href={favicon} />}
        <link rel="stylesheet" href={`${base}/dist/bundle/styles/base.css`} />
        <style>{raw(STYLES)}</style>
        <script>{raw(`window.$discordMessage=${stringifyForScript(config)};`)}</script>
        {selectMenus && <script>{raw(`window.$discordSelectMenu=${stringifyForScript(selectMenus)};`)}</script>}
        <script>{raw(GOTO_SCRIPT)}</script>
        <script>{raw(END_KEY_SCRIPT)}</script>
        <script>{raw(LOCAL_TIME_SCRIPT)}</script>
        <script type="module" src={`${base}/dist/bundle/index.mjs`}></script>
      </head>
      <body>
        {raw(body)}
        {afterBody}
        {savedImages && (
          <script type="application/json" id="sweety-images">
            {raw(stringifyForScript(savedImages))}
          </script>
        )}
        {savedImages && <script>{raw(SAVED_IMAGES_SCRIPT)}</script>}
      </body>
    </html>
  )}`;
}
