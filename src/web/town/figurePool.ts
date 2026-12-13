import { AVATARS, type AvatarId } from '../../shared/avatars';
import { COLORS, seededRandom, shuffle } from '../../shared/rules';
import type { PublicPlayer, PublicRoomState } from '../../shared/types';

// 只在这里选定可上场的公仔。头像仍使用完整列表，和公仔分开保存。
const ids = ['cat', 'red_panda', 'bunny', 'penguin', 'dragon', 'frog'] as const satisfies readonly AvatarId[];
export type FigureId = typeof ids[number];
export const FIGURES = ids.map(id => ({ id, name: AVATARS.find(avatar => avatar.id === id)!.name }));
export interface TownSeat {
  player: PublicPlayer;
  figure: typeof FIGURES[number];
}

/** 输入公开房间，返回玩家及其本局公仔。先按固定席位发放，再由各视图排序或隐藏离场玩家。 */
export function townSeats(room: PublicRoomState): TownSeat[] {
  const draw = room.figureDrawId ?? room.sourceRoomId ?? room.roomId ?? room.gameId ?? room.code;
  const pool = shuffle(FIGURES, seededRandom(draw));
  // 旧预览可能使用自定义配色，整组按公开席位顺序分配，避免与标准颜色撞号。
  const slots = room.players.map(player => COLORS.indexOf(player.color));
  const standard = !slots.includes(-1) && new Set(slots).size === slots.length;
  return room.players.map((player, index) => ({
    player, figure: pool[standard ? slots[index] : index],
  }));
}
