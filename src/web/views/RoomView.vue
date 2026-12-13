<script setup lang="ts">
import { holidayTheme } from '../holiday-theme';
import HolidayDecorations from '../components/HolidayDecorations.vue';
import ThemedSelect from '../components/ThemedSelect.vue';
import { imageUrl } from '../image-assets';
import { computed, nextTick, onBeforeUnmount, provide, ref, shallowRef, watch } from 'vue';
import { mapTargetKey, type MapTargetRequest } from '../composables/useMapTarget';
import { useRoute } from 'vue-router';
import { isKamui, hasPropertyEffects, baseRentFor, connectedRentPercent, districtName, ITEMS, landingRentFor, mapLength, MAP_SIZES, RULES, mortgageValue, propertyLiquidationValue, propertyValue, redeemCost, ruleMoney, startCards } from '../../shared/rules';
import { BOT_DIFFICULTY_LABELS, type BotDifficulty, type Card, type ChatReference, type MapSize, type Tile } from '../../shared/types';
import { readSession, useGameStore, type CardReveal as Reveal } from '../stores/game';
import { useTurnSound } from '../composables/useTurnSound';
import { playSound } from '../audio';
import AudioSettings from '../components/AudioSettings.vue';
import ActionIcon from '../components/ActionIcon.vue';
import WorkbenchActionArt from '../components/WorkbenchActionArt.vue';
import MobileActionArt from '../components/MobileActionArt.vue';
import AssetStatIcon from '../components/AssetStatIcon.vue';
import CashBalance from '../components/CashBalance.vue';
import ChibiLettering from '../components/ChibiLettering.vue';
import ReadyIcon from '../components/ReadyIcon.vue';
import Logo from '../components/Logo.vue';
import Board from '../components/Board.vue';
import BrickIcon from '../components/BrickIcon.vue';
import TownDock from '../components/TownDock.vue';
import TownBill from '../components/TownBill.vue';
import TownWelcome from '../components/TownWelcome.vue';
import { seatName } from '../town/labels';
import { townSeats } from '../town/figurePool';
import type { TileAnchor } from '../town/camera';
import { useBoardView } from '../town/preference';
import PanelFrame from '../components/PanelFrame.vue';
import FitPanel from '../components/FitPanel.vue';
import Modal from '../components/Modal.vue';
import MatchSettlement from '../components/MatchSettlement.vue';
import OpeningOrder from '../components/OpeningOrder.vue';
import Assets from '../components/Assets.vue';
import CardAction from '../components/CardAction.vue';
import PropertyArt from '../components/PropertyArt.vue';
import PropertyEffects from '../components/PropertyEffects.vue';
import { TILE_CARDS, PLAYER_CARDS } from '../card-targets';
import { RESPONSE_CARDS } from '../anime-cards';
import { cardEffect, cardSummary } from '../card-summary';
import CardTargetPicker from '../components/CardTargetPicker.vue';
import ContentCard from '../components/ContentCard.vue';
import ChoiceCard from '../components/ChoiceCard.vue';
import HandSlots from '../components/HandSlots.vue';
import CardReveal from '../components/CardReveal.vue';
import ActivityDialog from '../components/activities/ActivityDialog.vue';
import { ACTIVITY_HINTS, activityArt } from '../activity-art';
import ContentChoice from '../components/ContentChoice.vue';
import TradeEditor from '../components/TradeEditor.vue';
import Rules from '../components/Rules.vue';
import SaveArchive from '../components/SaveArchive.vue';
import RecoverySeats from '../components/RecoverySeats.vue';
import PublicLeaderboard from '../components/PublicLeaderboard.vue';
import RoomHistory from '../components/RoomHistory.vue';
import ChatComposer from '../components/ChatComposer.vue';
import { preloadChatEmojis } from '../chat-emojis';
import LiveRecords from '../components/LiveRecords.vue';
import PlayerText from '../components/PlayerText.vue';
import CharacterPawn from '../components/CharacterPawn.vue';
import PropertyGrade from '../components/PropertyGrade.vue';
import AvatarPicker from '../components/AvatarPicker.vue';
import '../game-room.css';
import '../archive.css';
import '../modern-room.css';
import '../lobby-room.css';
import '../responsive-room.css';
import '../desktop-room.css';
import '../town/layout.css';

const props = withDefaults(defineProps<{ spectator?: boolean }>(), { spectator: false });
const route = useRoute();
const origin = window.location.origin;
const game = useGameStore();
const modal = ref<'tools' | 'rules' | 'bankruptcy' | 'surrender' | 'save' | 'trade' | 'avatar' | 'rename' | 'card' | 'choice' | 'defense' | 'decision' | 'assets' | 'more' | 'workbench' | null>(null);
const canSurrender = computed(() => !props.spectator && !!game.me && !game.me.bankrupt && game.room?.status === 'playing' && !game.room.recoveryPending && game.connection === 'online' && !game.busy && !game.settling && !game.opening);
/** 无入参，二次确认后发送本人投降命令，成功关闭确认框，失败保留提示，无返回值。 */
async function surrender(): Promise<void> {
  if (!canSurrender.value) return;
  if (await game.act({ type: 'surrender' }) && modal.value === 'surrender') modal.value = null;
}
const nickname = ref('');
const botDifficulty = ref<BotDifficulty>('normal');
const botLevels = (Object.keys(BOT_DIFFICULTY_LABELS) as BotDifficulty[]).map(value => ({ value, label: BOT_DIFFICULTY_LABELS[value] }));
const canRename = computed(() => !props.spectator && !!game.me && game.connection === 'online' && !game.busy && !game.settling && !game.room?.recoveryPending);
/** 无入参，使用本人当前昵称打开改名弹窗，无返回值。 */
function openRename(): void {
  if (!game.me || props.spectator) return;
  nickname.value = game.me.name; modal.value = 'rename';
}
/** 无入参，通过现有命令保存本人昵称；成功后记住下次入房昵称并关闭弹窗。 */
async function saveNickname(): Promise<void> {
  if (!canRename.value) return;
  const name = nickname.value.trim();
  if (await game.act({ type: 'setName', name })) {
    localStorage.setItem('dfw:nickname', name);
    if (modal.value === 'rename') modal.value = null;
    game.notify('昵称已更新');
  }
}
const selectedCard = ref<Card | null>(null);
/** 输入当前选牌，返回与完整卡面一致的统一效果及原卡故事说明。 */
const selectedCardCopy = computed(() => {
  const card = selectedCard.value;
  if (!card) return null;
  const fallback = ITEMS[card.kind].description;
  const description = card.description ?? fallback, effect = cardEffect(card);
  return { story: description !== effect ? description : '', effect };
});
const tradeEditorVersion = ref(0);
const tradeEditor = ref<InstanceType<typeof TradeEditor>>();
const submittingCard = ref(false);
const selectedTarget = ref('');
const selectedSecondTarget = ref('');
const mapPicking = ref(false);
const mapConfirmOpen = ref(false);
const fieldMapRequest = shallowRef<MapTargetRequest | null>(null);
const fieldMapOptions = computed(() => fieldMapRequest.value?.options() ?? []);
const fieldMapSelected = computed(() => fieldMapRequest.value?.selected() ?? []);
const fieldMapHint = computed(() => {
  const field = fieldMapRequest.value;
  if (!field || !town.value) return field?.label;
  const count = field.multiple ? ' · 已选 ' + fieldMapSelected.value.length + '，再点取消' : '';
  return field.label + ' · ' + fieldMapOptions.value.length + ' 处可选' + count;
});
provide(mapTargetKey, {
  /** 输入字段的实时候选与回填方法，收起表单并聚焦合法地图目标，无返回值。 */
  async open(request: MapTargetRequest): Promise<void> {
    fieldMapRequest.value = request;
    selectedTile.value = null;
    await nextTick();
    const id = request.selected()[0] ?? request.options()[0]?.id;
    if (id != null) mapView.value?.querySelector<HTMLElement>(`[data-cash-tile="${id}"]`)?.focus({ preventScroll: true });
  },
  /** 输入卸载字段的请求，只清理该字段自己的地图会话，无返回值。 */
  close(request: MapTargetRequest): void { if (fieldMapRequest.value === request) fieldMapRequest.value = null; },
});
const selectedCardActive = ref(false);
const selectedCardTurn = ref('');
const mapView = ref<HTMLElement>();
const dashboardView = ref<HTMLElement>();
const savedLayout = ref(localStorage.getItem('dfw:room-layout'));
const { town, setTown } = useBoardView();
/** 无入参，图形环境异常时仅在本次房间内回退，无返回值。 */
function townUnavailable(): void {
  town.value = false;
  game.notify('3D 棋盘暂时不可用，已切回平面地图');
}
const classicLayout = computed(() => !town.value && (savedLayout.value === null
  ? !props.spectator && window.matchMedia('(pointer: coarse)').matches
  : savedLayout.value === 'classic'));
/** 无入参，切换布局并记住本机偏好，不改变对局或当前行动，无返回值。 */
function toggleLayout(): void {
  savedLayout.value = classicLayout.value ? 'single' : 'classic';
  localStorage.setItem('dfw:room-layout', savedLayout.value);
}
const mobileQuery = window.matchMedia('(max-width: 1100px), (max-height: 579px), (pointer: coarse)');
const singleMobileViewport = ref(mobileQuery.matches);
const mobileViewport = computed(() => singleMobileViewport.value);
// 矮竖屏同时显示聊天时棋盘不足 300 像素。进房先展开地图，此后保留玩家自己的选择。
const expandedTown = ref(window.matchMedia('(orientation: portrait) and (max-height: 700px)').matches);
const spectatorMode = ref<'follow' | 'landscape'>('landscape');
const spectatorFollowing = computed(() => props.spectator && spectatorMode.value === 'follow');
const detachedDashboard = computed(() => spectatorFollowing.value || !props.spectator && mobileViewport.value);
const desktopViewport = ref({ width: window.innerWidth, height: window.innerHeight });
const desktopScale = computed(() => town.value || !isGameSession.value || props.spectator || detachedDashboard.value ? 1 : Math.min(1, desktopViewport.value.width / 1920, desktopViewport.value.height / 900));
/** 无入参，按窗口可用宽高更新两种桌面布局和弹框的比例，无返回值。 */
function resizeDesktopViewport(): void { desktopViewport.value = { width: window.innerWidth, height: window.innerHeight }; }
window.addEventListener('resize', resizeDesktopViewport);
onBeforeUnmount(() => window.removeEventListener('resize', resizeDesktopViewport));
const workbenchTab = ref<'cards' | 'ranking'>('cards');
/** 输入手牌或排行区域，打开手机更多菜单对应的详情，无返回值。 */
function openMobileWorkbench(section: 'cards' | 'ranking'): void { workbenchTab.value = section; modal.value = 'workbench'; }
watch(detachedDashboard, mobile => { if (!mobile && (modal.value === 'workbench' || modal.value === 'more')) modal.value = null; });
/** 输入可用视口匹配结果，在窄屏或低高度时切换紧凑布局；浏览器缩放与横竖屏切换沿用同一份游戏面板，无返回值。 */
function updateMobileViewport(event: MediaQueryListEvent): void { singleMobileViewport.value = event.matches; }
mobileQuery.addEventListener('change', updateMobileViewport);
onBeforeUnmount(() => mobileQuery.removeEventListener('change', updateMobileViewport));
const selectedDefense = ref('');
const selectedTile = ref<Tile | null>(null);
const tilePoint = ref<TileAnchor>();
watch(selectedTile, tile => { if (!tile) tilePoint.value = undefined; });
const rankingOpen = ref(false);
const recordMode = ref<'live' | 'history'>('live');
const townChatPending = ref(false);
const feedHidden = computed(() => town.value && detachedDashboard.value && !props.spectator && expandedTown.value
  && desktopViewport.value.height >= desktopViewport.value.width);
