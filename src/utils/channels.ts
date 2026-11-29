import { ChannelType } from 'discord-api-types/v10';

/**
 * Whether a channel is a DM or a group DM.
 *
 * @param {ChannelType} type - The channel type.
 * @returns {boolean} `true` for DMs.
 */
export const isDM = (type: ChannelType): boolean => type === ChannelType.DM || type === ChannelType.GroupDM;

/**
 * Whether a channel is a thread.
 *
 * @param {ChannelType} type - The channel type.
 * @returns {boolean} `true` for public, private and announcement threads.
 */
export const isThread = (type: ChannelType): boolean =>
  type === ChannelType.PublicThread || type === ChannelType.PrivateThread || type === ChannelType.AnnouncementThread;

/**
 * Whether a channel is a voice or stage channel.
 *
 * @param {ChannelType} type - The channel type.
 * @returns {boolean} `true` for voice and stage channels.
 */
export const isVoice = (type: ChannelType): boolean =>
  type === ChannelType.GuildVoice || type === ChannelType.GuildStageVoice;
