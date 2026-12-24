/** @jsx h */
/** @jsxFrag Fragment */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import type { APIMessage } from 'discord-api-types/v10';
import type { FooterOptions } from '../../src';
import {
  createTranscript,
  createTranscripts,
  discordjs,
  ExportReturnType,
  render,
  seyfert,
  TRANSCRIPT_VERSION,
  TranscriptImageDownloader,
} from '../../src';
import { h, raw, renderChild } from '../../src/render/jsx';
import { savedImageKey } from '../../src/utils/cdn';
import { alice, bob, bot, CHANNEL_ID, fakeAdapter, GUILD_ID, message, moderator } from '../fixtures';

/**
 * A string as a literal regular expression.
 *
 * @param {string} text - The text.
 * @returns {string} The pattern.
 */
const escapeRegExp = (text: string): string => text.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&');

test('jsx escapes text and attributes, and only raw() bypasses it', () => {
  const html = renderChild(
    <div title={'"><script>'} hidden={false} open>
      {'<b>&</b>'}
      {raw('<i>ok</i>')}
      {null}
      {[1, ' ', 2]}
    </div>
  );
  assert.equal(html, '<div title="&quot;&gt;&lt;script&gt;" open>&lt;b&gt;&amp;&lt;/b&gt;<i>ok</i>1 2</div>');
  assert.equal(renderChild(<br />), '<br>');
});

test('fetch paginates oldest-first and honours limit and filter', async () => {
  const messages = Array.from({ length: 250 }, (_, i) => message({ content: `m${i}` }));
  const adapter = fakeAdapter(messages);
  const transcripts = createTranscripts(adapter);

  const all = await transcripts.fetch(CHANNEL_ID);
  assert.equal(all.messages.length, 250);
  assert.equal(all.messages[0]!.content, 'm0', 'oldest first');
  assert.equal(adapter.calls.filter((route) => route.endsWith('/messages')).length, 3);

  const limited = await transcripts.fetch(CHANNEL_ID, { limit: 120 });
  assert.equal(limited.messages.length, 120);
  assert.equal(limited.messages.at(-1)!.content, 'm249', 'limit keeps the newest messages');

  const filtered = await transcripts.fetch(CHANNEL_ID, { filter: (item) => item.content.endsWith('0') });
  assert.equal(filtered.messages.length, 25);
});

test('fetch resolves each member once, and replies come inline without extra requests', async () => {
  const original = message({ author: bob, content: 'original' });
  const messages: APIMessage[] = [original];
  for (let i = 0; i < 50; i++) {
    messages.push(
      message({
        author: i % 2 ? alice : bob,
        type: 19,
        content: `reply ${i}`,
        referenced_message: original,
        message_reference: { message_id: original.id, channel_id: CHANNEL_ID },
      })
    );
  }

  const adapter = fakeAdapter(messages, { [alice.id]: { nick: 'Ali', roles: [moderator.id] } });
  const transcript = await createTranscripts(adapter).fetch(CHANNEL_ID);

  const memberCalls = adapter.calls.filter((route) => route.includes('/members/'));
  assert.equal(memberCalls.length, 2, 'one member request per distinct user');
  assert.ok(!adapter.calls.some((route) => /\/messages\/\d+$/.test(route)), 'no per-message refetch');
  assert.equal(transcript.members[alice.id]?.nick, 'Ali');
  assert.equal(transcript.members[bob.id], undefined, 'a user that is not a member is simply absent');
});

test('fetch asks for the guild and the members at the same time', async () => {
  const adapter = fakeAdapter([message({ author: alice, content: 'hi' })], { [alice.id]: { nick: 'Ali' } });
  const get = adapter.get.bind(adapter);
  const inFlight = new Set<string>();
  const overlaps: string[][] = [];
  adapter.get = async (route, query) => {
    inFlight.add(route);
    if (inFlight.size > 1) overlaps.push([...inFlight]);
    try {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return await get(route, query);
    } finally {
      inFlight.delete(route);
    }
  };

  const transcript = await createTranscripts(adapter).fetch(CHANNEL_ID);

  assert.ok(
    overlaps.some(
      (routes) => routes.includes(`/guilds/${GUILD_ID}`) && routes.some((route) => route.includes('/members/'))
    ),
    'the guild and the members are requested concurrently'
  );
  assert.equal(transcript.guild?.id, GUILD_ID);
  assert.equal(transcript.members[alice.id]?.nick, 'Ali');
});

test('an edited message without text is marked so server rendering puts "(edited)" under it', async () => {
  const edited = '2026-01-02T00:00:00.000Z';
  const embedOnly = message({
    content: '',
    edited_timestamp: edited,
    embeds: [{ title: 'Embed' }],
  } as Partial<APIMessage>);
  const withText = message({ content: 'text', edited_timestamp: edited });
  const notEdited = message({ content: '', embeds: [{ title: 'Embed' }] } as Partial<APIMessage>);
  const transcripts = createTranscripts(fakeAdapter([embedOnly, withText, notEdited]));
  const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));

  const tag = (id: string) => html.match(new RegExp(`<discord-message id="m-${id}"[^>]*>`))?.[0] ?? '';
  assert.match(tag(embedOnly.id), / no-text/);
  assert.doesNotMatch(tag(withText.id), / no-text/);
  assert.doesNotMatch(tag(notEdited.id), / no-text/);
});