// 收起动态时保留新聊天提示。初次进房、恢复存档和新一局不把历史消息标为未读。
watch([() => game.room, feedHidden], ([room, hidden], [before, wasHidden]) => {
  if (!hidden || !wasHidden || !room || !before || room.gameId !== before.gameId || room.recoveryPending) {
    townChatPending.value = false;
    return;
  }
  const message = room.logs.find(entry => entry.type === 'chat' && entry.actorId !== game.me?.id);
  if (message && !before.logs.some(entry => entry.id === message.id)) townChatPending.value = true;
});
/** 无入参，展开或收起棋盘下方的动态区，有新聊天时优先展示实时记录，无返回值。 */
function toggleTownFeed(): void {
  if (townChatPending.value) recordMode.value = 'live';
  expandedTown.value = !expandedTown.value;
}
const board = ref<InstanceType<typeof Board>>();
const canChat = computed(() => !props.spectator && !!game.me && game.connection === 'online' && !game.busy && !game.room?.recoveryPending);
watch(() => game.room?.status, status => { if (status) void preloadChatEmojis(); }, { immediate: true });
/** 输入公开聊天正文与已选引用，成功切换实时记录，返回是否发送成功。 */
async function sendChat(message: string, references: ChatReference[]): Promise<boolean> {
  if (!canChat.value || !message.trim()) return false;
  const sent = await game.act({ type: 'chat', message, references });
  if (sent) recordMode.value = 'live';
  return sent;
}
/** 输入被引用的地块编号，电脑强调地块，手机将地图视野定位到该处，无返回值。 */
function locateChatTile(id: number): void { board.value?.referenceTile(id, mobileViewport.value); }
const boardAnimating = ref(false);
// 地契跟随桌面点位。进动画或切换布局时清掉旧锚点，避免挡住下一段演出。
watch([town, mobileViewport, () => !!game.cardReveals.length, boardAnimating], () => {
  if (tilePoint.value) selectedTile.value = null;
});
const activityPresenting = ref(false);
const rouletteRevealing = ref(false);
const activityPaused = computed(() => boardAnimating.value || game.settling);
const reducedActivityMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let rouletteTimer: ReturnType<typeof setTimeout> | undefined;
/** 无入参，结束轮盘判负演出并让待办弹窗接管。 */
function stopRouletteReveal(): void {
  clearTimeout(rouletteTimer);
  rouletteRevealing.value = false;
}
/** 无入参，切到后台或减少动态效果时直接交回结算。 */
function suspendRouletteReveal(): void {
  if (document.hidden || reducedActivityMotion.matches) stopRouletteReveal();
}
watch(() => ({
  activity: game.room?.activity,
  epoch: game.presentationEpoch,
  live: game.connection === 'online' && !game.room?.recoveryPending && !activityPaused.value,
}), (current, previous) => {
  const a = current.activity, before = previous.activity;
  if (!a || a.id !== before?.id || current.epoch !== previous.epoch || !current.live) {
    stopRouletteReveal();
    return;
  }
  if (!previous.live || a.kind !== 'roulette' || before.stage !== 'shot' || !a.lastShooterId || !a.settled ||
      !['payment', 'result'].includes(a.stage) || document.hidden || reducedActivityMotion.matches) return;
  rouletteRevealing.value = true;
  rouletteTimer = setTimeout(stopRouletteReveal, 800);
});
document.addEventListener('visibilitychange', suspendRouletteReveal);
reducedActivityMotion.addEventListener('change', suspendRouletteReveal);
onBeforeUnmount(() => {
  stopRouletteReveal();
  document.removeEventListener('visibilitychange', suspendRouletteReveal);
  reducedActivityMotion.removeEventListener('change', suspendRouletteReveal);
});
const awaitingJoin = ref(false);
const joining = ref(false);
const entryName = ref(localStorage.getItem('dfw:nickname') || '');
let entryGeneration = 0;
const code = computed(() => String(route.params.code));
/** 无入参，复制包含文案、房间号及入房链接的邀请内容，完成后无返回值。 */
async function inviteFriends(): Promise<void> {
  modal.value = null;
  await game.copy(`🎲 来和我一起玩《大富翁-奇迹大陆》！\n掷骰、买地、建房、收租，看看谁能成为大富翁！\n房间号：${code.value}\n点击链接加入：${origin}/room/${code.value}`);
}
const owned = computed(() => game.room?.board.filter(tile => tile.ownerId === game.me?.id) ?? []);
const allReady = computed(() => !!game.room && game.room.players.length >= RULES.minPlayers && game.room.players.every(player => player.ready && player.online));
const lobbyStatus = computed(() => {
  const players = game.room?.players ?? [];
  if (players.length < RULES.minPlayers) return '还差 ' + (RULES.minPlayers - players.length) + ' 人';
  if (allReady.value) return game.isHost ? '可以出发了' : '等待房主开始';
  const waiting = players.filter(p => !p.ready || !p.online);
  if (waiting.length === 1 && waiting[0].id === game.me?.id) return '等你准备';
  return '等 ' + waiting.length + ' 人准备';
});
/** 无入参，空位和难度面板共用当前难度与原有加人操作。 */
function addBot(): void { game.act({ type: 'addBot', botDifficulty: botDifficulty.value }); }
/** 从房间的公开行动顺序生成定位栏，不按资产或玩家加入时间重排。 */
const winner = computed(() => game.room?.players.find(p => p.id === game.room?.winnerId));
const showHand = computed(() => !town.value || !game.me?.bankrupt && (game.room?.status !== 'finished' || handCount.value > 0));
const turnSeats = computed(() => {
  const room = game.room;
  return room?.turnOrder.map(id => room.players.find(player => player.id === id)).filter(player => !!player) ?? [];
});
const previewPlayers = computed(() => Math.max(2, game.room?.players.length ?? 2));
const canPlay = computed(() => !props.spectator && !boardAnimating.value && (!game.room?.activity || game.room.activity.stage === 'payment') && game.canAct && game.canDecide && !game.room?.tradePending);
const choice = computed(() => game.privateData?.choice?.id === game.room?.pending?.id ? game.privateData?.choice : null);
const remoteConstructionChoice = computed(() => choice.value?.type === 'construction_remote');
const choiceTitle = computed(() => {
  if (remoteConstructionChoice.value) return '基建轮班 · 远程升级';
  if (choice.value?.type === 'opening_land') return '开局购地保底';
  if (town.value && choice.value?.type === 'anime_rewind') return '这次要重掷吗？';
  if (town.value && choice.value?.type === 'hand_limit') return '选择要保留的手牌';
  return choice.value?.content?.name ?? '处理当前选择';
});
watch([modal, () => choice.value?.id, () => selectedCard.value?.id], () => { fieldMapRequest.value = null; });
const defenseCards = computed(() => game.privateData?.hand.filter(card => !game.privateData?.disabledCardIds?.includes(card.id) && (card.kind === 'halfPayment' || card.kind === 'immunity' && payment.value?.type === 'rent')) ?? []);
const defenseOptions = computed(() => [{ value: '', label: '不使用道具' }, ...defenseCards.value.map(card => ({ value: card.id, label: card.name ?? ITEMS[card.kind].name }))]);
const pendingTile = computed(() => game.room?.board[game.room.pending?.tileId ?? -1]);
const payment = computed(() => game.room?.pending?.type === 'rent' || game.room?.pending?.type === 'debt' ? game.room.pending : null);
const creditor = computed(() => game.room?.players.find(player => player.id === payment.value?.creditorId));
const creditorName = computed(() => creditor.value?.name ?? '银行');
const bill = computed(() => town.value && payment.value ? {
  payment: payment.value, tile: pendingTile.value, creditor: creditor.value, cash: game.me?.cash ?? 0,
} : null);
const soulRingAvailable = computed(() => payment.value?.type === 'rent' && payment.value.amount > 0 && !payment.value.defenseResolved && (game.privateData?.soulRingRemaining ?? 0) > 0);
const noDefense = computed(() => town.value && !defenseCards.value.length && !soulRingAvailable.value);
const canTrade = computed(() => !drafting.value && canPlay.value && game.room?.pending?.type !== 'choice' && (!payment.value || payment.value.defenseResolved) && (['pre_roll', 'manage'].includes(game.room?.phase ?? '') || !!payment.value?.creditorId));
/** 根据现金及本人地产的最高银行变现能力，返回可偿债金额；与服务端清算校验一致。 */
const liquidationValue = computed(() => (game.me?.cash ?? 0) + owned.value.reduce((sum, tile) => sum + (isKamui(tile) ? 0 : propertyLiquidationValue(tile, game.room?.economy)), 0));
const canLiquidate = computed(() => canPlay.value && !!payment.value && liquidationValue.value < payment.value.amount && (!!payment.value.creditorId || owned.value.every(tile => tile.mortgaged || isKamui(tile))));
const elimination = computed(() => game.room?.players.filter(player => player.bankrupt).sort((a, b) => (a.eliminationOrder ?? 0) - (b.eliminationOrder ?? 0)) ?? []);
const archiveCode = computed(() => game.privateData?.archiveCode ?? game.session?.archiveCode ?? '');
const latestLog = computed(() => game.room?.logs[0]);
const canRoll = computed(() => !drafting.value && canPlay.value && !game.room?.recoveryPending && game.room?.status === 'playing' && game.room?.phase === 'pre_roll' && !game.room?.pending);
const isGameSession = computed(() => !!game.room && game.room.status !== 'lobby');
// 对局中的决策和演出使用同一块地图，未进局时的表单仍随页面打开。
const townStage = computed(() => town.value && isGameSession.value ? '#town-stage' : undefined);
const townReplay = shallowRef<Reveal>();
const revealPaused = computed(() => game.opening || boardAnimating.value || game.settling && !game.settlementRevealing || activityPresenting.value || rouletteRevealing.value);
// 矮竖屏揭卡时借用动态区，收牌后沿用玩家原来的展开状态，视角与聊天偏好不变。
const expandPresentation = computed(() => !props.spectator && desktopViewport.value.height <= 752
  && desktopViewport.value.height >= desktopViewport.value.width
  && (!!game.opening || !!townReplay.value || (game.cardReveals.length > 0 && !revealPaused.value)));
// 只描述正在展示的牌，下一张可能是尚未翻开的私人补给。
const townPresentation = computed(() => {
  if (!town.value) return;
  if (game.opening) return '抽签结束后按号码依次行动';
  if (revealPaused.value) return;
  const card = townReplay.value ?? game.cardReveals[0];
  if (!card) return;
  if (townReplay.value) return '回看 · ' + card.content.name;
  if (card.mode === 'play') return '使用道具 · ' + card.content.name;
  if (card.content.kind || card.content.pool === 'card') return '获得道具 · ' + card.content.name;
  return (card.content.pool === 'chance' ? '机会 · ' : '财富 · ') + card.content.name;
});
/** 输入动态或历史中的公开卡牌，返回是否由地图接管回看。实时演出优先。 */
provide('replayTownCard', (card: Reveal) => {
  if (!town.value || !isSingleScreen.value) return false;
  if (boardAnimating.value || game.opening || game.cardReveals.length) game.notify('演出结束后可以回看这张牌');
  else townReplay.value = card;
  return true;
});
watch([town, boardAnimating, () => game.cardReveals.length, () => game.room?.gameId, () => game.room?.activity, modal], () => {
  townReplay.value = undefined;
});
const isLobby = computed(() => game.room?.status === 'lobby');
const figureSeats = computed(() => town.value && game.room ? townSeats(game.room) : []);
const myFigure = computed(() => figureSeats.value.find(seat => seat.player.id === game.me?.id)?.figure);
const isSingleScreen = computed(() => isGameSession.value && !game.room?.recoveryPending);
/** 输入房间缩放比例，同步传送到 body 的弹框尺寸，无返回值。 */
watch(desktopScale, scale => document.body.style.setProperty('--room-scale', String(scale)), { immediate: true });
onBeforeUnmount(() => document.body.style.removeProperty('--room-scale'));
const hasCentralDecision = computed(() => !game.opening && !game.settling && game.canDecide && !game.room?.tradePending && !!game.room?.pending);
// 翻牌收起后还可能有地图传送、攻击或重掷。按棋盘的实际结束信号展示落地决策，避免特效盖住账单。
const decisionReady = computed(() => !game.opening && !game.settling && !game.cardReveals.length
  && (!town.value || !boardAnimating.value && !rouletteRevealing.value));
const returnToBill = computed(() => !!bill.value && hasCentralDecision.value && decisionReady.value);
const decisionTitle = computed(() => payment.value ? (bill.value && payment.value.type === 'rent' ? '支付房租' : '选择支付方式') : choice.value ? choice.value.content?.name ?? '处理当前选择' : game.room?.pending?.type === 'choice' ? '处理当前选择' : game.room?.phase === 'buy' ? '购买地产' : '升级建筑');
const decisionKey = computed(() => hasCentralDecision.value && decisionReady.value && !rouletteRevealing.value ? `${game.room?.roomId}:${game.room?.gameId}:${game.room?.pending?.id ?? game.room?.turnNumber}:${game.room?.pending?.type}:${game.room?.pending?.tileId}` : '');
const handCount = computed(() => game.privateData?.hand.length ?? 0);
/** 根据桌面布局与手牌数量返回当前页，每页三张；移动端保留完整手牌。 */
const pagedHand = computed(() => !classicLayout.value && isSingleScreen.value && !props.spectator && !detachedDashboard.value);
const phoneHand = computed(() => town.value && detachedDashboard.value && !props.spectator);
const handPage = ref(0);
const handPages = computed(() => Math.max(town.value ? 1 : 2, Math.ceil(handCount.value / 3)));
const visibleHand = computed(() => pagedHand.value ? game.privateData?.hand.slice(handPage.value * 3, handPage.value * 3 + 3) : game.privateData?.hand);
const peekId = ref('');
/** 输入手牌与指针或焦点事件，桌面悬停和键盘聚焦时预览，无返回值。 */
function peekCard(card: Card, event: PointerEvent | FocusEvent): void {
  if (!town.value || !pagedHand.value) return;
  if (event instanceof PointerEvent ? event.pointerType === 'mouse' : (event.currentTarget as Element).matches(':focus-visible')) peekId.value = card.id;
}
const handPeek = computed(() => town.value && pagedHand.value && !modal.value
  ? visibleHand.value?.find(card => card.id === peekId.value) : undefined);
// 切换棋盘、对局或手牌页时，不把上个视图的卡片预览带过来。
watch([town, detachedDashboard, () => game.room?.gameId], () => { rankingOpen.value = false; });
watch([visibleHand, modal], () => { peekId.value = ''; });
/** 输入剩余页数，卡牌减少时将页码收回有效范围，无返回值。 */
watch(handPages, pages => { handPage.value = Math.min(handPage.value, pages - 1); });

const liveSelectedTile = computed(() => selectedTile.value ? game.room?.board[selectedTile.value.id] : null);
// 显示棋盘顺序距离，和数格工具一致，不预测路障、传送门或卡牌结果。
const tileDistance = computed(() => {
  const room = game.room, tile = liveSelectedTile.value;
  if (!room || !tile) return;
  const actor = room.players.find(player => player.id === room.turnOrder[room.turnIndex]);
  if (!actor) return;
  const steps = (tile.id - actor.position + room.board.length) % room.board.length;
  const who = actor.id === game.me?.id ? '你' : seatName(actor);
  return steps ? who + '顺行 ' + steps + ' 格' : who + '在这里';
});
const townInspection = computed(() => {
  if (!town.value) return;
  if (liveSelectedTile.value) return liveSelectedTile.value.id;
  if (mapTargeting.value && mapConfirmOpen.value) return targetTileId.value ?? undefined;
  if (decisionReady.value && (modal.value === 'decision' || modal.value === 'defense')) return pendingTile.value?.id;
});
const selectedFlagOwner = computed(() => game.room?.board[0]?.type === 'supply' && liveSelectedTile.value
  ? game.room.players.find(p => !p.bankrupt && p.startPosition === liveSelectedTile.value!.id) : undefined);
