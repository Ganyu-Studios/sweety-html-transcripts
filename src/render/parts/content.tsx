import { ChannelType } from 'discord-api-types/v10';
import type { RuleTypesExtended } from 'discord-markdown-parser';
import type { ASTNode, SingleASTNode } from 'simple-markdown';
import type { Child } from '../jsx';
import { Fragment, h } from '../jsx';
import { parseWithLists } from '../../utils/markdown';
import { parseDiscordEmoji, toHex } from '../../utils/utils';
import type { RenderContext } from '../context';

/**
 * Where markdown is rendered, which changes what it allows.
 */
export enum ContentKind {
  /**
   * Message content.
   */
  Normal,

  /**
   * Embed descriptions and text displays, where emojis use the embed size.
   */
  Embed,

  /**
   * One-line previews (replies, thread previews): no blocks, no line breaks.
   */
  Reply,
}

/**
 * What every node of one piece of content shares.
 */
interface ContentState {
  /**
   * Where the content is rendered.
   *
   * @type {ContentKind}
   */
  kind: ContentKind;

  /**
   * Whether emojis render big, because the content is only emojis.
   *
   * @type {boolean}
   */
  jumbo: boolean;
}

/**
 * The props of {@link Content}.
 */
interface ContentProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The raw text.
   *
   * @type {string}
   */
  content: string;

  /**
   * Where it is rendered.
   *
   * @type {ContentKind}
   */
  kind: ContentKind;
}

/**
 * Render Discord markdown.
 *
 * @param {ContentProps} props - The content.
 * @returns {Child} The rendered markdown.
 */
export function Content({ ctx, content, kind }: ContentProps): Child {
  if (kind === ContentKind.Reply && content.length > 180) content = `${content.slice(0, 180)}...`;

  const nodes = parseWithLists(content);

  // Only emojis (and whitespace), up to 25 of them, renders them big.
  const emojis = nodes.filter((node) => node.type === 'emoji' || node.type === 'twemoji').length;
  const onlyEmojis = nodes.every(
    (node) =>
      node.type === 'emoji' ||
      node.type === 'twemoji' ||
      (node.type === 'text' && String(node.content).trim().length === 0)
  );

  if (kind !== ContentKind.Reply) placeHeadings(nodes);

  return renderNodes(ctx, nodes, { kind, jumbo: kind !== ContentKind.Reply && onlyEmojis && emojis <= 25 });
}

/**
 * Notes on each heading where it is in the content. Its margins depend on that, and CSS cannot tell
 * when what is next to it is plain text.
 *
 * @param {SingleASTNode[]} nodes - The nodes of the content.
 * @returns {void} Nothing, the headings are changed in place.
 */
function placeHeadings(nodes: SingleASTNode[]): void {
  const shown = nodes.filter((node) => node.type !== 'text' || String(node.content).trim().length > 0);

  for (const [index, node] of shown.entries()) {
    if (node.type !== 'heading') continue;
    const last = index === shown.length - 1;
    node.position = index === 0 ? (last ? 'only' : 'first') : last ? 'last' : 'middle';
  }
}

/**
 * Renders a node or a list of nodes.
 *
 * @param {RenderContext} ctx - The render context.
 * @param {ASTNode} nodes - The nodes.
 * @param {ContentState} state - What the content shares.
 * @returns {Child} The markup.
 */
function renderNodes(ctx: RenderContext, nodes: ASTNode, state: ContentState): Child {
  return Array.isArray(nodes) ? nodes.map((node) => renderNode(ctx, node, state)) : renderNode(ctx, nodes, state);
}

/**
 * Renders one markdown node.
 *
 * @param {RenderContext} ctx - The render context.
 * @param {SingleASTNode} node - The node.
 * @param {ContentState} state - What the content shares.
 * @returns {Child} The markup.
 */
