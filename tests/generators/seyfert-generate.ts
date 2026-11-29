/**
 * Export a real channel through the seyfert adapter. Run it through the CLI:
 *
 *   pnpm generate --kind seyfert [flags]
 */
import { Client, type ParseClient } from 'seyfert';
import { GatewayIntentBits } from 'seyfert/lib/types';
import { seyfert } from '../../src';
import { generate, type GeneratorSettings } from './shared';

/**
 * Log in, export the channel, then disconnect.
 *
 * @param settings - What to fetch and how to render it
 * @returns Resolves once the transcript was sent or saved
 */
export function run(settings: GeneratorSettings): Promise<void> {
  const client = new Client({
    getRC() {
      return {
        token: process.env.TOKEN!,
        debug: settings.debug,
        locations: { base: '.' },
        intents: GatewayIntentBits.Guilds | GatewayIntentBits.GuildMessages | GatewayIntentBits.MessageContent,
      };
    },
  });

  return new Promise((resolve, reject) => {
    client.events.values.READY = {
      __filePath: null,
      data: { name: 'ready', once: true },
      async run(user, client) {
        client.logger.info(`Logged in as ${user.username}`);

        try {
          await generate(
            settings,
            seyfert(client),
            (channelId, file) => client.messages.write(channelId, { content: 'Here is the transcript', files: [file] }),
            (message) => client.logger.info(message)
          );
          resolve();
        } catch (error) {
          reject(error);
        } finally {
          await client.gateway.disconnectAll();
        }
      },
    };

    client.start().catch(reject);
  });
}

declare module 'seyfert' {
  interface SeyfertRegistry {
    client: ParseClient<Client<true>>;
  }
}