const selectedTileOwner = computed(() => game.room?.players.find(player => player.id === liveSelectedTile.value?.ownerId));
/** 根据详情地产及当前付款状态，返回本人是否可抵押或赎回；沿用资产页的归属、时机和现金限制。 */
const canManageSelectedProperty = computed(() => {
  const tile = liveSelectedTile.value;
  return canPlay.value && game.room?.pending?.type !== 'choice' && (!payment.value || payment.value.defenseResolved)
    && tile?.type === 'property' && !isKamui(tile) && tile.ownerId === game.me?.id
    && (!tile.mortgaged || !payment.value && (game.me?.cash ?? 0) >= redeemCost(tile));
});
const turnIdentity = computed(() => `${game.room?.roomId ?? code.value}:${game.room?.gameId}:${game.room?.turnNumber}`);
/** 根据普通主动次数和卍解剩余额度，返回当前是否可以准备使用手牌。 */
const canPrepareCard = computed(() => !game.opening && !game.room?.activity && !boardAnimating.value && !game.settling && !props.spectator && game.room?.status === 'playing' && game.isMyTurn && game.room.phase === 'pre_roll' && !game.room.pending && !game.room.tradePending && (!game.privateData?.activeCardUsed || game.privateData?.bankaiActive && (game.privateData.bankaiRemaining ?? 0) > 0));
/** 输入本人手牌，只使用私人快照中已有的禁用标记，返回是否在立体手牌栏标注受限。 */
function restricted(card: Card): boolean {
  return town.value && !!game.privateData?.disabledCardIds?.includes(card.id);
}
/** 输入本人卡牌，依据手牌数量提示已有的弃牌消耗，不改变出牌许可或判定。 */
function handCost(card: Card): string {
  if (!town.value) return '';
  if (card.kind === 'fusion' && handCount.value < 3) return '还需 ' + (3 - handCount.value) + ' 张手牌作为融合材料。';
  if ((card.kind === 'recycle' || card.kind === 'createBuild') && handCount.value === 1) return '还需 1 张其他手牌用于弃置，建议先保留这张牌。';
  return '';
}
/** 输入手牌，返回受限、材料或响应时机的角标，普通主动牌留空。 */
function handBadge(card: Card): string {
  if (!town.value) return '';
  if (restricted(card)) return '受限';
  if (handCost(card)) return '缺材料';
  return RESPONSE_CARDS.includes(card.kind) && card.kind !== 'deathReturn' ? '响应' : '';
}
const drafting = computed(() => !!selectedCard.value && selectedCardActive.value && !restricted(selectedCard.value));
const mapChoice = computed(() => choice.value && ['free_upgrade', 'full_upgrade', 'self_destroy', 'opponent_destroy'].includes(choice.value.type) ? choice.value : null);
const targetKind = computed(() => mapChoice.value ? 'tile' : drafting.value && TILE_CARDS.includes(selectedCard.value!.kind) ? 'tile' : drafting.value && PLAYER_CARDS.includes(selectedCard.value!.kind) ? 'player' : null);
const foldCardStory = computed(() => town.value && (mobileViewport.value || (drafting.value && !!targetKind.value)));
const targeting = computed(() => targetKind.value !== null && (modal.value === 'card' || modal.value === 'choice'));
const mapTargeting = computed(() => mapPicking.value && targeting.value && targetKind.value === 'tile' && !game.settling && !game.cardReveals.length);
// 竖屏地图点选临时借用聊天区。回到列表、取消或出牌后恢复原来的布局。
watch(() => mapTargeting.value || !!fieldMapRequest.value, (picking, _, onCleanup) => {
  if (!picking || !town.value || expandedTown.value || !detachedDashboard.value ||
    desktopViewport.value.width > desktopViewport.value.height) return;
  expandedTown.value = true;
  onCleanup(() => { expandedTown.value = false; });
});
const eligibleTiles = computed(() => targetKind.value === 'tile' ? game.room?.board.filter(tile => !tileReason(tile)).map(tile => tile.id) ?? [] : []);
/** 输入当前牌型及公开玩家，返回满足闷棍前后三格、暗影步前后六格、上限与服刑规则的目标。 */
const eligiblePlayers = computed(() => targetKind.value === 'player' ? game.room?.players.filter(player => {
  const kind = selectedCard.value?.kind;
  const distance = Math.abs(player.position - (game.me?.position ?? 0));
  return !player.bankrupt && (['blast', 'jail', 'swapAny'].includes(kind ?? '') || player.id !== game.me?.id)
    && (kind !== 'swap' || !player.jailed) && (kind !== 'sap' || Math.min(distance, (game.room?.board.length ?? 0) - distance) <= 3)
    && (kind !== 'shadowstep' || Math.min(distance, (game.room?.board.length ?? 0) - distance) <= 6)
    && (kind !== 'reaper' || (player.handLimit ?? 6) > 1 && (game.me?.handLimit ?? 6) > 1);
}).map(player => player.id) ?? [] : []);
const targetTileId = computed(() => targetKind.value === 'tile' && selectedTarget.value !== '' ? Number(selectedTarget.value) : null);
/** 输入当前目标及房间状态，返回玩家昵称或包含地块编号、当前归属的土地名称。 */
const targetLabel = computed(() => {
  if (targetKind.value !== 'tile') return game.room?.players.find(player => player.id === selectedTarget.value)?.name ?? '';
  const tile = targetTileId.value == null ? null : game.room?.board[targetTileId.value];
  if (!tile) return '';
  const owner = game.room?.players.find(player => player.id === tile.ownerId)?.name ?? (tile.type === 'property' ? '无主地产' : '公共地块');
  return `${tile.name} · ${tile.id}号 · 归属：${owner}${tile.type === 'property' ? ` · ${tile.level}级` : ''}`;
});
const targetHint = computed(() => {
  if (mapChoice.value) return ({ free_upgrade: '选择自己的未抵押、未满级且本回合未升级地产。', full_upgrade: '选择自己的未抵押、未满级且本回合未升级地产，确认后免费直升 3 级。', self_destroy: '选择自己的有建筑地产，确认后摧毁全部建筑。', opponent_destroy: '选择对手的一块有建筑地产，确认后摧毁全部建筑，土地产权保留。' } as Record<string, string>)[mapChoice.value.type];
  if (!targeting.value) return '';
  const rules: Partial<Record<Card['kind'], string>> = { shield: `选择没有护盾的自家地产，添加 ${selectedCard.value?.parameters?.charges ?? 1} 层护盾。`, exchange: '选择现金足以支付交换价的对手地产，最低为地价。', blackhole: '选择有附加效果的地产。', homeTeleport: '选择自家地产。', sap: '选择前后3格内的1名对手，含同格。', slow: '选择1名对手。', reaper: '选择手牌上限大于1的对手，双方上限永久各减1。', shadowstep: '选择前后6格内的另一名玩家，含同格。', swapAny: '选择2名不同玩家，可含自己。', barrier: '选择前后6格内无路障的地块，不含当前格。', demolish: '选择对手有建筑的地产。', fullDemolish: '选择对手有建筑的地产。', swap: '选择未服刑的对手。', steal: '选择1名对手。', blast: '选择1名玩家，可选自己。', jail: '选择1名玩家，可选自己。' };
  return rules[selectedCard.value!.kind] ?? cardEffect(selectedCard.value!);
});
/** 输入房间地块与玩家，返回合法地块及带禁用原因的玩家；地块携带价格和建筑插画。 */
const dialogTargets = computed(() => {
  if (targetKind.value === 'player') return (game.room?.players ?? []).map(player => ({ id: player.id, name: `${player.name}${player.id === game.me?.id ? '（我）' : ''}`, detail: ['swap', 'swapAny', 'shadowstep', 'sap'].includes(selectedCard.value?.kind ?? '') ? `位置：${game.room?.board[player.position]?.name ?? player.position} · ${player.position}号${player.jailed ? ' · 服刑中' : ''}` : `现金 ¥${player.cash.toLocaleString()} · 手牌 ${player.cardCount ?? '—'}`, avatarId: player.avatarId, color: player.color, reason: eligiblePlayers.value.includes(player.id) ? '' : player.bankrupt ? '该玩家已破产' : player.id === game.me?.id ? '不能选择自己' : selectedCard.value?.kind === 'sap' ? '目标不在前后3格内' : selectedCard.value?.kind === 'shadowstep' ? '目标不在前后6格内' : '不满足本牌的上限或服刑条件' })).sort((a, b) => Number(!!a.reason) - Number(!!b.reason));
  if (targetKind.value === 'tile') return (game.room?.board ?? []).filter(tile => eligibleTiles.value.includes(tile.id)).map(tile => ({ id: String(tile.id), name: `${tile.name}${hasPropertyEffects(tile, game.room?.constructionEffects) ? ' ✦' : ''} · ${tile.id}号`, detail: tile.type === 'property' ? `归属：${game.room?.players.find(p => p.id === tile.ownerId)?.name ?? '无主地产'} · ${tile.level}级${tile.mortgaged ? ' · 抵押' : ''}` : '公共地块', color: game.room?.players.find(p => p.id === tile.ownerId)?.color, tile }));
  return [];
});
const canEndTurn = computed(() => !drafting.value && canPlay.value && game.room?.phase === 'manage' && !game.room.pending);
const tradeReminder = computed(() => {
  const trade = game.privateData?.trade;
  if (!trade) return '';
  const other = game.room?.players.find(player => player.id === (trade.fromId === game.me?.id ? trade.toId : trade.fromId));
  return trade.toId === game.me?.id ? `收到 ${other?.name ?? '玩家'} 的报价` : `等待 ${other?.name ?? '玩家'} 回应`;
});
/** 根据私人快照返回发起人最近的交易结果，有待回应报价时隐藏。 */
const tradeFeedback = computed(() => game.privateData?.trade ? null : game.privateData?.tradeRejection || game.privateData?.tradeAcceptance);
const showMyTurn = computed(() => !game.opening && !props.spectator && game.connection === 'online' && game.room?.status === 'playing' && !game.room.recoveryPending && !game.room.pausedReason && game.isMyTurn);
useTurnSound(() => showMyTurn.value ? turnIdentity.value : null);
let privateAudioBaseline = false;
watch(() => game.connection, state => { if (state !== 'online') privateAudioBaseline = true; }, { flush: 'sync' });
watch(() => game.privateData, (next, previous) => {
  if (!next || game.connection !== 'online' || props.spectator || game.room?.recoveryPending) return;
  if (privateAudioBaseline || !previous || next.playerId !== previous.playerId) { privateAudioBaseline = false; return; }
  if (next.activeCardUsed && !previous.activeCardUsed) playSound('magic');
  else if ((next.notice && next.notice.id !== previous.notice?.id) || next.hand.some(card => !previous.hand.some(before => before.id === card.id))) playSound('card');
});

/** 输入当前地块，返回无法选为道具目标的原因；空字符串表示合法。 */
function tileReason(tile: Tile): string {
  if (mapChoice.value) return mapChoice.value.tileIds.includes(tile.id) ? '' : '该地块不在本次选择的合法目标中，请点击高亮地产。';
  if (isKamui(tile)) return '神威空间中的地产无法操作或施加效果。';
  const kind = selectedCard.value?.kind;
  if (['shield', 'exchange', 'blackhole', 'homeTeleport'].includes(kind ?? '')) {
    if (tile.type !== 'property') return '请选择普通地产。';
    if (kind === 'shield') return tile.ownerId !== game.me?.id ? '请选择自家地产。' : tile.demolitionShield ? '该地产已有护盾。' : '';
    if (kind === 'homeTeleport') return tile.ownerId === game.me?.id ? '' : '请选择自家地产。';
    if (kind === 'exchange') {
      if (!tile.ownerId || tile.ownerId === game.me?.id) return '请选择对手地产。';
      const rent = baseRentFor(tile, game.room?.economy);
      const adjustedRent = Number(BigInt(rent) * BigInt(100 + (tile.permanentRentPercent ?? 0)) / 100n);
      const price = Math.max(tile.price, adjustedRent);
      return (game.me?.cash ?? 0) < price ? `现金不足，交换价为 ¥${price.toLocaleString('zh-CN')}。` : '';
    }
    if (kind === 'blackhole') return hasPropertyEffects(tile, game.room?.constructionEffects) ? '' : '该地产没有附加效果。';
    return '';
  }
  if (['demolish', 'fullDemolish'].includes(selectedCard.value?.kind ?? '')) return tile.ownerId && tile.ownerId !== game.me?.id && !game.room?.players.find(p => p.id === tile.ownerId)?.bankrupt && tile.level > 0 ? '' : '拆房需要选择未破产对手有建筑的地产。';
  if (selectedCard.value?.kind === 'barrier') {
    const size = game.room?.board.length ?? 1;
    const forward = (tile.id - (game.me?.position ?? 0) + size) % size;
    const distance = Math.min(forward, size - forward);
    if (distance < 1 || distance > 6) return '路障只能放在附近 6 格内的地块（前后各 6 格，不含当前格）。';
    return tile.barrier ? '这个地块已有路障，请选择其他地块。' : '';
  }
  return '当前道具不需要选择地块。';
}
watch(() => game.room?.activity?.id, id => { if (id) { modal.value = null; selectedTile.value = null; } });
watch(() => choice.value?.id, id => {
  selectedTarget.value = '';
  mapPicking.value = false;
  if (id && (choice.value?.type.startsWith('construction_') || choice.value?.type.startsWith('cross_'))) { clearCard(); modal.value = 'choice'; return; }
  if (id) { const fromCard = modal.value === 'card' && ['bankai', 'freeUpgrade', 'fullUpgrade', 'recycle', 'discover', 'projection'].includes(selectedCard.value?.kind ?? ''); clearCard(); selectedTile.value = null; if (fromCard) modal.value = 'choice'; }
  else if (modal.value === 'choice') modal.value = null;
});
watch([turnIdentity, canPrepareCard, () => game.privateData?.hand], () => {
  if (selectedCard.value && (selectedCardTurn.value !== turnIdentity.value || !game.privateData?.hand.some(card => card.id === selectedCard.value?.id) || selectedCardActive.value && !canPrepareCard.value && !(selectedCard.value.projected && selectedCard.value.expiresAtTurn === game.room?.turnNumber && game.isMyTurn && game.room?.phase === 'pre_roll' && !game.room.pending) && !(selectedCard.value.kind === 'deathReturn' && canLiquidate.value && payment.value?.defenseResolved) && !submittingCard.value)) clearCard();
});
watch([eligibleTiles, eligiblePlayers], () => {
  if (selectedTarget.value && !(targetKind.value === 'tile' ? eligibleTiles.value.includes(Number(selectedTarget.value)) : eligiblePlayers.value.includes(selectedTarget.value))) {
    selectedTarget.value = ''; game.notify('原目标已不可用，请重新选择高亮目标。');
  }
  if (selectedSecondTarget.value && (!eligiblePlayers.value.includes(selectedSecondTarget.value) || selectedSecondTarget.value === selectedTarget.value)) selectedSecondTarget.value = '';
});
/** 输入窗口及目标类型，离开目标选择流程时恢复普通地图，无返回值。 */
watch([modal, targetKind], () => { if (!targeting.value || targetKind.value !== 'tile') mapPicking.value = false; });
// 收起地图弹窗后，摘要仍说明正在处理的地块和金额。按钮只重新打开选择，不直接扣款。
const pendingReminder = computed(() => {
  const pending = game.room?.pending;
  if (!town.value || !pending || !hasCentralDecision.value) return;
  if (pending.type === 'choice') return { text: choiceTitle.value, action: '继续选择' };
  const tile = pendingTile.value?.name ?? '地产';
  const price = '¥' + pending.amount.toLocaleString();
  if (pending.type === 'buy') return { text: '购买' + tile + ' · ' + price, action: '购地选项' };
  if (pending.type === 'upgrade') return { text: '升级' + tile + ' · ' + price, action: '升级选项' };
  const fee = pending.type === 'rent' ? tile + '房租' : '待付费用';
  return { text: fee + ' · ' + price, action: '查看账单' };
});
const actionStatus = computed(() => {
  if (game.connection !== 'online') return '正在连接';
  if (game.room?.pausedReason) return '等待重连';
  if (game.room?.status === 'finished') return '本局结束';
  if (town.value && game.busy) return '处理中…';
  if (game.room?.tradePending) return '交易中';
  if (game.room?.activity && game.room.activity.stage !== 'payment') return '角落活动进行中';
  if (drafting.value) return '准备出牌';
  if (pendingReminder.value) return pendingReminder.value.text;
  if (game.room?.pending?.type === 'choice') return game.canDecide ? '需要你确认' : '等待选择';
  if (game.room?.pending && game.canDecide) return '需要你确认';
  if (town.value && canRoll.value && game.me?.blueBindTurns) return '蓝银缠绕 · 本回合跳过移动';
  if (canRoll.value) return '轮到你了';
  const labels: Record<string, string> = { pre_roll: '准备掷骰', buy: '购买地产', upgrade: '升级建筑', rent: town.value ? '支付房租' : '支付路费', debt: '处理费用', manage: '管理资产' };
  return labels[game.room?.phase ?? 'pre_roll'] ?? '等待行动';
});

