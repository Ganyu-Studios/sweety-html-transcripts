/**
 * One entry point for the manual generators.
 *
 *   pnpm generate --kind seyfert|djs|sample [--server | --client] [flags]
 *
 * Every flag falls back to the `.env` variable it replaces (see .env.example), then to its default.
 * TOKEN is read from `.env` only, so it never lands in shell history.
 */
import 'dotenv/config';
import { parseArgs } from 'node:util';
import type { LocaleName, RenderOptions } from '../../src';
import { locales } from '../../src/render/locales';
import type { GeneratorSettings, SampleSettings } from './shared';

const KINDS = ['seyfert', 'djs', 'sample'] as const;
type Kind = (typeof KINDS)[number];
type Mode = NonNullable<RenderOptions['mode']>;

const HELP = `Usage: pnpm generate --kind <seyfert|djs|sample> [flags]
       npm run generate -- --kind <seyfert|djs|sample> [flags]

Kinds:
  seyfert, djs         Export a real channel through that library's adapter (needs TOKEN in .env)
  sample               Render a synthetic transcript, no token needed

Flags (each falls back to the .env variable in brackets):
  -k, --kind <kind>    Which generator to run (required)
      --server         Render on the server, mode: 'server'          [SSR=true]
      --client         Render on the client, mode: 'client' (default) [SSR=false]
                       sample renders both modes unless one is given
  -c, --channel <id>   The channel to export                         [CHANNEL]
  -l, --limit <n>      Newest messages to fetch, -1 for all (30)      [LIMIT]
      --send           Send the HTML back to the channel (default)   [SEND_TRANSCRIPT_TEST]
      --no-send        Write it to --output instead
  -o, --output <path>  Where to write it (./index.html; sample: ./sample-output)
                       Passing it implies --no-send unless --send is given  [OUTPUT]
      --theme <name>   dark (default) or light                       [THEME]
      --locale <name>  ${Object.keys(locales).join(', ')} (en)                               [LOCALE]
      --cdn <url>      Load the component bundle from here, e.g. a local core build
                                                                     [SAMPLE_CDN, sample only]
      --repeat <n>     sample only: how many copies of the sample messages (1)
      --debug          Print the library's debug log                 [DEBUG=true]
  -h, --help           Show this help`;

/**
 * Print an error and the hint to --help, then exit.
 *
 * @param {string} message - What was wrong.
 * @returns {never} Never returns.
 */
function fail(message: string): never {
  console.error(`error: ${message}\nRun with --help to see the flags.`);
  process.exit(1);
}

/**
 * Whether an environment variable is set to true.
 *
 * @param {string | undefined} value - The variable.
 * @returns {boolean} `true` for `true` or `1`.
 */
function envFlag(value: string | undefined): boolean {
  return value === 'true' || value === '1';
}

/**
 * Parse a whole number flag.
 *
 * @param {string} name - The flag, for the error.
 * @param {string} value - What was passed.
 * @param {(n: number) => boolean} valid - Which numbers it takes.
 * @param {string} expected - What it takes, for the error.
 * @returns {number} The number.
 */
function integer(name: string, value: string, valid: (n: number) => boolean, expected: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || !valid(n)) fail(`--${name} takes ${expected}, got "${value}"`);
  return n;
}

/**
 * Pick one of a fixed set of values.
 *
 * @param {string} name - The flag, for the error.
 * @param {string} value - What was passed.
 * @param {readonly T[]} choices - The values it takes.
 * @returns {T} The value.
 */
function oneOf<T extends string>(name: string, value: string, choices: readonly T[]): T {
  if (!(choices as readonly string[]).includes(value)) fail(`--${name} takes ${choices.join(', ')}, got "${value}"`);
  return value as T;
}

/**
 * The flags, as parseArgs takes them.
 */