test('saveImages picks which kinds of images are saved, and the render shows the saved copies', async () => {
  const author = { ...alice, avatar: 'useravatar' };
  const upload = {
    id: '1',
    filename: 'photo.png',
    size: 10,
    url: 'https://cdn.discordapp.com/attachments/1/1/photo.png',
    proxy_url: 'https://media.discordapp.net/attachments/1/1/photo.png',
    content_type: 'image/png',
    width: 10,
    height: 10,
  };
  const withEmbed = message({
    author,
    content: 'look',
    attachments: [upload],
    embeds: [
      {
        title: 'Rich',
        thumbnail: { url: 'https://x.test/thumb.png', proxy_url: 'https://images.test/thumb.png' },
        author: { name: 'A', icon_url: 'https://x.test/author.png' },
        footer: { text: 'F', icon_url: 'https://x.test/footer.png', proxy_icon_url: 'https://images.test/footer.png' },
      },
      { type: 'video', url: 'https://x.test/v', video: { url: 'https://x.test/v.mp4' } },
    ],
  } as Partial<APIMessage>);
  const withComponents = message({
    author: bob,
    flags: 1 << 15,
    attachments: [upload],
    components: [
      {
        type: 17,
        components: [
          {
            type: 9,
            components: [{ type: 10, content: 'section' }],
            accessory: { type: 11, media: { url: 'https://x.test/accessory.png' } },
          },
          {
            type: 12,
            items: [
              { media: { url: 'https://x.test/gallery.png', proxy_url: 'https://images.test/gallery.png' } },
              { media: { url: upload.url } },
              { media: { url: 'https://x.test/clip.mp4', content_type: 'video/mp4' } },
            ],
          },
        ],
      },
    ],
  } as unknown as Partial<APIMessage>);

  const adapter = fakeAdapter([withEmbed, withComponents], { [alice.id]: { avatar: 'memberavatar' } });
  const get = adapter.get.bind(adapter);
  adapter.get = async (route, query) =>
    route === `/guilds/${GUILD_ID}`
      ? ({ ...(await get<object>(route, query)), icon: 'guildicon' } as never)
      : get(route, query);

  const resolved: [string, string, string][] = [];
  const transcripts = createTranscripts(adapter);
  const transcript = await transcripts.fetch(CHANNEL_ID, {
    saveImages: { avatars: true, icon: true, thumbnails: true },
    resolveImageSrc: (media, from, kind) => {
      resolved.push([kind, media.url, from.id]);
      return `data:image/png;base64,${Buffer.from(media.url).toString('base64')}`;
    },
  });

  const byKind = (kind: string) =>
    resolved
      .filter(([item]) => item === kind)
      .map(([, url]) => url)
      .sort();
  assert.deepEqual(byKind('messages'), [], 'attachments are not saved unless messages is set');
  assert.deepEqual(byKind('avatars'), [
    `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(bob.id) >> 22n) % 6n)}.png`,
    `https://cdn.discordapp.com/guilds/${GUILD_ID}/users/${alice.id}/avatars/memberavatar.png?size=64`,
  ]);
  assert.deepEqual(byKind('icon'), [`https://cdn.discordapp.com/icons/${GUILD_ID}/guildicon.png?size=128`]);
  assert.deepEqual(byKind('thumbnails'), [
    'https://images.test/footer.png',
    'https://images.test/gallery.png',
    'https://images.test/thumb.png',
    'https://x.test/accessory.png',
    'https://x.test/author.png',
  ]);
  assert.ok(
    resolved.some(([kind, , from]) => kind === 'avatars' && from === withComponents.id),
    "an avatar comes with its user's first message"
  );

  // The markup keeps the urls the images were saved under, and the page holds each copy once.
  const html = transcripts.render(transcript);
  const icon = `https://cdn.discordapp.com/icons/${GUILD_ID}/guildicon.png?size=128`;
  const avatar = `https://cdn.discordapp.com/guilds/${GUILD_ID}/users/${alice.id}/avatars/memberavatar.png?size=64`;
  assert.match(
    html,
    new RegExp(`<link rel="icon" href="${escapeRegExp(icon)}"`),
    'the favicon uses the saved 128px icon'
  );
  assert.match(html, new RegExp(`<discord-transcript-header[^>]* icon="${escapeRegExp(icon)}"`));
  assert.ok(html.includes(`"avatar":"${avatar}"`));
  assert.match(html, /thumbnail="https:\/\/images\.test\/thumb\.png"/);
  assert.match(html, /author-image="https:\/\/x\.test\/author\.png"/);
  assert.match(html, /<discord-media-gallery-item slot="media-1" media="https:\/\/x\.test\/gallery\.png"/);

  const store = html.match(/<script type="application\/json" id="sweety-images">(.*?)<\/script>/)?.[1];
  assert.ok(store, 'the saved images are written into the page');
  const images = JSON.parse(store) as Record<string, string>;
  assert.deepEqual(
    Object.keys(images).sort(),
    Object.keys(transcript.assets)
      .filter((url) => url !== upload.url)
      .sort()
  );
  for (const data of Object.values(images))
    assert.equal(html.split(data).length - 1, 1, 'each saved image appears once');
  assert.ok(html.includes(upload.url), 'the attachment keeps its url');
});

test('saved images are swapped in by url, and a url of your own is written as it is', async () => {
  const upload = {
    id: '1',
    filename: 'photo.png',
    size: 10,
    url: 'https://cdn.discordapp.com/attachments/1/1/photo.png',
    proxy_url: 'https://media.discordapp.net/attachments/1/1/photo.png',
    content_type: 'image/png',
    width: 10,
    height: 10,
  };
  const transcripts = createTranscripts(fakeAdapter([message({ attachments: [upload] })]));
  const hosted = await transcripts.fetch(CHANNEL_ID, { resolveImageSrc: () => 'https://my.host/photo.png' });
  const html = transcripts.render(hosted);
  assert.match(html, /media="https:\/\/my\.host\/photo\.png"/);
  assert.ok(!html.includes('id="sweety-images"'), 'nothing to swap in');

  const saved = { ...hosted, assets: { [upload.url]: 'data:image/png;base64,AQI=' } };
  const page = transcripts.render(saved);
  assert.match(page, new RegExp(`media="${escapeRegExp(upload.url)}"`));
  assert.ok(
    page.includes(
      '<script type="application/json" id="sweety-images">{"https://cdn.discordapp.com/attachments/1/1/photo.png":"data:image/png;base64,AQI="}</script>'
    )
  );
  assert.equal(page.split('data:image/png;base64,AQI=').length - 1, 1);
});