/** 输入当前房间路由，保留原身份并重新连接；新玩家等待主动加入，观战直接申请会话。 */
async function enter(): Promise<void> {
  const generation = ++entryGeneration;
  awaitingJoin.value = false; joining.value = false;
  clearCard(); selectedTile.value = null; recordMode.value = 'live';
  game.disconnect();
  try {
    const saved = readSession(code.value, props.spectator);
    if (!saved && !props.spectator) { awaitingJoin.value = true; return; }
    const value = saved ?? await game.enter('spectate', code.value);
    if (generation === entryGeneration) game.connect(value);
  } catch (error) { if (generation === entryGeneration) game.fatalError = error instanceof Error ? error.message : '无法进入房间'; }
}
/** 无入参，主动提交昵称并加入当前邀请房间；提交期间忽略重复操作，无返回值。 */
async function joinInvitation(): Promise<void> {
  if (joining.value || !awaitingJoin.value || props.spectator) return;
  const generation = ++entryGeneration;
  joining.value = true; game.fatalError = '';
  try {
    localStorage.setItem('dfw:nickname', entryName.value);
    const value = readSession(code.value) ?? await game.enter('join', code.value, entryName.value);
    if (generation === entryGeneration) { awaitingJoin.value = false; game.connect(value); }
  } catch (error) { if (generation === entryGeneration) game.fatalError = error instanceof Error ? error.message : '无法进入房间'; }
  finally { if (generation === entryGeneration) joining.value = false; }
}
watch([code, () => props.spectator], enter, { immediate: true });
watch(() => payment.value?.id, () => { selectedDefense.value = ''; if (modal.value === 'bankruptcy') modal.value = null; });
watch([() => payment.value?.id, () => payment.value?.defenseResolved], () => { if (modal.value === 'defense') { if (!payment.value) modal.value = null; else if (payment.value.defenseResolved) openDecision(); } });
/** 新的本人待办打开临时决策弹窗，同一事项的同步不重复打开，关闭后可从行动栏继续。 */
watch([decisionKey, () => choice.value?.id], ([key], [previousKey]) => {
  if (!key) { if (modal.value === 'decision') modal.value = null; return; }
  if (key !== previousKey) { selectedTile.value = null; openDecision(); }
  else if (modal.value === 'decision' && choice.value) modal.value = 'choice';
});
/** 无入参，打开当前本人待办并返回列表选择，已同步的私人选择复用原弹窗，无返回值。 */
function openDecision(): void {
  if (!hasCentralDecision.value || game.cardReveals.length) return;
  stopRouletteReveal();
  void switchTargetMode(false);
  modal.value = choice.value ? 'choice' : payment.value && !payment.value.defenseResolved ? 'defense' : 'decision';
}
/** 无入参，离开资产或报价时回到本人尚未处理的账单，不替玩家确认支付，无返回值。 */
function closeFinance(): void {
  if (modal.value === 'trade') tradeEditorVersion.value++;
  if (returnToBill.value) openDecision();
  else modal.value = null;
}
/** 输入本人收到的报价 ID，新报价打开交易弹窗，同一报价同步不重复打开；结束后收起窗口。 */
watch(() => !props.spectator && game.privateData?.trade?.toId === game.me?.id ? game.privateData?.trade?.id : null, (id, previousId) => {
  if (id && id !== previousId) { selectedTile.value = null; modal.value = 'trade'; }
  else if (!id && previousId && modal.value === 'trade') modal.value = null;
}, { immediate: true });
onBeforeUnmount(() => { entryGeneration++; game.disconnect(); });

