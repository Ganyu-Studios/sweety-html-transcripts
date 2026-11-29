/**
 * The settings the CLI hands each generator, and the part both bot generators share: fetch the
 * channel, render it and either send it back to the channel or write it to disk, timing each phase.
 */
import { writeFile } from 'node:fs/promises';
import type { RenderOptions, TranscriptAdapter } from '../../src';
import { createTranscripts } from '../../src';

/**
 * What the bot generators run with, from the CLI flags and `.env`.
 */
export interface GeneratorSettings {
  /** The channel to export. */
  channelId: string;
  /** Newest messages to fetch, -1 for the whole channel. */
  limit: number;
  /** Send the HTML back to the channel rather than writing {@link GeneratorSettings.output}. */
  send: boolean;
  /** Where to write the HTML when not sending. */
  output: string;
  /** Print the library's debug log. */
  debug: boolean;
  /** The render options, including the mode. */
  render: RenderOptions;
}

/**
 * What the sample generator runs with.
 */
export interface SampleSettings {
  /** The folder the HTML files and transcript.json go to. */
  outDir: string;
  /** How many copies of the sample messages to render. */
  repeat: number;
  /** The modes to render, one file each. */
  modes: NonNullable<RenderOptions['mode']>[];
  /** The other render options. */
  render: Omit<RenderOptions, 'mode'>;
}

/** Wrap an adapter to count the API requests a transcript takes. */
function counting<A extends TranscriptAdapter<unknown>>(adapter: A): A & { calls: number } {
  const counted = Object.assign(Object.create(adapter) as A, { calls: 0 });
  counted.get = (route, query) => {
    counted.calls++;
    return adapter.get(route, query);
  };
  return counted;
}

/**
 * Run one transcript through the new API: fetch, render, then send or save.
 * @param settings - What to fetch and how to render it
 * @param adapter - The library adapter
 * @param sendFile - Sends the file the adapter made to the channel
 * @param log - Where to print progress
 */
export async function generate<A extends TranscriptAdapter<unknown>>(
  settings: GeneratorSettings,
  adapter: A,
  sendFile: (channelId: string, file: ReturnType<NonNullable<A['file']>>) => Promise<unknown>,
  log: (message: string) => void = console.info
): Promise<void> {
  const counted = counting(adapter);
  const transcripts = createTranscripts(counted);

  log(`Fetching up to ${settings.limit} messages from ${settings.channelId}…`);
  let started = performance.now();
  const transcript = await transcripts.fetch(settings.channelId, { limit: settings.limit });
  log(
    `Fetched ${transcript.messages.length} messages with ${counted.calls} API calls in ${(performance.now() - started).toFixed(0)}ms`
  );

  started = performance.now();
  const html = await transcripts.render(transcript, settings.render);
  log(
    `Rendered (${settings.render.mode ?? 'client'} mode) ${(html.length / 1024).toFixed(0)}KB in ${(performance.now() - started).toFixed(0)}ms`
  );

  if (settings.send) {
    const file = adapter.file!(Buffer.from(html), `transcript-${settings.channelId}.html`);
    await sendFile(settings.channelId, file as ReturnType<NonNullable<A['file']>>);
    log(`Sent to channel ${settings.channelId}`);
  } else {
    await writeFile(settings.output, html);
    log(`Saved to ${settings.output}`);
  }
}
