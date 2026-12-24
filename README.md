<img src="./assets/banner.svg" alt="sweety-html-transcripts" width="100%">

[![Discord](https://img.shields.io/discord/555474311637499955?label=discord)](https://discord.gg/4JmKY8wgB6)
[![npm](https://img.shields.io/npm/dw/sweety-html-transcripts)](http://npmjs.org/package/sweety-html-transcripts)
![GitHub package.json version](https://img.shields.io/github/package-json/v/Ganyu-Studios/sweety-html-transcripts)
![GitHub Repo stars](https://img.shields.io/github/stars/Ganyu-Studios/sweety-html-transcripts?style=social)

Generate HTML transcripts of Discord channels that look like Discord itself. Messages keep their
markdown, embeds, components, attachments and replies, and user content is escaped so nobody can
inject HTML into the page.

> [!NOTE]
> Sweety started as a fork of [discord-html-transcripts](https://github.com/ItzDerock/discord-html-transcripts)
> by [Derock](https://github.com/ItzDerock). Since 1.0 it is a different library, rewritten from scratch,
> with its own API, renderer and adapters. It wouldn't exist without Derock's amazing work, and a few
> pieces of his code still live on in it. See [Acknowledgements](#-acknowledgements).

It can render:

- Discord flavored markdown, through
  [discord-markdown-parser](https://github.com/ItzDerock/discord-markdown-parser), including lists,
  spoilers, code blocks, timestamps and custom emojis
- Embeds, and link previews built with components
- Components: buttons, select menus, and Components V2 (containers, sections, text displays,
  collapsibles, separators, thumbnails and media galleries)
- System messages: joins, pins, boosts and threads
- Slash commands, shown in the same style as Discord
- Replies, forwarded messages and mentions
- Reactions
- Attachments: images, videos, audio, voice messages, and text files with a code preview
- Threads

**Works with [seyfert](https://seyfert.dev), [discord.js](https://discord.js.org), any other library through a small adapter, or no library at all.**

Styles from
[@penwin/discord-components-core](https://github.com/Ganyu-Studios/discord-components).\
The HTML is built with a tiny string renderer (no React); components render in the browser, or on the server with `mode: 'server'`.

## 👋 Support

Please do not DM me requesting support with this package, I will not respond.\
Instead, please open a thread on [this](https://discord.gg/4JmKY8wgB6) server.

## 🖨️ Example Output

![output](./assets/output.gif)

## 📝 Usage

Create a `transcripts` instance once, with the adapter for your library, and use it anywhere you
have the client:

```ts
import { createTranscripts, seyfert } from 'sweety-html-transcripts';
// discord.js: import { createTranscripts, discordjs } from 'sweety-html-transcripts';

const transcripts = createTranscripts(seyfert(client)); // or discordjs(client)

// 1. A file ready to send
const file = await transcripts.attachment(channelId, { filename: 'ticket-42.html' });
await client.messages.write(logChannelId, { content: 'Transcript:', files: [file] });
// discord.js: await logChannel.send({ content: 'Transcript:', files: [file] });

// 2. Just the HTML (store it, serve it…)
const html = await transcripts.html(channelId, { theme: 'light', title: 'Ticket #42' });

// 3. The data model (save it, render it later or somewhere else)
const transcript = await transcripts.fetch(channelId);
const again = transcripts.render(transcript, { locale: 'en' });
```

`transcripts.fetch()` returns plain JSON with the raw Discord API messages and everything needed to
draw them. Store it in a database and render it on demand, without a bot.

### Adapters

An adapter is "GET this Discord API route and give me the raw JSON", plus two optional parts:
lookups through your library, and a way to wrap the finished file. Messages always come from REST
as raw API objects, so nothing in them is converted from library classes, and rate limits stay with
your library.

| Adapter             | Channels, guilds, roles, members, users            | Messages                            | `attachment()` returns           |
| ------------------- | -------------------------------------------------- | ----------------------------------- | -------------------------------- |
| `seyfert(client)`   | seyfert's `raw` shorters (`client.members.raw()`…) | `client.rest`                       | a seyfert `RawFile`              |
| `discordjs(client)` | the managers' `fetch()` (`guild.members.fetch()`…) | `client.rest`                       | a discord.js `AttachmentPayload` |
| `rest(token)`       | `fetch` and a bot token                            | `fetch` and a bot token, no library | `{ data, name }`                 |

The library lookups work the way your bot's own code does: the cache when it has the object,
otherwise one request, which the library stores in its cache. So the first transcript of a channel
fills the cache, and the next ones mostly cost the message pages. Answers the library does not cache
(a member who left, a channel the bot cannot see) are remembered for five minutes. Turn all of this
off with `seyfert(client, { cache: false })` or `discordjs(client, { cache: false })` to ask the API
directly every time.

Any other library works by implementing `TranscriptAdapter`:

```ts
const adapter: TranscriptAdapter<MyFile> = {
  get: (route, query) => myRest.get(route, query), // must resolve with the raw JSON body
  cache: { member: (guildId, userId) => myCache.member(guildId, userId) }, // optional, any subset
  file: (data, name) => new MyFile(data, name), // optional
};
```

### Seyfert plugin

On seyfert 5 or later, the plugin puts the instance on the client (`client.transcripts`), and on
every command, component and modal context (`ctx.transcripts`) already bound to that context's
channel:

```ts
import { Client, definePlugins } from 'seyfert';
import { transcriptsPlugin } from 'sweety-html-transcripts/plugin';

const plugins = definePlugins(transcriptsPlugin({ render: { theme: 'dark' } }));
const client = new Client({ plugins });

// Types client.transcripts and ctx.transcripts everywhere
declare module 'seyfert' {
  interface SeyfertRegistry {
    plugins: typeof plugins;
  }
}

// In a command, component or modal: the channel it runs in
const file = await ctx.transcripts.attachment({ filename: 'ticket.html' });
await ctx.write({ files: [file] });

// Any other channel
const html = await ctx.client.transcripts.html(otherChannelId);
```

The options are the `createTranscripts` defaults (`fetch` and `render`) plus `cache: false` to ask
the API directly instead of going through seyfert's cache. See [the guide](docs/guides/seyfert-plugin.md).

### Messages you already have

```ts
const transcript = await transcripts.fromMessages(channelId, messages);
```

Raw API messages are used as they are. Library message objects (anything with an `id`) are
refetched as raw messages.

### Server rendering

By default the components render in the viewer's browser from the
[@penwin/discord-components-core](https://github.com/Ganyu-Studios/discord-components) bundle.
`mode: 'server'` pre-renders them to declarative shadow DOM instead, so the transcript paints
instantly and stays readable before (or without) the bundle. It costs file size, roughly 6× for a
large channel, and needs the optional dependency, 4.8.3 or later:

```shell
pnpm add @penwin/discord-components-core
```

```ts
const html = await transcripts.html(channelId, { mode: 'server' });
```

## ⚙️ Options

Every option is optional. `html()`, `buffer()` and `attachment()` take fetch and render options
together; `createTranscripts(adapter, { fetch, render })` sets defaults for both.

### Fetch

```ts
await transcripts.fetch(channelId, {
  limit: Infinity, // newest messages to fetch; Infinity (or -1) fetches the whole channel
  before: undefined, // only messages before this message id
  filter: (message) => true, // e.g. (message) => !message.author.bot
  saveImages: false, // inline attachments as data urls; or a TranscriptImageDownloader, or pick kinds (below)
  resolveImageSrc: undefined, // (media, message, kind) => url | undefined (keep) | null (drop)
  threads: true, // fetch the latest message of each thread for its preview
  filePreviews: true, // download small code/text attachments to show them inline
  concurrency: 4, // parallel requests per step while resolving members, users, channels and files
});
```

### Render

```ts
transcripts.render(transcript, {
  theme: 'dark', // 'dark' | 'light'
  title: undefined, // <title>, defaults to the channel name
  locale: 'en', // 'en' | 'es' | partial overrides of the English strings
  mode: 'client', // 'client' | 'server'
  favicon: 'guild', // 'guild' (the Sweety logo when there is no icon) | a url | false
  footer: {
    // or a string for just the text, or false to hide the footer
    text: undefined, // text with {count}, defaults to the locale's; false leaves it out
    date: true, // when it was exported, in the reader's time zone
    poweredBy: true, // the "Powered by" line with the Sweety logo
  },
  selectMenus: { users: true, roles: true, channels: true, channelLimit: 25 },
  cdn: undefined, // where the component bundle is served from
});
```

### Upgrading from 0.x

`createTranscript`, `generateFromMessages`, `DiscordJSTranscript`, `SeyfertTranscript` and the
adapter classes still work and are deprecated. They now take the same adapters, so
`new SeyfertTranscriptAdapter(client)` still works, and the channel only needs an `id`. The
`callbacks.resolveChannel`/`resolveUser`/`resolveRole` and `hydrate` options are gone: lookups now
happen once during `fetch`, and server rendering is `mode: 'server'`.

## 🤝 Enjoy the package?

Give it a star ⭐ and/or support me on [ko-fi](https://ko-fi.com/justevil)

## 🙏 Acknowledgements

- [Derock](https://github.com/ItzDerock), for [discord-html-transcripts](https://github.com/ItzDerock/discord-html-transcripts),
  where this project comes from, and for
  [discord-markdown-parser](https://github.com/ItzDerock/discord-markdown-parser), which still parses
  every message.
- Everyone who contributed to discord-html-transcripts before the fork.
- [Skyra](https://github.com/skyra-project/discord-components), whose discord-components the
  `@penwin/discord-components-core` fork is based on.
