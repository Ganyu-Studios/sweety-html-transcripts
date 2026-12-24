import type { APIMessageComponent, APIMessageTopLevelComponent } from 'discord-api-types/v10';
import { ButtonStyle, ComponentType } from 'discord-api-types/v10';
import type { Child } from '../jsx';
import { h } from '../jsx';
import { formatBytes } from '../../utils/files';
import { parseDiscordEmoji, toHex } from '../../utils/utils';
import { MediaGallery } from './attachments';
import { Content, ContentKind } from './content';
import type { RenderContext } from '../context';

/**
 * The component library's name for each button style.
 */
const BUTTON_STYLES: Record<ButtonStyle, string> = {
  [ButtonStyle.Primary]: 'primary',
  [ButtonStyle.Secondary]: 'secondary',
  [ButtonStyle.Success]: 'success',
  [ButtonStyle.Danger]: 'destructive',
  [ButtonStyle.Link]: 'secondary',
  [ButtonStyle.Premium]: 'premium',
};

/**
 * The props of {@link Components}.
 */
interface ComponentsProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The message's components.
   *
   * @type {(APIMessageTopLevelComponent | APIMessageComponent)[]}
   */
  components: (APIMessageTopLevelComponent | APIMessageComponent)[];

  /**
   * The slot of the message they go in, `components` by default.
   *
   * @type {string | undefined}
   */
  slot?: string;
}

/**
 * A message's components: action rows, and the Components V2 layout. Also those of a link preview.
 *
 * @param {ComponentsProps} props - The components.
 * @returns {Child} The components, or nothing without any.
 */
export function Components({ ctx, components, slot = 'components' }: ComponentsProps): Child {
  if (components.length === 0) return null;

  return (
    <discord-attachments slot={slot}>
      <discord-components-column>
        {components.map((component) => (
          <Component ctx={ctx} component={component} />
        ))}
      </discord-components-column>
    </discord-attachments>
  );
}

/**
 * The props of {@link Component}.
 */
interface ComponentProps {
  /**
   * The render context.
   *
   * @type {RenderContext}
   */
  ctx: RenderContext;

  /**
   * The component.
   *
   * @type {APIMessageTopLevelComponent | APIMessageComponent}
   */
  component: APIMessageTopLevelComponent | APIMessageComponent;

  /**
   * The slot of its parent it goes in.
   *
   * @type {string | undefined}
   */
  slot?: string;
}

/**
 * One component, and its children.
 *
 * @param {ComponentProps} props - The component.
 * @returns {Child} The component's markup, or nothing for a type it does not draw.
 */
function Component({ ctx, component, slot }: ComponentProps): Child {
  const children = (items: (APIMessageTopLevelComponent | APIMessageComponent)[]): Child =>
    items.map((item) => <Component ctx={ctx} component={item} />);

  switch (component.type) {
    case ComponentType.ActionRow:
      return <discord-action-row>{children(component.components)}</discord-action-row>;

    case ComponentType.Button:
      return (
        <discord-button
          slot={slot}
          type={'style' in component ? BUTTON_STYLES[component.style] : 'secondary'}
          url={'url' in component ? component.url : undefined}
          emoji={'emoji' in component && component.emoji ? parseDiscordEmoji(component.emoji) : undefined}
          emoji-name={'emoji' in component ? component.emoji?.name : undefined}
          disabled={component.disabled}
        >
          {'label' in component ? component.label : undefined}
        </discord-button>
      );

    case ComponentType.OverflowMenu:
      // Only its button: a transcript has no use for the actions in the menu.
      return <discord-overflow-menu slot={slot} />;

    case ComponentType.Container:
      return (
        <discord-container spoiler={component.spoiler} accent-color={toHex(component.accent_color)}>
          <discord-components-column>{children(component.components)}</discord-components-column>
        </discord-container>
      );

    case ComponentType.Collapsible:
      return (
        <discord-collapsible>
          {component.items.map((item) => (
            <discord-collapsible-item label={item.label} description={item.description} expanded={item.expanded}>
              {children(item.components)}
            </discord-collapsible-item>
          ))}
        </discord-collapsible>
      );

    case ComponentType.Section: {
      // The component works out both attributes in the browser; written here, they also hold without JavaScript.
      const centered = component.accessory.type !== ComponentType.Thumbnail && component.components.length === 1;

      return (
        <discord-section text-layout={centered ? 'center' : 'wrap'}>
          <discord-section-components>{children(component.components)}</discord-section-components>
          <Component ctx={ctx} component={component.accessory} slot="accessory" />
        </discord-section>
      );
    }

    case ComponentType.TextDisplay:
      return (
        <discord-text-display>
          <Content ctx={ctx} content={component.content} kind={ContentKind.Embed} />
        </discord-text-display>
      );

    case ComponentType.Thumbnail:
      return (
        <discord-thumbnail
          slot={slot}
          size={component.size}
          media={ctx.media(component.media.url, component.media.proxy_url ?? component.media.url) ?? undefined}
          description={component.description ?? undefined}
          spoiler={component.spoiler}
        />
      );

    case ComponentType.Separator:
      // `divider` defaults to true on the component, so only false is written, as divider="false".
      return (
        <discord-separator spacing={component.spacing} divider={component.divider === false ? 'false' : undefined} />
      );

    case ComponentType.File: {
      // The API resolves file components with name and size, which the types do not declare.
      const file = component as typeof component & { name?: string; size?: number };
      const { size, unit } = formatBytes(file.size ?? 0);

      return (
        <discord-file-attachment
          name={file.name ?? file.file.url.split('/').pop()?.split('?')[0]}
          bytes={size}
          bytes-unit={unit}
          href={file.file.proxy_url ?? file.file.url}
          spoiler={file.spoiler}
        />
      );
    }

    case ComponentType.MediaGallery:
      return (
        <MediaGallery
          items={component.items.flatMap((item) => {
            const media = ctx.media(item.media.url, item.media.proxy_url ?? item.media.url);
            return media === null
              ? []
              : [
                  {
                    media,
                    mimeType: item.media.content_type,
                    width: item.media.width,
                    height: item.media.height,
                    description: item.description,
                    spoiler: item.spoiler,
                  },
                ];
          })}
        />
      );

    case ComponentType.StringSelect:
      return (
        <discord-string-select-menu disabled={component.disabled} placeholder={component.placeholder}>
          {component.options.map((option) => (
            <discord-string-select-menu-option
              label={option.label}
              description={option.description}
              emoji={option.emoji ? parseDiscordEmoji(option.emoji) : undefined}
              emoji-name={option.emoji?.name}
            />
          ))}
        </discord-string-select-menu>
      );

    case ComponentType.UserSelect:
    case ComponentType.RoleSelect:
    case ComponentType.MentionableSelect:
    case ComponentType.ChannelSelect: {
      const type =
        component.type === ComponentType.UserSelect
          ? 'user'
          : component.type === ComponentType.RoleSelect
            ? 'role'
            : component.type === ComponentType.ChannelSelect
              ? 'channel'
              : 'mentionable';

      if (type === 'user' || type === 'mentionable') ctx.selectMenus.users = true;
      if (type === 'role' || type === 'mentionable') ctx.selectMenus.roles = true;
      if (type === 'channel') ctx.selectMenus.channels = true;

      const selected = component.default_values?.[0];

      return (
        <discord-select-menu-portal
          type={type}
          disabled={component.disabled}
          placeholder={component.placeholder}
          default-identifier={selected?.id}
          default-type={selected?.type}
        />
      );
    }

    default:
      return null;
  }
}
