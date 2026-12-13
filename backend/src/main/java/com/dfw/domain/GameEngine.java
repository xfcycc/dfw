package com.dfw.domain;

import java.util.*;
import com.dfw.domain.rules.RuleSet;
import com.dfw.domain.rules.RuleRuntime;
import static com.dfw.domain.GameError.require;
import static com.dfw.domain.GameSupport.*;

/** 房间生命周期和操作路由；各规则由对应领域服务执行。 */
public class GameEngine {
    public final TurnService turns;
    /** 通用流程驱动的新局效果结算器。 */
    public final EffectResolver effects;
    /** 当前配置的阶段与道具解释器。 */
    public final RuleRuntime ruleRuntime;
    private final RuleSet rules;
    private final EconomyRules economyRules;
    private final MapService maps;
    private final EconomyService economy;
    private final ItemService items;
    private final TradeService trades;
    private final RandomSource random;
    private final ContentService content;
    /** 活动角轮换及多人交互。 */
    public final ActivityService activities;
    /** 输入随机源、规则集、经济和地区配置，组装无网络或数据库依赖的游戏规则。 */
    public GameEngine(RandomSource random, RuleSet rules, EconomyRules economyRules, MapRegions regions) {
        this.random = random; this.rules = rules; this.economyRules = economyRules; maps = new MapService(regions); economy = new EconomyService(random);
        effects = new EffectResolver(random);
        content = new ContentService(rules.getContent(), effects, random);
        activities = new ActivityService(random, economy, content);
        turns = new TurnService(economy, random, effects, content, activities);
        new EventService(effects, economy, turns, random, rules);
        ruleRuntime = new RuleRuntime(rules, effects, turns, random, content, activities);
        items = new ItemService(effects, ruleRuntime, content); trades = new TradeService(economy, random, effects);
    }
    /** 输入房间，返回是否需由通用流程继续配置阶段。 */
    public boolean needsAdvance(Room room) { return room.runtime != null && ruleRuntime.needsAdvance(room); }
    /** 输入房间，统一按当前配置及已保存效果推进到下一等待点。 */
    public void advanceUntilWait(Room room) { ruleRuntime.advanceUntilWait(room); }
    /** 输入房间，刷新规则说明与大厅金额，人才生活费读取本局快照；进行中金额不重算，无返回值。 */
    public void refreshRuleDescriptions(Room room) {
        if (room.status.equals("lobby")) room.economy = economyRules.snapshot();
        long talentIncome = Rules.economy(room).derived("content.fortune.talent.amount-5000_count-2.amount", 5000);
        room.chanceEventDescriptions = room.status.equals("lobby") ? new ArrayList<>() : new ArrayList<>(List.of("排名事件按净资产锁定目标，并列随机选择", "免费升级可选择或放弃，确实无合法地产时改给现金", "UR基建狂魔可选自己的合法地产免费直升3级，计入本回合升级", "爆破鬼才指定1名玩家（可选自己）随机传送，结算落点，不发起点奖励；施术者随后照常掷骰。塔塔开下次移动翻倍，传送和换位不消耗", "人才引进发实际生活费" + talentIncome + "与两张道具，无地只跳过领地；龙卷风全图随机选1～5块有建筑地产各降一级（不足按实际数量，无目标为0），逐地补偿降级前租金的25%（向下取整）", "UR爆破狂人可选对手有建筑地产全部拆除，保留产权，无目标则结束", "赌博可放弃，仅使用已有现金；下注后按卡面概率开奖", "全毁灾害有实际建筑损毁时，以50%概率补偿受损业主摧毁前单次租金的50%；抵押地产租金及补偿为0"));
    }
    /** 输入同格式已恢复房间，保留基线版本已经进入筹款或协商的债务，不允许按余额再次减免。 */
    public void restoreContentState(Room room) {
        SettlementService.observe(room);
        if(paymentPending(room) && room.pending.originalAmount==0) { room.pending.originalAmount=room.pending.amount; room.pending.defenseResolved=true; }
    }
    /** 输入昵称和颜色索引，返回新的大厅玩家。 */
    public Player createPlayer(String name, int index) {
        Player player = new Player(); player.id = random.id(); player.name = name.strip().isEmpty() ? "玩家 " + (index + 1) : name.strip(); player.color = Rules.COLORS[index]; return player;
    }
    /** 输入房间号和首位玩家，返回大厅房间。 */
    public Room createRoom(String code, Player player) {
        Room room = new Room(); room.code = code; room.hostId = player.id; room.players.add(player);
        room.economy = economyRules.snapshot(); room.figureDrawId = random.id();
        return room;
    }
    /** 输入房间，生成地图及顺序，初始化现金、手牌和开局保护，无返回值。 */
    private void start(Room room) {
        require(room.players.size() >= Rules.MIN_PLAYERS && room.players.size() <= Rules.MAX_PLAYERS, "需要 2～6 名玩家");
        require(room.players.stream().allMatch(p -> p.ready && p.online), "请等待所有玩家连接并准备");
        room.status = "playing"; refreshRuleDescriptions(room); room.gameId = random.id(); room.seed = random.id(); room.economy = economyRules.snapshot(); freezeMoney(room); room.board = maps.generate(room.players.size(), room.mapSize, room.seed, room.economy); activities.initialize(room);
        room.turnOrder = new ArrayList<>(room.players.stream().map(p -> p.id).toList());
        for (int i = room.turnOrder.size() - 1; i > 0; i--) Collections.swap(room.turnOrder, i, random.nextInt(i + 1));
        room.turnIndex = 0; room.turnNumber = 1; room.startRewardCount = 0; room.phase = "pre_roll"; room.pending = null; room.trade = null;
        room.dice = null; room.motion = null; room.activeCardUsed = false; room.eventDrawn = false; room.upgradedTiles.clear();
        for (Player player : room.players) { reset(player); player.cash = room.economy.money("initialCash", Rules.initialCashBase(room.players.size())); player.matchStats = new MatchStats(); player.matchStats.complete = true; player.matchStats.initialWorth = player.cash; turns.giveCards(room, player, Rules.initialCards(room.players.size())); StatusService.protectOpening(room, player); }
        // 等距取位后随机分配给玩家，开局放置棋子不触发移动或落点效果。
        int offset = random.nextInt(room.board.size());
        List<Integer> starts = new ArrayList<>();
        for (int i = 0; i < room.players.size(); i++) starts.add((offset + i * room.board.size() / room.players.size()) % room.board.size());
        for (Player player : room.players) {
            player.startPosition = starts.remove(random.nextInt(starts.size()));
            player.position = player.turnStartPosition = player.startPosition;
        }
        // 首位亮相在 3900 毫秒完成，保留两秒后解除开场等待，机器人同样受此期限约束。
        room.openingEndsAt = System.currentTimeMillis() + 5900;
        log(room, "新地图已生成，" + room.players.size() + " 人的财富旅程开始！");
        log(room, "所有玩家获得开局控制保护，持续前三个个人回合");
        HistoryTrace.event(room, "game_started", room.hostId, "新对局开始", null);
        HistoryTrace.event(room, "turn_start", room.turnOrder.getFirst(), "首次行动开始", null);
    }
    /** 输入新局房间，按开局人数与地图大小计算初始现金并冻结各项金额，重启不重算旧基准。 */
    private void freezeMoney(Room room) {
        content.freeze(room);
        room.economy.fixedAmounts.put("initialCash", Rules.initialCash(room.economy, room.players.size(), room.mapSize));
        room.economy.fixedAmounts.put("startIncome", room.economy.money("startIncome", Rules.START_INCOME));
        for (int i = 0; i < Rules.PRICES.length; i++) room.economy.fixedAmounts.put("landPrice." + i, room.economy.money("landPrice." + i, Rules.PRICES[i]));
        for (var event : rules.getChanceEvents()) freezeSteps(room, event.id(), event.steps());
        for (var event : rules.getFortuneEvents()) freezeSteps(room, event.id(), event.steps());
        for (var card : rules.getCards().values()) freezeSteps(room, card.id(), card.steps());
        for (var stage : rules.getStages()) freezeSteps(room, stage.id(), stage.steps());
    }
    /** 输入房间及规则来源，保存现金常量的最终金额；动态现金表达式不进行倍率换算。 */
    private void freezeSteps(Room room, String scope, List<RuleSet.Step> steps) {
        for (int i = 0; i < steps.size(); i++) if (steps.get(i).cashBase() != null) {
            String key = scope + "." + i + ".amount"; room.economy.fixedAmounts.put(key, room.economy.money(key, steps.get(i).cashBase()));
        }
    }
    /** 输入玩家，重置对局资产与淘汰状态，保留身份与连接。 */
    private void reset(Player player) { player.matchStats = null; player.cash = 0; player.position = player.startPosition = 0; player.bankrupt = false; player.skipTurns = 0; player.voluntarySkipTurns=0; player.jailed = false; player.eliminationOrder = null; player.hand.clear(); player.ordinaryCardBags.clear(); player.handLimitReduction=0; player.personalTurns=0; player.openingLandAvailable=true; player.turnStartPosition=0; player.statuses.clear(); player.contentNotice=null; player.contentNoticeText=null; player.tradeRejection=null; player.tradeAcceptance=null; player.botTradeTurn=-1; player.botTradeQuotes.clear(); }
    /** 输入房间、本人身份和操作，统一校验大厅机器人管理及真人和机器人的对局规则。 */
    public void apply(Room room, String playerId, Action action) {
        Player player = player(room, playerId); require(player != null, "你的席位已经失效");
        if (!Set.of("chat", "setName").contains(action.type)) require(openingRemainingMs(room) == 0, "正在揭晓行动顺序，请稍候");
        SettlementService.observe(room);
        switch (action.type) {
            case "chat" -> {
                require(action.message != null && !action.message.isBlank() && action.message.length() <= 300, "请输入 1～300 字的聊天内容");
                chatLog(room, player, action); return;
            }
            case "addBot", "setBotDifficulty" -> {
                require(room.hostId.equals(player.id) && room.status.equals("lobby"), "只有房主可在大厅管理机器人");
                require(action.botDifficulty != null && Rules.BOT_DIFFICULTIES.contains(action.botDifficulty), "请选择简单、普通、困难或噩梦");
                if (action.type.equals("addBot")) {
                    require(room.players.size() < Rules.MAX_PLAYERS, "房间已满，最多六名玩家");
                    Set<String> colors = new HashSet<>(); room.players.forEach(p -> colors.add(p.color)); int index = 0;
                    while (colors.contains(Rules.COLORS[index])) index++;
                    List<String> avatars = PlayerAvatars.IDS.stream().filter(id -> room.players.stream().noneMatch(p -> id.equals(p.avatarId == null ? PlayerAvatars.DEFAULT : p.avatarId))).toList();
                    String avatarId = avatars.get(random.nextInt(avatars.size()));
                    Player bot = createPlayer(PlayerAvatars.NAMES.get(avatarId) + "(机器人)", index); bot.avatarId = avatarId; bot.botDifficulty = action.botDifficulty; bot.ready = true; bot.online = true;
                    room.players.add(bot); log(room, player.name + " 添加了 " + bot.name);
                } else {
                    Player bot = player(room, action.playerId); require(bot != null && bot.botDifficulty != null, "请选择机器人"); bot.botDifficulty = action.botDifficulty;
                }
                return;
            }
            case "ready" -> { require(room.status.equals("lobby"), "游戏已开始"); player.ready = action.value; return; }
            case "setName" -> {
                require(action.name != null, "请求参数不正确");
                String name = action.name.strip();
                if (name.isEmpty()) name = "玩家 " + (Arrays.asList(Rules.COLORS).indexOf(player.color) + 1);
                if (!name.equals(player.name)) {
                    String previousName = player.name; player.name = name;
                    log(room, "log", player.id, previousName + " 将昵称改为 " + name);
                }
                return;
            }
            case "setAvatar" -> { require(action.avatarId != null && PlayerAvatars.IDS.contains(action.avatarId), "请选择内置角色形象"); player.avatarId = action.avatarId; return; }
            case "setMapSize" -> {
                require(room.hostId.equals(player.id) && room.status.equals("lobby"), "只有房主可在开局前修改地图大小");
                require(action.mapSize != null && Set.of("small", "medium", "large").contains(action.mapSize), "请选择小、中或大地图");
                room.mapSize = action.mapSize; return;
            }
            case "start" -> { require(room.hostId.equals(player.id) && room.status.equals("lobby"), "只有房主可开始游戏"); start(room); return; }
            case "newGame" -> {
                require(room.hostId.equals(player.id) && room.status.equals("finished"), "只有房主可在结束后再开一局");
                room.figureDrawId = random.id();
                room.status = "lobby"; room.economy = economyRules.snapshot(); room.chanceEventDescriptions.clear(); room.board.clear(); room.gameId = null; room.turnOrder.clear(); room.turnIndex = 0; room.turnNumber = 0;
                room.openingEndsAt = 0; room.startRewardCount = 0;
                room.phase = "pre_roll"; room.pending = null; room.trade = null; room.winnerId = null; room.dice = null; room.motion = null; room.logs.clear(); room.activityRotation = null; room.activity = null;
                for (Player p : room.players) { reset(p); p.ready = p.botDifficulty != null; } return;
            }
            case "surrender" -> { surrender(room, player); return; }
            case "removePlayer" -> {
                require(room.hostId.equals(player.id), "只有房主可移出玩家"); require(!room.status.equals("finished"), "请先返回大厅，再管理已结束对局的席位");
                Player target = player(room, action.playerId); require(target != null && !target.id.equals(player.id) && (!target.online || target.botDifficulty != null && room.status.equals("lobby")), "只能移出离线玩家或大厅机器人");
                if (room.status.equals("lobby")) room.players.remove(target);
                else {
                    require(!target.bankrupt, "该玩家已退出竞争"); boolean isCurrent = current(room) == target;
                    PendingDecision debt = paymentPending(room) && room.pending.playerId.equals(target.id) ? room.pending : null;
                    activities.removing(room, target.id);
                    economy.eliminate(room, target, debt == null ? null : debt.creditorId, debt == null ? 0 : debt.amount, true);
                    if (room.runtime.globalEvent == null && room.activity == null) { if (isCurrent) turns.advance(room); else turns.checkWinner(room); }
                } return;
            }
            default -> { }
        }
        require(room.status.equals("playing") && !player.bankrupt, "你当前不能进行游戏操作"); require(room.pausedReason == null, room.pausedReason == null ? "游戏已暂停" : room.pausedReason);
        if (ActivityService.isAction(action.type)) { activities.input(room, player, action); return; }
        require(room.activity == null || room.activity.stage.equals("payment"), "请先完成当前角落活动");
        if (room.trade != null) { trades.respond(room, player, action); return; }
        require(room.pending == null ? current(room) == player : room.pending.playerId.equals(player.id), "还没有轮到你");
        if (room.runtime.choice != null) {
            require(action.type.equals("contentDecision"), "请先完成当前私人选择"); content.decide(room, player, action); return;
        }
        if(action.type.equals("card") && player.hand.stream().anyMatch(c -> Objects.equals(c.id,action.cardId) && c.kind.equals("deathReturn"))) { content.anime.deathReturn(room,player,ContentService.find(player,action.cardId),action); return; }
        if (paymentPending(room) && !room.pending.defenseResolved) require(Set.of("paymentDefense", "rentDecision").contains(action.type), "请先选择本笔费用的防御或放弃");
        if (paymentPending(room)) require(Set.of("paymentDefense", "payDebt", "rentDecision", "sellBuilding", "mortgage", "sellLand", "tradeOffer", "declareBankruptcy").contains(action.type), "请先处理当前费用");
        if(action.type.equals("senbonzakuraStrike")) { content.neta.openPetals(room,player); return; }
        if(action.type.equals("purifyPollution")) { content.crossover.openPurify(room,player); return; }
        if(action.type.equals("constructionBuild")) { require(ConstructionService.offerRemote(content,room,player),"当前没有可用的远程施工机会"); return; }
        ruleRuntime.validateAction(room, action.type);
        switch (action.type) {
            case "roll" -> {
                require(room.phase.equals("pre_roll"), "本回合已移动");
                if(CrossoverService.turns(player,"BLUE_BIND")>0 || CrossoverService.state(room).stationaryTurn==room.turnNumber) { room.runtime.rollMode="STATIONARY"; StatusService.controlledSkip(room,player); }
                else room.runtime.rollMode = "RANDOM";
            }
            case "card" -> { CrossoverService.validateActive(room,player,ContentService.find(player,action.cardId)); items.use(room, player, action); }
            case "buy", "upgrade" -> {
                require(room.phase.equals(action.type) && room.pending != null && room.pending.tileId != null, "当前没有这项操作");
                Tile tile = room.board.get(room.pending.tileId); require(!PropertyEffects.frozen(tile), "神威空间中的地产无法操作"); long cost = action.type.equals("buy") ? tile.price : Rules.buildCost(room, tile);
                require(player.cash >= cost, "现金不足，可先管理资产或放弃");
                String result;
                if (action.type.equals("buy")) { require(tile.ownerId == null, "地产已被购买"); tile.ownerId = player.id; player.openingLandAvailable = false; result = " 买下 " + tile.name + "（" + tile.id + "号）"; }
                else { require(Objects.equals(tile.ownerId, player.id) && !tile.mortgaged && !AnimeService.iced(tile) && tile.level < Rules.MAX_LEVEL && !room.upgradedTiles.contains(tile.id), "这块地产当前不可升级"); tile.updateBuildingLevel(tile.level + 1); player.matchStats.builtLevels++; room.upgradedTiles.add(tile.id); result = " 升级 " + tile.name + "（" + tile.id + "号），建筑从 " + (tile.level - 1) + " 级升至 " + tile.level + " 级"; }
                player.cash -= cost;
                if(action.type.equals("upgrade")) ConstructionService.paid(room,player,tile);
                log(room, "log", player.id, player.name + result + "，支付银行 ¥" + String.format("%,d", cost) + "，现金余额 ¥" + String.format("%,d", player.cash));
                room.phase = "manage"; room.pending = null;
            }
            case "pass" -> { require(room.phase.equals("buy") || room.phase.equals("upgrade"), "当前没有可放弃的选项"); room.phase = "manage"; room.pending = null; }
            case "paymentDefense" -> items.defense(room, player, action);
            case "rentDecision" -> {
                require(room.phase.equals("rent") && room.pending != null, "当前没有待支付的租金");
                if (!room.pending.defenseResolved) {
                    if (Boolean.TRUE.equals(action.useCard)) action.cardId = player.hand.stream().filter(c -> c.kind.equals("immunity")).map(c -> c.id).findFirst().orElseThrow(() -> new GameError("你没有免租卡"));
                    items.defense(room, player, action);
                } else require(!Boolean.TRUE.equals(action.useCard), "本笔费用已完成防御选择");
                if (!Boolean.TRUE.equals(action.useCard) && room.pending != null) turns.pay(room, player);
            }
            case "payDebt" -> { require(paymentPending(room), "当前没有待支付的费用"); turns.pay(room, player); }
            case "declareBankruptcy" -> { require(paymentPending(room), "当前没有待支付的费用"); turns.declareBankruptcy(room, player); }
            case "sellBuilding", "mortgage", "redeem", "sellLand" -> {
                economy.manage(room, player, action.type, action.tileId);
                if (room.pending != null && room.pending.type.equals("upgrade")) {
                    Tile tile = room.board.get(room.pending.tileId); require(!PropertyEffects.frozen(tile), "神威空间中的地产无法操作"); if (!Objects.equals(tile.ownerId, player.id) || tile.mortgaged || tile.level >= Rules.MAX_LEVEL) { room.pending = null; room.phase = "manage"; }
                }
            }
            case "tradeOffer" -> trades.offer(room, player, action);
            case "endTurn" -> { require(room.phase.equals("manage"), "请先移动并处理当前事项"); }
            default -> throw new GameError("当前操作不可用");
        }
        ruleRuntime.accepted(room, action.type);
    }
    /** 输入进行中房间和本人玩家，按现有偿债清算退出竞争，再衔接活动、回合及胜负，无返回值。 */
    private void surrender(Room room, Player player) {
        require(room.status.equals("playing") && !player.bankrupt, "你当前不能投降");
        boolean isCurrent = current(room) == player;
        PendingDecision debt = paymentPending(room) && room.pending.playerId.equals(player.id) ? room.pending : null;
        activities.removing(room, player.id);
        economy.eliminate(room, player, debt == null ? null : debt.creditorId, debt == null ? 0 : debt.amount, false);
        player.matchStats.cause = "你主动投降，清算资产并退出本局竞争。";
        player.matchStats.causeQuote = "暂别财富争夺，留在场边为朋友加油。";
        log(room, "log", player.id, player.name + " 主动投降，退出本局竞争");
        if (room.runtime.globalEvent == null && room.activity == null) { if (isCurrent) turns.advance(room); else turns.checkWinner(room); }
    }
}
