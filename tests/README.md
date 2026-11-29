# Tests

Two kinds of thing live here, kept apart:

## `unit/` — the automated suite

Self-contained tests that need no token and no network. They run on Node's
built-in test runner through `tsx`, and this is what CI runs on every push and
pull request.

```bash
pnpm test              # the whole suite
```

Files are named `*.test.ts`, so `pnpm test` picks up anything added under
`unit/` automatically. To run a subset, point `tsx --test` at a single file, or
filter by name:

```bash
tsx --test tests/unit/list-rule.test.ts
tsx --test --test-name-pattern="blank line" tests/unit/*.test.ts
```

## `generators/` — manual smoke generators

Not part of the suite or CI. They render with the 1.x API: `createTranscripts(adapter)`,
then `fetch` and `render` timed separately, with the number of API calls the fetch took.
All three run through one CLI:

```bash
pnpm generate --kind seyfert   # a real channel, through the seyfert adapter
pnpm generate --kind djs       # a real channel, through the discord.js adapter
pnpm generate --kind sample    # a synthetic transcript, no token needed
pnpm generate --help           # every flag
```

With npm the flags go after `--` (`npm run generate -- --kind djs`); pnpm and bun pass them
through as they are. `generate:seyfert`, `generate:djs` and `generate:sample` remain as
shortcuts for the three kinds.

Each flag falls back to the `.env` variable it replaces (copy `.env.example`), then to its
default. `TOKEN` is only read from `.env`, so it never ends up in shell history.

| Flag                    | `.env` fallback        | Default        | What it does                                                    |
| ----------------------- | ---------------------- | -------------- | --------------------------------------------------------------- |
| `-k`, `--kind`          |                        |                | `seyfert`, `djs` or `sample` (required)                         |
| `--server` / `--client` | `SSR`                  | `--client`     | The render mode. `sample` renders both unless one is given      |
| `-c`, `--channel`       | `CHANNEL`              |                | The channel to export                                           |
| `-l`, `--limit`         | `LIMIT`                | `30`           | Newest messages to fetch, `-1` for the whole channel            |
| `--send` / `--no-send`  | `SEND_TRANSCRIPT_TEST` | `--send`       | Send the HTML back to the channel, or write it to `--output`    |
| `-o`, `--output`        | `OUTPUT`               | `./index.html` | Where to write it. Passing it implies `--no-send`               |
| `--theme`               | `THEME`                | `dark`         | `dark` or `light`                                               |
| `--locale`              | `LOCALE`               | `en`           | A built-in locale (`en`, `es`)                                  |
| `--cdn`                 | `SAMPLE_CDN` (sample)  |                | Load the component bundle from here, e.g. a local core build    |
| `--debug`               | `DEBUG`                | `false`        | Print the library's debug log                                   |
| `--repeat`              |                        | `1`            | `sample` only: how many copies of the sample messages to render |

For `sample`, `--output` is a folder (`./sample-output` by default) that gets `client.html`
and/or `server.html` plus `transcript.json`; `--channel`, `--limit`, `--send` and `--debug`
do not apply.

```bash
pnpm generate --kind seyfert --server --limit 100 -o ./out.html
pnpm generate --kind sample --server --repeat 20
```
