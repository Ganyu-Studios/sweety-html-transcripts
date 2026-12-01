import type { APIMessage, APIMessageSnapshotFields } from 'discord-api-types/v10';
import { ChannelType, InteractionType, MessageFlags, MessageReferenceType, MessageType } from 'discord-api-types/v10';
import { cdn } from '../../utils/cdn';
import { hasFlag } from '../../utils/utils';
import type { RenderContext } from '../context';
import type { Child } from '../jsx';
import { h } from '../jsx';
import { plural } from '../locales';
import { Attachments } from './attachments';
import { Components } from './components';
import { Content, ContentKind } from './content';
import { Embed } from './embed';
import { Reactions } from './reactions';
import { isSystemMessage, SystemMessage } from './system';

/**
 * The props of {@link Message}, {@link Reply}, {@link Command} and {@link Thread}.
 */
interface MessageProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The message.
   *
   * @type {APIMessage}
   */
  message: APIMessage;
}

/**
 * One message: a system line, or a `<discord-message>` with its reply, command, content,
 * forwards, reactions and thread.
 *
 * @param {MessageProps} props - The message.
 * @returns {Child} The message.
 */
export function Message({ ctx, message }: MessageProps): Child {
  if (isSystemMessage(message)) return <SystemMessage ctx={ctx} message={message} />;

  // A thread's first message points at the message the thread was started from: show that one.
  if (message.type === MessageType.ThreadStarterMessage) {
    return message.referenced_message ? <Message ctx={ctx} message={message.referenced_message} /> : null;
  }

  const author = message.author;
  const channel = ctx.transcript.channel;
  const isThread = channel.type === ChannelType.PublicThread || channel.type === ChannelType.PrivateThread;
  const edited = message.edited_timestamp !== null;
  // Server rendering cannot see what is inside a message, so it is told when there is no text
  // (nor forwards, which sit with it) to put "(edited)" under the attachments, embeds and components.
  const noText = edited && !message.content && (message.message_snapshots ?? []).length === 0;

  return (
    <discord-message
      id={`m-${message.id}`}
      {...identity(ctx, message)}
      timestamp={message.timestamp}
      raw-timestamp={message.timestamp}
      edited={edited}
      no-text={noText}
      highlight={message.mention_everyone}
      ephemeral={hasFlag(message.flags, MessageFlags.Ephemeral)}
      server={hasFlag(message.flags, MessageFlags.IsCrosspost)}
      op={isThread && channel.owner_id === author.id}
    >
      <Reply ctx={ctx} message={message} />
      <Command ctx={ctx} message={message} />
      <Body ctx={ctx} message={message} />
      {(message.message_snapshots ?? []).map((snapshot, index) => (
        <Forwarded ctx={ctx} message={message} snapshot={snapshot.message} index={index} />
      ))}
      <Reactions reactions={message.reactions} />
      <Thread ctx={ctx} message={message} />
    </discord-message>
  );
}

/**
 * A webhook message's author, written on the message itself.
 */
interface WebhookIdentity {
  /**
   * The name the webhook posted with.
   *
   * @type {string}
   */
  author: string;

  /**
   * The avatar the webhook posted with.
   *
   * @type {string}
   */
  avatar: string;

  /**
   * Always `true`: webhooks show the bot tag.
   *
   * @type {boolean}
   */
  bot: boolean;
}

/**
 * A user's author, as a reference to the shared profile.
 */
interface ProfileIdentity {
  /**
   * The profile key.
   *
   * @type {string}
   */
  profile: string;
}

/**
 * Who sent a message, as `<discord-message>` attributes.
 *
 * @param {RenderContext} ctx - The render context, where the author is registered as a profile.
 * @param {APIMessage} message - The message.
 * @returns {WebhookIdentity | ProfileIdentity} A webhook's own name and avatar, or the author's profile.
 */
function identity(ctx: RenderContext, message: APIMessage): WebhookIdentity | ProfileIdentity {
  const author = message.author;
  // Webhook messages carry their own name and avatar per message, so they are not shared profiles.
  // Interaction responses also come through a webhook, but one whose ID is the application's: they
  // are the bot's own messages, with its nickname, roles and verified badge.
  const isWebhook = Boolean(message.webhook_id) && message.webhook_id !== message.application_id;
  return isWebhook
    ? { author: author.username, avatar: ctx.avatar(author), bot: true }
    : { profile: ctx.profile(author.id) };
}

/**
 * The props of {@link Body}.
 */
interface BodyProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The message or forwarded snapshot.
   *
   * @type {APIMessage | APIMessageSnapshotFields}
   */
  message: APIMessage | APIMessageSnapshotFields;
}

/**
 * Content, attachments, embeds and components: the parts a forward copies.
 *
 * @param {BodyProps} props - The message.
 * @returns {Child} The parts, in order.
 */
function Body({ ctx, message }: BodyProps): Child {
  return [
    message.content ? <Content ctx={ctx} content={message.content} kind={ContentKind.Normal} /> : null,
    <Attachments ctx={ctx} message={message} />,
    message.embeds.map((embed) => <Embed ctx={ctx} embed={embed} />),
    <Components ctx={ctx} components={message.components ?? []} />,
  ];
}

/**
 * The preview of the message a reply answers.
 *
 * @param {MessageProps} props - The message.
 * @returns {Child} The preview, or nothing when the message is not a reply.
 */
