# createTranscripts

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

## Messages you already have

```ts
const transcript = await transcripts.fromMessages(channelId, messages);
```

Raw API messages are used as they are. Library message objects (anything with an `id`) are
refetched as raw messages.

## Options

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

#### Saving images

`saveImages: true` (or a configured `TranscriptImageDownloader`) inlines image and video
attachments, so the transcript survives Discord's expiring attachment urls. Avatars, server icons
and the images in embeds can still change or disappear later; an object picks which kinds to save:

```ts
await transcripts.fetch(channelId, {
  saveImages: {
    messages: true, // image and video attachments
    avatars: true, // every user's avatar, at the 64px size messages show
    icon: true, // the server icon (header and page icon) and those of forwarded servers, at 128px
    thumbnails: true, // images in embeds and components that were not uploaded with the message
    downloader: new TranscriptImageDownloader().withCompression(80, true), // optional
  },
});
```

Each kind is off unless set to `true`. With `resolveImageSrc`, the same kinds go to your callback
instead of the downloader, with the kind as its third argument.

The page holds each saved image once, however many times it appears (an avatar, the server icon),
and a small script puts it in place. Without JavaScript, as with `mode: 'server'` in a viewer that
blocks scripts, images load from their Discord URLs instead.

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
