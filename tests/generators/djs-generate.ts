/**
 * Export a real channel through the discord.js adapter. Run it through the CLI:
 *
 *   pnpm generate --kind djs [flags]
 */
import type { SendableChannels } from 'discord.js';
import { Client, GatewayIntentBits } from 'discord.js';
import { discordjs } from '../../src';
import { generate, type GeneratorSettings } from './shared';

/**
 * Log in, export the channel, then log out.
 *
 * @param settings - What to fetch and how to render it
 * @returns Resolves once the transcript was sent or saved
 */
export function run(settings: GeneratorSettings): Promise<void> {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  });

  if (settings.debug) client.on('debug', (message) => console.info(message));

  return new Promise((resolve, reject) => {
    client.once('clientReady', async () => {
      console.info(`Logged in as ${client.user?.username}`);

      try {
        await generate(settings, discordjs(client), async (channelId, file) => {
          const channel = (await client.channels.fetch(channelId)) as SendableChannels;
          return channel.send({ content: 'Here is the transcript', files: [file] });
        });
        resolve();
      } catch (error) {
        reject(error);
      } finally {
        await client.destroy();
      }
    });

    client.login(process.env.TOKEN).catch(reject);
  });
}