test('an attachment signed differently in a forward is saved and written once', async () => {
  const file = 'https://cdn.discordapp.com/attachments/1/2/photo.png';
  const attachment = (signature: string) => ({
    id: '2',
    filename: 'photo.png',
    size: 10,
    url: `${file}?ex=${signature}&is=${signature}&hm=${signature}&`,
    proxy_url: `https://media.discordapp.net/attachments/1/2/photo.png?ex=${signature}`,
    content_type: 'image/png',
    width: 10,
    height: 10,
  });
  const original = message({ attachments: [attachment('aa')] });
  const forward = message({
    message_reference: { type: 1, channel_id: CHANNEL_ID, message_id: original.id },
    message_snapshots: [
      {
        message: {
          type: 0,
          content: '',
          timestamp: original.timestamp,
          edited_timestamp: null,
          flags: 0,
          mentions: [],
          mention_roles: [],
          attachments: [attachment('bb')],
          embeds: [],
          components: [],
        },
      },
    ],
  } as Partial<APIMessage>);

  let downloads = 0;
  const transcripts = createTranscripts(fakeAdapter([original, forward]));
  const transcript = await transcripts.fetch(CHANNEL_ID, {
    resolveImageSrc: () => {
      downloads++;
      return 'data:image/png;base64,AQI=';
    },
  });

  assert.equal(downloads, 1, 'one download for both signatures');
  assert.deepEqual(Object.keys(transcript.assets), [file]);
  const html = transcripts.render(transcript);
  assert.ok(html.includes(`media="${attachment('aa').url.replaceAll('&', '&amp;')}"`), 'each keeps its own url');
  assert.ok(html.includes(`media="${attachment('bb').url.replaceAll('&', '&amp;')}"`));
  assert.equal(html.split('data:image/png;base64,AQI=').length - 1, 1, 'the page holds the image once');
  assert.ok(html.includes(`"${file}":"data:image/png;base64,AQI="`));
  // A transcript saved by an earlier version keeps the signed url; it renders the same.
  const older = transcripts.render({ ...transcript, assets: { [attachment('aa').url]: 'data:image/png;base64,AQI=' } });
  assert.ok(older.includes(`"${file}":"data:image/png;base64,AQI="`));
});

test('savedImageKey drops only the signature of Discord attachments', () => {
  assert.equal(
    savedImageKey('https://cdn.discordapp.com/attachments/1/2/a.png?ex=1&is=2&hm=3&'),
    'https://cdn.discordapp.com/attachments/1/2/a.png'
  );
  assert.equal(
    savedImageKey('https://media.discordapp.net/attachments/1/2/a.png?ex=1&is=2&hm=3&format=webp&width=10'),
    'https://media.discordapp.net/attachments/1/2/a.png?format=webp&width=10'
  );
  assert.equal(
    savedImageKey('https://cdn.discordapp.com/avatars/1/a.png?size=64'),
    'https://cdn.discordapp.com/avatars/1/a.png?size=64'
  );
  assert.equal(savedImageKey('https://x.test/attachments/a.png?ex=1'), 'https://x.test/attachments/a.png?ex=1');
  assert.equal(savedImageKey('not a url'), 'not a url');
});

test('without a saveImages object, only attachments are saved', async () => {
  const upload = {
    id: '1',
    filename: 'photo.png',
    size: 10,
    url: 'https://cdn.discordapp.com/attachments/1/1/photo.png',
    proxy_url: 'https://media.discordapp.net/attachments/1/1/photo.png',
    content_type: 'image/png',
    width: 10,
    height: 10,
  };
  const withImages = message({
    author: { ...alice, avatar: 'useravatar' },
    attachments: [upload],
    embeds: [{ title: 'Rich', thumbnail: { url: 'https://x.test/thumb.png' } }],
  });
  const kinds: string[] = [];
  const transcripts = createTranscripts(fakeAdapter([withImages]));
  const transcript = await transcripts.fetch(CHANNEL_ID, {
    resolveImageSrc: (_media, _from, kind) => {
      kinds.push(kind);
      return 'data:saved';
    },
  });

  assert.deepEqual(kinds, ['messages']);
  assert.deepEqual(Object.keys(transcript.assets), [upload.url]);
});

test('the image downloader saves icons without dimensions, but not files', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'image/png' } })
  );
  const resolve = new TranscriptImageDownloader().build();
  const from = message();

  assert.equal(await resolve({ url: 'https://x.test/icon.png' }, from, 'thumbnails'), 'data:image/png;base64,AQI=');
  assert.equal(await resolve({ url: 'https://x.test/file.txt' }, from, 'messages'), undefined);
});

test('the transcript is plain JSON and renders the same after a round trip', async () => {
  const transcripts = createTranscripts(fakeAdapter([message({ content: 'hello **there**' })]));
  const transcript = await transcripts.fetch(CHANNEL_ID);

  assert.equal(transcript.version, TRANSCRIPT_VERSION);
  const copy = JSON.parse(JSON.stringify(transcript));
  assert.equal(render(copy), render(transcript), 'render is pure');
});

test('render writes the attributes the components actually read', async () => {
  const messages = [
    message({ content: '<:wave:123456789012345678>' }),
    message({
      attachments: [1, 2, 3].map((n) => ({
        id: String(n),
        filename: `${n}.png`,
        size: 1,
        url: `https://cdn.example/${n}.png`,
        proxy_url: `https://cdn.example/${n}.png`,
        width: 10,
        height: 10,
        content_type: 'image/png',
      })),
    }),
  ];
  const transcripts = createTranscripts(fakeAdapter(messages, { [alice.id]: { roles: [moderator.id] } }));
  const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));

  assert.match(
    html,
    /<discord-custom-emoji name="wave" url="https:\/\/cdn\.discordapp\.com\/emojis\/123456789012345678\.png" jumbo>/
  );
  assert.match(html, /<discord-media-gallery size="3">/);
  assert.match(html, /slot="media-3"/);
  assert.match(html, /"roleColor":"#ff0000"/, 'profiles carry the role color');
});