export function renderNode(ctx: RenderContext, node: SingleASTNode, state: ContentState): Child {
  if (!node) return null;

  const inner = (): Child => renderNodes(ctx, node.content as ASTNode, state);
  const reply = state.kind === ContentKind.Reply;

  switch (node.type as RuleTypesExtended) {
    case 'text':
      return node.content as string;

    case 'link':
      return <discord-link href={node.target}>{inner()}</discord-link>;

    case 'url':
    case 'autolink':
      return (
        <discord-link href={node.target} target="_blank" rel="noreferrer">
          {inner()}
        </discord-link>
      );

    case 'blockQuote':
      return reply ? inner() : <discord-quote>{inner()}</discord-quote>;

    case 'br':
    case 'newline':
      return reply ? ' ' : <br />;

    case 'channel': {
      const channel = ctx.transcript.channels[node.id as string];
      const name =
        channel?.type === ChannelType.DM || channel?.type === ChannelType.GroupDM
          ? ctx.locale.directMessages
          : (channel?.name ?? `<#${node.id}>`);

      return <discord-mention type={channel ? mentionChannelType(channel.type) : 'channel'}>{name}</discord-mention>;
    }

    case 'role': {
      const role = ctx.transcript.roles[node.id as string];
      return (
        <discord-mention type="role" color={reply ? undefined : toHex(role?.colors?.primary_color ?? role?.color)}>
          {role ? role.name : `<@&${node.id}>`}
        </discord-mention>
      );
    }

    case 'user': {
      const user = ctx.user(node.id as string);
      return <discord-mention type="user">{user ? ctx.displayName(user) : `<@${node.id}>`}</discord-mention>;
    }

    case 'here':
    case 'everyone':
      return (
        <discord-mention type="role" highlight>
          {`@${node.type}`}
        </discord-mention>
      );

    case 'heading':
      // The heading's line break is consumed by the heading rule, so a reply needs the space back.
      if (reply) return [inner(), ' '];

      return (
        <discord-header level={node.level} position={node.position}>
          {inner()}
        </discord-header>
      );

    case 'codeBlock':
      return reply ? (
        <discord-code multiline>{node.content as string}</discord-code>
      ) : (
        <discord-code-block language={node.lang} code={node.content as string} />
      );

    case 'inlineCode':
      return <discord-code>{node.content as string}</discord-code>;

    case 'em':
      return <discord-italic>{inner()}</discord-italic>;

    case 'strong':
      return <discord-bold>{inner()}</discord-bold>;

    case 'underline':
      return <discord-underlined>{inner()}</discord-underlined>;

    case 'strikethrough':
      return <s>{inner()}</s>;

    case 'emoticon':
      return typeof node.content === 'string' ? node.content : inner();

    case 'spoiler':
      return <discord-spoiler>{inner()}</discord-spoiler>;

    case 'emoji':
    case 'twemoji':
      return (
        <discord-custom-emoji
          name={node.name}
          url={parseDiscordEmoji(node as { id?: string; name?: string; animated?: boolean })}
          embed-emoji={state.kind === ContentKind.Embed}
          jumbo={state.jumbo}
        />
      );

    case 'subtext':
      return reply ? inner() : <discord-subscript>{inner()}</discord-subscript>;

    case 'timestamp':
      return <discord-time timestamp={parseInt(node.timestamp as string, 10)} format={node.format} />;

    case 'list': {
      const items = node.items as ASTNode[];

      // A reply preview is a single line, so items are joined with spaces.
      // The leading space separates a nested list from the item text it hangs off.
      if (reply) return [' ', items.map((item) => [renderNodes(ctx, item, state), ' '])];

      const children = items.map((item) => <discord-list-item>{renderNodes(ctx, item, state)}</discord-list-item>);

      return node.ordered ? (
        <discord-ordered-list start={node.start ?? 1}>{children}</discord-ordered-list>
      ) : (
        <discord-unordered-list nested={Boolean(node.nested)}>{children}</discord-unordered-list>
      );
    }

    default:
      return typeof node.content === 'string' ? node.content : <>{inner()}</>;
  }
}

/**
 * The icon a channel mention shows.
 *
 * @param {ChannelType} type - The channel type.
 * @returns {'channel' | 'voice' | 'thread' | 'forum'} The mention type the component expects.
 */
export function mentionChannelType(type: ChannelType): 'channel' | 'voice' | 'thread' | 'forum' {
  switch (type) {
    case ChannelType.GuildVoice:
    case ChannelType.GuildStageVoice:
      return 'voice';
    case ChannelType.PublicThread:
    case ChannelType.PrivateThread:
    case ChannelType.AnnouncementThread:
      return 'thread';
    case ChannelType.GuildForum:
    case ChannelType.GuildMedia:
      return 'forum';
    default:
      return 'channel';
  }
}
