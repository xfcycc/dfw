import type { PublicPlayer } from '../../shared/types';

/** 输入公开席位，返回小镇名牌上的短名。只去掉系统为机器人附加的身份，保留真人昵称。 */
export function seatName(player: PublicPlayer): string {
  return player.botDifficulty ? player.name.replace(/[(（]机器人[)）]$/, '') : player.name;
}