test('a separator without a divider is written as divider="false"', async () => {
  const separators = message({
    flags: 1 << 15,
    components: [
      { type: 14, id: 1, divider: false, spacing: 1 },
      { type: 14, id: 2, divider: true, spacing: 2 },
      { type: 14, id: 3, spacing: 1 },
    ],
  } as Partial<APIMessage>);
  const transcripts = createTranscripts(fakeAdapter([separators]));
  const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));

  // The component defaults to drawing the line, so only false needs an attribute.
  assert.deepEqual(html.match(/<discord-separator[^>]*>/g), [
    '<discord-separator spacing="1" divider="false">',
    '<discord-separator spacing="2">',
    '<discord-separator spacing="1">',
  ]);
});

test('collapsibles, overflow menus and thumbnail sizes are rendered', async () => {
  const text = (content: string) => ({ type: 10, content });
  const menu = { type: 25, groups: [{ components: [{ type: 26, label: 'Copy', custom_id: 'copy' }] }] };
  const thumbnail = (size?: number) => ({ type: 11, media: { url: 'https://x.test/a.png' }, size });
  const components = message({
    flags: 1 << 15,
    components: [
      {
        type: 24,
        items: [
          { label: 'Open <b>', description: 'More', expanded: true, components: [text('inside')] },
          { label: 'Closed', components: [{ type: 1, components: [menu] }] },
        ],
      },
      { type: 9, components: [text('one')], accessory: menu },
      { type: 9, components: [text('one')], accessory: { type: 2, style: 2, label: 'Go', custom_id: 'go' } },
      { type: 9, components: [text('one'), text('two')], accessory: menu },
      { type: 9, components: [text('one')], accessory: thumbnail(4) },
      { type: 9, components: [text('one')], accessory: thumbnail() },
    ],
  } as unknown as Partial<APIMessage>);
  const transcripts = createTranscripts(fakeAdapter([components]));
  const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));

  assert.deepEqual(html.match(/<discord-collapsible-item[^>]*>/g), [
    '<discord-collapsible-item label="Open &lt;b&gt;" description="More" expanded>',
    '<discord-collapsible-item label="Closed">',
  ]);
  assert.match(html, /expanded><discord-text-display>inside<\/discord-text-display><\/discord-collapsible-item>/);
  assert.match(html, /<discord-action-row><discord-overflow-menu><\/discord-overflow-menu><\/discord-action-row>/);
  assert.ok(!html.includes('Copy'), "the menu's actions are left out");

  // One text next to a button is centered on it; everything else wraps around the accessory.
  assert.deepEqual(
    html.match(/<discord-section text-layout="[^"]*">/g)?.map((tag) => tag.split('"')[1]),
    ['center', 'center', 'wrap', 'wrap', 'wrap']
  );
  assert.deepEqual(html.match(/<discord-(?:overflow-menu|button|thumbnail) slot="accessory"[^>]*>/g), [
    '<discord-overflow-menu slot="accessory">',
    '<discord-button slot="accessory" type="secondary">',
    '<discord-overflow-menu slot="accessory">',
    '<discord-thumbnail slot="accessory" size="4" media="https://x.test/a.png">',
    '<discord-thumbnail slot="accessory" media="https://x.test/a.png">',
  ]);
});

test('images inside a collapsible are saved', async () => {
  const collapsible = {
    type: 24,
    items: [
      {
        label: 'Images',
        components: [
          {
            type: 9,
            components: [{ type: 10, content: 'a' }],
            accessory: { type: 11, media: { url: 'https://x.test/a.png' } },
          },
          { type: 12, items: [{ media: { url: 'https://x.test/b.png' } }] },
        ],
      },
    ],
  };
  const components = message({
    flags: 1 << 15,
    components: [collapsible, { type: 17, components: [collapsible] }],
  } as unknown as Partial<APIMessage>);
  const saved: string[] = [];
  await createTranscripts(fakeAdapter([components])).fetch(CHANNEL_ID, {
    saveImages: { thumbnails: true },
    resolveImageSrc: (media) => {
      saved.push(media.url);
      return 'data:image/png;base64,AAAA';
    },
  });

  assert.deepEqual(saved.sort(), ['https://x.test/a.png', 'https://x.test/b.png']);
});

test('a component embed is drawn as its components, and its images are saved', async () => {
  const container = {
    type: 17,
    accent_color: 0x5865f2,
    components: [
      {
        type: 9,
        components: [{ type: 10, content: '# Title' }],
        accessory: { type: 11, media: { url: 'https://x.test/a.png', proxy_url: 'https://proxy.test/a.png' } },
      },
      {
        type: 24,
        items: [{ label: 'More', components: [{ type: 12, items: [{ media: { url: 'https://x.test/b.png' } }] }] }],
      },
      {
        type: 1,
        components: [
          { type: 2, style: 5, label: 'Open', url: 'https://x.test/' },
          { type: 25, groups: [{ components: [{ type: 26, style: 3, label: 'Copy', url: 'https://x.test/' }] }] },
        ],
      },
    ],
  };
  const embeds = [{ type: 'components', url: 'https://x.test/', components: [container] }];
  const link = message({ content: 'https://x.test/', embeds } as unknown as Partial<APIMessage>);
  const transcripts = createTranscripts(fakeAdapter([link]));
  const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));

  assert.ok(!html.includes('<discord-embed '), 'there is no embed around the container');
  assert.match(
    html,
    /<discord-attachments slot="embeds"><discord-components-column><discord-container accent-color="#5865f2">/
  );
  assert.match(html, /<discord-thumbnail slot="accessory" media="https:\/\/proxy\.test\/a\.png">/);
  assert.match(html, /<discord-collapsible-item label="More">/);
  assert.match(html, /<discord-button type="secondary" url="https:\/\/x\.test\/">Open<\/discord-button>/);
  assert.match(html, /<discord-overflow-menu>/);

  const saved: string[] = [];
  await transcripts.fetch(CHANNEL_ID, {
    saveImages: { thumbnails: true },
    resolveImageSrc: (media) => {
      saved.push(media.url);
      return 'data:image/png;base64,AAAA';
    },
  });
  assert.deepEqual(saved.sort(), ['https://proxy.test/a.png', 'https://x.test/b.png']);
});

