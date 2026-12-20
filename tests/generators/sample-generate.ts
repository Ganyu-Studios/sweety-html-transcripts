/**
 * Render a synthetic transcript that exercises most features, with no bot token. Run it through
 * the CLI:
 *
 *   pnpm generate --kind sample [--server | --client] [--output dir] [--repeat n]
 *
 * Writes client.html and/or server.html plus transcript.json, and prints sizes and timings.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { APIMessage } from 'discord-api-types/v10';
import { createTranscripts } from '../../src';
import { alice, bob, bot, CHANNEL_ID, fakeAdapter, message, moderator } from '../fixtures';
import type { SampleSettings } from './shared';

function sampleMessages(): APIMessage[] {
  const first = message({
    content:
      '# Welcome\nHello **world**, this is _markdown_ with `code`, ~~strike~~ and ||a spoiler||.\n- one\n- two\n  - nested',
  });

  return [
    message({ type: 7, content: '' }),
    first,
    message({
      author: bob,
      type: 19,
      content: `Replying to <@${alice.id}>, ping <@&${moderator.id}> in <#${CHANNEL_ID}> :) <t:1763632800:R>`,
      referenced_message: first,
      message_reference: { message_id: first.id, channel_id: CHANNEL_ID },
      mentions: [alice],
      reactions: [
        {
          emoji: { id: null, name: '👍' },
          count: 3,
          me: false,
          me_burst: false,
          burst_colors: [],
          count_details: { burst: 0, normal: 3 },
        },
      ],
    }),
    message({ content: '```ts\nconst answer: number = 42;\n```' }),
    message({
      author: bot,
      embeds: [
        {
          title: 'An embed',
          description: 'With a **description** and a [link](https://example.com).',
          color: 0x5865f2,
          fields: [
            { name: 'Inline', value: 'one', inline: true },
            { name: 'Inline', value: 'two', inline: true },
            { name: 'Block', value: 'three' },
          ],
          footer: { text: 'Footer' },
          timestamp: '2026-11-20T10:00:00.000Z',
        },
      ],
      components: [
        {
          type: 1,
          components: [
            { type: 2, style: 1, label: 'Primary', custom_id: 'a' },
            { type: 2, style: 5, label: 'Link', url: 'https://example.com' },
          ],
        },
        { type: 1, components: [{ type: 5, custom_id: 'users', placeholder: 'Pick a user' }] },
      ],
    } as Partial<APIMessage>),
    message({
      author: bot,
      flags: 1 << 15,
      components: [
        {
          type: 17,
          accent_color: 0x57f287,
          components: [
            { type: 10, content: '## Components v2\nA container with text and a gallery.' },
            { type: 14, divider: true, spacing: 1 },
            {
              type: 9,
              components: [{ type: 10, content: 'A section with a small thumbnail' }],
              accessory: { type: 11, media: { url: 'https://picsum.photos/seed/4/200/200' }, size: 4 },
            },
            {
              type: 9,
              components: [{ type: 10, content: 'A section with an overflow menu' }],
              accessory: { type: 25, groups: [{ components: [{ type: 26, label: 'Copy', custom_id: 'copy' }] }] },
            },
            {
              type: 24,
              items: [
                {
                  label: 'A collapsible',
                  description: 'Open from the start',
                  expanded: true,
                  components: [{ type: 10, content: 'Its content.' }],
                },
                { label: 'Another one', components: [{ type: 10, content: 'Hidden until it is opened.' }] },
              ],
            },
            {
              type: 12,
              items: [1, 2, 3].map((n) => ({
                media: {
                  url: `https://picsum.photos/seed/${n}/400/300`,
                  width: 400,
                  height: 300,
                  content_type: 'image/jpeg',
                },
              })),
            },
          ],
        },
      ],
    } as Partial<APIMessage>),
    message({
      attachments: [1, 2].map((n) => ({
        id: `50000000000000000${n}`,
        filename: `image-${n}.jpg`,
        size: 20480,
        url: `https://picsum.photos/seed/a${n}/640/480`,
        proxy_url: `https://picsum.photos/seed/a${n}/640/480`,
        width: 640,
        height: 480,
        content_type: 'image/jpeg',
      })),
    }),
    message({ type: 6, content: '', message_reference: { message_id: first.id, channel_id: CHANNEL_ID } }),
    // Things that tend to break narrow layouts.
    message({
      author: bob,
      content:
        'https://example.com/a/very/long/url/without/any/spaces/that/keeps/going/and/going/forever?query=1&other=2\n' +
        'Averyveryveryveryveryveryveryveryveryveryverylongwordwithoutbreaks\n' +
        '```js\nconst aVeryLongLineOfCode = someFunction(withMany, argumentsThat, doNotFit, onASmallPhoneScreen, atAll);\n```',
      embeds: [
        {
          title: 'An embed with an image and a long title that will need to wrap on small screens',
          description: 'Description',
          image: { url: 'https://picsum.photos/seed/wide/1200/400', width: 1200, height: 400 },
          thumbnail: { url: 'https://picsum.photos/seed/thumb/200/200', width: 200, height: 200 },
          color: 0xfee75c,
        },
      ],
      attachments: [
        {
          id: '600000000000000001',
          filename: 'a-file-with-a-rather-long-name-that-goes-on.zip',
          size: 123456789,
          url: 'https://example.com/file.zip',
          proxy_url: 'https://example.com/file.zip',
          content_type: 'application/zip',
        },
        {
          id: '600000000000000002',
          filename: 'voice-memo.mp3',
          size: 512000,
          url: 'https://example.com/voice.mp3',
          proxy_url: 'https://example.com/voice.mp3',
          content_type: 'audio/mpeg',
        },
      ],
      components: [
        {
          type: 1,
          components: ['First', 'Second', 'Third', 'Fourth', 'Fifth'].map((label, i) => ({
            type: 2,
            style: (i % 4) + 1,
            label: `${label} button`,
            custom_id: label,
          })),
        },
      ],
    } as Partial<APIMessage>),
  ];
}

/**
 * Render the sample in each requested mode.
 *
 * @param settings - Where to write it, how many copies and how to render it
 */
export async function run({ outDir, repeat, modes, render }: SampleSettings): Promise<void> {
  const messages = Array.from({ length: repeat }, sampleMessages).flat();
  const adapter = fakeAdapter(messages, {
    [alice.id]: { nick: 'Alice (nick)', roles: [moderator.id] },
    [bob.id]: { roles: [] },
  });
  // render.cdn can point the page at a local core build, to check unreleased component changes.
  const transcripts = createTranscripts(adapter, { render });

  let started = performance.now();
  const transcript = await transcripts.fetch(CHANNEL_ID, { filePreviews: false });
  console.log(
    `fetch: ${messages.length} messages, ${adapter.calls.length} API calls, ${(performance.now() - started).toFixed(0)}ms`
  );

  await mkdir(outDir, { recursive: true });

  for (const mode of modes) {
    started = performance.now();
    const html = await transcripts.render(transcript, { mode });
    console.log(`${mode}: ${(html.length / 1024).toFixed(0)}KB in ${(performance.now() - started).toFixed(0)}ms`);
    await writeFile(join(outDir, `${mode}.html`), html);
  }

  await writeFile(join(outDir, 'transcript.json'), JSON.stringify(transcript, null, 2));
}