const OPTIONS = {
  kind: { type: 'string', short: 'k' },
  server: { type: 'boolean' },
  client: { type: 'boolean' },
  channel: { type: 'string', short: 'c' },
  limit: { type: 'string', short: 'l' },
  send: { type: 'boolean' },
  output: { type: 'string', short: 'o' },
  theme: { type: 'string' },
  locale: { type: 'string' },
  cdn: { type: 'string' },
  repeat: { type: 'string' },
  debug: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} as const;

/**
 * Parse the command line, exiting on an unknown flag or a missing value.
 *
 * @returns {ReturnType<typeof parseArgs<{ options: typeof OPTIONS }>>['values']} The flags that were passed.
 */
function parse() {
  // parseArgs reads `-1` after a flag as another flag, so the pair is joined into one argument:
  // `--limit -1` becomes `--limit=-1`, and `-l -1` becomes `-l-1`.
  const args = process.argv.slice(2);
  for (let i = args.length - 2; i >= 0; i--) {
    const flag = args[i]!;
    if (/^(--[a-z]+|-[a-z])$/i.test(flag) && /^-\d+$/.test(args[i + 1]!)) {
      args.splice(i, 2, `${flag}${flag.startsWith('--') ? '=' : ''}${args[i + 1]}`);
    }
  }

  try {
    return parseArgs({ args, options: OPTIONS, allowNegative: true }).values;
  } catch (error) {
    fail((error as Error).message);
  }
}

/**
 * Parse the arguments, run the chosen generator and exit.
 *
 * @returns {Promise<void>} Resolves once the generator is done.
 */
async function main(): Promise<void> {
  const values = parse();

  if (values.help) {
    console.info(HELP);
    return;
  }

  if (!values.kind) fail('--kind is required');
  const kind: Kind = oneOf('kind', values.kind, KINDS);

  if (values.server && values.client) fail('pass --server or --client, not both');
  const flagMode: Mode | undefined = values.server ? 'server' : values.client ? 'client' : undefined;

  const theme = oneOf('theme', values.theme ?? process.env.THEME ?? 'dark', ['dark', 'light'] as const);
  const locale = oneOf('locale', values.locale ?? process.env.LOCALE ?? 'en', Object.keys(locales) as LocaleName[]);

  if (kind === 'sample') {
    const ignored = (['channel', 'limit', 'send', 'debug'] as const).filter((flag) => values[flag] !== undefined);
    if (ignored.length) console.warn(`warning: --${ignored.join(', --')} has no effect with --kind sample`);

    const settings: SampleSettings = {
      outDir: values.output ?? 'sample-output',
      repeat: values.repeat ? integer('repeat', values.repeat, (n) => n > 0, 'a positive number') : 1,
      modes: flagMode ? [flagMode] : ['client', 'server'],
      render: { theme, locale, cdn: values.cdn ?? process.env.SAMPLE_CDN },
    };

    const { run } = await import('./sample-generate.js');
    await run(settings);
    return;
  }

  if (values.repeat !== undefined) console.warn('warning: --repeat only applies to --kind sample');
  if (!process.env.TOKEN) fail('set TOKEN in .env (see .env.example)');

  const channelId = values.channel ?? process.env.CHANNEL;
  if (!channelId) fail('pass --channel or set CHANNEL in .env');

  const mode: Mode = flagMode ?? (envFlag(process.env.SSR) ? 'server' : 'client');
  const settings: GeneratorSettings = {
    channelId,
    limit: integer(
      'limit',
      values.limit ?? process.env.LIMIT ?? '30',
      (n) => n > 0 || n === -1,
      'a positive number or -1'
    ),
    send: values.send ?? (values.output === undefined && process.env.SEND_TRANSCRIPT_TEST !== 'false'),
    output: values.output ?? process.env.OUTPUT ?? './index.html',
    debug: values.debug ?? envFlag(process.env.DEBUG),
    render: { mode, theme, locale, cdn: values.cdn },
  };

  const { run } = kind === 'seyfert' ? await import('./seyfert-generate.js') : await import('./djs-generate.js');
  await run(settings);
}

main().then(
  // The bot clients can keep handles open after disconnecting.
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  }
);