test('a heading says where it is in the content', async () => {
  const positions = async (content: string) => {
    const transcripts = createTranscripts(fakeAdapter([message({ content })]));
    const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));
    return [...html.matchAll(/<discord-header level="\d" position="(\w+)">/g)].map((match) => match[1]);
  };

  assert.deepEqual(await positions('# Title'), ['only']);
  assert.deepEqual(await positions('# Title\nAfter'), ['first']);
  assert.deepEqual(await positions('Before\n# Title'), ['last']);
  assert.deepEqual(await positions('Before\n# Title\nAfter'), ['middle']);
  assert.deepEqual(await positions('# One\n## Two'), ['first', 'last']);
});

test('a forwarded message passes the author and time to the media viewer', async () => {
  const forwarded = message({
    message_reference: { type: 1, channel_id: CHANNEL_ID, message_id: '1' },
    message_snapshots: [
      {
        message: {
          type: 0,
          content: 'forwarded',
          timestamp: '2025-01-02T03:04:05.000Z',
          edited_timestamp: null,
          flags: 0,
          mentions: [],
          mention_roles: [],
          attachments: [],
          embeds: [],
          components: [],
        },
      },
    ],
  } as Partial<APIMessage>);
  const transcripts = createTranscripts(fakeAdapter([forwarded]));
  const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));

  assert.match(
    html,
    new RegExp(
      `<discord-message id="m-${forwarded.id}-f0" profile="${alice.id}" timestamp="2025-01-02T03:04:05.000Z" raw-timestamp="2025-01-02T03:04:05.000Z" message-body-only>`
    )
  );
});

test('a forward from a server the bot is not in still links the original message', async () => {
  const snapshot = {
    message: {
      type: 0,
      content: 'from elsewhere',
      timestamp: '2025-04-26T21:44:21.697Z',
      edited_timestamp: null,
      flags: 0,
      mentions: [],
      mention_roles: [],
      attachments: [],
      embeds: [],
      components: [],
    },
  };
  const forwarded = message({
    message_reference: {
      type: 1,
      guild_id: '900000000000000001',
      channel_id: '900000000000000002',
      message_id: '900000000000000003',
    },
    message_snapshots: [snapshot],
  } as Partial<APIMessage>);
  const transcripts = createTranscripts(fakeAdapter([forwarded]));
  const transcript = await transcripts.fetch(CHANNEL_ID);

  const href = 'https://discord.com/channels/900000000000000001/900000000000000002/900000000000000003';
  assert.match(transcripts.render(transcript), new RegExp(`channel-name="Original message" href="${href}"`));
  assert.match(transcripts.render(transcript, { locale: 'es' }), /channel-name="Mensaje original"/);
  // Another channel's message is never in the transcript, so its link has nothing to jump to.
  assert.doesNotMatch(transcripts.render(transcript), /<discord-forwarded-message[^>]*data-goto/);
});

test('a forward from the same channel jumps to the original message', async () => {
  const original = message({ content: 'the original' });
  const forwarded = message({
    message_reference: { type: 1, guild_id: GUILD_ID, channel_id: CHANNEL_ID, message_id: original.id },
    message_snapshots: [
      {
        message: {
          type: 0,
          content: 'the original',
          timestamp: original.timestamp,
          edited_timestamp: null,
          flags: 0,
          mentions: [],
          mention_roles: [],
          attachments: [],
          embeds: [],
          components: [],
        },
      },
    ],
  } as Partial<APIMessage>);
  const transcripts = createTranscripts(fakeAdapter([original, forwarded]));
  const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));

  assert.match(html, new RegExp(`<discord-forwarded-message[^>]*data-goto="${original.id}"`));
  assert.match(html, new RegExp(`<discord-message id="m-${original.id}"`));
});

test('profiles carry the still image of the avatar decoration', async () => {
  const decorated = { ...alice, avatar_decoration_data: { asset: 'a_user', sku_id: '1', expires_at: null } };
  const transcripts = createTranscripts(fakeAdapter([message({ author: decorated })]));
  const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));

  const start = html.indexOf('window.$discordMessage=') + 'window.$discordMessage='.length;
  const config = JSON.parse(html.slice(start, html.indexOf(';</script>', start)));
  assert.equal(
    config.profiles[alice.id].avatarDecoration,
    'https://cdn.discordapp.com/avatar-decoration-presets/a_user.png?size=96&passthrough=false'
  );
});

test('a command response is the bot itself, and a user command names its target', async () => {
  const verifiedBot = { ...bot, discriminator: '4166', public_flags: 1 << 16 };
  const response = (name: string, commandType: number, extra: object) =>
    message({
      author: verifiedBot,
      webhook_id: verifiedBot.id,
      application_id: verifiedBot.id,
      interaction_metadata: {
        id: '1',
        type: 2,
        user: alice,
        authorizing_integration_owners: {},
        name,
        command_type: commandType,
        ...extra,
      },
    } as Partial<APIMessage>);
  const slash = response('help', 1, {});
  const userCommand = response('Get Avatar', 2, { target_user: bob });
  const transcripts = createTranscripts(
    fakeAdapter([slash, userCommand], { [bot.id]: { nick: 'helper [/]', roles: [] } })
  );
  const transcript = await transcripts.fetch(CHANNEL_ID);
  const html = transcripts.render(transcript);

  assert.ok(transcript.users[bob.id], 'the target user is part of the transcript');
  assert.match(html, new RegExp(`<discord-message id="m-${slash.id}" profile="${bot.id}"`), 'not a webhook identity');
  assert.match(html, new RegExp(`"${bot.id}":\\{"author":"helper \\[/\\]"[^}]*"bot":true,"verified":true`));
  assert.match(html, new RegExp(`<discord-command slot="reply" profile="${alice.id}" command="help">`));
  assert.match(
    html,
    new RegExp(
      `<discord-command slot="reply" profile="${alice.id}" type="user_command" command="Get Avatar" context-user-profile="${bob.id}">`
    )
  );
});

