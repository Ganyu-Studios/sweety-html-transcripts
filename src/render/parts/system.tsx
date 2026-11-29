import type { APIMessage, APIUser } from 'discord-api-types/v10';
import { MessageType } from 'discord-api-types/v10';
import type { RenderContext } from '../context';
import type { Child } from '../jsx';
import { h } from '../jsx';
import { fill } from '../locales';
import { Reactions } from './reactions';

/**
 * The message types drawn as a system line.
 */
const SYSTEM_TYPES = new Set<MessageType>([
  MessageType.RecipientAdd,
  MessageType.UserJoin,
  MessageType.ChannelNameChange,
  MessageType.ChannelPinnedMessage,
  MessageType.GuildBoost,
  MessageType.GuildBoostTier1,
  MessageType.GuildBoostTier2,
  MessageType.GuildBoostTier3,
  MessageType.ThreadCreated,
]);

/**
 * Joins, pins, boosts, thread and rename notices: one line instead of a full message.
 *
 * @param {APIMessage} message - The message.
 * @returns {boolean} Whether it is drawn as a system line.
 */
export const isSystemMessage = (message: APIMessage): boolean => SYSTEM_TYPES.has(message.type);

/**
 * The props of {@link SystemMessage}.
 */
interface SystemMessageProps {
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
 * A system line, with its icon and reactions.
 *
 * @param {SystemMessageProps} props - The message.
 * @returns {Child} The line.
 */
export function SystemMessage({ ctx, message }: SystemMessageProps): Child {
  const user = <Highlight ctx={ctx} user={message.author} />;
  const { system } = ctx.locale;

  const wrap = (type: string, body: Child): Child => (
    <discord-system-message id={`m-${message.id}`} type={type} timestamp={message.timestamp}>
      {body}
      <Reactions reactions={message.reactions} />
    </discord-system-message>
  );

  switch (message.type) {
    case MessageType.RecipientAdd:
    case MessageType.UserJoin: {
      // Picked from the id so the same message always reads the same.
      const template = system.join[Number(BigInt(message.id) % BigInt(system.join.length))]!;
      return wrap('join', fill(template, { user }));
    }

    case MessageType.ChannelPinnedMessage:
      return wrap(
        'pin',
        fill(system.pinned, {
          user,
          message: <i data-goto={message.message_reference?.message_id}>{system.pinnedMessage}</i>,
        })
      );

    case MessageType.GuildBoost:
    case MessageType.GuildBoostTier1:
    case MessageType.GuildBoostTier2:
    case MessageType.GuildBoostTier3:
      return wrap('boost', fill(system.boost, { user }));

    case MessageType.ThreadCreated:
      return wrap(
        'thread',
        fill(system.threadStarted, {
          user,
          name: <i data-goto={message.message_reference?.message_id}>{message.content}</i>,
        })
      );

    case MessageType.ChannelNameChange:
      return wrap('edit', fill(system.channelName, { user, name: <b>{message.content}</b> }));

    default:
      return null;
  }
}

/**
 * The props of {@link Highlight}.
 */
interface HighlightProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The user.
   *
   * @type {APIUser}
   */
  user: APIUser;
}

/**
 * A user's name in a system line, in their role color.
 *
 * @param {HighlightProps} props - The user.
 * @returns {Child} The name.
 */
function Highlight({ ctx, user }: HighlightProps): Child {
  return <i style={{ color: ctx.roleColor(user.id) ?? 'inherit', fontWeight: 500 }}>{ctx.displayName(user)}</i>;
}
