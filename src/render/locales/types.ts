/**
 * A text with one form per plural category. `{count}` is the number.
 */
interface PluralForms {
  /**
   * For a count of 1.
   *
   * @type {string}
   */
  one: string;

  /**
   * For any other count.
   *
   * @type {string}
   */
  other: string;
}

/**
 * The text under the channel name at the top.
 */
interface HeaderStrings {
  /**
   * A text channel without a topic. `{name}` is the channel name.
   *
   * @type {string}
   */
  channel: string;

  /**
   * A thread. `{name}` is the thread name.
   *
   * @type {string}
   */
  thread: string;

  /**
   * The text chat of a voice channel. `{name}` is the channel name.
   *
   * @type {string}
   */
  voice: string;

  /**
   * A category.
   *
   * @type {string}
   */
  category: string;

  /**
   * A DM.
   *
   * @type {string}
   */
  directMessages: string;
}

/**
 * Reply previews.
 */
interface ReplyStrings {
  /**
   * The replied-to message was deleted.
   *
   * @type {string}
   */
  notLoaded: string;

  /**
   * The replied-to message only has attachments.
   *
   * @type {string}
   */
  attachment: string;

  /**
   * The replied-to message is a slash command response.
   *
   * @type {string}
   */
  command: string;
}

/**
 * Thread previews.
 */
interface ThreadStrings {
  /**
   * The message count. `{count}` is the number of messages.
   *
   * @type {PluralForms}
   */
  messages: PluralForms;

  /**
   * The link to the thread.
   *
   * @type {string}
   */
  view: string;

  /**
   * The thread's messages are not in the transcript.
   *
   * @type {string}
   */
  notSaved: string;
}

/**
 * System messages.
 */
interface SystemStrings {
  /**
   * A pinned message. `{user}` pinned `{message}`.
   *
   * @type {string}
   */
  pinned: string;

  /**
   * The link text of the pinned message, for `{message}`.
   *
   * @type {string}
   */
  pinnedMessage: string;

  /**
   * A boost. `{user}` boosted the server.
   *
   * @type {string}
   */
  boost: string;

  /**
   * A thread was started. `{user}` started `{name}`.
   *
   * @type {string}
   */
  threadStarted: string;

  /**
   * The channel was renamed. `{user}` changed the name to `{name}`.
   *
   * @type {string}
   */
  channelName: string;

  /**
   * Join messages. Each join picks one from its message ID, as Discord does. `{user}` is the member.
   *
   * @type {string[]}
   */
  join: string[];
}

/**
 * Every string the transcript itself writes (message content is never translated).
 * Placeholders in braces are filled in by the renderer: `{user}`, `{message}`, `{name}`, `{count}`.
 */
export interface Locale {
  /**
   * The guild name shown for DMs, and their title.
   *
   * @type {string}
   */
  directMessages: string;

  /**
   * The name shown for a DM whose recipient is unknown.
   *
   * @type {string}
   */
  unknownRecipient: string;

  /**
   * The text under the channel name at the top.
   *
   * @type {HeaderStrings}
   */
  header: HeaderStrings;

  /**
   * The footer text. `{count}` is the number of messages.
   *
   * @type {PluralForms}
   */
  footer: PluralForms;

  /**
   * The "Powered by" line. `{name}` is the link to the package.
   *
   * @type {string}
   */
  poweredBy: string;

  /**
   * The link under a forwarded message whose channel is unknown, such as a forward from a server
   * the bot is not in. It points at the original message.
   *
   * @type {string}
   */
  originalMessage: string;

  /**
   * Reply previews.
   *
   * @type {ReplyStrings}
   */
  reply: ReplyStrings;

  /**
   * Thread previews.
   *
   * @type {ThreadStrings}
   */
  thread: ThreadStrings;

  /**
   * System messages.
   *
   * @type {SystemStrings}
   */
  system: SystemStrings;
}