test('a real webhook keeps its own name and avatar', async () => {
  const hook = message({ author: { ...bot, username: 'Spidey Bot' }, webhook_id: '999' } as Partial<APIMessage>);
  const transcripts = createTranscripts(fakeAdapter([hook]));
  const html = transcripts.render(await transcripts.fetch(CHANNEL_ID));

  assert.match(html, new RegExp(`<discord-message id="m-${hook.id}" author="Spidey Bot" avatar="[^"]+" bot`));
});

test('locales and options change the document', async () => {
  const transcripts = createTranscripts(fakeAdapter([message({ content: 'hola' })]));
  const transcript = await transcripts.fetch(CHANNEL_ID);

  const es = transcripts.render(transcript, { locale: 'es', theme: 'light', title: 'Ticket #42' });
  assert.match(es, /Se exportó 1 mensaje<span/);
  assert.match(es, /<title>Ticket #42<\/title>/);
  assert.match(es, /<discord-messages light-theme/);

  const custom = transcripts.render(transcript, { footer: 'Saved {number} message{s}', poweredBy: false });
  assert.match(custom, /Saved 1 message<span/);
  assert.ok(!custom.includes('Powered by'));
});

test('the favicon falls back to the Sweety logo when the guild has no icon', async () => {
  const transcripts = createTranscripts(fakeAdapter([message({ content: 'x' })]));
  const transcript = await transcripts.fetch(CHANNEL_ID);

  assert.match(transcripts.render(transcript), /<link rel="icon" href="data:image\/svg\+xml,/);
  const guild = { ...transcript, guild: { ...transcript.guild!, icon: 'abc' } };
  assert.match(
    transcripts.render(guild),
    /<link rel="icon" href="https:\/\/cdn\.discordapp\.com\/icons\/[^"]+\/abc\.png/
  );
  assert.match(transcripts.render(transcript, { favicon: 'https://x.test/i.png' }), /href="https:\/\/x\.test\/i\.png"/);
  assert.ok(!transcripts.render(transcript, { favicon: false }).includes('rel="icon"'));
});

test('the footer options turn each part on or off', async () => {
  const transcripts = createTranscripts(fakeAdapter([message({ content: 'x' })]));
  const transcript = await transcripts.fetch(CHANNEL_ID);
  const footer = (options: { footer?: FooterOptions | string | false; poweredBy?: boolean }) =>
    /<footer[^>]*>(.*?)<\/footer>/.exec(transcripts.render(transcript, options))?.[1];

  const full = footer({})!;
  assert.match(full, /Exported 1 message<span aria-hidden="true"> · <\/span><time datetime="[^"]+" data-local>/);
  assert.match(full, /Powered by <a [^>]+><svg class="sweety-mark"/);

  assert.doesNotMatch(footer({ footer: { date: false } })!, /<time| · /);
  assert.match(footer({ footer: { text: false } })!, /<p class="sweety-footer-summary"><time /);
  assert.equal(
    footer({ footer: { date: false, poweredBy: false } }),
    '<p class="sweety-footer-summary">Exported 1 message</p>'
  );
  assert.match(footer({ footer: 'Saved {count}' })!, /Saved 1<span/, 'a string is the text');
  assert.doesNotMatch(footer({ poweredBy: false })!, /Powered by/, 'the old top-level poweredBy still works');
  assert.equal(footer({ footer: false }), undefined, 'false hides the whole footer');
  assert.equal(footer({ footer: { text: false, date: false, poweredBy: false } }), undefined);

  const html = await transcripts.html(CHANNEL_ID, { footer: { date: false } });
  assert.doesNotMatch(html, /<time /, 'html() passes the footer options to render');
});

test('attachment() wraps the html in the adapter file type', async () => {
  const transcripts = createTranscripts(fakeAdapter([message({ content: 'x' })]));
  const file = await transcripts.attachment(CHANNEL_ID, { filename: 'ticket-42.html' });

  assert.equal(file.name, 'ticket-42.html');
  assert.match(file.data.toString(), /^<!DOCTYPE html>/);
});

test('library adapters only reshape the request', async () => {
  const seen: unknown[] = [];

  const djs = discordjs({
    rest: { get: async (route, options) => (seen.push([route, options?.query?.toString()]), []) },
  });
  await djs.get('/channels/1/messages', { limit: 100, before: undefined });

  const sey = seyfert({
    rest: { request: async (method, url, options) => (seen.push([method, url, options]), [] as never) },
  });
  await sey.get('/channels/1/messages', { limit: 100 });

  assert.deepEqual(seen, [
    ['/channels/1/messages', 'limit=100'],
    ['GET', '/channels/1/messages', { query: { limit: '100' } }],
  ]);
  assert.deepEqual(djs.file!(Buffer.from('a'), 'a.html'), { attachment: Buffer.from('a'), name: 'a.html' });
  assert.deepEqual(sey.file!(Buffer.from('a'), 'a.html'), { data: Buffer.from('a'), filename: 'a.html' });
});

test('the 0.x createTranscript still works on top of the new API', async () => {
  const adapter = fakeAdapter([message({ content: 'legacy' })]);
  const html = await createTranscript({ adapter, channel: { id: CHANNEL_ID }, returnType: ExportReturnType.String });

  assert.equal(typeof html, 'string');
  assert.match(html, /legacy/);
});

test('server mode pre-renders shadow roots with deduplicated styles', async (t) => {
  const transcripts = createTranscripts(fakeAdapter([message({ content: 'one' }), message({ content: 'two' })]));
  const transcript = await transcripts.fetch(CHANNEL_ID);

  let html: string;
  try {
    html = await transcripts.render(transcript, { mode: 'server' });
  } catch (error) {
    // CI installs the published core, which may predate the ./ssr entry.
    t.skip(`core ./ssr entry unavailable: ${String(error).slice(0, 120)}`);
    return;
  }

  assert.match(html, /<template shadowroot(mode)?="open"/);
  assert.ok(
    !/<template shadowroot(?:mode)?="open"[^>]*><style>[^<]/.test(html),
    'component css is not inlined per instance'
  );
  assert.match(html, /<style data-s="\d+"><\/style>/);
  assert.match(html, /id="sweety-styles"/);
  assert.ok(!html.includes('lit-part'), 'hydration markers are stripped');

  // The client bundle must be the core that rendered the markup: an older bundle cannot take over
  // server-rendered components and renders a second copy next to them.
  const installed = JSON.parse(
    readFileSync(join(dirname(require.resolve('@penwin/discord-components-core')), '..', 'package.json'), 'utf8')
  ) as { version: string };
  assert.ok(
    html.includes(`@penwin/discord-components-core@${installed.version}/dist/bundle/index.mjs`),
    `server mode should load the installed core bundle (${installed.version})`
  );
});

test('the adapter cache is read before REST, and REST fills every miss', async () => {
  const messages = [message({ author: alice, content: 'a' }), message({ author: bob, content: 'b' })];
  const adapter = fakeAdapter(messages, { [bob.id]: { nick: 'Bobby' } });
  adapter.cache = {
    channel: (id) => (id === CHANNEL_ID ? { id, type: 0, guild_id: GUILD_ID, name: 'cached-general' } : undefined),
    guild: (id) => ({ id, name: 'Cached Guild', icon: null }),
    roles: () => [moderator],
    // alice is cached; bob is not, and the cache throwing for him must not fail the transcript
    member: (_, userId) => {
      if (userId === alice.id) return { nick: 'Ali (cache)', roles: [moderator.id] } as never;
      throw new Error('cache backend down');
    },
  };

  const transcript = await createTranscripts(adapter).fetch(CHANNEL_ID);

  assert.equal(transcript.channel.name, 'cached-general');
  assert.equal(transcript.guild?.name, 'Cached Guild');
  assert.equal(transcript.members[alice.id]?.nick, 'Ali (cache)');
  assert.equal(transcript.members[bob.id]?.nick, 'Bobby', 'a cache error falls back to REST');

  assert.ok(!adapter.calls.includes(`/channels/${CHANNEL_ID}`), 'the channel came from the cache');
  assert.ok(!adapter.calls.includes(`/guilds/${GUILD_ID}`), 'the guild and roles came from the cache');
  assert.ok(!adapter.calls.includes(`/guilds/${GUILD_ID}/members/${alice.id}`), 'a cached member is not requested');
  assert.ok(adapter.calls.includes(`/guilds/${GUILD_ID}/members/${bob.id}`), 'a missed member is requested');
});

test('a cached guild without cached roles still asks REST for both', async () => {
  const adapter = fakeAdapter([message({ content: 'x' })]);
  adapter.cache = { guild: (id) => ({ id, name: 'Cached Guild', icon: null }), roles: () => [] };

  const transcript = await createTranscripts(adapter).fetch(CHANNEL_ID);

  assert.ok(adapter.calls.includes(`/guilds/${GUILD_ID}`));
  assert.equal(transcript.guild?.name, 'Test Guild');
  assert.ok(transcript.roles[moderator.id], 'roles come with the REST guild');
});

test('the discord.js adapter maps cached structures to raw shapes', async () => {
  const roles = new Map([
    [GUILD_ID, { id: GUILD_ID, name: '@everyone', color: 0, position: 0, icon: null }],
    [
      moderator.id,
      {
        id: moderator.id,
        name: 'Moderator',
        color: 0xff0000,
        colors: { primaryColor: 0xff0000, secondaryColor: null, tertiaryColor: null },
        position: 2,
        icon: null,
      },
    ],
  ]);
  const djsUser = {
    id: alice.id,
    username: 'alice',
    discriminator: '0',
    globalName: 'Alice',
    avatar: null,
    bot: false,
    flags: { bitfield: 0 },
    primaryGuild: null,
  };
  const member = { nickname: 'Ali', avatar: null, joinedAt: new Date(0), roles: { cache: roles }, user: djsUser };
  const guild = {
    id: GUILD_ID,
    name: 'Guild',
    icon: 'abc',
    roles: { cache: roles },
    channels: { cache: new Map() },
    members: { cache: new Map([[alice.id, member]]) },
  };
  const client = {
    rest: { get: async () => null },
    guilds: { cache: new Map([[GUILD_ID, guild]]) },
    channels: {
      cache: new Map([[CHANNEL_ID, { id: CHANNEL_ID, type: 0, name: 'general', guildId: GUILD_ID, parentId: null }]]),
    },
    users: { cache: new Map([[alice.id, djsUser]]) },
  };

  const cache = discordjs(client).cache!;

  assert.deepEqual(await cache.channel!(CHANNEL_ID), {
    id: CHANNEL_ID,
    type: 0,
    name: 'general',
    topic: null,
    guild_id: GUILD_ID,
    parent_id: null,
    owner_id: undefined,
  });
  assert.deepEqual(await cache.guild!(GUILD_ID), { id: GUILD_ID, name: 'Guild', icon: 'abc' });
  const cachedMember = (await cache.member!(GUILD_ID, alice.id)) as {
    nick: string;
    roles: string[];
    user: { global_name: string };
  };
  assert.equal(cachedMember.nick, 'Ali');
  assert.deepEqual(cachedMember.roles, [moderator.id], '@everyone is not a member role');
  assert.equal(cachedMember.user.global_name, 'Alice');
  assert.equal((await cache.roles!(GUILD_ID))!.find((r) => r.id === moderator.id)!.colors?.primary_color, 0xff0000);
  assert.equal(await cache.member!(GUILD_ID, bob.id), undefined, 'not cached is undefined, so REST is used');
  assert.equal(discordjs(client, { cache: false }).cache, undefined);
});

test('the seyfert adapter reads raw objects straight from client.cache', async () => {
  const client = {
    rest: { request: async () => null as never },
    cache: {
      members: { raw: async (id: string) => (id === alice.id ? { nick: 'Ali', roles: [] } : undefined) },
      users: { raw: async (id: string) => (id === alice.id ? alice : undefined) },
      channels: { raw: () => undefined, valuesRaw: () => [] },
    },
  };

  const cache = seyfert(client).cache!;

  assert.deepEqual(
    await cache.member!(GUILD_ID, alice.id),
    { nick: 'Ali', roles: [], user: alice },
    'the user is joined back'
  );
  assert.equal(await cache.member!(GUILD_ID, bob.id), undefined);
  assert.equal(await cache.guild!(GUILD_ID), undefined, 'a disabled resource is a miss');
  assert.equal(seyfert(client, { cache: false }).cache, undefined);
});

test('seyfert raw shorters fill the cache, so the next transcript only asks for messages', async () => {
  const api = fakeAdapter([message({ content: 'one' }), message({ author: bob, content: 'two' })], {
    [alice.id]: { nick: 'Ali' },
    [bob.id]: {},
  });

  // Shorters the way seyfert's behave: cached value, otherwise a request that is then cached.
  const cached = new Map<string, unknown>();
  const raw = async <T,>(key: string, route: `/${string}`): Promise<T> => {
    if (!cached.has(key)) cached.set(key, await api.get(route));
    return cached.get(key) as T;
  };
  const client = {
    rest: {
      request: <T,>(_method: string, route: `/${string}`, options?: { query?: Record<string, string> }) =>
        api.get<T>(route, options?.query),
    },
    channels: { raw: (id: string) => raw(`channel:${id}`, `/channels/${id}`) },
    guilds: { raw: (id: string) => raw(`guild:${id}`, `/guilds/${id}`) },
    roles: { listRaw: async (id: string) => (await raw<{ roles: unknown[] }>(`guild:${id}`, `/guilds/${id}`)).roles },
    members: { raw: (guildId: string, id: string) => raw(`member:${id}`, `/guilds/${guildId}/members/${id}`) },
    users: { raw: (id: string) => raw(`user:${id}`, `/users/${id}`) },
  };
  const transcripts = createTranscripts(seyfert(client));

  const first = await transcripts.fetch(CHANNEL_ID);
  assert.ok(api.calls.length > 1, 'the first transcript fetches the channel, guild and members');
  assert.equal(first.members[alice.id]?.nick, 'Ali');

  api.calls.length = 0;
  const second = await transcripts.fetch(CHANNEL_ID);
  assert.deepEqual(api.calls, [`/channels/${CHANNEL_ID}/messages`], 'everything else comes from the cache');
  assert.deepEqual(second.members, first.members);
});

test('an API error from a library lookup is final, not retried over REST', async () => {
  const api = fakeAdapter([message({ author: bob, content: 'left the server' })]);
  let asked = 0;
  const client = {
    rest: {
      request: <T,>(_method: string, route: `/${string}`, options?: { query?: Record<string, string> }) =>
        api.get<T>(route, options?.query),
    },
    members: {
      // seyfert's errors carry the response status in metadata.
      raw: async () => {
        asked++;
        throw Object.assign(new Error('Unknown Member'), { metadata: { status: 404 } });
      },
    },
  };
  const transcripts = createTranscripts(seyfert(client));

  const transcript = await transcripts.fetch(CHANNEL_ID);
  assert.equal(transcript.members[bob.id], undefined);
  assert.ok(!api.calls.some((route) => route.includes('/members/')), 'seyfert already got the 404');

  await transcripts.fetch(CHANNEL_ID);
  assert.equal(asked, 1, 'the 404 is remembered, so the next transcript does not ask again');
});

test('the discord.js adapter uses fetch(), which caches, for what is not cached yet', async () => {
  const fetched: string[] = [];
  const djsUser = {
    id: alice.id,
    username: 'alice',
    discriminator: '0',
    globalName: 'Alice',
    avatar: null,
    bot: false,
  };
  const roles = new Map([[moderator.id, { id: moderator.id, name: 'Moderator', color: 0, position: 1, icon: null }]]);
  const members = {
    cache: new Map<string, unknown>(),
    fetch: async (id: string) => {
      fetched.push(`member:${id}`);
      const member = { nickname: 'Ali', avatar: null, joinedAt: null, roles: { cache: roles }, user: djsUser };
      members.cache.set(id, member);
      return member;
    },
  };
  const guild = {
    id: GUILD_ID,
    name: 'Guild',
    icon: null,
    roles: {
      cache: new Map<string, unknown>(),
      fetch: async () => {
        fetched.push('roles');
        for (const [id, role] of roles) guild.roles.cache.set(id, role);
        return guild.roles.cache;
      },
    },
    channels: { cache: new Map() },
    members,
  };
  const guilds = {
    cache: new Map<string, unknown>(),
    fetch: async (id: string) => {
      fetched.push(`guild:${id}`);
      guilds.cache.set(id, guild);
      return guild;
    },
  };
  const client = {
    rest: { get: async () => Promise.reject(new Error('REST is not used here')) },
    guilds,
    channels: { cache: new Map() },
    users: { cache: new Map() },
  };

  const cache = discordjs(client).cache!;
  for (let i = 0; i < 2; i++) {
    assert.equal(((await cache.member!(GUILD_ID, alice.id)) as { nick: string }).nick, 'Ali');
    assert.equal((await cache.roles!(GUILD_ID))![0]!.name, 'Moderator');
  }

  assert.deepEqual(fetched, [`guild:${GUILD_ID}`, `member:${alice.id}`, 'roles'], 'each fetched once, then cached');
});