function Reply({ ctx, message }: MessageProps): Child {
  if (message.type !== MessageType.Reply) return null;

  const referenced = message.referenced_message;
  if (!referenced) {
    return (
      <discord-reply slot="reply" deleted>
        <em>{ctx.locale.reply.notLoaded}</em>
      </discord-reply>
    );
  }

  const isCommand = Boolean(referenced.interaction_metadata);
  const channel = ctx.transcript.channel;

  return (
    <discord-reply
      slot="reply"
      profile={referenced.webhook_id ? undefined : ctx.profile(referenced.author.id)}
      author={referenced.webhook_id ? referenced.author.username : undefined}
      avatar={referenced.webhook_id ? ctx.avatar(referenced.author, 32) : undefined}
      edited={!isCommand && referenced.edited_timestamp !== null}
      attachment={referenced.attachments.length > 0}
      command={isCommand}
      mentions={message.mentions.some((user) => user.id === referenced.author.id)}
      op={channel.owner_id === referenced.author.id}
    >
      <span data-goto={referenced.id}>
        {referenced.content ? (
          <Content ctx={ctx} content={referenced.content} kind={ContentKind.Reply} />
        ) : (
          <em>{isCommand ? ctx.locale.reply.command : ctx.locale.reply.attachment}</em>
        )}
      </span>
    </discord-reply>
  );
}

/**
 * The "used command" line above a command response.
 *
 * @param {MessageProps} props - The message.
 * @returns {Child} The line, or nothing when the message is not a command response.
 */
function Command({ ctx, message }: MessageProps): Child {
  const metadata = message.interaction_metadata;
  if (metadata?.type !== InteractionType.ApplicationCommand) return null;

  const name = (metadata as { name?: string }).name ?? message.interaction?.name;
  // Discord writes a user command as "used Get Avatar > target"; a slash command's name, without
  // the slash, goes in a pill.
  const target = 'target_user' in metadata ? metadata.target_user : undefined;

  return target ? (
    <discord-command
      slot="reply"
      profile={ctx.profile(metadata.user.id)}
      type="user_command"
      command={name}
      context-user-profile={ctx.profile(target.id)}
    />
  ) : (
    <discord-command slot="reply" profile={ctx.profile(metadata.user.id)} command={name} />
  );
}

/**
 * The props of {@link Forwarded}.
 */
interface ForwardedProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The message that forwards it.
   *
   * @type {APIMessage}
   */
  message: APIMessage;

  /**
   * The forwarded copy.
   *
   * @type {APIMessageSnapshotFields}
   */
  snapshot: APIMessageSnapshotFields;

  /**
   * Which snapshot of the message it is.
   *
   * @type {number}
   */
  index: number;
}

/**
 * A forwarded message.
 *
 * @param {ForwardedProps} props - The forward.
 * @returns {Child} The forwarded message.
 */
function Forwarded({ ctx, message, snapshot, index }: ForwardedProps): Child {
  const reference = message.message_reference;
  const guildId = reference?.type === MessageReferenceType.Forward ? reference.guild_id : undefined;
  const guild = guildId ? (guildId === ctx.guildId ? ctx.transcript.guild : ctx.transcript.guilds[guildId]) : null;
  const channel = reference ? ctx.transcript.channels[reference.channel_id] : undefined;
  // The IDs are enough to link the original even when the bot cannot see its server or channel.
  const href =
    reference?.message_id && reference.channel_id
      ? `https://discord.com/channels/${reference.guild_id ?? '@me'}/${reference.channel_id}/${reference.message_id}`
      : undefined;
  // A forward from this channel jumps to the original when the transcript has it; the link is
  // the fallback.
  const sameChannel = reference?.channel_id === ctx.transcript.channel.id;

  return (
    <discord-forwarded-message
      guild-icon={guild?.icon ? cdn.guildIcon(guild.id, guild.icon, { size: 32, extension: 'png' }) : undefined}
      channel-name={channel?.name ?? (href ? ctx.locale.originalMessage : undefined)}
      href={href}
      timestamp={snapshot.timestamp}
      is-same-guild={guildId === ctx.guildId}
      data-goto={sameChannel ? reference?.message_id : undefined}
    >
      {/* The header is hidden, but the media viewer reads the author and time from this message. */}
      <discord-message
        id={`m-${message.id}-f${index}`}
        {...identity(ctx, message)}
        timestamp={snapshot.timestamp}
        raw-timestamp={snapshot.timestamp}
        message-body-only
      >
        <Body ctx={ctx} message={snapshot} />
      </discord-message>
    </discord-forwarded-message>
  );
}

/**
 * The preview of a thread started from a message.
 *
 * @param {MessageProps} props - The message.
 * @returns {Child} The preview, or nothing when no thread was started from it.
 */
function Thread({ ctx, message }: MessageProps): Child {
  const thread = message.thread;
  if (!thread || (thread.type !== ChannelType.PublicThread && thread.type !== ChannelType.PrivateThread)) return null;

  const last = ctx.transcript.threads[thread.id];
  const count = 'message_count' in thread ? thread.message_count : undefined;

  return (
    <discord-thread
      slot="thread"
      name={thread.name ?? undefined}
      cta={count ? plural(ctx.locale.thread.messages, count) : ctx.locale.thread.view}
    >
      {last ? (
        <discord-thread-message profile={ctx.profile(last.author.id)}>
          <Content ctx={ctx} content={last.content} kind={ContentKind.Reply} />
        </discord-thread-message>
      ) : (
        ctx.locale.thread.notSaved
      )}
    </discord-thread>
  );
}
