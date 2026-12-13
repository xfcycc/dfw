import type { EconomySettings, ItemKind, MapSize, PublicRoomState, Tile } from './types.js';
import regionDefaults from '../../backend/src/main/resources/game-rules/map-regions.json' with { type: 'json' };
import economyDefaults from '../../backend/src/main/resources/game-rules/economy.json' with { type: 'json' };

export const RULES = {
  minPlayers: 2, maxPlayers: 6, initialCash: 6000, initialCards: 2, startIncome: 1000,
  prices: [400, 600, 800, 1200, 1600], buildRate: 0.5, sellBuildingRate: 0.25,
  mortgageRate: 0.5, redeemRate: 0.55, sellLandRate: 0.7,
  maxLevel: 3, rentRate: 0.25, rentMultipliers: [1, 3, 6, 10],
} as const;
/** 输入开局人数，返回应用经济倍率前的每人初始现金基数。 */
export function initialCashBase(count: number): number { return count >= 5 ? 7500 : RULES.initialCash; }
/** 输入经济快照、人数及可选的大厅地图，返回初始现金；局内读取冻结总额，缺少快照的旧局沿用原基准。 */
export function initialCash(economy: EconomySettings | null | undefined, count: number, size?: MapSize): number {
  const bonus = size === 'large' ? 3000 : size === 'medium' ? 1500 : 0;
  return economy?.fixedAmounts.initialCash ?? ruleMoney(economy, 'initialCash', initialCashBase(count)) + bonus;
}
/** 输入开局人数，返回每人初始手牌数量。 */
export function initialCards(count: number): number { return count >= 3 ? 3 : RULES.initialCards; }
/** 输入本局玩家人数（含已淘汰玩家），返回每次正向经过或最终停在起点时的道具补给数量。 */
export function startCards(count: number): number { return count >= 3 ? 2 : 1; }
export const COLORS = ['#ef6c68', '#4287e5', '#e6ad32', '#47ae88', '#a078d3', '#e982b2'];
export const DISTRICTS = ['花园社区', '滨海街区', '星光商圈', '旧城风情'];
export const MAP_SIZES: { value: MapSize; name: string; factor: number }[] = [
  { value: 'small', name: '小', factor: 4 }, { value: 'medium', name: '中', factor: 6 }, { value: 'large', name: '大', factor: 8 },
];
/** 输入人数及房间地图大小，返回准确的总格数。 */
export function mapLength(count: number, size: MapSize = 'large'): number { return 16 + count * MAP_SIZES.find(item => item.value === size)!.factor; }
/** 输入闭环地图格数，返回整数行列；34／46 格使用相邻长度的矩形边。 */
export function boardDimensions(length: number): { rows: number; columns: number } { return { rows: Math.floor(length / 4) + 1, columns: Math.ceil(length / 4) + 1 }; }
export const ITEMS: Record<ItemKind, { name: string; icon: string; description: string }> = {
  asunaFlash: { name: "闪光的亚丝娜", icon: '✦', description: "自选向前突进1～6格，替代掷骰，无视路径阻挡。先清除沿途（含终点）的可解除效果和全部敌方护盾，再对路径上有建筑的敌方地产各斩1击，命中降1级。保留宝藏及自家护盾、演唱会和建设效果。神威和永久效果不受影响，主动防御和落点结算照常。" },
  defenseSpecialization: { name: "怕痛就全点防御了", icon: '✦', description: "持续本回合及后续2个个人回合。自己和自家地产免疫敌方主动牌及负面事件，并免付强制费用。奖励照常，基础移动固定1格；不能替代移动或主动攻击。" },
  revealingSwords: { name: "光的护封剑", icon: '✦', description: "封锁1名对手的全部手牌，持续其接下来3个个人回合，含防御、解控和救援。其他行动照常；重复刷新，不叠加。" },
  fusion: { name: "融合", icon: '✦', description: "消耗本牌及额外任意2张手牌，融合为1张普通UR；优先在第一张材料的玩法类别内均分抽取，无同类UR才抽全部UR，不额外赠送使用次数。" },
  shadowBlade: { name: "双龙魔影剑", icon: '✦', description: "选择1～2处有建筑的敌方地产，各斩1击，命中降1级。选两处时沿棋盘最多相距2格，护盾分别抵挡。" },
  doubleBoost: { name: "双喷", icon: '✦', description: "普通掷骰前使用。骰子移动结束或被截停后，可追加最多两次喷射，每次前进1格。喷射不消耗陨星，遇路障即停，不受加码或翻倍影响。只结算最终落点。" },
  blueSilverBind: { name: "蓝银缠绕", icon: '✦', description: "选前后6格内1名对手，使其下个个人回合无法掷骰或替代移动，原地不结算。其他行动照常；可解控，受连续控制保护。" },
  goldenCore: { name: "结丹", icon: '✦', description: "掷骰前闭关，本回合不主动移动，其他行动照常。回合结束时手牌上限永久+1，并获得1张随机UR卡。每人每局限结丹1次。" },
  nuwaMend: { name: "女娲补天", icon: '✦', description: "下个本人回合结束前，修复最近同一次敌方攻击或灾害损坏的最多3处自家地产，恢复损坏前等级；产权须未变，不恢复主动卖房，不回滚付款、抵押和其他状态。" },
  endlessClouds: { name: "白云无尽", icon: '✦', description: "净化自己和自家地产的临时负面状态，未破产玩家各得 ¥400。掷骰前可用。被迫休息或服刑时，可在跳过回合前使用，免占主动次数。" },
  namelessSword: { name: "无名剑法", icon: '✦', description: "本回合蓄力，无法主动移动；下个本人回合掷骰前可对前后6格内1处对手地产连斩3次，各降1级、护盾逐击挡。释放不占主动次数，次回合正常移动；休息、监禁或放弃则失效。" },
  kingsPressure: { name: "王的压制", icon: '✦', description: "指定1名对手，接下来3个个人回合禁止发动所有等级的主动攻击；非攻击主动牌及所有等级防御、解控、救援响应照常。重复刷新不叠加。" },

  keqingRush: { name: '斩尽牛杂', icon: '✦', description: "选择前方1～6格内1处有建筑的对手地产，命中使其降1级。无论是否被挡，都传送到该地替代掷骰，本次应缴租金减半（向下取整）。" },
  thunderLord: { name: '煌煌威灵', icon: '✦', description: "标记1处对手有建筑地产，初始2击；每名其他玩家首次消耗主动次数用牌增加1击，最多4击，下个本人回合开始逐击降级；护盾逐击抵挡，标记可清除，转手或施术者淘汰失效。" },
  hollowfication: { name: '虚化', icon: '✦', description: "抵消1张敌方主动道具对本人的强制位移、休息和监禁；不保护地产或手牌，不抵挡事件，不占主动次数。" },
  fireBurial: { name: '一刀火葬', icon: '✦', description: "献祭同一处自家未抵押、未封印地产的1～2级建筑，斩击1处敌方地产：献祭1级最多降2级，献祭2级最多降3级。无视但不消耗护盾；献祭无退款、不可修复，被主动防御也不返还。" },
  igniteSea: { name: '点燃大海', icon: '✦', description: "选1处有建筑、未封印的敌方地产。清空护盾后降1级，每清1层盾多降1级，最多降3级。保留其他附加效果，可被主动防御抵消。" },
  xiaowuSacrifice: { name: '小舞献祭', icon: '✦', description: '掷骰前献祭2处不同的自家未抵押、未封印地产，失去土地及全部建筑，无退款且不可修复；获得十万年魂环：含发动回合共8个本人回合内，最多自主免除3笔正租金，见到最终金额后选择。仅免租，不免税费罚款；正面增益不被净化或解控清除，存续期间不可重复发动。' },
  senbonzakura: { name: '千本樱', icon: '✦', description: "获得3片攻防共享花瓣，至第3个后续个人回合结束；每回合掷骰前可一次消耗1～3片，各使不同对手地产降1级，不占主动次数；防御时每片挡1次常规建筑破坏，护盾优先，穿盾攻击无视花瓣；重复补至3片但不延长。" },
  bankai: { name: '天锁斩月', icon: '✦', description: "发动后，本回合最多再使用2张其他主动道具，含UR；期间不能再用天锁斩月或投影魔术，额外出牌统一计数；替代移动后结束出牌窗口，费用和限制照常。" },
  geoResonance: { name: "岩脊共鸣", icon: '✦', description: "选择任意一格为共鸣中心。中心及左右相邻格内，可升级的自家地产各免费升1级；至少有1处可升级才能发动。" },
  growthLink: { name: "所闻遍计", icon: '✦', description: "连接2处自家地产。一处付费建造，另一处免费升1级。不限回合，最多触发2次。" },
  sereniteaPot: { name: "尘歌壶", icon: '✦', description: "重分2处自家地产的建筑等级，再给其中一处免费升1级。每处最高3级，两步均不占本回合升级次数。" },
  createBuild: { name: "创", icon: '✦', description: "弃置1～2张其他手牌，每张换1处不同自家地产免费升1级；弃牌不折现，确认后才消耗。" },
  remoteConstruction: { name: "基建轮班", icon: '✦', description: "本回合及下个个人回合，移动结算后各可选1处自家地产升1级。建造费七五折，向下取整，可跳过。" },
  shrineGrowth: { name: "给我建座神社吧", icon: '✦', description: "标记1处自家地产；其他玩家正常停留并结算后，该地产免费升1级，最多触发2次；暂不能升级时保留次数。" },
  timeRewind: { name: "时间溯行", icon: '✦', description: "普通骰点公开后、移动前重掷1次，必须接受新结果；不适用替代掷骰，不占主动次数。" },
  projection: { name: "投影魔术", icon: '✦', description: "从自己上个回合或全场刚结束的回合中，复制1张用过的主动道具（含UR，投影魔术除外）。复制牌本回合可额外用1次，回合结束消失。" },
  starburst: { name: "星爆气流斩", icon: '✦', description: "对手1处有建筑地产连续降级2次，每次降1级；每层护盾抵挡1击，无退款。" },
  imagineBreaker: { name: "幻想杀手", icon: '✦', description: "抵消1张主动道具对自己及自家地产的全部效果，含UR；群体效果只抵消自己一方，对方仍消耗卡和次数。" },
  timeRestore: { name: "刻刻帝·四之弹", icon: '✦', description: "在自己的下个个人回合结束前，将1处自家地产恢复至最近一次敌方或事件破坏前的建筑等级；产权须未变化，不恢复主动卖房或其他状态。" },
  vectorReflect: { name: "矢量反射", icon: '✦', description: "将1张主动道具对自己的效果反弹给施术者，含UR；不保护地产，群体只反弹自己部分，反弹不再触发反射。" },
  deathReturn: { name: "死亡回归", icon: '✦', description: "达到破产清算条件时，免除当前剩余强制债务，回到最近本人回合开始位置，获得现金 ¥3000并休息1个个人回合；不结算落点或起点奖励，不回滚已完成的付款、卖房或交易。" },
  explosion: { name: "爆裂魔法", icon: '✦', description: "拆除连续3格内的全部建筑，包含自家地产，无补偿；每处地产可消耗1层护盾抵挡全拆；自己随后休息1个个人回合。" },
  corruption: { name: "猩红腐败", icon: '✦', description: "选1处有建筑的对手地产，使其受到猩红腐败。接下来每逢业主回合结束，建筑降1级，共3次。每层护盾抵挡1次，地产封印期间暂停。净化或建筑降至0级时结束，再次施加时刷新为3次。" },
  contract: { name: "契约成立", icon: '✦', description: "获得现金 ¥5000，本局手牌上限永久减1，最低1张；上限为1时不可使用，超限时选择保留。" },
  commandSpell: { name: "令咒", icon: '✦', description: "指定另一名玩家立即移动1～6格，点数自选，正常结算沿途和落点；不占其正常行动，奖励、费用及落点选择归移动者。" },
  sevenSwords: { name: "火舞旋风", icon: '✦', description: "将3道剑气分配给对手有建筑的地产，可集火或分散，每道降1级；每层护盾抵挡1道，未分配的剑气作废。" },
  railgun: { name: "超电磁炮", icon: '✦', description: "选择顺或逆时针贯穿前方6格，自己不移动；无视护盾，清除沿途路障、陨星和全部护盾，对手地产各降1级。" },
  sealCard: { name: "回到你原来的样子", icon: '✦', description: "抵消并收服另一玩家仅针对自己或1处自家地产的单目标主动道具，含UR；收服后按正常时机使用，不适用群体或范围效果。" },
  swordRain: { name: "剑雨", icon: '✦', description: "前后6格内1名对手休息1个个人回合，可解控；本牌可用2次，每个人回合限1次，被防御也消耗次数，转移不刷新次数或冷却。" },
  voidTears: { name: "虚空之泪", icon: '✦', description: "连接2处地产；首位步行进入任一端者传至另一端，再走剩余步数，随后裂隙消失；跳过的路径无奖励，只结算最终落点，传送或换位不触发。" },
  absoluteZero: { name: "绝对零域", icon: '✦', description: "冰封一条边的全部地产至自己的下个个人回合结束，包含自家地产；期间不能收租或升级，其他效果及资产操作照常。" },
  shield: { name: 'A.T.力场', icon: '✦', description: "为1处自家地产添加 1 层护盾，每层抵挡1次建筑拆除或降级，连击逐层消耗；不叠加，不保护主动出售或清算。" },
  recycle: { name: '制衡', icon: '✦', description: "选择至少1张其他手牌弃置，等量重抽；弃牌不折现，确认后才消耗。" },
  discover: { name: '发现', icon: '✦', description: "从3张不同效果的随机道具中选1张。确认才耗卡，取消不换候选。" },
  sap: { name: '闷棍', icon: '✦', description: "前后3格内1名对手休息1个个人回合（含同格），并随机偷取其1张手牌；解控不撤销偷牌。" },
  exchange: { name: '等价交换', icon: '✦', description: "用现有现金取得对手地产，承接建筑、抵押和附加效果。交换价按基础租金计，只计永久加成，最低为地价。" },
  slow: { name: '迟缓光线', icon: '✦', description: "指定对手，下次掷骰或替代掷骰的基础步数减半，向下取整，再计算加码与塔塔开；不叠加。" },
  swapAny: { name: '斗转星移', icon: '✦', description: "交换任意2名玩家的位置，可含自己；不结算落点或起点奖励，不解除监禁或休息。" },
  kamui: { name: '神威', icon: '✦', description: "封印同一条边任意1～3处地产，持续3个后续个人回合。期间暂停收租、经营和附加效果，免受其他地产效果，仍可破产清算。" },
  handDestruction: { name: '手牌抹杀', icon: '✦', description: "全体玩家弃掉剩余手牌并等量重抽，包含自己；本牌不参与重抽，弃牌不折现。" },
  gravity: { name: '地爆天星', icon: '✦', description: "将其他所有玩家传送到自己所在格，不结算落点或起点奖励；随后正常掷骰。" },
  reaper: { name: '尸鬼封尽', icon: '✦', description: "自己与指定对手的本局手牌上限永久各减1，最低1张；可叠加，超限时选择保留。" },
  shadowstep: { name: '暗影步', icon: '✦', description: "传送到前后6格内另一名玩家所在格并结算，含同格，替代掷骰；传至起点可领取奖励。" },
  homeTeleport: { name: '传送', icon: '✦', description: "传送到1处自家地产并结算，替代掷骰，可付费升级。" },
  blackhole: { name: '黑洞', icon: '✦', description: "清除1处地产的全部附加效果，包含护盾、宝藏、演唱会及建设标记；不改变建筑、产权或抵押。" },
  meteor: { name: '陨星', icon: '✦', description: "随机在1～3处不同地产各放1颗陨星，每颗截停1次并结算落点；可叠加，不损坏建筑。" },

  fixed: { name: '固定步数', icon: '👣', description: "按卡面步数移动并结算落点，替代掷骰。" },
  move: { name: '主动位移', icon: '↔️', description: "按卡面前进或后退并结算落点，替代掷骰。" },
  bonus: { name: '掷骰加码', icon: '🎲', description: "本次掷骰增加卡面步数，合并移动并只结算最终落点。" },
  fullUpgrade: { name: '连柱家之术', icon: '🌳', description: "1处自家地产免费直升3级，计入本回合升级；取消或无目标时保留卡和主动次数。" },
  fullDemolish: { name: '神罗天征', icon: '💥', description: "拆除对手1处地产的全部建筑，无补偿；无视护盾。" },
  freeUpgrade: { name: '免费升级', icon: '🏗️', description: "1处自家地产免费升1级，计入本回合升级；取消或无目标时保留卡和主动次数。" },
  halfPayment: { name: '付款减半', icon: '🧾', description: "本笔强制费用减免50%，减免额向下取整；不占主动次数。" },
  release: { name: '解除监禁／休息', icon: '🔑', description: "解除刚施加的监禁或休息，或抵消1次对自己的强制位移（含入狱传送）；不占主动次数。" },
  steal: { name: '抢夺手牌', icon: '🃏', description: "随机抢走指定对手1张手牌；对方无牌时保留卡和主动次数。" },
  cash: { name: '即时现金', icon: '💰', description: "获得卡面现金。" },
  gamble: { name: '命运豪赌', icon: '🪙', description: "用现有现金按卡面金额下注，按卡面概率获得奖金，本金不返还；取消不消耗。" },
  remote: { name: '遥控骰子', icon: '🎯', description: "自选1～6点移动并结算落点，替代掷骰。" },
  barrier: { name: '路障', icon: '🚧', description: "在前后6格内放置1处路障，不含当前格；首位受影响的经过者停下并结算落点。" },
  stay: { name: '停留', icon: '⚓', description: "原地停留并重新结算当前格，替代掷骰。" },
  immunity: { name: '免租', icon: '🛡️', description: "免除本笔全部租金，不占主动次数。" },
  demolish: { name: '拆房', icon: '🔨', description: "对手1处有建筑地产降1级，无退款；护盾可抵挡。" },
  swap: { name: '换位', icon: '🔄', description: "与1名未服刑的对手交换位置，不结算落点或起点奖励；随后正常掷骰。" },
  blast: { name: '爆破鬼才', icon: '💥', description: "指定1名玩家（可选自己）随机传送，结算落点，不发起点奖励。施术者随后照常掷骰。" },
  jail: { name: '谕示裁定', icon: '⚖️', description: "指定1名玩家入狱，可选自己；跳过下次个人行动，服刑期间不收租，可当场解控；对自己使用替代掷骰。" },
};
/** 输入种子，返回独立的确定性随机数函数。地图和公仔各用自己的种子。 */
export function seededRandom(seed: string): () => number {
  let value = 2166136261;
  for (const char of seed) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return () => {
    value += 0x6d2b79f5;
    let t = Math.imul(value ^ (value >>> 15), value | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 输入列表和随机源，返回洗牌后的副本。 */
export function shuffle<T>(input: readonly T[], random: () => number): T[] {
  const values = [...input];
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
/** 输入人数、种子及同源配置，返回各边五档地价尽量均衡、全图地产名称唯一的地图；对局使用服务端棋盘。 */
export function generateMap(count: number, seed: string, economy: EconomySettings = economyDefaults, regions = regionDefaults.regions, size: MapSize = 'large'): Tile[] {
  if (!Number.isInteger(count) || count < 2 || count > 6) throw new Error('地图人数必须为 2～6 人');
  const random = seededRandom(seed);
  const length = mapLength(count, size);
  const horizontal = Math.ceil(length / 4), vertical = Math.floor(length / 4);
  const corners = [0, horizontal, horizontal + vertical, horizontal * 2 + vertical];
  const board: Tile[] = Array.from({ length }, (_, id) => ({
    id, type: 'property', name: '', district: id < corners[1] ? 0 : id < corners[2] ? 1 : id < corners[3] ? 2 : 3,
    price: 0, ownerId: null, level: 0, mortgaged: false, barrier: false,
  }));
  const fixed = [['supply', '补给站'], ['chance', '机会'], ['fortune', '财富'], ['jail', '监狱']] as const;
  fixed.forEach(([type, name], index) => Object.assign(board[corners[index]], { type, name }));
  const specialCount = count <= 3 ? 2 : 3;
  for (let i = 1; i < specialCount; i++) {
    for (const [type, name] of [['chance', '机会'], ['fortune', '财富']] as const) {
      const available = board.filter(tile => tile.type === 'property' && board[(tile.id - 1 + length) % length].type === 'property' && board[(tile.id + 1) % length].type === 'property');
      Object.assign(available[Math.floor(random() * available.length)], { type, name });
    }
  }
  const groups = shuffle(regions, random);
  const pools = new Map<string, string[]>();
  const reservedNames = new Set(board.filter(tile => tile.type !== 'property').map(tile => tile.name));
  const availableNames = new Map<string, typeof groups[number]>();
  for (const group of groups) {
    const pool = shuffle(group.names, random); pools.set(group.id, pool);
    for (const name of pool) if (!reservedNames.has(name) && !availableNames.has(name)) availableNames.set(name, group);
  }
  if (availableNames.size < board.filter(tile => tile.type === 'property').length) throw new Error('地图不重复地名不足，请补充地区地名配置');
  for (let side = 0; side < 4; side++) {
    const group = groups[side % groups.length];
    board.filter(tile => tile.district === side).forEach(tile => { tile.regionId = group.id; tile.regionName = group.name; });
    const properties = board.filter(tile => tile.district === side && tile.type === 'property');
    const priceTiers = shuffle(RULES.prices.map((base, i) => ruleMoney(economy, `landPrice.${i}`, base)), random);
    const prices = shuffle(properties.map((_, i) => priceTiers[i % priceTiers.length]), random);
    const names = pools.get(group.id)!;
    properties.forEach((tile, i) => {
      const name = names.find(value => availableNames.has(value)) ?? availableNames.keys().next().value!;
      const source = availableNames.get(name)!; availableNames.delete(name);
      Object.assign(tile, { name, regionId: source.id, regionName: source.name, price: prices[i] });
    });
  }
  spreadPremiumLand(board, random);
  return board;
}

/** 输入已定价的棋盘与地图随机源，在各边内部按闭环步距调换 ¥3,200 地产的位置。 */
function spreadPremiumLand(board: Tile[], random: () => number): void {
  const spreadPrice = 3200, targetGap = 7;
  const original = board.filter(tile => tile.type === 'property' && tile.price === spreadPrice);
  if (original.length < 2) return;
  let currentGap = board.length + original[0].id - original[original.length - 1].id;
  for (let i = 1; i < original.length; i++) currentGap = Math.min(currentGap, original[i].id - original[i - 1].id);
  const maxGap = Math.min(targetGap, Math.floor(board.length / original.length));
  if (currentGap >= maxGap) return;

  const bySide = Array.from({ length: 4 }, (_, side) => board.filter(t => t.type === 'property' && t.district === side));
  const starts = shuffle(bySide[original[0].district], random);
  for (let gap = maxGap; gap > currentGap; gap--) {
    for (const start of starts) {
      const selected = spacedPositions(board.length, bySide, original, start, gap, random);
      if (!selected.length) continue;
      // 两列均按格号排序，各边移出与移入的数量相等。
      const outgoing = original.filter(tile => !selected.includes(tile));
      const incoming = selected.filter(tile => tile.price !== spreadPrice);
      outgoing.forEach((tile, i) => { tile.price = incoming[i].price; incoming[i].price = spreadPrice; });
      return;
    }
  }
}

/** 输入圈长、各边地产、原价位分布、首格、步距和随机源，返回满足步距的同边位置序列，无解返回空数组。 */
function spacedPositions(length: number, bySide: Tile[][], original: Tile[], start: Tile, gap: number, random: () => number): Tile[] {
  const latest: number[] = [];
  // 从首格绕一圈倒推最晚可选格，最后一块也须与首格隔开。
  let limit = start.id + length - gap;
  for (let i = original.length - 1; i > 0; i--) {
    const last = bySide[original[i].district].findLast(tile => tile.id <= limit);
    if (!last) return [];
    latest[i] = last.id;
    limit = last.id - gap;
  }
  if (start.id > limit) return [];
  const selected = [start];
  for (let i = 1; i < original.length; i++) {
    const min = selected[i - 1].id + gap;
    const choices = bySide[original[i].district].filter(tile => tile.id >= min && tile.id <= latest[i]);
    selected.push(choices[Math.floor(random() * choices.length)]);
  }
  return selected;
}

/** 输入格子索引和总格数，返回矩形周边的整数 CSS 行列，顺时针排列。 */
export function tileCoordinates(index: number, length: number): { row: number; column: number } {
  const horizontal = Math.ceil(length / 4), vertical = Math.floor(length / 4);
  if (index <= horizontal) return { row: 1, column: index + 1 };
  if (index <= horizontal + vertical) return { row: index - horizontal + 1, column: horizontal + 1 };
  if (index <= horizontal * 2 + vertical) return { row: vertical + 1, column: horizontal * 2 + vertical - index + 1 };
  return { row: length - index + 1, column: 1 };
}

/** 输入经济快照、金额键和基准金额，返回固定覆盖或一次倍率换算后的最终金额。 */
export function ruleMoney(economy: EconomySettings | null | undefined, key: string, base: number): number {
  return economy?.fixedAmounts[key] ?? Math.round(base * (economy?.moneyMultiplier ?? 1));
}
/** 输入经济快照和已按实际地价计算的金额，返回固定覆盖，不重复乘倍率。 */
function derivedMoney(economy: EconomySettings | null | undefined, key: string, actual: number): number { return economy?.fixedAmounts[key] ?? actual; }
/** 输入棋盘与地产，返回同街区连续未抵押同业主地产的租金加成百分点。 */
export function connectedRentPercent(board: readonly Tile[], tile: Tile): number {
  if (tile.type !== 'property' || !tile.ownerId || tile.mortgaged) return 0;
  let count = 1;
  for (const direction of [-1, 1]) {
    for (let i = tile.id + direction; i >= 0 && i < board.length && count < 3; i += direction) {
      const neighbor = board[i];
      if (neighbor.district !== tile.district || neighbor.type !== 'property' || neighbor.mortgaged || neighbor.ownerId !== tile.ownerId) break;
      count++;
    }
  }
  return count === 3 ? 35 : count === 2 ? 20 : 0;
}
/** 输入地产、经济参数、棋盘、本次倍率和全城涨租百分点，返回含各项加成的租金预估；停租时为零。 */
export function rentFor(tile: Tile, economy?: EconomySettings | null, board: readonly Tile[] = [], multiplier = 1, cityRentPercent = 0): number {
  const amount = tile.mortgaged || isKamui(tile) || !!tile.zeroCasterId ? 0 : concertRent(baseRentFor(tile.petalCasterId && tile.petalOwnerId === tile.ownerId ? { ...tile, level: Math.max(0, tile.level - 1) } : tile,economy), tile.concertStacks ?? 0);
  return Number(BigInt(amount) * BigInt(multiplier) * BigInt(100 + (tile.permanentRentPercent ?? 0) + connectedRentPercent(board, tile) + cityRentPercent) / 100n);
}
/** 输入地产和房间快照，返回普通落点的当前租金预估，不含付款人专属修正。 */
export function landingRentFor(tile: Tile, room: PublicRoomState): number {
  const owner = room.players.find(player => player.id === tile.ownerId);
  if (tile.treasure || (owner?.jailed && owner.skipTurns > 0)) return 0;
  return rentFor(tile, room.economy, room.board, 1, room.cityRentPercent);
}
/** 输入地产，返回是否处于神威冻结中。 */
export function isKamui(tile: Tile): boolean { return !!tile.kamuiCasterId && (tile.kamuiTurns ?? 0) > 0; }
/** 输入地产，返回是否需要在名称后显示统一附加效果标记。 */
export function hasPropertyEffects(tile: Tile, construction?: Record<number, string[]>): boolean { return !!(construction?.[tile.id]?.length || tile.barrier || tile.demolitionShield || tile.treasure || tile.concertStacks || tile.meteorCharges || tile.corruptionTurns || tile.petalCasterId || tile.zeroCasterId || tile.portalTileId != null || isKamui(tile)); }
/** 输入地产和经济快照，返回忽略抵押、房东及临时修正的等级租金，无主按零级。 */
export function baseRentFor(tile: Tile, economy?: EconomySettings | null): number {
  const level = tile.ownerId ? tile.level : 0;
  return derivedMoney(economy, `rent.${tile.price}.${level}`, Math.floor(tile.price * (economy?.rentBasePercent ?? 10) / 100) * RULES.rentMultipliers[level]);
}
/** 输入宝藏地产及本局经济，返回按当前等级估算且保底 ¥2,000 的现金。 */
export function treasureReward(tile: Tile, economy?: EconomySettings | null): number { return Math.max(2000, baseRentFor(tile, economy)); }
/** 输入无修正租金和层数，用精确整数比计算演唱会租金，最后向下取整。 */
export function concertRent(base: number, stacks: number): number { return Number(BigInt(base) * 6n ** BigInt(stacks) / (5n ** BigInt(stacks))); }
/** 输入地产及本局经济参数，返回一级建设成本。 */
export function buildCost(tile: Tile, economy?: EconomySettings | null): number { return derivedMoney(economy, `buildCost.${tile.price}`, Math.floor(tile.price / 2)); }
/** 输入地产及本局经济参数，返回出售一级建筑的现金。 */
export function sellBuildingValue(tile: Tile, economy?: EconomySettings | null): number { return derivedMoney(economy, `sellBuilding.${tile.price}`, Math.floor(buildCost(tile, economy) / 2)); }
/** 输入地产及本局经济参数，返回整套出售净额；已抵押时扣固定赎回费，负数表示需补差价。 */
export function landValue(tile: Tile, economy?: EconomySettings | null): number { return propertySaleValue(tile, economy, propertyValue(tile, economy)) - (tile.mortgaged ? redeemCost(tile) : 0); }
/** 输入地产、本局经济参数及剩余成本估值，返回七折回收款；旧卖地金额覆盖继续作用于土地部分。 */
function propertySaleValue(tile: Tile, economy: EconomySettings | null | undefined, value: number): number {
  const land = Math.floor(tile.price * 70 / 100);
  return Math.floor(value * 70 / 100) + derivedMoney(economy, `sellLand.${tile.price}`, land) - land;
}
/** 输入地产及本局经济参数，返回抵押、整售或先卖房再变现可取得的最高现金，不计负权益。 */
export function propertyLiquidationValue(tile: Tile, economy?: EconomySettings | null): number {
  if (tile.mortgaged) return Math.max(0, landValue(tile, economy));
  let value = 0, sold = 0;
  const cost = buildCost(tile, economy);
  for (let level = tile.level; level >= 0; level--) {
    const base = tile.price + level * cost;
    value = Math.max(value, sold + Math.max(Math.floor(base / 2), propertySaleValue(tile, economy, base)));
    sold += sellBuildingValue(tile, economy);
  }
  return value;
}
/** 输入地产及本局经济参数，返回土地加建筑的成本估值。 */
export function propertyValue(tile: Tile, economy?: EconomySettings | null): number { return tile.price + tile.level * buildCost(tile, economy); }
/** 输入地产及本局经济参数，返回整体抵押取得的现金。 */
export function mortgageValue(tile: Tile, economy?: EconomySettings | null): number { return Math.floor(propertyValue(tile, economy) * RULES.mortgageRate); }
/** 输入地产，返回固定于抵押时估值的赎回成本，兼容旧土地抵押。 */
export function redeemCost(tile: Tile): number { return Math.floor((tile.mortgageBase ?? tile.price) * 55 / 100); }
/** 输入地产，返回本局地区名，兼容未保存地区元数据的旧地图。 */
export function districtName(tile: Tile): string { return tile.regionName ?? DISTRICTS[tile.district]; }