/** 输入区域标识，打开对应弹窗或滚动到已展示的区域，不切换主体内容。 */
async function openWorkbench(section: 'assets' | 'trade' | 'choice' | 'history'): Promise<void> {
  if (section === 'trade' || section === 'choice' || section === 'assets') { modal.value = section; return; }
  if (section === 'history') { rankingOpen.value = false; recordMode.value = 'history'; }
  await nextTick();
  (detachedDashboard.value ? dashboardView.value : mapView.value)?.querySelector('.dashboard-records')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** 无入参，按详情中地产的最新归属打开交易并勾选该房产；不可交易时保留详情，无返回值。 */
function tradeSelectedProperty(): void {
  if (!canTrade.value || !liveSelectedTile.value || !tradeEditor.value?.selectProperty(liveSelectedTile.value.id)) return;
  selectedTile.value = null;
  modal.value = 'trade';
}

/** 无入参，按详情地产的最新抵押状态执行抵押或赎回；保留详情并由房间快照更新金额，无返回值。 */
async function manageSelectedProperty(): Promise<void> {
  const tile = liveSelectedTile.value;
  if (!tile || !canManageSelectedProperty.value) return;
  await game.act({ type: tile.mortgaged ? 'redeem' : 'mortgage', tileId: tile.id });
}

const fullscreenActive = ref(!!document.fullscreenElement);
/** 无入参，同步全屏状态；退出浏览器全屏时释放方向锁并保留当前观战布局，无返回值。 */
function syncFullscreen(): void {
  const exited = fullscreenActive.value && !document.fullscreenElement;
  fullscreenActive.value = !!document.fullscreenElement;
  if (exited && props.spectator) screen.orientation?.unlock?.();
}
document.addEventListener('fullscreenchange', syncFullscreen);
onBeforeUnmount(() => { document.removeEventListener('fullscreenchange', syncFullscreen); if (props.spectator) screen.orientation?.unlock?.(); });
/** 无入参，切换玩家页面的浏览器全屏；失败时提示兼容方式，无返回值。 */
async function fullscreen(): Promise<void> {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
  catch { game.notify('当前浏览器不支持全屏，请使用浏览器全屏或投屏功能。'); }
}
/** 输入观战模式及可选全屏请求，切换跟随或全图；仅显式全屏时锁定横屏，无返回值。 */
async function switchSpectatorView(mode: 'follow' | 'landscape', fullscreen = false): Promise<void> {
  spectatorMode.value = mode;
  if (mode === 'follow') {
    screen.orientation?.unlock?.();
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => game.notify('请使用浏览器退出全屏。'));
    return;
  }
  if (!fullscreen) return;
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); }
  catch { game.notify('已切换完整地图，当前浏览器不支持自动全屏，可横放手机观看。'); return; }
  const orientation = screen.orientation as ScreenOrientation & { lock?: (value: 'landscape') => Promise<void> };
  try { if (orientation?.lock) await orientation.lock('landscape'); else if (window.innerHeight > window.innerWidth) game.notify('请横放手机，查看完整地图。'); }
  catch { if (window.innerHeight > window.innerWidth) game.notify('当前设备不支持自动横屏，请横放手机观看。'); }
}
/** 无入参，切换观战全屏；退出全屏时保留单屏地图，无返回值。 */
async function toggleSpectatorFullscreen(): Promise<void> {
  if (document.fullscreenElement) {
    screen.orientation?.unlock?.();
    await document.exitFullscreen().catch(() => game.notify('请使用浏览器退出全屏。'));
  } else await switchSpectatorView('landscape', true);
}
/** 输入本人手牌，在窗口中查看或准备使用；付款防御复用当前费用窗口。 */
function chooseCard(card: Card): void {
  if (game.settling) return;
  if (selectedCard.value?.id === card.id) { modal.value = 'card'; return; }
  if (payment.value && !payment.value.defenseResolved && defenseCards.value.some(value => value.id === card.id)) { selectedDefense.value = card.id; modal.value = 'defense'; return; }
  if (choice.value || game.privateData?.trade || game.busy) { game.notify('请先处理当前选择或报价。'); return; }
  selectedCard.value = card; selectedTarget.value = ''; selectedSecondTarget.value = ''; mapPicking.value = false; selectedTile.value = null;
  selectedCardActive.value = ((canPrepareCard.value || !!card.projected && card.expiresAtTurn === game.room?.turnNumber && game.isMyTurn && game.room?.phase === 'pre_roll' && !game.room?.pending) && !RESPONSE_CARDS.includes(card.kind)) || card.kind === 'deathReturn' && canLiquidate.value && !!payment.value?.defenseResolved;
  selectedCardTurn.value = turnIdentity.value; modal.value = 'card';
}
/** 无入参，取消本地选牌并关闭其窗口，不消费手牌或主动次数。 */
function clearCard(): void { submittingCard.value = false; selectedCard.value = null; selectedCardActive.value = false; selectedTarget.value = ''; selectedSecondTarget.value = ''; mapPicking.value = false; if (modal.value === 'card') modal.value = null; }
/** 输入成功使用的牌型，免费升级及风险道具接续服务端选择，其他道具结束选牌。 */
function cardUsed(kind: Card['kind']): void { clearCard(); if (choice.value?.type.startsWith('construction_') || choice.value?.type.startsWith('cross_')) { modal.value = 'choice'; return; } if (['bankai', 'recycle', 'discover', 'projection'].includes(kind) && choice.value) { modal.value = 'choice'; return; } if (['freeUpgrade', 'fullUpgrade'].includes(kind) && ['free_upgrade', 'full_upgrade'].includes(choice.value?.type ?? '') || kind === 'gamble' && choice.value?.type === 'gamble') modal.value = 'choice'; }
/** 无入参，取消选牌时在小屏回到手牌列表，方便重选。提交成功仍直接回到棋盘。 */
function cancelSelection(): void {
  clearCard();
  if (phoneHand.value && !modal.value) openMobileWorkbench('cards');
}
/** 输入目标标识和玩家槽位，按原规则更新选择；确认按钮才发送命令。 */
function selectDialogTarget(id: string, slot: 1 | 2 = 1): void {
  if (targetKind.value === 'tile') { const tile = game.room?.board[Number(id)]; if (tile) selectTile(tile); }
  else if (slot === 2 && selectedCard.value?.kind === 'swapAny') { if (game.canAct && eligiblePlayers.value.includes(id) && id !== selectedTarget.value) selectedSecondTarget.value = id; }
  else { selectPlayer(id); if (selectedSecondTarget.value === selectedTarget.value) selectedSecondTarget.value = ''; }
}
/** 输入是否地图点选，保留目标与地图视野，收起确认框并交还地图键盘焦点，无返回值。 */
async function switchTargetMode(picking: boolean): Promise<void> {
  mapConfirmOpen.value = false;
  mapPicking.value = picking;
  if (!picking) return;
  selectedTile.value = null;
  await nextTick();
  const id = targetTileId.value ?? eligibleTiles.value[0];
  if (id == null || !mapTargeting.value) return;
  mapView.value?.querySelector<HTMLElement>(`[data-cash-tile="${id}"]`)?.focus({ preventScroll: true });
}
/** 无入参，关闭地图确认框后继续点选，列表模式收起窗口，无返回值。 */
function closeTargetPicker(): void { if (mapPicking.value) void switchTargetMode(true); else modal.value = null; }
/** 无入参，点选途中回到列表保留当前目标，收起选牌窗口后也能从主按钮继续。 */
function resumeDecision(): void {
  if (mapTargeting.value) { void switchTargetMode(false); return; }
  if (drafting.value) { modal.value = 'card'; return; }
  openDecision();
}
/** 输入地图地块、可选的地图内点击坐标，选择目标或打开地契，不提交游戏命令。 */
function selectTile(tile: Tile, point?: TileAnchor): void {
  if (fieldMapRequest.value) {
    if (!fieldMapOptions.value.some(option => option.id === tile.id)) { game.notify('该地块不在当前字段的可选范围内，请选择高亮地块。'); return; }
    if (game.canAct) {
      const request = fieldMapRequest.value;
      request.select(tile.id);
      if (!request.multiple) fieldMapRequest.value = null;
    }
    return;
  }
  if (!targeting.value) {
    tilePoint.value = town.value && !mobileViewport.value ? point : undefined;
    selectedTile.value = tile;
    return;
  }
  if (targetKind.value === 'player') { game.notify('正在使用玩家道具，请点击排行榜的玩家姓名或头像。'); return; }
  const reason = tileReason(tile);
  if (reason) { game.notify(reason); return; }
  if (game.canAct) {
    selectedTarget.value = String(tile.id);
    if (mapTargeting.value) mapConfirmOpen.value = true;
  }
}
/** 输入排行榜玩家身份，选择合法道具目标；确认按钮才发送命令。 */
function selectPlayer(id: string): void {
  if (targetKind.value !== 'player') return;
  if (!eligiblePlayers.value.includes(id)) { game.notify(['blast', 'jail'].includes(selectedCard.value?.kind ?? '') ? '请选择未破产玩家，可以选择自己。' : selectedCard.value?.kind === 'swap' ? '请选择未破产、未服刑的其他玩家。' : '请选择未破产的其他玩家。'); return; }
  if (game.canAct) selectedTarget.value = id;
}
/** 输入地图规模，通过原命令通道保存房主设置，选中状态由服务端快照更新。 */
async function changeMapSize(mapSize: MapSize): Promise<void> { await game.act({ type: 'setMapSize', mapSize }); }
</script>
<template>
  <div class="room-page modern-room" :class="{ 'town-session': town && isGameSession, 'spectator-page': spectator, 'spectator-follow': spectatorFollowing, 'spectator-landscape': spectator && !spectatorFollowing, 'game-session': isGameSession, 'single-screen': isSingleScreen, 'lobby-room': isLobby, 'harbor-room': isLobby && town && !holidayTheme, 'detached-dashboard': detachedDashboard, 'classic-layout': classicLayout, 'desktop-single-screen': !classicLayout && isSingleScreen && !spectator && !detachedDashboard }" :style="{ '--desktop-scale': desktopScale, '--town-background': `url(${imageUrl('/images/board/town-background.png')})`, '--holiday-background': holidayTheme ? `url(${holidayTheme.background})` : undefined }">
    <img v-if="isLobby && (!town || holidayTheme)" class="lobby-background" :src="holidayTheme?.background || imageUrl('/images/lobby-cottage.png')" alt="" fetchpriority="high" />
    <HolidayDecorations />
    <header class="site-header room-header immersive-header">
      <RouterLink :to="{ path: '/', query: route.query.holidayPreview === undefined ? {} : { holidayPreview: route.query.holidayPreview } }" aria-label="返回首页"><span v-if="isLobby" class="lobby-back">← 返回小镇</span><Logo v-else /></RouterLink>
      <button class="room-tag" aria-label="复制房间号" @click="game.copy(code)">房间 <strong>{{ code }}</strong></button>
      <nav v-if="town && isGameSession && game.room && !spectator && !game.opening" class="town-seats" aria-label="行动顺序，点击定位玩家">
        <button v-for="player in turnSeats" :key="player.id" type="button" :style="{ '--seat': player.color }"
          :disabled="player.bankrupt || boardAnimating || mapTargeting || !!fieldMapRequest"
          :aria-current="player.id === (winner?.id ?? game.room.turnOrder[game.room.turnIndex]) ? 'step' : undefined"
          :title="player.name + (player.bankrupt ? ' · 已破产' : ' · 点击定位')"
          :aria-label="'定位 ' + player.name + (player.bankrupt ? '，已破产' : '')"
          :class="{ eliminated: player.bankrupt }" @click.stop="board?.referenceTile(player.position, mobileViewport)">
          <CharacterPawn :avatar-id="player.avatarId" :color="player.color" variant="pawn" />
          <span>{{ player.id === game.me?.id ? '我' : seatName(player) }}</span>
        </button>
      </nav>
      <div v-if="isGameSession" class="room-utilities game-utilities" role="group" aria-label="游戏工具栏">
        <span class="connection-label" :class="game.connection"><i></i>{{ game.connection === 'online' ? '实时同步' : game.connection === 'connecting' ? '连接中' : '已断开' }}</span>
        <button v-if="spectator" type="button" class="button" :aria-pressed="spectatorFollowing" @click="switchSpectatorView('follow')">经典跟随</button>
        <button v-if="spectator" type="button" class="button" :aria-pressed="!spectatorFollowing" @click="switchSpectatorView('landscape')">单屏模式</button>
        <button v-if="spectator" type="button" class="button spectator-fullscreen" :aria-pressed="fullscreenActive" @click="toggleSpectatorFullscreen">{{ fullscreenActive ? '退出全屏' : '全屏' }}</button>
        <button v-if="town && detachedDashboard && !spectator" type="button" class="button town-expand"
          :aria-pressed="expandedTown" aria-controls="room-dashboard" :aria-label="expandedTown ? '显示动态与聊天' : '收起动态，展开地图'"
          :class="{ unread: townChatPending }" @click="toggleTownFeed">
          {{ expandedTown ? townChatPending ? '新消息' : '动态' : '' }}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="expandedTown ? 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5' : 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5'" /></svg>
        </button>
        <AudioSettings class="room-audio-control" />
        <button type="button" class="button layout-toggle" :aria-label="town ? '切换为平面棋盘' : '切换为立体棋盘'" :aria-pressed="town" @click="setTown(!town)">{{ town ? '3D' : '2D' }}</button>
        <button v-if="!spectator && !town" type="button" class="button layout-toggle" :aria-label="classicLayout ? '切换为单屏布局' : '切换为经典布局'" :title="classicLayout ? '当前经典布局，点击切换单屏布局' : '当前单屏布局，点击切换经典布局'" :aria-pressed="classicLayout" @click="toggleLayout"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path :d="classicLayout ? 'M3 14h18M14 4v10' : 'M9 4v16M16 4v16M9 14h7'"/></svg><span>{{ classicLayout ? '经典' : '单屏' }}</span></button>
        <button class="button game-tools-trigger" aria-label="打开游戏工具" aria-haspopup="dialog" @click="modal = 'tools'">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="m13 4 1-2h4l1 2 3 2 3-.2 2 3-1 3v4l1 3-2 3-3-.2-3 2-1 3h-4l-1-3-3-2-3 .2-2-3 1-3v-4l-1-3 2-3 3 .2Z" /><circle cx="16" cy="14.5" r="5" /></svg>
          工具
        </button>
      </div>
      <div v-else-if="isLobby" class="room-utilities" role="group" aria-label="房间工具栏">
        <button type="button" class="lobby-view" :aria-label="town ? '切换为平面棋盘' : '切换为立体棋盘'"
          :aria-pressed="town" title="仅切换自己的棋盘，开局后也可以更换" @click="setTown(!town)">
          {{ town ? '3D' : '2D' }}<span>{{ town ? ' 立体小镇' : ' 平面棋盘' }}</span>
        </button>
        <AudioSettings class="room-audio-control" />
      </div>
    </header>
    <main v-if="awaitingJoin" class="loading-page">
      <div class="entry-icon">🎲</div><h2>加入好友房间</h2><p class="muted">朋友邀请你加入房间 {{ code }}，一起开启财富派对。</p>
      <form class="panel" :aria-busy="joining" @submit.prevent="joinInvitation">
        <label class="field">你的昵称 <span class="optional">选填</span><input v-model="entryName" placeholder="今天的财富新星" autocomplete="nickname" :disabled="joining" /></label>
        <p v-if="game.fatalError" class="error-text" role="alert">{{ game.fatalError }}</p>
        <div class="button-row"><RouterLink class="button secondary" to="/">返回首页</RouterLink><RouterLink class="button secondary" :to="`/watch/${code}`">进入观战</RouterLink><button type="submit" class="button primary" :disabled="joining">{{ joining ? '正在加入…' : '加入房间' }}</button></div>
      </form>
    </main>
    <main v-else-if="!game.room" class="loading-page"><div class="entry-icon">🎲</div><h2>{{ game.fatalError ? '暂时无法进入房间' : '正在打开你的城市…' }}</h2><p class="muted" role="status">{{ game.fatalError || '连接房间，恢复最新的棋盘和玩家信息。' }}</p><p v-if="game.fatalError && game.session?.playerId" class="muted">已保留你的玩家身份，重新连接会继续尝试恢复原座位。</p><div v-if="game.fatalError" class="button-row"><RouterLink class="button secondary" to="/">返回首页</RouterLink><RouterLink v-if="!spectator" class="button primary" :to="`/watch/${code}`">进入观战</RouterLink><button class="button ghost" @click="enter">重新连接</button></div></main>
    <main v-else>
      <div v-if="game.connection !== 'online'" class="notice warning connection-notice">{{ game.fatalError || '网络连接已断开，正在自动重连。当前显示最后同步的局面。' }}<button v-if="game.connection === 'offline' || game.connection === 'replaced'" class="button small secondary" @click="enter">在此页重新连接</button></div>
      <div v-if="game.room.pausedReason" class="notice warning connection-notice">Ⅱ <PlayerText :text="game.room.pausedReason" />。对局已保存，恢复后继续当前步骤。</div>
      <RecoverySeats v-if="!spectator" />
      <section v-if="game.room.researchCandidates?.length" class="panel" aria-label="天才俱乐部公共研究"><h3>天才俱乐部 · 公共研究</h3><p class="muted">每人秘密投入0～2张手牌，或放弃；触发者额外＋1贡献。最高者胜，并列随机，仅胜者支付投入牌并自选1张UR。</p><div class="choice-card-grid"><ContentCard v-for="candidate in game.room.researchCandidates" :key="candidate.id" :content="candidate" compact thumbnail /></div></section>
      <TownWelcome v-if="isLobby && town && !holidayTheme" class="harbor-lobby" :seats="figureSeats" :me-id="game.me?.id" :paused="!!modal" @unavailable="townUnavailable" />
      <section v-if="isLobby" class="lobby-layout cottage-lobby" aria-label="房间大厅">
        <FitPanel class="lobby-fit" :disabled="mobileViewport">
        <div class="lobby-panel cottage-panel">
          <div class="lobby-settings">
          <div class="cottage-heading"><h1>好友房间 <small>{{ game.room.players.length }} / {{ RULES.maxPlayers }}</small></h1>
            <span v-if="town && !spectator" class="lobby-status" :class="{ complete: allReady }" role="status">{{ lobbyStatus }}</span>
            <button class="button secondary small" @click="inviteFriends">邀请朋友</button></div>
          <div class="lobby-seats">
            <div v-for="(player, index) in game.room.players" :key="player.id" class="lobby-seat" :class="{ 'is-me': player.id === game.me?.id, offline: !player.online }">
              <CharacterPawn :avatar-id="player.avatarId" :color="player.color" />
              <div class="seat-identity">
                <strong :style="{ color: player.color }" :title="player.name">{{ town ? seatName(player) : player.name }}</strong>
                <small>
                  <span v-if="player.botDifficulty">{{ town && mobileViewport ? BOT_DIFFICULTY_LABELS[player.botDifficulty] + ' AI' : '机器人 · ' + BOT_DIFFICULTY_LABELS[player.botDifficulty] }}</span>
                  <span v-else>{{ player.id === game.room.hostId ? '房主' : player.id === game.me?.id ? '我' : '玩家' }}{{ player.id === game.room.hostId && player.id === game.me?.id ? ' · 我' : '' }}</span>
                  <b v-if="town" :title="'本局棋子 · ' + figureSeats[index].figure.name">{{ figureSeats[index].figure.name }}</b>
                </small>
              </div>
              <span v-if="town && (!player.ready || !player.online)" class="seat-wait">{{ player.online ? '未准备' : '已离线' }}</span>
              <ReadyIcon v-else class="seat-ready" :ready="player.ready" :offline="!player.online" />
              <button v-if="game.isHost && (!player.online || player.botDifficulty) && player.id !== game.me?.id" class="seat-remove" :disabled="game.busy" :aria-label="`移出 ${player.name}`" @click="game.act({ type: 'removePlayer', playerId: player.id })">移出</button>
            </div>
            <template v-for="seat in RULES.maxPlayers - game.room.players.length" :key="`empty-${seat}`">
              <button v-if="town && seat === 1 && game.isHost && !spectator" type="button" class="lobby-seat empty seat-add"
                :aria-label="`添加${BOT_DIFFICULTY_LABELS[botDifficulty]}机器人`" :disabled="!game.canAct" @click="addBot">
                <svg viewBox="0 0 40 36" aria-hidden="true">
                  <path d="M16 11V6M3 18v5m26-5v5"/><rect x="6" y="10" width="20" height="17" rx="6"/>
                  <path d="M12 17v2m8-2v2m-6 4h4"/><circle cx="16" cy="4" r="2"/>
                  <circle cx="30" cy="26" r="8" fill="#1b8977" stroke="none"/><path d="M30 22v8m-4-4h8" stroke="white"/>
                </svg>
                <span>添加机器人</span>
              </button>
              <div v-else class="lobby-seat empty"><span v-if="!town" class="empty-seat-mark" aria-hidden="true">＋</span><span>待加入</span></div>
            </template>
          </div>
          <div class="lobby-toolbar"><div class="map-size-options" role="group" aria-label="地图大小"><button v-for="size in MAP_SIZES" :key="size.value" type="button" :class="{ selected: (game.room.mapSize ?? 'large') === size.value }" :aria-pressed="(game.room.mapSize ?? 'large') === size.value" :disabled="spectator || !game.isHost || !game.canAct" @click="changeMapSize(size.value)">{{ size.name }}<small>{{ mapLength(previewPlayers, size.value) }} 格</small></button></div><button v-if="game.me && !spectator" type="button" class="button secondary small lobby-rename" :disabled="!canRename" @click="openRename">改名</button></div>
          <div v-if="game.isHost && !spectator" class="lobby-bot-controls"><ThemedSelect v-model="botDifficulty" label="机器人难度" :options="botLevels" :disabled="!game.canAct" /><button class="button secondary small" :disabled="!game.canAct || game.room.players.length >= RULES.maxPlayers" @click="addBot">＋ 添加机器人</button></div>
          <section v-if="game.me && !spectator" class="lobby-avatar-picker" aria-label="角色形象"><AvatarPicker :figure-name="myFigure?.name" /></section>
          <div v-if="!spectator" class="lobby-controls"><div class="cottage-buttons"><button class="button" :class="game.me?.ready ? 'secondary' : 'primary'" :disabled="!game.canAct" @click="game.act({ type: 'ready', value: !game.me?.ready })">{{ game.me?.ready ? '取消准备' : '准备好了' }}</button><button v-if="game.isHost" class="button primary" :disabled="!game.canAct || !allReady" @click="game.act({ type: 'start' })">开始游戏</button></div></div>
          </div>
          <section class="lobby-chat" aria-label="房间聊天">
            <h2>房间聊天</h2><div class="lobby-chat-records"><LiveRecords :room="game.room" :token="game.session?.token" compact journal chat-only /></div>
            <ChatComposer v-if="!spectator" :room="game.room" :disabled="!canChat" :send="sendChat" :placeholder="game.connection !== 'online' ? '恢复连接后可发送消息' : '和朋友聊聊，支持表情和 @ 玩家…'" />
          </section>
        </div>
        </FitPanel>
      </section>
      <template v-else>
        <div class="game-layout immersive-layout" :class="{ 'expanded-map': town && (expandedTown || expandPresentation) }">
          <div v-if="detachedDashboard" class="mobile-turn game-board immersive-board"><div id="mobile-turn-status" class="workbench-center"></div></div>
          <section class="map-panel"><div ref="mapView" class="board-view">
            <Board ref="board" :town="town" :opening="town && game.opening" :inspect="townInspection" :covered="!!game.opening || !!townReplay || !!game.cardReveals.length || !!game.room.activity || !!liveSelectedTile && !tilePoint || !!modal && !fieldMapRequest && (!mapTargeting || mapConfirmOpen)" @unavailable="townUnavailable" :paused="!!game.cardReveals.length" :classic-layout="classicLayout" :desktop-dice="!mobileViewport" :status-target="detachedDashboard ? '#mobile-turn-status' : undefined" :dashboard-target="detachedDashboard ? '#room-dashboard' : undefined" :presentation-epoch="game.presentationEpoch" :live="game.connection === 'online' && !game.room.recoveryPending" :room="game.room" :spectator="spectator" :spectator-follow="spectatorFollowing" compact :bounded="false" :stretch="isSingleScreen" :me-id="game.me?.id" :incoming-trade="game.privateData?.trade" :decision="hasCentralDecision || drafting" :targeting="!!fieldMapRequest || mapTargeting" :target-hint="fieldMapHint ?? targetHint" :eligible-tiles="fieldMapRequest ? fieldMapOptions.map(option => option.id) : eligibleTiles" :selected-target="targetTileId" :selected-targets="fieldMapRequest ? fieldMapSelected : undefined" @view="switchSpectatorView" @select="selectTile" @animating="boardAnimating = $event" @settled="game.finishMovement">
              <template #stage><div id="town-stage" class="town-stage"></div></template>
              <template #action-status="{ presentation }">
                <ActivityDialog :mount-to="townStage" :paused="activityPaused" :card-pending="!!game.cardReveals.length" :roulette-revealing="rouletteRevealing" :spectator="spectator" @presenting="activityPresenting = $event">
                <div v-if="town && (townPresentation || presentation)" class="turn-action-status" role="status"><strong>{{ townPresentation || presentation }}</strong></div>
                <template v-else-if="game.me && !spectator && !game.settling && !boardAnimating">
                  <button v-if="drafting" type="button" class="turn-action-status turn-action-link" aria-haspopup="dialog" :aria-expanded="modal === 'card' && (!mapTargeting || mapConfirmOpen)" @click="switchTargetMode(false); modal = 'card'"><strong>继续使用：{{ selectedCard?.name ?? '道具' }}</strong><span aria-hidden="true">↗</span></button>
                  <button v-else-if="tradeReminder" type="button" class="turn-action-status turn-action-link needs-confirmation" aria-haspopup="dialog" :aria-expanded="modal === 'trade'" title="点击查看报价" @click="modal = 'trade'"><strong>当前行动：<PlayerText :text="tradeReminder" /></strong><span aria-hidden="true">↗</span></button>
                  <button v-else-if="hasCentralDecision" type="button" class="turn-action-status turn-action-link needs-confirmation" :disabled="!!game.cardReveals.length" aria-haspopup="dialog" :aria-expanded="modal === 'decision' || modal === 'choice' || modal === 'defense'" title="点击处理当前事项" @click="openDecision"><strong>当前行动：{{ actionStatus }}</strong><span aria-hidden="true">↗</span></button>
                  <div v-else-if="!town || game.room.status !== 'finished'" class="turn-action-status" :class="{ 'is-waiting': game.connection !== 'online' || !!game.room.pausedReason || game.room.status === 'finished' || !game.isMyTurn && !game.canDecide }" role="status"><strong>当前行动：{{ actionStatus }}</strong></div>
                </template>
                  <div v-else-if="town && game.me && !spectator" class="turn-action-status" role="status"><strong>{{ game.settling ? '正在结算…' : '行动进行中…' }}</strong></div>
                </ActivityDialog>
              </template>
              <template #summary>
                <MatchSettlement :town="town" v-if="game.room.status === 'finished' || game.me?.bankrupt" :key="`${game.room.gameId}:${spectator ? 'watch' : game.me?.id}`" :room="game.room" :me-id="spectator ? undefined : game.me?.id" :paused="boardAnimating || game.settling || !!game.cardReveals.length || !!game.room.activity || !!game.room.recoveryPending" :can-restart="game.isHost && !spectator" :busy="!game.canAct" @opened="modal = null; selectedTile = null" @restart="game.act({ type: 'newGame' })" />
                <div v-if="!town && showMyTurn" :key="turnIdentity" class="hub-turn-callout" role="status"><ChibiLettering kind="turn" /></div>
                <div v-if="town && winner && game.room.status === 'finished'" class="winner-fortune">
                  <small>最终净资产</small><strong>¥{{ (winner.settlement?.finalNetWorth ?? winner.netWorth ?? winner.cash).toLocaleString() }}</strong>
                </div>
                <dl v-else-if="game.me && !spectator" class="turn-wallet" aria-label="我的资产概况"><div v-if="game.me.assetRank" class="turn-wallet-rank" :title="`净资产排名：第${game.me.assetRank}名`"><dt class="sr-only">我的排名</dt><dd><ChibiLettering kind="rank" :rank="game.me.assetRank" /></dd></div><div><dt :class="town ? 'town-wallet-label' : 'sr-only'">我的现金</dt><dd><CashBalance :presentation-epoch="game.presentationEpoch" :room="game.room" :player-id="game.me.id" :live="game.connection === 'online' && !game.room.recoveryPending" /></dd></div><div class="turn-wallet-worth"><dt class="sr-only">我的净资产</dt><dd><AssetStatIcon kind="worth" /><span>{{ game.me.netWorth === undefined ? '—' : `¥${game.me.netWorth.toLocaleString()}` }}</span></dd></div></dl>
              </template>
              <template #controls>
                <FitPanel :disabled="detachedDashboard || spectator || isSingleScreen && !classicLayout">
                <div class="dashboard-scroll" :class="{ 'show-ranking': town && rankingOpen, 'hand-closed': !showHand }">
                  <div v-if="game.room.status === 'finished'" class="hub-finish">
                    <p>淘汰顺序：<PlayerText :text="elimination.map(player => player.name).join(' → ') || '—'" /></p>
                  </div>
                  <div v-if="town && pagedHand" class="town-tabs" role="group" aria-label="房间信息">
                    <button :aria-pressed="!rankingOpen && recordMode === 'live'" @click="rankingOpen = false; recordMode = 'live'">实时动态</button>
                    <button :aria-pressed="rankingOpen" @click="rankingOpen = true">资产排行</button>
                    <button :aria-pressed="!rankingOpen && recordMode === 'history'" @click="rankingOpen = false; recordMode = 'history'">历史记录</button>
                  </div>
                  <div class="dashboard-grid">
                    <section class="dashboard-records workspace-panel">
                      <div class="city-feed-panel">
                      <PanelFrame />
                      <div class="workspace-heading"><h2><span class="news-indicator" aria-hidden="true"></span>城市新鲜事</h2><div v-if="!spectator" class="record-switch" role="group" aria-label="记录范围"><button :aria-pressed="recordMode === 'live'" :class="{ active: recordMode === 'live' }" @click="recordMode = 'live'">实时</button><button :aria-pressed="recordMode === 'history'" :class="{ active: recordMode === 'history' }" @click="recordMode = 'history'">历史</button></div></div>
                      <Teleport :to="classicLayout && detachedDashboard && !spectator ? '#mobile-card-reveal' : 'body'" :disabled="!classicLayout || !detachedDashboard || spectator" defer><div class="mobile-city-reveal"><CardReveal :town="town" :preview="townReplay" @close="townReplay = undefined" :spectator="spectator" :embedded="classicLayout" :paused="revealPaused" /></div></Teleport>
                      <div class="records-scroll"><LiveRecords @tile="locateChatTile" compact journal :active="spectator || recordMode === 'live'" v-show="spectator || recordMode === 'live'" :key="`${game.room.roomId ?? code}-${game.room.gameId}`" :room="game.room" :token="game.session?.token" /><template v-if="recordMode === 'history' && !spectator"><RoomHistory :mount-to="townStage" @tile="locateChatTile" v-if="archiveCode && !spectator" compact :archive-code="archiveCode" :game-id="game.room.gameId ?? null" /><p v-else class="muted">历史回顾需要玩家的固定存档码；本局完整公开记录可在“实时”中查阅。</p></template></div>
                      </div>
                      <Teleport :to="pagedHand ? '#desktop-hand-chat' : 'body'" :disabled="!pagedHand" defer>
                      <ChatComposer v-if="!spectator" :key="`${game.room.roomId ?? code}-${game.room.gameId}`" :room="game.room" :disabled="!canChat" :send="sendChat" :placeholder="game.connection !== 'online' ? '恢复连接后可发送消息' : town ? '聊一聊，输入 @ 提及玩家或地块' : '和大家聊聊，输入 @ 提及玩家或地块…'" />
                      </Teleport>
                    </section>
                    <aside class="dashboard-sidebar">
                      <Teleport :to="detachedDashboard && !spectator ? '#mobile-workbench-ranking' : 'body'" :disabled="!detachedDashboard || spectator" defer>
                      <aside class="dashboard-ranking workspace-panel"><PanelFrame variant="ranking" ornament="right" /><div class="workspace-heading"><div><h2>资产排行</h2></div><span class="workspace-count">{{ game.room.players.filter(p => !p.bankrupt).length }} 人</span></div><PublicLeaderboard :mount-to="townStage" compact :room="game.room" :me-id="game.me?.id" :can-remove="game.isHost && !spectator" :busy="game.busy" @select="selectTile" @remove="game.act({ type: 'removePlayer', playerId: $event })" /></aside>
                      </Teleport>
                      <div id="classic-workbench" v-show="classicLayout" class="classic-workbench-slot"></div>
                    </aside>
                  </div>
                  <Teleport :to="detachedDashboard ? '#mobile-workbench-cards' : 'body'" :disabled="!detachedDashboard" defer>
                  <section v-if="!spectator && showHand" class="dashboard-cards workspace-panel" aria-label="我的手牌"><PanelFrame variant="cards" /><div v-if="game.privateData?.activeCardUsed && (!town || !pagedHand)" class="workspace-heading"><span class="workspace-count">本回合已使用</span></div><template v-if="game.me && !spectator"><div class="dashboard-card-rail" :class="{ 'has-sealed-slots': (game.me.handLimit ?? 6) < 6 }"><button v-for="card in visibleHand" :key="card.id" class="dashboard-hand-card" @pointerenter="peekCard(card,$event)" @pointerleave="peekId = ''"
                        @focus="peekCard(card,$event)" @blur="peekId = ''" :class="{ 'is-drafting': drafting && selectedCard?.id === card.id }" :aria-label="`${drafting && selectedCard?.id === card.id ? '继续使用' : restricted(card) ? '查看受限' : '使用'}卡牌 ${card.name ?? ITEMS[card.kind].name}`" @click="chooseCard(card)"><ContentCard :content="card" compact thumbnail />
                        <span v-if="phoneHand" class="phone-hand-copy">
                          <strong>{{ card.name ?? ITEMS[card.kind].name }}</strong>
                          <small>{{ cardSummary(card) }}</small>
                        </span>
                        <span v-if="drafting && selectedCard?.id === card.id" class="hand-card-in-use" aria-hidden="true">使用中</span><span v-else-if="handBadge(card)" class="town-hand-badge" :class="{ restricted: restricted(card) }">{{ handBadge(card) }}</span></button><HandSlots :count="handCount" :limit="game.me.handLimit" :page="pagedHand ? handPage : undefined" /></div>
                      <div v-if="pagedHand" class="hand-pagination"><strong v-if="town">我的手牌 <small>{{ handCount }} / {{ game.me.handLimit ?? 6 }}{{ game.privateData?.activeCardUsed ? ' · 已出牌' : '' }}</small></strong><nav v-if="!town || handPages > 1" aria-label="手牌翻页"><button class="button secondary small" :disabled="handPage === 0" aria-label="上一页手牌" @click="handPage--">←</button><span aria-live="polite">{{ handPage + 1 }} / {{ handPages }}</span><button class="button secondary small" :disabled="handPage === handPages - 1" aria-label="下一页手牌" @click="handPage++">→</button></nav></div></template>
                      <p v-else class="workspace-caption">手牌仅本人可见</p><p v-if="detachedDashboard && !handCount" class="workspace-caption">暂无手牌</p></section>
                  </Teleport>

                  <aside v-if="handPeek" class="town-card-peek" :key="handPeek.id">
                    <strong>{{ handPeek.name ?? ITEMS[handPeek.kind].name }} · {{ handPeek.rarity ?? 'R' }}</strong>
                    <p>{{ cardSummary(handPeek) }}</p>
                    <small v-if="handCost(handPeek)">{{ handCost(handPeek) }}</small>
                  </aside>
                  <div v-show="pagedHand" id="desktop-hand-chat" class="desktop-hand-chat"></div>
                  <Teleport :to="classicLayout ? '#classic-workbench' : 'body'" :disabled="!classicLayout" defer>
                  <section v-if="!town && game.me && !spectator && !detachedDashboard" class="dashboard-workbench workspace-panel" aria-label="工作台">
                    <PanelFrame variant="workbench" ornament="right" />
                    <div class="workbench-actions">
                      <button type="button" class="button workbench-action" :aria-label="`我的资产，${owned.length} 处地产`" :title="`我的资产，${owned.length} 处地产`" @click="modal = 'assets'"><WorkbenchActionArt action="assets" /></button>
                      <template v-if="!game.me.bankrupt && game.room.status === 'playing'">
                        <button type="button" class="button workbench-action" :disabled="!canTrade && !game.privateData?.trade" aria-label="交易" title="交易" @click="modal = 'trade'"><WorkbenchActionArt action="trade" /></button>
                        <button type="button" class="button workbench-action" data-dice-roll :disabled="!canRoll" :aria-label="game.me?.blueBindTurns ? '跳过移动，进入资产管理' : '掷骰'" :title="game.me?.blueBindTurns ? '蓝银缠绕：跳过移动，仍可管理资产' : '掷骰'" @click="game.act({ type: 'roll' })"><WorkbenchActionArt action="roll" /></button>
                        <button type="button" class="button workbench-action" :disabled="!canEndTurn" aria-label="结束行动" title="结束行动" @click="game.act({ type: 'endTurn' })"><WorkbenchActionArt action="endTurn" /></button>
                      </template>
                    </div>
                  </section>
                  </Teleport>
                </div>
                </FitPanel>
              </template>
            </Board>
          </div></section>
          <aside id="room-dashboard" ref="dashboardView" v-show="detachedDashboard" class="room-dashboard game-board immersive-board" :aria-label="spectator ? '城市新鲜事与资产排行' : '城市新鲜事与聊天'"></aside>
          <div v-if="detachedDashboard && !spectator" id="mobile-card-reveal" class="mobile-card-reveal"></div>
          <TownDock v-if="town && game.me && !spectator" :host="game.isHost" :busy="!game.canAct || boardAnimating" :show-hand="showHand"
            @restart="game.act({ type: 'newGame' })" @ranking="detachedDashboard ? openMobileWorkbench('ranking') : (rankingOpen = true)" id="town-actions" :mobile="detachedDashboard" :owned="owned.length" :cards="handCount" :roll="canRoll && !game.cardReveals.length" :end="canEndTurn && !game.cardReveals.length"
            :trade="canTrade || !!game.privateData?.trade" :pending-trade="!!tradeReminder" :skip="!!game.me.blueBindTurns"
            :bankrupt="game.me.bankrupt" :finished="game.room.status === 'finished'" :phase="game.room.phase"
            :decision="(hasCentralDecision || mapTargeting || drafting) && !game.cardReveals.length && !game.settling && !boardAnimating"
            :resume="mapTargeting ? '返回列表' : drafting ? '继续用牌' : pendingReminder?.action"
            :waiting="game.opening ? '开场抽签' : game.cardReveals.length && !revealPaused ? '翻牌中' : boardAnimating || game.settling ? '行动中…' : !game.isMyTurn && game.connection === 'online' ? '等待对手' : actionStatus"
            @assets="modal = 'assets'" @trade="modal = 'trade'" @cards="openMobileWorkbench('cards')" @more="modal = 'more'"
            @roll="game.act({ type: 'roll' })" @end="game.act({ type: 'endTurn' })" @decide="resumeDecision" />
          <nav v-else-if="detachedDashboard && !spectator" class="mobile-workbench-bar" aria-label="手机游戏操作">
            <button type="button" class="mobile-image-button mobile-more-button" aria-label="更多" aria-haspopup="dialog" :aria-expanded="modal === 'more'" @click="modal = 'more'"><MobileActionArt action="more" /><span v-if="tradeReminder" class="mobile-action-badge">有报价</span></button>
            <button type="button" class="mobile-image-button mobile-roll-button" :disabled="!canRoll" aria-label="掷骰子" @click="game.act({ type: 'roll' })"><MobileActionArt action="roll" /></button>
            <button type="button" class="mobile-image-button mobile-end-button" :disabled="!canEndTurn" aria-label="结束行动" @click="game.act({ type: 'endTurn' })"><MobileActionArt action="endTurn" /></button>
          </nav>
        </div>
      </template>
    </main>
    <Modal :mount-to="townStage" v-if="detachedDashboard && !spectator && game.room" :open="modal === 'more'" panel-class="modern-modal mobile-more-modal" title="更多" @close="modal = null">
      <div class="mobile-more-grid">
        <button type="button" class="mobile-image-button" :disabled="!game.me" :aria-label="`我的资产，${owned.length} 处地产`" @click="modal = 'assets'"><MobileActionArt action="assets" /></button>
        <button type="button" class="mobile-image-button" aria-label="资产排行" @click="openMobileWorkbench('ranking')"><MobileActionArt action="ranking" /></button>
        <button type="button" class="mobile-image-button" :disabled="!game.me || game.me.bankrupt || game.room.status !== 'playing' || !canTrade && !game.privateData?.trade" aria-label="交易" @click="modal = 'trade'"><MobileActionArt action="trade" /><span v-if="tradeReminder" class="mobile-action-badge">有报价</span></button>
        <button v-if="showHand" type="button" class="mobile-image-button" :aria-label="`手牌 ${handCount}`" @click="openMobileWorkbench('cards')"><MobileActionArt action="cards" /><span class="mobile-action-badge">{{ handCount }}</span></button>
      </div>
    </Modal>
    <!-- 手牌与排行是棋盘内 Teleport 的目标。先在页面挂载，再把已打开的面板移入地图。 -->
    <Modal v-if="game.room && !isLobby" :mount-to="townStage" :open="detachedDashboard && modal === 'workbench' && (!town || !liveSelectedTile)" :panel-class="['modern-modal', 'mobile-workbench-modal', phoneHand && workbenchTab === 'cards' ? 'town-hand-list' : '']" :title="workbenchTab === 'ranking' ? town ? `资产排行 · ${game.room.players.filter(p => !p.bankrupt).length} 人` : '资产排行' : phoneHand ? `我的手牌 · ${handCount} / ${game.me?.handLimit ?? 6}` : '我的手牌'" @close="modal = null">
      <button v-if="!phoneHand || workbenchTab === 'ranking'" type="button" class="button secondary small mobile-more-back" @click="modal = 'more'">← 返回更多</button>
      <div class="modern-room game-board immersive-board mobile-workbench-content"><div class="workbench-center">
        <div id="mobile-workbench-cards" v-show="workbenchTab === 'cards'" role="region" aria-label="我的手牌"></div>
        <div id="mobile-workbench-ranking" v-show="workbenchTab === 'ranking'" role="region" aria-label="资产排行"></div>
      </div></div>
    </Modal>
    <Modal :mount-to="townStage" :panel-class="town ? 'modern-modal decision-modal town-decision' : 'modern-modal decision-modal'" v-if="modal === 'decision' && game.room && hasCentralDecision && decisionReady" :title="decisionTitle"  @close="modal = null"><div class="action-details">
                        <template v-if="game.canDecide">
                          <template v-if="game.room.pending?.type === 'choice'">
                            <p v-if="game.isMyTurn && game.privateData?.bankaiActive && game.room?.phase === 'pre_roll'" class="notice">天锁斩月：剩余 {{ game.privateData.bankaiRemaining }} 次后续出牌，不能使用卍解或投影。</p>
                            <template v-if="choice"><p class="muted">{{ choice.content?.name ?? '当前选择' }} · {{ choice.type === 'hand_limit' ? '整理手牌后继续行动' : '请打开窗口处理本次选择' }}</p><button class="button primary small" :disabled="!game.canAct" @click="openWorkbench('choice')">处理当前选择</button></template>
                            <p v-else class="muted">正在恢复选择内容…</p>
                          </template>
                          <template v-else-if="game.room.phase === 'buy' || game.room.phase === 'upgrade'">
                            <div class="landing-info"><PropertyArt v-if="pendingTile" class="decision-property-art" :tile="pendingTile" :owner-color="game.room.players.find(player => player.id === pendingTile?.ownerId)?.color" :level="pendingTile.level" :series="pendingTile.buildingSeries" /><div><strong>{{ pendingTile?.name }}</strong><small>{{ game.room.phase === 'buy' ? '这块地还没有主人' : `你的地产 · 当前 ${pendingTile?.level} 级` }}</small></div></div>
                            <p class="decision-price">¥{{ game.room.pending?.amount.toLocaleString() }} <small>{{ game.room.phase === 'buy' ? '购入价格' : '升级费用' }}</small></p>
                            <dl v-if="pendingTile && game.me" class="decision-outcome"><div><dt>{{ game.room.phase === 'buy' ? '购买后剩余现金' : '升级后剩余现金' }}</dt><dd>{{ game.me.cash >= (game.room.pending?.amount ?? 0) ? `¥${(game.me.cash - (game.room.pending?.amount ?? 0)).toLocaleString()}` : '现金不足' }}</dd></div><div><dt>{{ game.room.phase === 'buy' ? '买入后租金' : '升级后租金' }}</dt><dd>¥{{ landingRentFor(game.room.phase === 'buy' ? { ...pendingTile, ownerId: game.me.id } : { ...pendingTile, level: pendingTile.level + 1 }, game.room).toLocaleString() }}</dd></div></dl>
                            <PropertyEffects v-if="town && pendingTile" :tile="pendingTile" :economy="game.room.economy" />
                            <div class="button-row"><button class="button secondary" :disabled="!canPlay" @click="game.act({ type: 'pass' })">暂时放弃</button><button class="button primary" :disabled="!canPlay || (game.me?.cash ?? 0) < (game.room.pending?.amount ?? 0)" @click="game.act({ type: game.room.phase === 'buy' ? 'buy' : 'upgrade' })">{{ game.room.phase === 'buy' ? '买下这块地' : '升级房子' }}</button></div>
                          </template>
                          <template v-else-if="payment">
                            <TownBill v-if="bill" v-bind="bill" />
                            <template v-else>
                              <p class="muted">{{ payment.type === 'rent' ? `${pendingTile?.name} · 路费` : '本次强制费用' }} → <PlayerText :text="creditorName" />。</p>
                              <p class="decision-price">¥{{ payment.amount.toLocaleString() }} <small>剩余待支付</small></p>
                              <p class="muted">现金 ¥{{ game.me?.cash.toLocaleString() }} · 确认后才扣款。</p>
                            </template>
                            <template v-if="!payment.defenseResolved"><button class="button primary small" :disabled="!canPlay" @click="modal = 'defense'">选择防御与付款方式</button></template>
                            <div v-else class="button-row"><button class="button primary" :disabled="!canPlay || (game.me?.cash ?? 0) < payment.amount" @click="game.act({ type: 'payDebt' })">确认现金支付</button></div>
                            <div v-if="payment.defenseResolved" class="button-row"><button class="button secondary" :disabled="!canPlay" @click="openWorkbench('assets')">抵押／变现</button><button v-if="payment.creditorId" class="button secondary" :disabled="!canTrade" @click="openWorkbench('trade')">协商结清／出售</button></div>
                            <p v-if="!payment.creditorId && (game.me?.cash ?? 0) < payment.amount" class="notice warning">系统费用需自行选择地产抵押或整套出售筹款。</p>
                            <template v-if="payment.defenseResolved && liquidationValue < payment.amount"><p class="muted">银行变现仍不足。{{ payment.creditorId ? '可继续与玩家协商成交，或主动结束协商并清算。' : '自行抵押或出售全部可抵押地产后仍不足，可确认清算。' }}</p><button class="button ghost small danger" :disabled="!canLiquidate" @click="modal = 'bankruptcy'">结束协商并申请清算</button></template>
                          </template>
                        </template>
                        </div></Modal>
    <Modal :mount-to="townStage" panel-class="modern-modal assets-modal" v-if="modal === 'assets' && game.me && !spectator" title="我的全部资产" wide @close="closeFinance">
      <button v-if="game.isMyTurn && game.room?.phase === 'pre_roll' && !game.room?.pending && !game.room?.tradePending && game.privateData?.petalsAvailable" class="button secondary small" :disabled="!game.canAct" @click="game.act({ type: 'senbonzakuraStrike' })">释放千本樱 · 剩余{{ game.privateData.petalsRemaining }}片</button>
      <button v-if="game.isMyTurn && !game.room?.pending && !game.room?.tradePending && game.room?.board.some(t => t.nzothOwnerId === game.me?.id && t.ownerId === game.me?.id)" class="button secondary small" :disabled="!game.canAct" @click="game.act({ type: 'purifyPollution' })">弃牌净化污染</button>
      <TownBill v-if="bill && game.canDecide" v-bind="bill" />
      <Assets />
      <template v-if="game.room?.status === 'playing' && !game.me.bankrupt" #footer>
        <button type="button" class="button danger" :disabled="!canSurrender" @click="modal = 'surrender'">{{ town ? '投降' : '一键投降' }}</button>
        <button v-if="returnToBill" type="button" class="button primary bill-back" @click="closeFinance">返回付款</button>
      </template>
    </Modal>
    <Modal :mount-to="townStage" panel-class="modern-modal" v-if="modal === 'surrender' && game.me && !spectator" title="确认投降？" :close-disabled="game.busy" @close="modal = 'assets'">
      <p class="notice warning">确认后将立即清算：全部地产归还银行，现金和手牌清空，你将退出本局竞争。本局无法撤销投降，仍可留在房间观看。</p>
      <p class="muted">若有待付玩家债务，将按现有清算规则优先偿还。</p>
      <div class="button-row"><button type="button" class="button secondary" :disabled="game.busy" @click="modal = 'assets'">继续游戏</button><button type="button" class="button danger" :disabled="!canSurrender" @click="surrender">{{ game.busy ? '正在投降…' : '确认投降并退出竞争' }}</button></div>
    </Modal>
    <Teleport v-if="fieldMapRequest" :to="town ? '#town-stage' : 'body'" defer><div class="field-map-toolbar" :class="{ 'on-board': town }" role="region" aria-label="地图选点"><span v-if="!town">{{ fieldMapRequest.label }} · {{ fieldMapOptions.length }} 处可选<span v-if="fieldMapRequest.multiple"> · 已选 {{ fieldMapSelected.length }} 处，点击已选地块可取消</span></span><button type="button" class="button secondary small" @click="fieldMapRequest = null">返回表单</button></div></Teleport>
    <Modal :mount-to="townStage" :panel-class="mapTargeting ? (town ? 'modern-modal town-decision town-target' : 'modern-modal') : ['modern-modal', 'card-use-modal']" v-if="selectedCard" :open="modal === 'card' && !fieldMapRequest && (!mapTargeting || mapConfirmOpen)" :title="selectedCard.name ?? ITEMS[selectedCard.kind].name" :wide="!mapTargeting" @close="closeTargetPicker">
      <div v-show="!mapTargeting" class="card-use-layout" :class="{ 'has-targets': drafting && targetKind }">
        <div class="card-use-preview"><ContentCard :content="selectedCard" compact preview /></div>
        <div class="card-use-controls">
          <section v-if="selectedCardCopy" class="card-use-details">
            <div class="card-use-meta"><span>{{ selectedCard.rarity ?? 'R' }} · 道具卡</span><span v-if="selectedCard.cardType">{{ selectedCard.cardType }}</span></div>
            <p v-if="!foldCardStory && selectedCardCopy.story" class="card-use-description">{{ selectedCardCopy.story }}</p>
            <p class="card-use-effect">{{ selectedCardCopy.effect }}</p>
            <details v-if="foldCardStory && (selectedCardCopy.story || selectedCard.quote)" :key="selectedCard.id" class="card-story">
              <summary>卡牌故事</summary>
              <p v-if="selectedCardCopy.story" class="card-use-description">{{ selectedCardCopy.story }}</p>
              <blockquote v-if="selectedCard.quote" class="card-use-quote">“{{ selectedCard.quote }}”</blockquote>
            </details>
            <blockquote v-else-if="selectedCard.quote" class="card-use-quote">“{{ selectedCard.quote }}”</blockquote>
          </section>
          <p v-if="restricted(selectedCard)" class="notice warning">
            这张牌暂时受限，不能使用。
            <span v-for="status in game.me?.crossoverEffects" :key="status" class="town-condition">{{ status }}</span>
          </p>
          <p v-else-if="drafting && handCost(selectedCard)" class="notice warning">{{ handCost(selectedCard) }}</p>
          <p v-else-if="town && !drafting && !RESPONSE_CARDS.includes(selectedCard.kind)" class="notice">
            {{ !game.isMyTurn ? '等到你的回合，掷骰前可使用。' : game.privateData?.activeCardUsed ? '本回合已出过主动牌。' : '主动牌需在掷骰前使用。' }}
          </p>
          <p v-else-if="!drafting" class="notice">{{ ['immunity', 'halfPayment', 'release'].includes(selectedCard.kind) ? '这张卡在付款防御或解除限制时使用。' : '当前不能主动使用，可以查看卡牌说明。' }}</p>
          <section v-if="drafting && targetKind" class="card-use-targets">
            <h3>选择{{ targetKind === 'player' ? '玩家' : '地块' }}</h3><p class="muted">{{ targetHint }}</p>
            <CardTargetPicker :key="selectedCard.id" :options="dialogTargets" :selected="selectedTarget" :second-selected="selectedSecondTarget" :player-target="targetKind === 'player'" :two-players="selectedCard.kind === 'swapAny'" :me-id="game.me?.id" :disabled="!game.canAct" @select="selectDialogTarget" @map="switchTargetMode(true)" />
          </section>
          <p v-if="game.connection !== 'online'" class="notice warning">连接中断，恢复连接后才能确认。</p>

        </div>
      </div>
      <template #footer>
        <button v-if="mapTargeting" type="button" class="button secondary small target-back-list" @click="switchTargetMode(true)">← 重新点选</button>
        <CardAction :town="town" :key="selectedCard.id" :card="selectedCard" :target="selectedTarget" :second-target="selectedSecondTarget" :target-label="targetLabel" :has-candidates="!!(eligibleTiles.length || eligiblePlayers.length)" :readonly="!drafting" :hide-timing-hint="town && !drafting" compact dialog @submitting="submittingCard = $event" @done="cardUsed" @cancel="cancelSelection" :return-to-hand="phoneHand" />
      </template>
    </Modal>
    <Modal :mount-to="townStage" :panel-class="['modern-modal', 'choice-use-modal', town ? mapTargeting ? 'town-decision town-target' : 'town-choice' : '']" v-if="choice" :open="(modal === 'choice' || remoteConstructionChoice) && !fieldMapRequest && decisionReady && (!mapTargeting || mapConfirmOpen)" :title="choiceTitle" :close-disabled="remoteConstructionChoice" :wide="!mapTargeting" @close="closeTargetPicker">
      <p v-if="mapChoice && !mapTargeting" class="map-target-instructions">{{ targetHint }}</p>
      <CardTargetPicker v-if="mapChoice" v-show="!mapTargeting" :key="choice.id" :options="dialogTargets" :selected="selectedTarget" :me-id="game.me?.id" :disabled="!game.canAct" @select="selectDialogTarget" @map="switchTargetMode(true)" />
      <p v-if="game.connection !== 'online'" class="notice warning">连接中断，恢复后继续本次选择。</p>
      <ContentChoice v-if="!mapChoice" :key="choice.id" :choice="choice" :tile-id="targetTileId" :target-label="targetLabel" dialog @done="modal = null" />
      <template v-if="mapChoice" #footer>
        <button v-if="mapTargeting" type="button" class="button secondary small target-back-list" @click="switchTargetMode(true)">← 重新点选</button>
        <ContentChoice :key="choice.id" :choice="choice" :tile-id="targetTileId" :target-label="targetLabel" compact dialog @done="modal = null" />
      </template>
    </Modal>
    <Modal :mount-to="townStage" :panel-class="['modern-modal', 'defense-use-modal', town ? 'town-decision' : '']" v-if="payment" :open="modal === 'defense' && decisionReady" :title="noDefense ? '待付账单' : town && payment.type === 'rent' ? '房租防御' : '本次付款防御'" @close="modal = null">
      <TownBill v-if="bill" v-bind="bill" />
      <p v-else class="defense-amount">待支付 ¥{{ payment.amount.toLocaleString() }} → <PlayerText :text="creditorName" /></p>
      <template v-if="soulRingAvailable"><p class="notice">十万年魂环：剩余 {{ game.privateData?.soulRingRemaining }} 次免租，剩余 {{ game.privateData?.soulRingTurns }} 个本人回合。可以免除本笔最终租金，也可以保留次数。</p><button class="button primary full" :disabled="!canPlay" @click="game.act({ type: 'paymentDefense', ...(payment.id ? { decisionId: payment.id } : {}), useSoulRing: true })">使用十万年魂环，免除本笔租金</button></template>
      <label v-if="!town || defenseCards.length" class="field">选择防御卡<ThemedSelect v-model="selectedDefense" label="选择防御卡" :options="defenseOptions" /></label>
      <ChoiceCard :content="defenseCards.find(card => card.id === selectedDefense)" />
      <p v-if="town && !defenseCards.length" class="muted">手牌中没有可用于本笔费用的防御卡。</p>
      <p v-else class="muted">本笔至多使用一张防御卡，不占主动次数。</p>
      <button class="button primary full" :disabled="!canPlay" @click="game.act({ type: 'paymentDefense', ...(payment.id ? { decisionId: payment.id } : {}), ...(selectedDefense ? { cardId: selectedDefense } : {}) })">{{ selectedDefense ? '确认使用防御卡' : noDefense ? '选择支付方式' : '不使用道具，继续付款' }}</button>
    </Modal>
    <Modal panel-class="modern-modal game-tools-modal" v-if="isGameSession && modal === 'tools'" title="小镇工具箱" @close="modal = null">
      <div class="game-tools-grid">
        <button v-if="game.me && !spectator" class="game-tool peach" @click="modal = 'avatar'"><span class="game-tool-icon" aria-hidden="true"><CharacterPawn :avatar-id="game.me.avatarId" :color="game.me.color" /></span><span>{{ town ? '选择头像' : '选择角色' }}</span></button>
        <button v-if="game.me && !spectator" class="game-tool mint" :disabled="!canRename" @click="openRename"><span class="game-tool-icon" aria-hidden="true"><BrickIcon v-if="town" name="pencil" /><template v-else>✏️</template></span><span>修改昵称</span></button>
        <button class="game-tool mint" @click="modal = 'rules'"><span class="game-tool-icon" aria-hidden="true"><BrickIcon v-if="town" name="book" /><template v-else>📖</template></span><span>玩法说明</span></button>
        <button class="game-tool sky" @click="modal = null; spectator ? switchSpectatorView('landscape') : fullscreen()"><span class="game-tool-icon" aria-hidden="true"><BrickIcon v-if="town" name="expand" /><template v-else>⛶</template></span><span>{{ spectator ? '横屏模式' : '全屏模式' }}</span></button>
        <button v-if="game.me && !spectator" class="game-tool lavender" @click="modal = 'save'"><span class="game-tool-icon" aria-hidden="true"><BrickIcon v-if="town" name="save" /><template v-else>💾</template></span><span>游戏存档</span></button>
        <button class="game-tool peach" @click="inviteFriends"><span class="game-tool-icon" aria-hidden="true"><BrickIcon v-if="town" name="mail" /><template v-else>💌</template></span><span>邀请朋友</span></button>
        <button class="game-tool mint" @click="modal = null; game.copy(`${origin}/watch/${code}`)"><span class="game-tool-icon" aria-hidden="true"><BrickIcon v-if="town" name="link" /><template v-else>🔗</template></span><span>复制观战链接</span></button>
      </div>
      <div v-if="town" class="town-guide">
        <strong>立体棋盘操作</strong>
        <p>拖动平移，滚轮缩放，右键拖动调整朝向和俯仰。手机可双指捏合、旋转，也能用地图下方的按钮调整视角。</p>
        <p>点地块看详情。点「数格」查看顺时针前六格，选「跟随」持续追踪行动者，「全图」复位。</p>
        <p class="town-keys">键盘聚焦棋盘后，方向键换格，回车查看或选中。Q / E 旋转，+ / − 缩放，F 跟随，Home 复位。</p>
      </div>
    </Modal>
    <Modal panel-class="modern-modal" v-if="modal === 'rules'" title="大富翁玩法说明" wide @close="modal = null"><Rules :legacy-start="game.room?.board[0]?.type === 'start'" :economy="game.room?.economy" :player-count="game.room?.players.length ?? 2" :map-size="isLobby ? game.room?.mapSize ?? 'large' : undefined" :spectator="spectator" :chance-events="game.room?.chanceEventDescriptions" :activity-money="game.room?.activityRotation?.money" /></Modal>
    <Modal panel-class="modern-modal" v-if="modal === 'save' && game.me && !spectator" title="标记当前存档" @close="modal = null"><SaveArchive /></Modal>




    <Modal :mount-to="townStage" panel-class="modern-modal" v-if="game.me && !spectator" :open="modal === 'trade' && (!town || decisionReady)" title="交易报价与成交后结果" wide @close="closeFinance">
      <TradeEditor ref="tradeEditor" :key="`${game.room?.roomId}:${game.room?.gameId}:${game.me.id}:${tradeEditorVersion}`" :offer-disabled="drafting" @done="modal = null; if ($event) tradeEditorVersion++" />
      <template v-if="tradeFeedback || returnToBill" #footer>
        <p v-if="tradeFeedback" class="notice trade-feedback" :class="{ warning: game.privateData?.tradeRejection }" role="status"><PlayerText :text="tradeFeedback" /></p>
        <button v-if="returnToBill" type="button" class="button secondary bill-back" @click="closeFinance">返回付款</button>
      </template>
    </Modal>
    <Modal panel-class="modern-modal" v-if="modal === 'avatar' && game.me && !spectator" :title="town ? '选择头像' : '选择角色形象'" @close="modal = null"><AvatarPicker :figure-name="myFigure?.name" /></Modal>
    <Modal panel-class="modern-modal nickname-modal" v-if="modal === 'rename' && game.me && !spectator" title="修改昵称" :close-disabled="game.busy" @close="modal = null">
      <form class="nickname-form" @submit.prevent="saveNickname">
        <div class="nickname-player">
          <CharacterPawn :avatar-id="game.me.avatarId" :color="game.me.color" />
          <div class="nickname-identity"><small>当前昵称</small><strong>{{ game.me.name }}</strong></div>
        </div>
        <label class="field nickname-field" for="player-nickname">换个新名字</label>
        <input id="player-nickname" v-model="nickname" class="nickname-input" placeholder="输入你喜欢的昵称" autocomplete="nickname" aria-describedby="nickname-hint" :disabled="game.busy" />
        <p id="nickname-hint" class="nickname-hint">想用默认名字？留空后保存就好。</p>
        <div class="button-row nickname-actions">
          <button type="button" class="button secondary" :disabled="game.busy" @click="modal = null">取消</button>
          <button type="submit" class="button primary" :disabled="!canRename">{{ game.busy ? '正在保存…' : '保存昵称' }}</button>
        </div>
      </form>
    </Modal>
    <Modal :mount-to="townStage" panel-class="modern-modal" v-if="modal === 'bankruptcy' && payment && !spectator" title="结束偿债并清算" @close="modal = null"><p>待支付 ¥{{ payment.amount.toLocaleString() }}，现金加银行可变现资产 ¥{{ liquidationValue.toLocaleString() }}。</p><p class="notice warning">确认后全部地产归还银行，你退出本局竞争。<PlayerText :text="payment.creditorId ? `银行变现所得用于向 ${creditorName} 偿债。` : '剩余现金用于向银行偿债。'" /></p><div class="button-row"><button class="button secondary" @click="modal = null">继续筹款协商</button><button class="button danger" :disabled="!canLiquidate" @click="game.act({ type: 'declareBankruptcy' }).then(ok => { if (ok) modal = null; })">确认清算并退出竞争</button></div></Modal>
    <Modal :anchor="tilePoint" :mount-to="townStage" :panel-class="town ? 'modern-modal tile-detail-modal town-detail' : 'modern-modal tile-detail-modal'" v-if="liveSelectedTile && game.room" :title="`${liveSelectedTile.name}${hasPropertyEffects(liveSelectedTile, game.room.constructionEffects) ? ' ✦' : ''}`" @close="selectedTile = null">
      <div class="tile-detail tile-detail-card">
        <div class="tile-detail-hero" :class="`district-${liveSelectedTile.district}`">
          <PropertyArt v-if="town || liveSelectedTile.type === 'property'" class="tile-detail-art" :tile="liveSelectedTile" :owner-color="selectedTileOwner?.color" :level="liveSelectedTile.level" :series="liveSelectedTile.buildingSeries" :mortgaged="liveSelectedTile.mortgaged" />
          <div v-else class="tile-detail-art" aria-hidden="true">
            <img :src="liveSelectedTile.type === 'activity' && liveSelectedTile.activityKind ? activityArt(`${liveSelectedTile.activityKind}-tile`) : imageUrl(`/images/tiles/${liveSelectedTile.type}.png`)" alt="" />
          </div>
          <div class="tile-detail-intro">
            <p>{{ liveSelectedTile.name }}{{ hasPropertyEffects(liveSelectedTile, game.room?.constructionEffects) ? ' ✦' : '' }}</p>
            <span class="tile-detail-location">{{ liveSelectedTile.id }} 号地块<template v-if="town && liveSelectedTile.type === 'property'"> · {{ districtName(liveSelectedTile) }}</template></span>
            <strong v-if="town && tileDistance" class="tile-distance">{{ tileDistance }}</strong>
            <span v-if="selectedFlagOwner" class="tile-detail-location">{{ selectedFlagOwner.id === game.me?.id && !spectator ? '我的' : selectedFlagOwner.name + '的' }}起点 · 顺向经过领补给</span>
            <span v-if="liveSelectedTile.type === 'property' && (!town || liveSelectedTile.ownerId)" class="tile-detail-status" :class="{ mortgaged: liveSelectedTile.mortgaged }">{{ liveSelectedTile.mortgaged ? '已抵押' : liveSelectedTile.ownerId ? '已购入' : '待购入' }}</span>
          </div>
        </div>
        <template v-if="liveSelectedTile.type === 'property'">
          <div class="tile-detail-title-deed" :style="{ '--deed-color': selectedTileOwner?.color ?? '#8490a4' }">
            <CharacterPawn v-if="selectedTileOwner" :avatar-id="selectedTileOwner.avatarId" :color="selectedTileOwner.color" />
            <div class="tile-detail-owner-info"><small>地产归属</small><strong v-if="selectedTileOwner">{{ !spectator && selectedTileOwner.id === game.me?.id ? '属于你' : '属于' }}<span v-if="spectator || selectedTileOwner.id !== game.me?.id"> {{ selectedTileOwner.name }}</span></strong><strong v-else>待购入</strong><span v-if="selectedTileOwner && !spectator && selectedTileOwner.id === game.me?.id">{{ selectedTileOwner.name }}</span></div>
            <PropertyGrade :level="liveSelectedTile.level" />
          </div>
          <dl class="tile-detail-metrics">
            <div><dt>地产价格</dt><dd>¥{{ liveSelectedTile.price.toLocaleString() }}</dd></div>
            <div><dt>{{ town ? selectedTileOwner ? '当前租金' : '参考租金' : '当前路费' }}</dt><dd>¥{{ landingRentFor(liveSelectedTile, game.room).toLocaleString() }}<template v-if="selectedTileOwner?.jailed && selectedTileOwner.skipTurns > 0"> · 房东服刑中</template><template v-else-if="town && liveSelectedTile.treasure"> · 宝藏免租</template></dd></div>
          </dl>
          <dl class="tile-detail-facts">
            <div v-if="town && selectedTileOwner"><dt>地产估值</dt><dd>¥{{ propertyValue(liveSelectedTile, game.room.economy).toLocaleString() }}</dd></div>
            <div v-if="liveSelectedTile.permanentRentPercent"><dt>永久租金加成</dt><dd>+{{ liveSelectedTile.permanentRentPercent }}%</dd></div>
            <div v-if="game.room && connectedRentPercent(game.room.board, liveSelectedTile)"><dt>连片租金加成</dt><dd>+{{ connectedRentPercent(game.room.board, liveSelectedTile) }}%</dd></div>
            <div v-if="!town || selectedTileOwner"><dt>抵押状态</dt><dd :class="{ 'tile-detail-mortgaged': liveSelectedTile.mortgaged }">{{ liveSelectedTile.mortgaged ? `已抵押 · 赎回 ¥${redeemCost(liveSelectedTile).toLocaleString()}` : '未抵押' }}</dd></div>
          </dl>
          <div v-if="!spectator && game.me && selectedTileOwner" class="tile-detail-actions">
            <button v-if="liveSelectedTile.ownerId !== game.me.id" type="button" class="button primary" :disabled="!canTrade || selectedTileOwner.bankrupt || isKamui(liveSelectedTile)" @click="tradeSelectedProperty">交易此房产</button>
            <button v-else type="button" class="button primary" :disabled="!canManageSelectedProperty" @click="manageSelectedProperty">{{ liveSelectedTile.mortgaged ? `赎回此房产 −¥${redeemCost(liveSelectedTile).toLocaleString()}` : `抵押此房产 +¥${mortgageValue(liveSelectedTile, game.room?.economy).toLocaleString()}` }}</button>
          </div>
        </template>
        <p v-else-if="liveSelectedTile.type === 'activity' && liveSelectedTile.activityKind" class="tile-detail-description">{{ ACTIVITY_HINTS[liveSelectedTile.activityKind] }}。停在这里触发活动，经过不触发。</p>
        <p v-else-if="town && (liveSelectedTile.type === 'chance' || liveSelectedTile.type === 'fortune')" class="tile-detail-description">停在这里，翻开一张{{ liveSelectedTile.type === 'chance' ? '机会' : '财富' }}卡并结算事件。</p>
        <p v-else-if="liveSelectedTile.type === 'supply'" class="tile-detail-description">停在补给站，抽 1 张道具。</p>
        <p v-else-if="liveSelectedTile.type === 'start' || liveSelectedTile.type === 'jail'" class="tile-detail-description">{{ liveSelectedTile.type === 'start' ? `正向经过或最终停在起点，获得 ¥${ruleMoney(game.room?.economy, 'startIncome', 1000).toLocaleString()} 和 ${startCards(game.room?.players.length ?? 2)} 张道具补给；后退经过起点不领奖，后退停在起点可领奖一次。` : '停在此处，跳过下一次个人行动；服刑期间不收租，其他小游戏正常参与，可当场用解控卡解除限制。' }}</p>
        <PropertyEffects :tile="liveSelectedTile" :economy="game.room?.economy" />
      </div>
    </Modal>
    <OpeningOrder v-if="game.opening && game.room" :town="town" :players="game.room.players" :turn-order="game.room.turnOrder" :own-id="game.me?.id" :elapsed="game.openingElapsed" :animated="game.openingAnimated" />
    <footer v-if="!isLobby" class="room-footer">小小棋盘，大大野心。<span>好运和朋友，都在这里。</span></footer>
  </div>
</template>

<style scoped>
.field-map-toolbar { position: fixed; z-index: 100; top: max(12px, env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 12px; width: max-content; max-width: calc(100vw - 24px); padding: 12px 16px; border: 2px solid #e6be80; border-radius: 16px; background: #fff8e8; box-shadow: 0 6px 24px #65441c33; }
.field-map-toolbar > span { min-width: 0; }
.field-map-toolbar.on-board {
  pointer-events: auto; position: absolute; top: 10px; right: 10px; left: auto; transform: none;
  padding: 0; background: none; border: 0; box-shadow: none;
}
.field-map-toolbar.on-board .button {
  min-height: 36px; padding: 6px 11px; border: 1px solid #ffefb8; font-size: 13px; font-weight: 800;
  color: #274846; border-radius: 20px; background: #ffe597; box-shadow: 0 2px 5px #14363a38;
}
.field-map-toolbar > button { flex-shrink: 0; }
.trade-feedback { margin: 0; }
.tile-detail-actions { margin-top: 12px; }
.tile-detail-actions > .button { width: 100%; }
</style>
