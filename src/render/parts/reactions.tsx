import type { APIReaction } from 'discord-api-types/v10';
import { parseDiscordEmoji } from '../../utils/utils';
import type { Child } from '../jsx';
import { h } from '../jsx';

/**
 * The props of {@link Reactions}.
 */
interface ReactionsProps {
  /**
   * The message's reactions.
   *
   * @type {APIReaction[] | undefined}
   */
  reactions: APIReaction[] | undefined;
}

/**
 * A message's reactions.
 *
 * @param {ReactionsProps} props - The reactions.
 * @returns {Child} The reactions, or nothing without any.
 */
export function Reactions({ reactions }: ReactionsProps): Child {
  if (!reactions || reactions.length === 0) return null;

  return (
    <discord-reactions slot="reactions">
      {reactions.map((reaction) => (
        <discord-reaction
          name={reaction.emoji.name ?? undefined}
          emoji={parseDiscordEmoji(reaction.emoji)}
          count={reaction.count}
        />
      ))}
    </discord-reactions>
  );
}
