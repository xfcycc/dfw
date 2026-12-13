/** 地标只决定演出，投掷点数仍由房间快照提供。 */
export const venueNames = {
  clock: '钟楼', beacon: '灯塔', lodge: '林间旅店', bakery: '甜品屋', wheel: '摩天轮',
};
export type Rooftop = Exclude<keyof typeof venueNames, 'wheel'>;
export interface DiceRoute { from: Rooftop; to?: keyof typeof venueNames }
const relays: DiceRoute[] = [
  { from: 'beacon', to: 'clock' }, { from: 'bakery', to: 'beacon' },
  { from: 'lodge', to: 'bakery' }, { from: 'bakery', to: 'lodge' },
];

/** 输入整数种子，混合相邻编号的高低位，返回无符号的 32 位投掷种子。 */
export function mix(seed: number): number {
  seed = Math.imul(seed ^ seed >>> 16, 0x7feb352d);
  seed = Math.imul(seed ^ seed >>> 15, 0x846ca68b);
  return (seed ^ seed >>> 16) >>> 0;
}

/** 输入同类路线、局内种子与出场序号，返回本轮洗牌中的一项，所有来向都播过后再洗牌。 */
function draw<T>(choices: readonly T[], seed: number, index: number): T {
  const order = [...choices];
  let hash = mix(seed + Math.floor(index / order.length));
  for (let i = order.length - 1; i > 0; i--) {
    const j = hash % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
    hash = mix(hash);
  }
  return order[index % order.length];
}

/** 输入公开局号和行动序号，返回同桌共用的路线。两条连撞间保留普通投掷，不依赖本地播放历史。 */
export function diceRoute(game: string, turn: number): DiceRoute {
  const key = [...game].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 0);
  const n = Math.max(0, turn - 1), block = Math.floor(n / 6), slot = n % 6;
  const hash = mix(key + block);
  const pick = mix(hash ^ 0x9e3779b1);
  // 每个席位都能遇到连撞。若下一组第一掷是连撞，给这一组的末尾留一次普通投掷。
  const early = hash % 3, nextEarly = mix(key + block + 1) % 3;
  const first = Math.max(3, early + 2), last = nextEarly === 0 ? 4 : 5;
  const late = first + (pick >>> 6) % (last - first + 1);
  if (slot === early || slot === late) {
    if ((slot === early) === !!(pick & 4)) {
      return { from: draw(['beacon', 'clock'] as const, key ^ 0x91ad, block), to: 'wheel' };
    }
    return draw(relays, key ^ 0x7c35, block);
  }
  const index = block * 4 + slot - Number(slot > early) - Number(slot > late);
  return { from: draw<Rooftop>(['bakery', 'beacon', 'clock', 'lodge'], key, index) };
}
