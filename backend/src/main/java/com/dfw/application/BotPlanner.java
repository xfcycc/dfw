package com.dfw.application;

import com.dfw.domain.*;
import com.dfw.interfaces.vo.*;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;

/** 只读取公开局面和本人私有投影的规则机器人，不接触内部房间、隐藏随机数或其他手牌。 */
public final class BotPlanner {
    private final PublicRoomVo state;
    private final PrivatePlayerVo own;
    private final PublicPlayerVo me;
    private final Room economics = new Room();
    private final int horizon;
    private final boolean nightmare;
    private final Map<String, Long> liquidAssets = new HashMap<>();
    private final Map<String, double[]> visits = new HashMap<>();
    private final double reserve;
    private final Map<String, Double> reserves = new HashMap<>();
    private final Map<String, double[]> futureValues = new HashMap<>();
    private final Map<String, Integer> previousQuotes;
    private final boolean conservative;

    /** 输入安全投影、本人报价记忆与降级标记；保守模式跳过策略计算，正常模式预计算有界前瞻。 */
    public BotPlanner(PublicRoomVo state, PrivatePlayerVo own, Map<String, Integer> previousQuotes, boolean conservative) {
        this.state = state; this.own = own; me = person(own.playerId);
        this.previousQuotes = Map.copyOf(previousQuotes); this.conservative = conservative;
        nightmare = "nightmare".equals(me.botDifficulty);
        horizon = switch (me.botDifficulty) { case "easy" -> 1; case "hard", "nightmare" -> 6; default -> 3; };
        economics.economy = state.economy;
        if (conservative) { reserve = 0; return; }
        if (nightmare) for (Tile t : state.board) if (t.ownerId != null && !PropertyEffects.frozen(t)) {
            liquidAssets.merge(t.ownerId, Rules.propertyLiquidationValue(economics, t), Long::sum);
        }
        for (PublicPlayerVo p : state.players) if (!p.bankrupt) visits.put(p.id, forecast(p));
        for (PublicPlayerVo p : state.players) if (!p.bankrupt) reserves.put(p.id, cashReserve(p));
        reserve = reserves.get(me.id);
    }

    /** 输入保守标记，按本人候选完成建设选择，材料只来自本人手牌，事件不能阻塞机器人回合。 */
    private Action constructionChoice(boolean conservative) {
        ContentChoiceVo c=own.choice; Action a=action("contentDecision"); a.decisionId=c.id; a.accept=false;
        String kind=c.type.substring("construction_".length());
        if(kind.equals("remoteConstruction")) { a.accept=!conservative; return a; }
        List<Tile> candidates=c.tileIds.stream().map(id -> state.board.get(id)).toList();
        if(candidates.isEmpty()) return a;
        if(kind.equals("geoResonance")) {
            Tile center=conservative ? candidates.getFirst() : candidates.stream().max(Comparator.comparingDouble(this::resonanceValue)).orElseThrow();
            a.tileId=center.id; a.accept=true; return a;
        }
        if(kind.equals("remote")) {
            Tile target=conservative ? candidates.stream().filter(t -> me.cash>=ConstructionService.remoteCost(economics,t)).findFirst().orElse(null) : remoteBuildTarget(candidates);
            if(target!=null) { a.tileId=target.id; a.tileIds=List.of(target.id); a.accept=true; }
            return a;
        }
        if(kind.equals("sereniteaPot")) {
            double best=Double.NEGATIVE_INFINITY;
            for(int i=0;i<candidates.size();i++) for(int j=i+1;j<candidates.size();j++) {
                Tile first=candidates.get(i),second=candidates.get(j); int total=first.level+second.level+1;
                for(int level=0;level<=Rules.MAX_LEVEL;level++) {
                    int other=total-level; if(other<0 || other>Rules.MAX_LEVEL) continue;
                    double value=conservative ? 0 : valueAtLevel(first,me.id,level)+valueAtLevel(second,me.id,other)-value(first,me.id)-value(second,me.id);
                    if(value>best) { best=value; a.accept=true; a.tileIds=List.of(first.id,second.id); a.selection=level; a.tileId=level>0?first.id:second.id; }
                }
            }
            return a;
        }
        List<Tile> ordered=conservative ? candidates : candidates.stream().sorted(Comparator.comparingDouble((Tile t) -> upgradeValue(t,t.level+1)).reversed()).toList();
        a.tileId=ordered.getFirst().id; a.tileIds=List.of(a.tileId); a.accept=true;
        if(kind.equals("growthLink")) { if(ordered.size()<2) a.accept=false; else a.tileIds=List.of(ordered.get(0).id,ordered.get(1).id); }
        if(kind.equals("createBuild")) {
            List<Card> materials=conservative ? c.cards.stream().limit(1).toList() : c.cards.stream().sorted(Comparator.comparingDouble(this::keepValue)).limit(Math.min(2,ordered.size())).toList();
            a.accept=!materials.isEmpty(); a.discardCardIds=materials.stream().map(card -> card.id).toList(); a.tileIds=ordered.stream().limit(materials.size()).map(t -> t.id).toList();
        }
        return a;
    }

    /** 输入公开候选地产，返回保留现金后仍值得远程建造的目标；无目标返回空。 */
    private Tile remoteBuildTarget(List<Tile> candidates) {
        return candidates.stream().filter(t -> t.type.equals("property") && me.id.equals(t.ownerId) && !t.mortgaged && !PropertyEffects.frozen(t)
                && !AnimeService.iced(t) && t.level<Rules.MAX_LEVEL && !state.upgradedTiles.contains(t.id))
                .filter(t -> {
                    long cost = ConstructionService.remoteCost(economics,t);
                    return me.cash-cost>=reserve && upgradeValue(t,t.level+1)>cost+investmentRisk(cost);
                })
                .max(Comparator.comparingDouble(t -> upgradeValue(t,t.level+1))).orElse(null);
    }

    /** 输入近期是否已主动报价，返回下一合法意图。 */
    public Action next(boolean offered) {
        if (state.recoveryPending || state.pausedReason != null || !state.status.equals("playing") || me.bankrupt) return null;
        if (state.tradePending) {
            if (own.trade == null || !own.trade.toId.equals(me.id)) return null;
            Action a = action("tradeRespond"); a.accept = !conservative && acceptTrade(own.trade); return a;
        }
        if (own.choice != null) return choice(conservative);
        if (state.activity != null && !state.activity.stage.equals("payment")) return activity(conservative);
        if (state.pending != null && !state.pending.playerId.equals(me.id)) return null;
        if (state.pending == null && !state.turnOrder.get(state.turnIndex).equals(me.id)) return null;
        if (state.pending == null && state.activity == null && opponentOwnsAllLand()) return action("surrender");
        if (state.pending != null && Set.of("rent", "debt").contains(state.pending.type)) return payment(offered, conservative);
        if (Set.of("buy", "upgrade").contains(state.phase)) {
            if (conservative) return action("pass");
            Tile tile = state.board.get(state.pending.tileId);
            long cost = state.phase.equals("buy") ? tile.price : Rules.buildCost(economics, tile);
            double gain = state.phase.equals("buy") ? value(tile, me.id) : upgradeValue(tile, tile.level + 1);
            return action(me.cash >= cost && me.cash - cost >= reserve && gain >= cost * (horizon == 1 ? .8 : .95) + investmentRisk(cost) ? state.phase : "pass");
        }
        if (!conservative) {
            if(own.petalsAvailable && state.phase.equals("pre_roll") && state.board.stream().anyMatch(t -> t.ownerId!=null && !t.ownerId.equals(me.id) && t.level>0 && !PropertyEffects.frozen(t) && PropertyEffects.shieldCharges(t)==0)) return action("senbonzakuraStrike");
            if (state.phase.equals("pre_roll") && (!own.activeCardUsed || own.bankaiActive && own.bankaiRemaining>0 || own.hand.stream().anyMatch(c -> c.projected && c.expiresAtTurn==state.turnNumber))) { Action card = activeCard(); if (card != null) return card; }
            if (!offered) { Action trade = offer(); if (trade != null) return trade; }
            Tile redeem = state.board.stream().filter(t -> me.id.equals(t.ownerId) && !PropertyEffects.frozen(t) && t.mortgaged && me.cash - Rules.redeemCost(t) >= reserve)
                    .max(Comparator.comparingDouble(t -> rentWhenActive(t, t.level) * traffic(t, me.id) / Math.max(1, Rules.redeemCost(t)))).orElse(null);
            if (redeem != null) return tileAction("redeem", redeem.id);
        }
        return action(state.phase.equals("pre_roll") ? "roll" : "endTurn");
    }

    /** 读取当前局面，仅在场上唯一对手拥有棋盘全部地产时返回真。 */
    private boolean opponentOwnsAllLand() {
        List<PublicPlayerVo> opponents = state.players.stream().filter(p -> !p.bankrupt && !me.id.equals(p.id)).toList();
        if (opponents.size() != 1) return false;
        String opponentId = opponents.getFirst().id;
        List<Tile> properties = state.board.stream().filter(t -> t.type.equals("property")).toList();
        return !properties.isEmpty() && properties.stream().allMatch(t -> opponentId.equals(t.ownerId));
    }

    /** 输入保守标记，返回本人内容选择，包括可负担的开局保底地产。 */
    private Action choice(boolean conservative) {
        if(own.choice.type.startsWith("construction_")) return constructionChoice(conservative);
        if(own.choice.type.startsWith("cross_")) return crossoverChoice(conservative);
        ContentChoiceVo c = own.choice; Action a = action("contentDecision"); a.decisionId = c.id; a.accept = true;
        switch (c.type) {
            case LandSwap.TYPE -> chooseLandSwap(a,c,conservative);
            case "opening_land" -> a.accept = !conservative && c.tileIds.stream().map(state.board::get)
                    .anyMatch(t -> t.ownerId == null && !PropertyEffects.frozen(t) && me.cash >= t.price);
            case "hand_limit" -> a.keepCardIds = (conservative ? c.cards.stream() : c.cards.stream().sorted(Comparator.comparingDouble(this::keepValue).reversed())).limit(c.handLimit > 0 ? c.handLimit : 6).map(card -> card.id).toList();
            case "free_upgrade", "full_upgrade" -> {
                a.tileId = conservative ? null : c.tileIds.stream().max(Comparator.comparingDouble(id -> upgradeValue(state.board.get(id), c.type.equals("full_upgrade") ? Rules.MAX_LEVEL : state.board.get(id).level + 1))).orElse(null);
                a.accept = a.tileId != null;
            }
            case "self_destroy", "opponent_destroy" -> a.tileId = conservative ? c.tileIds.stream().findFirst().orElse(null) : c.tileIds.stream().max(Comparator.comparingDouble(id -> {
                Tile t = state.board.get(id); double loss = value(t, t.ownerId) - valueAtLevel(t, t.ownerId, 0);
                return c.type.equals("self_destroy") ? -loss : loss * threat(person(t.ownerId));
            })).orElse(null);
            case "neta_bid" -> {
                // 机器人只使用本人手牌及公开候选，不读取其他玩家的秘密投入。
                a.accept=true;
                if(!conservative) {
                    double reward=state.researchCandidates.stream().mapToDouble(this::keepValue).max().orElse(startIncome());
                    List<Card> materials=c.cards.stream().sorted(Comparator.comparingDouble(this::keepValue)).limit(2).toList();
                    List<String> bids=new ArrayList<>(); double cost=0;
                    for(Card material:materials) if(cost+keepValue(material)<reward*.6) { bids.add(material.id); cost+=keepValue(material); }
                    if(!bids.isEmpty()) a.discardCardIds=bids;
                }
            }
            case "neta_reward" -> a.cardId=c.cards.stream().max(Comparator.comparingDouble(this::keepValue)).orElseThrow().id;
            case "neta_petals" -> {
                a.tileIds=c.tileIds.stream().map(id -> state.board.get(id)).filter(t -> conservative || PropertyEffects.shieldCharges(t)==0).sorted(Comparator.comparingLong((Tile t) -> Rules.buildCost(economics,t)*t.level).reversed()).limit(c.numbers.getFirst()).map(t -> t.id).toList(); a.accept=!a.tileIds.isEmpty();
            }
            case "neta_petal_defense" -> { a.accept=true; a.selection=c.numbers.getFirst(); }
            case "neta_bankai" -> {
                double score=Double.NEGATIVE_INFINITY;
                for(int point:c.numbers) for(int direction:List.of(1,-1)) {
                    double gain=conservative ? point*direction : movementValue(me,me.position,point*direction);
                    if(gain>score) { score=gain; a.point=point; a.direction=direction; }
                }
            }
            case "neta_research" -> a.cardId=(conservative?c.cards.stream().findFirst():c.cards.stream().max(Comparator.comparingDouble(this::keepValue))).orElseThrow().id;
            case "neta_ignite" -> {
                a.accept=false;
                if(!conservative && !c.cards.isEmpty()) {
                    Card fuel=c.cards.stream().min(Comparator.comparingDouble(this::keepValue)).orElseThrow(); double score=0;
                    for(int point=1;point<=6;point++) { double gain=movementValue(me,me.position,point)-keepValue(fuel); if(gain>score) { score=gain; a.accept=true; a.point=point; a.cardId=fuel.id; } }
                }
            }
            case "discover" -> a.cardId = (conservative ? c.cards.stream().findFirst() : c.cards.stream().max(Comparator.comparingDouble(this::keepValue))).orElseThrow().id;
            case "recycle" -> {
                if(conservative) a.accept=false;
                else { a.discardCardIds=c.cards.stream().filter(card -> keepValue(card)<=startIncome()*.3).map(card -> card.id).toList(); if(a.discardCardIds.isEmpty()) a.discardCardIds=List.of(c.cards.stream().min(Comparator.comparingDouble(this::keepValue)).orElseThrow().id); }
            }
            case "anime_projection" -> a.cardId=c.cards.stream().max(Comparator.comparingDouble(this::keepValue)).orElseThrow().id;
            case "anime_defense" -> a.cardId=c.cards.stream().findFirst().orElseThrow().id;
            case "anime_rewind" -> {
                a.accept = !conservative && state.dice != null && shouldRewind(state.dice, c.rollBonus);
                if (a.accept) a.cardId = c.cards.getFirst().id;
            }
            case "anime_vote" -> { a.playerId=c.playerIds.stream().max(Comparator.comparingLong(id -> person(id).netWorth)).orElse(null); a.accept=a.playerId!=null; }
            case "gamble" -> a.accept = !conservative && gamble(c.content);
            case "release", "movement_release" -> {
                a.cardId = (c.type.equals("movement_release")?c.cards:own.hand).stream().filter(card -> card.kind.equals("release") && !own.disabledCardIds.contains(card.id)).map(card -> card.id).findFirst().orElse(null);
                a.accept = a.cardId != null && (conservative || c.portalMove == null || shouldCancelPortal(c.portalMove));
                if (!a.accept) a.cardId = null;
            }
            default -> throw new GameError("机器人尚未支持的私人选择：" + c.type);
        }
        return a;
    }

    /** 输入报价频率和保守标记，先防御再付款；抵押筹款不足时选择卖房或整售，避免误申请清算。 */
    private Action payment(boolean offered, boolean conservative) {
        PendingDecision debt = state.pending;
        if (!debt.defenseResolved) return paymentDefense(debt);
        Card recovery=own.hand.stream().filter(c -> c.kind.equals("deathReturn")).findFirst().orElse(null);
        if(recovery!=null && (debt.creditorId!=null || state.board.stream().noneMatch(t -> me.id.equals(t.ownerId) && !t.mortgaged && !PropertyEffects.frozen(t))) && me.cash + state.board.stream().filter(t -> me.id.equals(t.ownerId) && !PropertyEffects.frozen(t)).mapToLong(t -> Rules.propertyLiquidationValue(economics,t)).sum()<debt.amount) { Action recover=action("card"); recover.cardId=recovery.id; return recover; }
        if (me.cash >= debt.amount) return action("payDebt");
        if (!offered && !conservative && debt.creditorId != null) { Action trade = offer(); if (trade != null) return trade; }
        /*
         * 先抵押再出售会多付赎回费用；全部抵押仍不够时，直接选择更高收益的出售路径，
         * 避免本来整售能偿清，却因先抵押降低最终可用现金。
         */
        long mortgageCash = me.cash + state.board.stream().filter(t -> me.id.equals(t.ownerId) && !PropertyEffects.frozen(t) && !t.mortgaged).mapToLong(t -> Rules.mortgageValue(economics, t)).sum();
        if (mortgageCash < debt.amount) {
            var sales = state.board.stream().filter(t -> me.id.equals(t.ownerId) && !PropertyEffects.frozen(t) && Rules.propertyLiquidationValue(economics, t) > (t.mortgaged ? 0 : Rules.mortgageValue(economics, t)));
            Tile sale = (conservative ? sales.findFirst() : sales.min(Comparator.comparingDouble(t -> rentWhenActive(t, t.level) * traffic(t, me.id) / Math.max(1, Rules.propertyLiquidationValue(economics, t))))).orElse(null);
            if (sale != null) {
                boolean sellBuilding = !sale.mortgaged && sale.level > 0 && Rules.propertyLiquidationValue(economics, sale) > Math.max(Rules.mortgageValue(economics, sale), Rules.landValue(economics, sale));
                return tileAction(sellBuilding ? "sellBuilding" : "sellLand", sale.id);
            }
        }
        var available = state.board.stream().filter(t -> me.id.equals(t.ownerId) && !PropertyEffects.frozen(t) && !t.mortgaged);
        Tile mortgage = (conservative ? available.findFirst() : available.min(Comparator.comparingDouble(t -> rent(t, t.level) * traffic(t, me.id) / Math.max(1, Rules.mortgageValue(economics, t))))).orElse(null);
        if (mortgage != null) return tileAction("mortgage", mortgage.id);
        return action("declareBankruptcy");
    }

    /** 输入素材选择和保守标记，只根据本人候选完成，不读取对手暗牌或内部样本。 */
    private Action crossoverChoice(boolean safe) {
        ContentChoiceVo c=own.choice; Action a=action("contentDecision"); a.decisionId=c.id; a.accept=true;
        switch(c.type) {
            case "cross_fusion_materials" -> { a.discardCardIds=c.cards.stream().sorted(Comparator.comparingDouble(this::keepValue)).limit(2).map(x -> x.id).toList(); a.accept=a.discardCardIds.size()==2; }
            case "cross_fusion_confirm" -> { }
            case "cross_pink_materials" -> a.discardCardIds=c.cards.stream().sorted(Comparator.comparingDouble(this::keepValue)).limit(3).map(x -> x.id).toList();
            case "cross_pink_pick" -> { a.cardSelections=new LinkedHashMap<>(); c.cardOptions.forEach((id,options) -> a.cardSelections.put(id,options.stream().max(Comparator.comparingDouble(this::keepValue)).orElseThrow().id)); }
            case "cross_mend" -> a.tileIds=c.tileIds.stream().sorted(Comparator.comparingInt((Integer id) -> state.board.get(id).damageLevel-state.board.get(id).level).reversed()).limit(3).toList();
            case "cross_charge" -> { a.tileId=c.tileIds.stream().findFirst().orElse(null); a.accept=a.tileId!=null; }
            case "cross_purify" -> { a.tileId=c.tileIds.stream().findFirst().orElse(null); Card material=c.cards.stream().min(Comparator.comparingDouble(this::keepValue)).orElse(null); a.cardId=material==null?null:material.id; a.accept=a.tileId!=null && material!=null && (!safe || state.board.get(a.tileId).level>1); }
            case "cross_bind_release", "cross_rest_cleanse" -> { a.cardId=c.cards.stream().findFirst().map(x -> x.id).orElse(null); a.accept=a.cardId!=null; }
            case "cross_boost" -> {
                a.accept = !safe && walkLandingValue(me, walk(me, me.position, 1, -1, -1, 0, true, -1)) >= landingValue(me, me.position);
            }
            case "cross_duel_target" -> { a.playerId=c.playerIds.stream().findFirst().orElse(null); a.cardId=c.cards.stream().min(Comparator.comparingDouble(this::keepValue)).map(x -> x.id).orElse(null); a.accept=!safe && a.playerId!=null; }
            case "cross_duel_stake" -> { a.cardId=c.cards.stream().min(Comparator.comparingDouble(this::keepValue)).map(x -> x.id).orElse(null); a.accept=!safe && a.cardId!=null; }
            default -> throw new GameError("未知素材私人选择");
        }
        return a;
    }

    /** 输入新素材道具及候选命令，估计收益并固定合法目标，避免空目标反复重试。 */
    private double crossoverCard(Card card,Action candidate) {
        double base=startIncome();
        switch(card.kind) {
            case "asunaFlash" -> {
                double normal=rollValue(me,me.position,0), best=Double.NEGATIVE_INFINITY, damage=0, start=0;
                for(int i=1;i<=6;i++) {
                    int dest=(me.position+i)%state.board.size(); Tile tile=state.board.get(dest);
                    damage+=strikeValue(tile,true);
                    if (dest == me.startPosition) start = nightmare ? startRewardValue() : startIncome();
                    double value=landingValue(me,dest)+damage+start-normal;
                    if(value>best) { best=value; candidate.point=i; }
                }
                return best;
            }
            case "revealingSwords", "kingsPressure", "blueSilverBind" -> {
                PublicPlayerVo target=state.players.stream().filter(p -> !p.bankrupt && !p.id.equals(me.id) && (card.kind.equals("blueSilverBind")?GameSupport.nearbyDistance(me.position,p.position,state.board.size())<=6 && p.controlProtectionTurns==0:card.kind.equals("revealingSwords")?p.handSealTurns==0:card.parameters.getOrDefault("version",0L)>=2?p.attackSealTurns==0:p.urSealTurns==0)).max(Comparator.comparingLong(p -> p.netWorth)).orElse(null);
                if(target==null) return Double.NEGATIVE_INFINITY; candidate.playerId=target.id; return base*.65;
            }
            case "shadowBlade" -> {
                List<Tile> targets=state.board.stream().filter(this::enemyBuilding).toList();
                double best=Double.NEGATIVE_INFINITY;
                for(Tile first:targets) {
                    double single=strikeValue(first,false);
                    if(single>best) { best=single; candidate.tileIds=List.of(first.id); }
                    for(Tile second:targets) if(second.id>first.id && GameSupport.nearbyDistance(first.id,second.id,state.board.size())<=2) {
                        double pair=single+strikeValue(second,false);
                        if(pair>best) { best=pair; candidate.tileIds=List.of(first.id,second.id); }
                    }
                }
                return best;
            }
            case "fusion" -> { double cost=own.hand.stream().filter(c -> !c.id.equals(card.id)).sorted(Comparator.comparingDouble(this::keepValue)).limit(2).mapToDouble(this::keepValue).sum(); return own.hand.size()>=3?base*2-cost:Double.NEGATIVE_INFINITY; }
            case "nuwaMend" -> { return state.board.stream().anyMatch(t -> me.id.equals(t.ownerId) && me.id.equals(t.damageOwnerId) && t.damageLevel>t.level && !PropertyEffects.frozen(t) && me.personalTurns<=t.damageUntilTurn)?base:Double.NEGATIVE_INFINITY; }
            case "endlessClouds" -> {
                return me.blueBindTurns>0 || me.attackSealTurns>0 || state.board.stream().anyMatch(t -> me.id.equals(t.ownerId)
                        && (t.corruptionTurns>0 || me.id.equals(t.nzothOwnerId) || t.kamuiCasterId!=null && !me.id.equals(t.kamuiCasterId))) ? base : Double.NEGATIVE_INFINITY;
            }
            case "goldenCore" -> { return me.cultivated?Double.NEGATIVE_INFINITY:base; }
            case "namelessSword" -> { return state.board.stream().anyMatch(t -> t.ownerId!=null && !t.ownerId.equals(me.id) && t.level>0)?base*.5:Double.NEGATIVE_INFINITY; }
            case "defenseSpecialization" -> { return me.defenseSpecializationTurns==0 && state.board.stream().anyMatch(t -> me.id.equals(t.ownerId) && t.level>1)?base*.5:Double.NEGATIVE_INFINITY; }
            case "doubleBoost" -> { return base*.3; }
            default -> { return Double.NEGATIVE_INFINITY; }
        }
    }

    /** 输入公开地产，检查是否为有建筑且未封印的存活对手地产。 */
    private boolean enemyBuilding(Tile tile) {
        return tile.type.equals("property") && tile.ownerId!=null && !me.id.equals(tile.ownerId) && tile.level>0
                && !PropertyEffects.frozen(tile) && !person(tile.ownerId).bankrupt;
    }

    /** 输入地产以及斩击前是否清空护盾，返回这一击的公开估值。 */
    private double strikeValue(Tile tile,boolean clearsShields) {
        if(!enemyBuilding(tile) || person(tile.ownerId).defenseSpecializationTurns>0) return 0;
        long cost=Rules.buildCost(economics,tile);
        return cost*threat(person(tile.ownerId))*(!clearsShields && PropertyEffects.shieldCharges(tile)>0 ? .15 : 1);
    }

    /** 输入共鸣中心，合计三格内所有实际可升级的自家地产收益。 */
    private double resonanceValue(Tile center) {
        return ConstructionService.resonanceArea(state.board,center.id).stream().filter(this::buildable)
                .mapToDouble(t -> upgradeValue(t,t.level+1)).sum();
    }

    /** 输入公开地块，返回是否符合当前回合的自家升级条件。 */
    private boolean buildable(Tile tile) {
        return me.id.equals(tile.ownerId) && !PropertyEffects.frozen(tile) && !AnimeService.iced(tile) && !tile.mortgaged
                && tile.level<Rules.MAX_LEVEL && !state.upgradedTiles.contains(tile.id);
    }

    /** 输入当前费用，比较魂环与手牌减免、现金安全及保留成本，返回互斥的付款防御选择。 */
    private Action paymentDefense(PendingDecision debt) {
        Action a = action("paymentDefense"); a.decisionId = debt.id;
        double best = 0, bestCost = Double.POSITIVE_INFINITY;
        double safety = conservative ? 0 : Math.min(reserve, me.cash * .25);
        boolean bestSafe = false;
        if(debt.type.equals("rent") && debt.amount>0 && own.soulRingRemaining>0) {
            double typical=state.board.stream().filter(t -> t.ownerId!=null && !me.id.equals(t.ownerId) && !person(t.ownerId).bankrupt).mapToLong(t -> rent(t,t.level)).average().orElse(0);
            double cost=conservative || own.soulRingTurns<=1?0:typical*.65;
            double score=debt.amount-cost;
            if(score>0 || me.cash<debt.amount) { a.useSoulRing=true; best=score; bestCost=cost; bestSafe=me.cash>=safety; }
        }
        for (Card c : own.hand) {
            if(own.disabledCardIds.contains(c.id)) continue;
            long saving = c.kind.equals("immunity") && debt.type.equals("rent") ? debt.amount : c.kind.equals("halfPayment") ? debt.amount / 2 : 0;
            if (saving <= 0) continue;
            long copies = own.hand.stream().filter(card -> card.kind.equals(c.kind)).count();
            double cost = conservative ? 0 : keepValue(c) / Math.sqrt(copies);
            if (own.hand.size() >= (me.handLimit == null ? 6 : me.handLimit)) cost *= .8;
            double urgency = Math.max(0, Math.min(1, (safety - me.cash + debt.amount) / Math.max(1, safety)));
            cost *= 1 - urgency * .85;
            double after = me.cash - debt.amount + saving;
            double relief = Math.max(0, safety - me.cash + debt.amount) - Math.max(0, safety - after);
            double score = conservative || me.cash < debt.amount ? saving : saving + relief * .75 - cost;
            if (score <= 0) continue;
            boolean safe = after >= safety;
            boolean better = safe == bestSafe && (safe && cost < bestCost || (!safe || cost == bestCost) && score > best);
            if (a.cardId == null && !Boolean.TRUE.equals(a.useSoulRing) || safe && !bestSafe || better) {
                best = score; bestCost = cost; bestSafe = safe; a.cardId = c.id; a.useSoulRing=null;
            }
        }
        return a;
    }

    /** 输入本人收到的报价，先判断是否应守住地产，再使用与主动报价相同的评分决定是否接受。 */
    private boolean acceptTrade(Trade t) { return canGiveLand(t) && tradeScore(t, me) >= tradeMargin(t, me); }

    /** 输入完整报价，判断噩梦档能否让出地产；只有换回地产才继续评估。 */
    private boolean canGiveLand(Trade t) {
        if (!nightmare) return true;
        boolean from = me.id.equals(t.fromId);
        List<Integer> give = from ? t.giveTiles : t.wantTiles, want = from ? t.wantTiles : t.giveTiles;
        if (give.isEmpty()) return true;
        if (want.isEmpty()) return false;
        if (salePreventsLiquidation(t, give, want)) return true;

        String buyer = from ? t.toId : t.fromId;
        int size = state.board.size();
        for (int id : give) for (int offset = -2; offset <= 0; offset++) {
            Tile first = state.board.get(Math.floorMod(id + offset, size));
            Tile middle = state.board.get((first.id + 1) % size);
            Tile last = state.board.get((first.id + 2) % size);
            if (ownedAfter(first, buyer, t) && ownedAfter(middle, buyer, t) && ownedAfter(last, buyer, t)) return false;
        }

        long lost = give.stream().filter(id -> !state.board.get(id).mortgaged).count()
                - want.stream().filter(id -> !state.board.get(id).mortgaged).count();
        if (lost > 0) {
            double need = paymentNeed(me);
            long cashAfter = me.cash + cashChange(t, me) + (from ? t.debtCredit : 0);
            if (me.cash >= need || cashAfter < need) return false;
            long held = state.board.stream().filter(tile -> me.id.equals(tile.ownerId) && !tile.mortgaged).count();
            if (held - lost < 2) return false;
        }
        return rentalIncome(me, t) >= rentalIncome(me, null) * .7;
    }

    /** 输入报价和本次交换的地产，判断银行变现原本不够偿债、成交后却能够偿债的情形。 */
    private boolean salePreventsLiquidation(Trade t, List<Integer> give, List<Integer> want) {
        PendingDecision debt = state.pending;
        if (debt == null || t.debtId == null || !t.debtId.equals(debt.id) || !me.id.equals(debt.playerId)) return false;
        long funds = me.cash + liquidAssets.getOrDefault(me.id, 0L);
        if (funds >= debt.amount) return false;
        funds += cashChange(t, me) + t.debtCredit;
        for (int id : give) funds -= Rules.propertyLiquidationValue(economics, state.board.get(id));
        for (int id : want) funds += Rules.propertyLiquidationValue(economics, state.board.get(id));
        return funds >= debt.amount;
    }

    /** 无入参，枚举买卖、互换和抵债，仅挑选有明确动机、收益足够且对方可能接受的一份报价。 */
    private Action offer() {
        Action best = null; double bestGain = startIncome() * .025;
        boolean debt = state.pending != null && Set.of("rent", "debt").contains(state.pending.type);
        for (PublicPlayerVo other : state.players) if (!other.bankrupt && other.online && !other.id.equals(me.id)) {
            for (Tile t : state.board) if (t.type.equals("property") && !PropertyEffects.frozen(t) && (me.id.equals(t.ownerId) || !debt && other.id.equals(t.ownerId))) {
                Action assets = trade(other.id);
                if (me.id.equals(t.ownerId)) assets.giveTiles = List.of(t.id); else assets.wantTiles = List.of(t.id);
                Action candidate = negotiate(assets, other, false);
                if (candidate != null) {
                    double gain = tradeScore(quote(candidate), me);
                    if (gain > bestGain) { best = candidate; bestGain = gain; }
                }
                if (debt && other.id.equals(state.pending.creditorId)) {
                    candidate = negotiate(assets, other, true);
                    if (candidate != null) {
                        double gain = tradeScore(quote(candidate), me);
                        if (gain > bestGain) { best = candidate; bestGain = gain; }
                    }
                }
            }
            if (!debt) for (Tile give : state.board) if (me.id.equals(give.ownerId) && !PropertyEffects.frozen(give)) for (Tile want : state.board) if (other.id.equals(want.ownerId) && !PropertyEffects.frozen(want)) {
                Action assets = trade(other.id); assets.giveTiles = List.of(give.id); assets.wantTiles = List.of(want.id);
                Action candidate = negotiate(assets, other, false);
                if (candidate != null) {
                    double gain = tradeScore(quote(candidate), me);
                    if (gain > bestGain) { best = candidate; bestGain = gain; }
                }
            }
        }
        return best;
    }

    /** 输入交换资产、对方及是否抵债，试算有限价格，返回符合主动交易动机及双方评分的最佳报价。 */
    private Action negotiate(Action assets, PublicPlayerVo other, boolean credit) {
        Trade base = quote(assets);
        double mine = tradeScore(base, me), theirs = tradeScore(base, other);
        if (!Double.isFinite(mine) || !Double.isFinite(theirs)) return null;
        boolean pay = !credit && mine > theirs;
        PublicPlayerVo buyer = pay ? me : other;
        PublicPlayerVo seller = pay ? other : me;
        long limit = credit ? state.pending.amount : Math.max(0, buyer.cash - (long)Math.ceil(reserves.get(buyer.id) * tradeWeight(buyer, .2, .45, .65)));
        double plainMine = tileValues(assets.wantTiles, me.id) - tileValues(assets.giveTiles, me.id);
        double plainTheirs = tileValues(assets.giveTiles, other.id) - tileValues(assets.wantTiles, other.id);
        double discount = 1 - cashPressure(seller) * tradeWeight(me, .05, .12, .2) - cashPressure(buyer) * tradeWeight(me, .03, .08, .12);
        Set<Long> prices = new LinkedHashSet<>(); prices.add(0L); prices.add(limit);
        for (double center : new double[] { Math.abs(mine - theirs) / 2, Math.abs(plainMine - plainTheirs) / 2 * discount })
            for (double factor : new double[] { .8, 1, 1.2 }) prices.add(Math.max(0, Math.min(limit, Math.round(center * factor))));
        Action best = null; double bestGain = startIncome() * .025;
        for (long price : prices) {
            Action candidate = trade(other.id); candidate.giveTiles = assets.giveTiles; candidate.wantTiles = assets.wantTiles;
            if (credit) candidate.debtCredit = price;
            else if (pay) candidate.giveCash = price;
            else candidate.wantCash = price;
            if (repeated(candidate)) continue;
            Trade t = quote(candidate);
            if (!canGiveLand(t)) continue;
            double gain = tradeScore(t, me);
            if (gain >= offerMargin(t) && gain > bestGain && tradeMotive(t, gain) && tradeScore(t, other) >= tradeMargin(t, other)) { best = candidate; bestGain = gain; }
        }
        return best;
    }

    /** 输入报价，返回高于被动接受要求的主动报价收益门槛；当前欠款筹资沿用较低门槛。 */
    private double offerMargin(Trade t) {
        boolean debt = state.pending != null && me.id.equals(state.pending.playerId) && t.debtId != null;
        double paid = t.giveCash + tileValues(t.giveTiles, me.id);
        return Math.max(tradeMargin(t, me), Math.max(startIncome() * (debt ? .025 : .12), paid * (debt ? .02 : .08)));
    }

    /** 输入报价及综合收益，只为补现金缺口、改善连片或收入、明显高收益的机会主动交易。 */
    private boolean tradeMotive(Trade t, double gain) {
        if (nightmare) return clusterValue(me, t) > clusterValue(me, null);
        double shortage = Math.max(0, paymentNeed(me) - me.cash);
        if (shortage > 0 && cashChange(t, me) + t.debtCredit > 0) return true;
        if (clusterValue(me, t) - clusterValue(me, null) >= startIncome() * .08) return true;
        double incomeGain = rentalIncome(me, t) - rentalIncome(me, null);
        if (me.cash + cashChange(t, me) >= reserve && incomeGain >= Math.max(startIncome() * .04, rentalIncome(me, null) * .15)) return true;
        double assets = t.giveCash + tileValues(t.giveTiles, me.id) + tileValues(t.wantTiles, me.id);
        return gain >= Math.max(startIncome() * .3, assets * .18);
    }

    /** 输入报价与评估者，综合本人收益、对方收益及双方排名变化；现金不足时返回不可接受分数。 */
    private double tradeScore(Trade t, PublicPlayerVo actor) {
        PublicPlayerVo from = person(t.fromId), to = person(t.toId), other = actor.id.equals(t.fromId) ? to : from;
        if (from.cash < t.giveCash || to.cash < t.wantCash) return Double.NEGATIVE_INFINITY;
        long delta = cashChange(t, actor);
        if (delta < 0 && actor.cash + delta < reserves.get(actor.id) * tradeWeight(actor, .2, .45, .65)) return Double.NEGATIVE_INFINITY;
        double mine = tradeBenefit(t, actor), theirs = tradeBenefit(t, other);
        double ownAfter = actor.netWorth + worthChange(t, actor), otherAfter = other.netWorth + worthChange(t, other);
        int ownRank = rank(actor, actor.netWorth, other, other.netWorth), otherRank = rank(other, other.netWorth, actor, actor.netWorth);
        int ownRankAfter = rank(actor, ownAfter, other, otherAfter), otherRankAfter = rank(other, otherAfter, actor, ownAfter);
        double threat = 1 + (otherRank < ownRank ? .5 : 0) + .25 * Math.min(2, other.netWorth / (double)Math.max(1, actor.netWorth));
        double gapChange = Math.max(0, otherAfter - ownAfter) - Math.max(0, other.netWorth - actor.netWorth);
        double rankCost = gapChange * tradeWeight(actor, .01, .03, .06)
                + (ownRankAfter - ownRank + (otherRank - otherRankAfter) * .5) * startIncome() * tradeWeight(actor, .02, .06, .12);
        return mine - Math.max(0, theirs) * threat * tradeWeight(actor, .02, .08, .18) - rankCost;
    }

    /** 输入报价与一方，返回现金、地产、抵债、资金压力、连片及失去核心收入的主观收益。 */
    private double tradeBenefit(Trade t, PublicPlayerVo actor) {
        boolean from = actor.id.equals(t.fromId);
        double property = tileValues(from ? t.wantTiles : t.giveTiles, actor.id) - tileValues(from ? t.giveTiles : t.wantTiles, actor.id);
        double debt = from ? t.debtCredit : -t.debtCredit;
        double beforeNeed = paymentNeed(actor), afterNeed = beforeNeed;
        if (state.pending != null && actor.id.equals(state.pending.playerId) && Objects.equals(t.debtId, state.pending.id)) afterNeed -= t.debtCredit;
        double liquidity = (Math.max(0, beforeNeed - actor.cash) - Math.max(0, afterNeed - actor.cash - cashChange(t, actor))) * tradeWeight(actor, .3, .7, 1.1);
        return cashChange(t, actor) + property + debt + liquidity + clusterValue(actor, t) - clusterValue(actor, null) - retentionCost(t, actor);
    }

    /** 输入玩家及可选报价，按交易后产权和连片计算预计租金，停租地产不计入。 */
    private double rentalIncome(PublicPlayerVo actor, Trade t) {
        return state.board.stream().filter(tile -> ownedAfter(tile, actor.id, t))
                .mapToDouble(tile -> rent(tile, tile.level, 1, PropertyEffects.connectedRentPercent(state.board, tile, neighbor -> ownedAfter(neighbor, actor.id, t))) * traffic(tile, actor.id)).sum();
    }

    /** 输入报价与持有人，按失去的收入占比和高租金计算惜售补偿；换回收入资产、资金紧张时降低代价。 */
    private double retentionCost(Trade t, PublicPlayerVo actor) {
        boolean from = actor.id.equals(t.fromId);
        List<Integer> give = from ? t.giveTiles : t.wantTiles, want = from ? t.wantTiles : t.giveTiles;
        double before = rentalIncome(actor, null), lostIncome = Math.max(0, before - rentalIncome(actor, t));
        double totalRent = state.board.stream().filter(tile -> actor.id.equals(tile.ownerId)).mapToDouble(tile -> rent(tile, tile.level)).sum();
        double lostRent = Math.max(0, give.stream().mapToDouble(id -> rent(state.board.get(id), state.board.get(id).level)).sum()
                - want.stream().mapToDouble(id -> rent(state.board.get(id), state.board.get(id).level)).sum());
        double share = Math.max(lostIncome / Math.max(1, before), lostRent / Math.max(1, totalRent));
        double capital = Math.max(0, tileValues(give, actor.id) - tileValues(want, actor.id));
        return (capital * share * tradeWeight(actor, .15, .4, .6) + lostRent * tradeWeight(actor, .25, .7, 1)
                + lostIncome * tradeWeight(actor, .3, .8, 1.2)) * (1 - cashPressure(actor) * .85);
    }

    /** 输入玩家与可选报价，估算同街区相邻地产的长期经营价值；保留抵押地产赎回后的潜力。 */
    private double clusterValue(PublicPlayerVo actor, Trade t) {
        double result = 0; int size = state.board.size();
        for (int i = 0; i < size; i++) {
            Tile current = state.board.get(i), next = state.board.get((i + 1) % size), previous = state.board.get((i + size - 1) % size);
            if (next.district != current.district || !ownedAfter(current, actor.id, t) || !ownedAfter(next, actor.id, t)) continue;
            double active = current.mortgaged || next.mortgaged ? .35 : 1;
            result += Math.min(current.price, next.price) * active;
            if (previous.district == current.district && ownedAfter(previous, actor.id, t)) result += Math.min(previous.price, Math.min(current.price, next.price)) * active * (previous.mortgaged ? .175 : .5);
        }
        return result * tradeWeight(actor, .06, .18, .3);
    }

    /** 输入地产、玩家与可选报价，判断交易后归属；仅查看本次报价列明的地产与公开产权。 */
    private boolean ownedAfter(Tile tile, String id, Trade t) {
        if (!tile.type.equals("property")) return false;
        String owner = t == null ? tile.ownerId : t.giveTiles.contains(tile.id) ? t.toId : t.wantTiles.contains(tile.id) ? t.fromId : tile.ownerId;
        return id.equals(owner);
    }

    /** 输入报价和玩家，返回真实公开净资产的变化；待付债务不在现有排行榜口径中，不把抵债虚算成现金。 */
    private double worthChange(Trade t, PublicPlayerVo actor) {
        boolean from = actor.id.equals(t.fromId); double result = cashChange(t, actor);
        for (int id : from ? t.wantTiles : t.giveTiles) result += equity(state.board.get(id));
        for (int id : from ? t.giveTiles : t.wantTiles) result -= equity(state.board.get(id));
        return result;
    }

    /** 输入地产，返回与正式排行榜一致的成本权益，抵押时扣固定赎回费用。 */
    private long equity(Tile tile) { return Math.max(0, Rules.propertyValue(economics, tile) - (tile.mortgaged ? Rules.redeemCost(tile) : 0)); }
    /** 输入双方假设净资产，返回该玩家在所有未破产玩家中的名次，并列沿用相同排名。 */
    private int rank(PublicPlayerVo actor, double worth, PublicPlayerVo other, double otherWorth) {
        return 1 + (int)state.players.stream().filter(p -> !p.bankrupt && !p.id.equals(actor.id) && (p.id.equals(other.id) ? otherWorth : p.netWorth) > worth).count();
    }
    /** 输入报价和一方，返回本次真实现金变化，不包含约定抵债。 */
    private long cashChange(Trade t, PublicPlayerVo actor) { return actor.id.equals(t.fromId) ? t.wantCash - t.giveCash : t.giveCash - t.wantCash; }
    /** 输入报价与评估者，返回对应难度要求的最低综合收益。 */
    private double tradeMargin(Trade t, PublicPlayerVo actor) {
        boolean from = actor.id.equals(t.fromId);
        double paid = (from ? t.giveCash : t.wantCash + t.debtCredit) + tileValues(from ? t.giveTiles : t.wantTiles, actor.id);
        return Math.max(1, paid) * tradeWeight(actor, -.1, .02, .04);
    }
    /** 输入公开玩家与三档权重，噩梦沿用困难的议价权重，真人以普通估计。 */
    private double tradeWeight(PublicPlayerVo actor, double easy, double normal, double hard) { return "easy".equals(actor.botDifficulty) ? easy : "hard".equals(actor.botDifficulty) || "nightmare".equals(actor.botDifficulty) ? hard : normal; }
    /** 输入公开玩家，返回风险储备加本人当前待付费用，不将他人的债务算给该玩家。 */
    private double paymentNeed(PublicPlayerVo actor) {
        return reserves.get(actor.id) + (state.pending != null && Set.of("rent", "debt").contains(state.pending.type) && actor.id.equals(state.pending.playerId) ? state.pending.amount : 0);
    }
    /** 输入公开玩家，返回零至一的现金紧张程度，用于生成受资金压力影响的议价候选。 */
    private double cashPressure(PublicPlayerVo actor) { return Math.max(0, Math.min(1, 1 - actor.cash / Math.max(1, paymentNeed(actor)))); }
    /** 输入公开玩家，返回按未来落点、租金和难度计算的现金储备，不读取手牌。 */
    private double cashReserve(PublicPlayerVo actor) {
        double exposure = 0, immediate = 0;
        for (Tile tile : state.board) if (tile.ownerId != null && !tile.ownerId.equals(actor.id)) {
            exposure += visits.get(actor.id)[tile.id] * rent(tile, tile.level);
            for (int point = 1; point <= 6; point++) if (destination(actor, actor.position, point, true) == tile.id) immediate = Math.max(immediate, rent(tile, tile.level));
        }
        return startIncome() * tradeWeight(actor, .25, .55, .55) + exposure * tradeWeight(actor, .4, .4, .8) + immediate * tradeWeight(actor, .15, .65, .65);
    }
    /** 输入本人拟发出的操作，转换为只用于评估的报价，沿用当前费用身份，不消费正式随机数。 */
    private Trade quote(Action a) {
        Trade t = new Trade(); t.fromId = me.id; t.toId = a.toId; t.giveCash = a.giveCash; t.wantCash = a.wantCash;
        t.giveTiles = a.giveTiles; t.wantTiles = a.wantTiles; t.debtCredit = a.debtCredit;
        if (state.pending != null && Set.of("rent", "debt").contains(state.pending.type) && me.id.equals(state.pending.playerId)) t.debtId = state.pending.id;
        return t;
    }

    /** 无入参，按使用时机和未来机会成本比较全部支持的主动卡及合法目标，返回最高收益行动。 */
    private Action activeCard() {
        Action best = null; double bestScore = 0;
        for (Card c : own.hand) {
            if(own.activeCardUsed && !(own.bankaiActive && own.bankaiRemaining>0) && !(c.projected && c.expiresAtTurn==state.turnNumber)) continue;
            if(own.disabledCardIds.contains(c.id)) continue;
            if(me.defenseSpecializationTurns>0 && (AnimeService.attacks(c.kind) || Set.of("fixed","remote","move","homeTeleport","shadowstep","asunaFlash").contains(c.kind))) continue;
            if(me.blueBindTurns>0 && Set.of("fixed","remote","move","homeTeleport","shadowstep","asunaFlash").contains(c.kind)) continue;
            if(AnimeService.DEFENSE.contains(c.kind) || c.kind.equals("swordRain") && c.lastUsedTurn==state.turnNumber) continue;
            Action candidate = action("card"); candidate.cardId = c.id; double score = Double.NEGATIVE_INFINITY;
            switch (c.kind) {
                case "asunaFlash", "defenseSpecialization", "revealingSwords", "fusion", "shadowBlade", "doubleBoost", "blueSilverBind", "goldenCore", "nuwaMend", "endlessClouds", "namelessSword", "kingsPressure" -> score=crossoverCard(c,candidate);
                case "geoResonance", "growthLink", "sereniteaPot", "createBuild", "remoteConstruction", "shrineGrowth" -> {
                    List<Tile> targets=state.board.stream().filter(this::buildable).toList();
                    if(!targets.isEmpty() && (!Set.of("growthLink","sereniteaPot").contains(c.kind) || targets.size()>=2) && (!c.kind.equals("createBuild") || own.hand.size()>1)) {
                        score=targets.stream().mapToDouble(t -> upgradeValue(t,t.level+1)).max().orElse(0);
                        if(c.kind.equals("geoResonance")) score=state.board.stream().mapToDouble(this::resonanceValue).max().orElse(0);
                        if(c.kind.equals("remoteConstruction")) score*=.6;
                    }
                }
                case "remote" -> {
                    double normal = rollValue(me, me.position, 0);
                    for (int point = 1; point <= 6; point++) {
                        double gain = movementValue(me, me.position, point) - normal;
                        if (gain > score) { score = gain; candidate.point = point; }
                    }
                }
                case "fixed", "move", "stay" -> score = movementValue(me, me.position, parameter(c, "steps", 0).intValue()) - rollValue(me, me.position, 0);
                case "bonus" -> score = rollValue(me, me.position, parameter(c, "steps", 0).intValue()) - rollValue(me, me.position, 0);
                case "cash" -> score = parameter(c, "amount", 0);
                case "gamble" -> { if (gamble(c)) score = parameter(c, "prize", 0) * parameter(c, "probability", 0) / 100.0 - parameter(c, "wager", 0); }
                case "freeUpgrade", "fullUpgrade" -> {
                    for (Tile t : state.board) if (me.id.equals(t.ownerId) && !PropertyEffects.frozen(t) && !t.mortgaged && t.level < Rules.MAX_LEVEL && !state.upgradedTiles.contains(t.id)) {
                        double gain = upgradeValue(t, c.kind.equals("fullUpgrade") ? Rules.MAX_LEVEL : t.level + 1); if (gain > score) { score = gain; candidate.tileId = t.id; }
                    }
                }
                case "demolish", "fullDemolish" -> {
                    for (Tile t : state.board) if (t.ownerId != null && !PropertyEffects.frozen(t) && (c.kind.equals("fullDemolish") || !t.demolitionShield) && !me.id.equals(t.ownerId) && !person(t.ownerId).bankrupt && t.level > 0) {
                        double gain = (value(t, t.ownerId) - valueAtLevel(t, t.ownerId, c.kind.equals("fullDemolish") ? 0 : t.level - 1)) * threat(person(t.ownerId));
                        if (gain > score) { score = gain; candidate.tileId = t.id; }
                    }
                }
                case "barrier" -> {
                    for (Tile t : state.board) if (!PropertyEffects.frozen(t) && !t.barrier && t.id != me.position && GameSupport.nearbyDistance(me.position, t.id, state.board.size()) <= 6) {
                        double gain = 0;
                        for (PublicPlayerVo p : state.players) if (!p.bankrupt && p.skipTurns == 0) {
                            double delta = 0;
                            for (int point = 1; point <= 6; point++) {
                                int steps = rollSteps(p, point, 0);
                                Walk blocked = walk(p, p.position, steps, -1, -1, 0, false, t.id);
                                Walk normal = walk(p, p.position, steps, -1, -1, 0);
                                delta += (walkLandingValue(p, blocked) - walkLandingValue(p, normal)) / 6;
                            }
                            gain += me.id.equals(p.id) ? delta : -delta * threat(p);
                        }
                        if (gain > score) { score = gain; candidate.tileId = t.id; }
                    }
                }
                case "swap", "blast", "jail", "steal" -> {
                    for (PublicPlayerVo p : state.players) if (!p.bankrupt) {
                        boolean self = p.id.equals(me.id); double gain;
                        if (c.kind.equals("swap")) {
                            if (self || p.jailed || nightmare && p.defenseSpecializationTurns > 0) continue;
                            gain = relocationGain(me, p.position) + relocationGain(p, me.position);
                        } else if (c.kind.equals("blast")) {
                            double average = 0; for (int i = 0; i < state.board.size(); i++) average += (rollValue(p, i, 0) + landingValue(p,i)) / state.board.size();
                            gain = (average - rollValue(p, p.position, 0)) * (self ? 1 : -threat(p));
                        } else if (c.kind.equals("jail")) {
                            if(!self && p.controlProtectionTurns>0) continue;
                            double income = state.board.stream().filter(t -> p.id.equals(t.ownerId)).mapToDouble(t -> rent(t, t.level) * traffic(t, p.id) / horizon).sum();
                            gain = self ? -rollValue(me, me.position, 0) - income - startIncome() * .4 : threat(p) * (income + startIncome() * .4) / (p.jailed ? 4 : 1);
                        } else {
                            if (self || p.cardCount == null || p.cardCount == 0) continue;
                            gain = startIncome() * .25 * (1 + threat(p));
                        }
                        if (gain > score) { score = gain; candidate.playerId = p.id; }
                    }
                }
                default -> score = expansionCard(c,candidate);
            }
            boolean full = own.hand.size() >= (me.handLimit == null ? 6 : me.handLimit);
            double threshold = c.kind.equals("cash") ? 0 : keepValue(c) * (full ? .1 : .35);
            if (nightmare && movementKeepValue(c) > 0 && !(c.projected && c.expiresAtTurn == state.turnNumber)) {
                threshold = Math.max(threshold, movementKeepValue(c) * (full ? .4 : .6));
            }
            double adjusted = score - threshold;
            if (horizon == 1 && adjusted > 0) adjusted *= ThreadLocalRandom.current().nextDouble(.65, 1.35);
            if (adjusted > bestScore) { bestScore = adjusted; best = candidate; }
        }
        return best;
    }

    /** 输入新增主动卡和待填命令，按公开局面评分并设置合法目标，献祭比较资产损失与有限免租收益；返回最高收益评分。 */
    private double expansionCard(Card card, Action action) {
        double best=Double.NEGATIVE_INFINITY, base=startIncome()*.25;
        switch(card.kind) {
            case "bankai" -> { return NetaService.modern(card) && own.hand.stream().filter(c -> !c.id.equals(card.id) && !Set.of("bankai","projection").contains(c.kind) && "主动".equals(c.cardType)).count()<2 ? best : base; }
            case "xiaowuSacrifice" -> {
                if(own.soulRingRemaining>0) return best;
                List<Tile> lands=state.board.stream().filter(t -> t.type.equals("property") && me.id.equals(t.ownerId) && !t.mortgaged && !PropertyEffects.frozen(t)).sorted(Comparator.comparingDouble(t -> value(t,me.id))).limit(2).toList();
                if(lands.size()<2) return best;
                action.tileIds=lands.stream().map(t -> t.id).toList();
                // 只在未来租金压力足以覆盖两处资产价值时献祭，避免无脑烧地。
                double exposure=state.board.stream().filter(t -> t.ownerId!=null && !me.id.equals(t.ownerId) && !person(t.ownerId).bankrupt).mapToDouble(t -> rent(t,t.level)*visits.get(me.id)[t.id]/horizon*8).sum();
                double cap=state.board.stream().filter(t -> t.ownerId!=null && !me.id.equals(t.ownerId) && !person(t.ownerId).bankrupt).mapToDouble(t -> rent(t,t.level)).max().orElse(0)*3;
                return Math.min(exposure,cap)-lands.stream().mapToDouble(t -> value(t,me.id)).sum();
            }
            case "senbonzakura" -> { return state.board.stream().anyMatch(t -> t.ownerId!=null && t.level>0) ? base*3 : best; }
            case "fireBurial" -> {
                List<Tile> sacrifices=state.board.stream().filter(t -> me.id.equals(t.ownerId) && t.level>0 && !t.mortgaged && !PropertyEffects.frozen(t)).toList();
                List<Tile> targets=state.board.stream().filter(this::enemyBuilding).filter(t -> person(t.ownerId).defenseSpecializationTurns==0).toList();
                for(int levels:List.of(1,2)) {
                    Tile sacrifice=sacrifices.stream().filter(t -> t.level>=levels).min(Comparator.comparingLong(t -> Rules.buildCost(economics,t))).orElse(null);
                    if(sacrifice==null) continue;
                    for(Tile target:targets) {
                        if(levels==2 && target.level<3) continue;
                        double gain=Rules.buildCost(economics,target)*Math.min(target.level,levels+1)*threat(person(target.ownerId))-levels*Rules.buildCost(economics,sacrifice);
                        if(gain>best) { best=gain; action.tileId=target.id; action.secondTileId=sacrifice.id; action.selection=levels; }
                    }
                }
                return best;
            }
            case "keqingRush","thunderLord","igniteSea" -> {
                boolean rush=card.kind.equals("keqingRush");
                for(Tile t:state.board) if(t.ownerId!=null && !me.id.equals(t.ownerId) && !person(t.ownerId).bankrupt && t.level>0 && !PropertyEffects.frozen(t)) {
                    if(rush) {
                        int distance=Math.floorMod(t.id-me.position,state.board.size());
                        if(distance<1 || distance>6) continue;
                    }
                    int hits=card.kind.equals("igniteSea")?Math.min(3,1+PropertyEffects.shieldCharges(t)):rush?1:3;
                    int lost=Math.min(t.level,card.kind.equals("igniteSea")?hits:Math.max(0,hits-PropertyEffects.shieldCharges(t)));
                    if(rush && person(t.ownerId).defenseSpecializationTurns>0) lost=0;
                    double gain=Rules.buildCost(economics,t)*lost*threat(person(t.ownerId));
                    if(rush) gain+=directedStartReward(t.id)+landingValue(me,t,me.cash+(t.id==me.startPosition?startIncome():0),t.level-lost,true)-rollValue(me,me.position,0);
                    if(card.kind.equals("thunderLord")) gain*=.65;
                    if(gain>best) { best=gain; action.tileId=t.id; }
                }
                return best;
            }
            case "projection" -> { return own.projectionAvailable ? base : best; }
            case "contract" -> { return (me.handLimit==null?6:me.handLimit)>1 ? 5000-base*2 : best; }
            case "starburst", "corruption", "sevenSwords" -> {
                List<Tile> candidates=state.board.stream().filter(t -> t.type.equals("property") && t.ownerId!=null && !me.id.equals(t.ownerId) && t.level>0 && !PropertyEffects.frozen(t)).sorted(Comparator.comparingDouble((Tile t) -> Rules.buildCost(economics,t)*t.level).reversed()).toList();
                if(candidates.isEmpty()) return best; Tile t=candidates.getFirst(); action.tileId=t.id;
                if(card.kind.equals("sevenSwords")) action.tileIds=java.util.Collections.nCopies(Math.min(3,t.level+PropertyEffects.shieldCharges(t)),t.id);
                return Rules.buildCost(economics,t)*Math.min(t.level,card.kind.equals("starburst")?2:3);
            }
            case "timeRestore" -> {
                Tile t=state.board.stream().filter(v -> me.id.equals(v.ownerId) && me.id.equals(v.damageOwnerId) && v.damageLevel>v.level && me.personalTurns<=v.damageUntilTurn && !PropertyEffects.frozen(v)).max(Comparator.comparingLong(v -> Rules.buildCost(economics,v)*(v.damageLevel-v.level))).orElse(null);
                if(t!=null) { action.tileId=t.id; return Rules.buildCost(economics,t)*(t.damageLevel-t.level); }
            }
            case "swordRain", "commandSpell" -> {
                for(PublicPlayerVo p:state.players) if(!p.bankrupt && !p.id.equals(me.id)) {
                    if(card.kind.equals("swordRain")) { if(GameSupport.nearbyDistance(me.position,p.position,state.board.size())>6 || p.skipTurns>0 || p.controlProtectionTurns>0) continue; double gain=base*threat(p); if(gain>best) { best=gain; action.playerId=p.id; } }
                    else for(int point=1;point<=6;point++) { double gain=-threat(p)*movementValue(p,p.position,point); if(gain>best) { best=gain; action.playerId=p.id; action.point=point; } }
                }
            }
            case "railgun" -> {
                for(int direction:List.of(-1,1)) { double gain=0; for(int i=1;i<=6;i++) { Tile t=state.board.get(Math.floorMod(me.position+direction*i,state.board.size())); if(!PropertyEffects.frozen(t) && t.ownerId!=null && !me.id.equals(t.ownerId)) gain+=t.level>0?Rules.buildCost(economics,t):0; } if(gain>best) { best=gain; action.direction=direction; } }
            }
            case "explosion" -> {
                for(Tile start:state.board) { double gain=0; for(int i=0;i<3;i++) { Tile t=state.board.get((start.id+i)%state.board.size()); if(t.type.equals("property") && !PropertyEffects.frozen(t)) gain+=Rules.buildCost(economics,t)*t.level*(me.id.equals(t.ownerId)?-1:1); } if(gain>best) { best=gain; action.tileId=start.id; } } return best-base;
            }
            case "absoluteZero" -> {
                for(Tile start:state.board) { double gain=state.board.stream().filter(t -> t.type.equals("property") && AnimeService.boardSide(state.board.size(),t.id)==AnimeService.boardSide(state.board.size(),start.id) && !me.id.equals(t.ownerId) && !PropertyEffects.frozen(t)).mapToDouble(t -> rent(t,t.level)*traffic(t,me.id)).sum(); if(gain>best) { best=gain; action.tileId=start.id; } }
            }
            case "kamui" -> {
                for(int side=0;side<4;side++) {
                    int selectedSide=side;
                    List<Tile> targets=state.board.stream().filter(t -> t.type.equals("property") && t.ownerId!=null && !me.id.equals(t.ownerId)
                            && !PropertyEffects.frozen(t) && AnimeService.boardSide(state.board.size(),t.id)==selectedSide && rent(t,t.level)>0)
                            .sorted(Comparator.comparingDouble((Tile t) -> rent(t,t.level)*traffic(t,t.ownerId)).reversed()).limit(3).toList();
                    double gain=targets.stream().mapToDouble(t -> rent(t,t.level)*traffic(t,t.ownerId)).sum();
                    if(!targets.isEmpty() && gain>best) { best=gain; action.tileIds=targets.stream().map(t -> t.id).toList(); }
                }
            }
            case "voidTears" -> {
                if (nightmare) return portalScore(action);
                Tile from=state.board.stream().filter(t -> t.type.equals("property") && !PropertyEffects.frozen(t)).min(Comparator.comparingInt(t -> GameSupport.nearbyDistance(me.position,t.id,state.board.size()))).orElse(null);
                Tile to=state.board.stream().filter(t -> t.type.equals("property") && !PropertyEffects.frozen(t) && t!=from).max(Comparator.comparingDouble(t -> landingValue(me,t.id))).orElse(null);
                if(from!=null && to!=null) { action.tileId=from.id; action.secondTileId=to.id; return Math.max(0,landingValue(me,to.id)-landingValue(me,from.id)); }
            }
            case "discover" -> { return base*1.5; }
            case "recycle" -> { return own.hand.stream().anyMatch(c -> !c.id.equals(card.id) && keepValue(c)<=base) ? base : best; }
            case "handDestruction" -> { return base * (state.players.stream().filter(p -> !p.bankrupt && !p.id.equals(me.id)).mapToInt(p -> p.cardCount==null?0:p.cardCount).average().orElse(0) - Math.max(0,own.hand.size()-1) + .5); }
            case "meteor" -> { return state.board.stream().anyMatch(t -> t.type.equals("property") && !PropertyEffects.frozen(t)) ? base : best; }
            case "gravity" -> {
                double gain=0; for(PublicPlayerVo p:state.players) if(!p.bankrupt && !p.id.equals(me.id)) gain-=threat(p)*(rollValue(p,me.position,0)-rollValue(p,p.position,0));
                return gain;
            }
            case "swapAny" -> {
                for(PublicPlayerVo p:state.players) if(!p.bankrupt) for(PublicPlayerVo q:state.players) if(!q.bankrupt && !p.id.equals(q.id) && p.position!=q.position) {
                    if (nightmare && (p.defenseSpecializationTurns > 0 || q.defenseSpecializationTurns > 0)) continue;
                    double gain=relocationGain(p,q.position)+relocationGain(q,p.position);
                    if(gain>best) { best=gain; action.playerId=p.id; action.secondPlayerId=q.id; }
                }
            }
            case "sap","slow","reaper","shadowstep" -> {
                for(PublicPlayerVo p:state.players) if(!p.bankrupt && !p.id.equals(me.id)) {
                    double gain;
                    switch(card.kind) {
                        case "sap" -> { if(GameSupport.nearbyDistance(me.position,p.position,state.board.size())>3) continue; gain=base*((p.controlProtectionTurns>0?0:1+threat(p))+(p.cardCount!=null && p.cardCount>0?1:0)); }
                        case "slow" -> {
                            if(p.nextRollHalf) continue;
                            gain=0; for(int point=1;point<=6;point++) gain+=threat(p)*(movementValue(p,p.position,point)-movementValue(p,p.position,Math.floorDiv(point,2)))/6;
                        }
                        case "reaper" -> { if((me.handLimit==null?6:me.handLimit)<=1 || (p.handLimit==null?6:p.handLimit)<=1) continue; gain=base*(threat(p)+.5); }
                        case "shadowstep" -> { if(GameSupport.nearbyDistance(me.position,p.position,state.board.size())>6) continue; gain=landingValue(me,p.position)+directedStartReward(p.position)-rollValue(me,me.position,0); if(nightmare) gain+=.85*future(me)[p.position]; }
                        default -> throw new IllegalStateException("未处理的新增玩家道具");
                    }
                    if(gain>best) { best=gain; action.playerId=p.id; }
                }
            }
            case "shield","exchange","blackhole","homeTeleport" -> {
                for(Tile t:state.board) if(t.type.equals("property") && !PropertyEffects.frozen(t)) {
                    boolean self=me.id.equals(t.ownerId); double gain;
                    switch(card.kind) {
                        case "shield" -> { if(!self || t.demolitionShield || t.level==0) continue; gain=Rules.buildCost(economics,t)*t.level*.5*card.parameters.getOrDefault("charges",1L); }
                        case "exchange" -> { long cost=PropertyEffects.exchangePrice(economics,t); if(t.ownerId==null || self || me.cash<cost) continue; gain=value(t,me.id)-cost; }
                        case "blackhole" -> {
                            gain=(self?-1:1)*(t.demolitionShield?base:0)+(self?-1:1)*(t.concertStacks>0?base*t.concertStacks:0);
                            if(t.barrier || t.meteorCharges>0) gain+=base*(self?-1:1);
                            if(t.treasure) gain-=base;
                            if(!t.demolitionShield && t.concertStacks==0 && !t.barrier && t.meteorCharges==0 && !t.treasure) continue;
                        }
                        case "homeTeleport" -> {
                            if(!self) continue; gain=-rollValue(me,me.position,0);
                            gain+=directedStartReward(t.id);
                            if(nightmare) gain+=.85*future(me)[t.id];
                            if(!t.mortgaged && t.level<Rules.MAX_LEVEL && !state.upgradedTiles.contains(t.id) && me.cash>=Rules.buildCost(economics,t)) gain+=Math.max(0,upgradeValue(t,t.level+1)-Rules.buildCost(economics,t));
                            if(t.treasure) gain+=PropertyEffects.treasureReward(economics,t);
                        }
                        default -> throw new IllegalStateException("未处理的新增地产道具");
                    }
                    if(gain>best) { best=gain; action.tileId=t.id; }
                }
            }
            default -> { }
        }
        return best;
    }

    /** 输入换位者及交换后位置，比较其下一次步行的净收益；休息会推迟收益，换位本身不领奖。 */
    private double relocationGain(PublicPlayerVo p, int to) {
        double weight = p.id.equals(me.id) ? 1 : -threat(p);
        return weight * (nightmare ? Math.pow(.65, p.skipTurns) : 1) * (rollValue(p, to, 0) - rollValue(p, p.position, 0));
    }

    /** 输入裂隙命令，枚举合法端点和各玩家下一次公平掷骰，返回双方相对不出牌的期望差。 */
    private double portalScore(Action action) {
        List<Tile> ends = state.board.stream().filter(t -> t.type.equals("property") && !PropertyEffects.frozen(t)
                && (t.ownerId == null || person(t.ownerId).defenseSpecializationTurns == 0)).toList();
        List<PublicPlayerVo> walkers = new ArrayList<>();
        Map<String, Walk[]> baseline = new HashMap<>();
        for (int offset = 0; offset < state.turnOrder.size(); offset++) {
            PublicPlayerVo p = person(state.turnOrder.get((state.turnIndex + offset) % state.turnOrder.size()));
            if (p.bankrupt || p.skipTurns > 0) continue;
            walkers.add(p);
            Walk[] paths = new Walk[6];
            for (int point = 1; point <= 6; point++) {
                paths[point - 1] = walk(p, p.position, rollSteps(p, point, 0), -1, -1, 0);
            }
            baseline.put(p.id, paths);
        }
        double best = Double.NEGATIVE_INFINITY;
        for (int i = 0; i < ends.size(); i++) for (int j = i + 1; j < ends.size(); j++) {
            int a = ends.get(i).id, b = ends.get(j).id;
            double score = 0, available = 1;
            for (PublicPlayerVo p : walkers) {
                double delta = 0;
                int triggered = 0;
                Walk[] paths = baseline.get(p.id);
                for (int point = 1; point <= 6; point++) {
                    Walk path = walk(p, p.position, rollSteps(p, point, 0), a, b, 0);
                    Walk normal = paths[point - 1];
                    if (path.triggered) triggered++;
                    if (path.position != normal.position || path.rewards != normal.rewards) {
                        delta += walkValue(p, path) - walkValue(p, normal);
                    }
                }
                score += available * (p.id.equals(me.id) ? 1 : -threat(p)) * delta / 6;
                // 新裂隙只在尚未被前一名玩家踩掉的分支里，继续影响后面的玩家。
                available *= (6 - triggered) / 6.0;
                if (available == 0) break;
            }
            if (score > best) { best = score; action.tileId = a; action.secondTileId = b; }
        }
        return best;
    }

    private record Walk(int position, int rewards, boolean triggered) {}

    /** 输入本人已触发的裂隙响应，对比传送和原地续走，只有明显有害时才花掉解控卡。 */
    private boolean shouldCancelPortal(ContentChoiceVo.PortalMove portal) {
        int entry = me.position, exit = portal.exit();
        Walk accept = continuePortal(exit, portal, (1L << entry) | (1L << exit));
        Walk cancel = continuePortal(entry, portal, 0);
        return walkValue(me, cancel) - walkValue(me, accept) > startIncome() * .25;
    }

    /** 输入响应后的起点、已确定剩余移动及已消耗端点，返回处理脚下陷阱后的续走结果。 */
    private Walk continuePortal(int from, ContentChoiceVo.PortalMove portal, long used) {
        if (portal.steps() == 0 || walkBlocked(me, state.board.get(from), portal.ignoreMeteors(), -1)) {
            // 顺向走入入口的奖励在响应前已领取；逆向停旗或经出口停旗才有新增奖励。
            boolean earns = from == me.startPosition && (from != me.position || portal.backward());
            return new Walk(from, earns ? 1 : 0, false);
        }
        return walk(me, from, portal.steps(), -1, -1, used, portal.ignoreMeteors(), -1);
    }

    /** 输入基础步数和加码，返回先减半、再加码、最后翻倍的实际步数。 */
    private int rollSteps(PublicPlayerVo p, int point, int bonus) {
        int base = p.defenseSpecializationTurns > 0 ? 1 : point;
        int steps = (p.nextRollHalf ? Math.floorDiv(base, 2) : base) + bonus;
        return p.nextMoveDouble ? steps * 2 : steps;
    }

    /** 输入普通步行及其裂隙参数，返回落点、起点奖励次数及新裂隙是否消耗。 */
    private Walk walk(PublicPlayerVo p, int from, int steps, int a, int b, long used) {
        return walk(p, from, steps, a, b, used, false, -1);
    }

    /** 输入起点、实际步数、裂隙状态、陨星豁免及试放路障格（-1 表示无），返回最终位置和个人旗奖励次数。 */
    private Walk walk(PublicPlayerVo p, int from, int steps, int a, int b, long used, boolean ignoreMeteors, int barrier) {
        int position = from, rewards = steps == 0 && from == p.startPosition ? 1 : 0;
        int lastWalkedPosition = from;
        boolean triggered = false;
        for (int i = 0; i < Math.abs(steps); i++) {
            position = Math.floorMod(position + Integer.signum(steps), state.board.size());
            lastWalkedPosition = position;
            if (position == p.startPosition && steps > 0) rewards++;
            Tile t = state.board.get(position);
            if (PropertyEffects.frozen(t)) continue;
            if ((used & (1L << position)) == 0) {
                int exit = -1;
                if (position == a || position == b) {
                    exit = position == a ? b : a;
                    triggered = true;
                } else if (t.portalTileId != null && t.portalTileId != a && t.portalTileId != b) {
                    Tile paired = state.board.get(t.portalTileId);
                    if (!PropertyEffects.frozen(paired) && Objects.equals(paired.portalTileId, position)) exit = paired.id;
                }
                if (exit >= 0) {
                    used |= (1L << position) | (1L << exit);
                    position = exit;
                    t = state.board.get(position);
                }
            }
            if (walkBlocked(p, t, ignoreMeteors, barrier)) break;
        }
        if (position == p.startPosition && (steps < 0 || lastWalkedPosition != position)) rewards++;
        return new Walk(position, rewards, triggered);
    }

    /** 输入玩家、脚下地块、陨星豁免和试放路障格，判断本步是否被截停。 */
    private boolean walkBlocked(PublicPlayerVo p, Tile t, boolean ignoreMeteors, int barrier) {
        return p.trapImmunityTurns == 0 && !PropertyEffects.frozen(t) && (t.barrier || t.id == barrier || !ignoreMeteors && t.meteorCharges > 0);
    }

    /** 输入预测路径，返回实际起点收益、用更新现金估计的落点价值，以及后续位置价值。 */
    private double walkValue(PublicPlayerVo p, Walk path) {
        return walkLandingValue(p, path) + .85 * future(p)[path.position];
    }

    /** 输入玩家和已推演的路径，返回本次个人旗收益及领取现金后的落点收益。 */
    private double walkLandingValue(PublicPlayerVo p, Walk path) {
        return path.rewards * startRewardValue() + landingValue(p, path.position, p.cash + path.rewards * startIncome());
    }

    /** 无入参，返回本局起点现金与随机补给的策略估值。 */
    private double startRewardValue() { return startIncome() * (1 + .2 * Rules.startCards(state.players.size())); }

    /** 输入定向传送的终点，返回机器人抵达本人起点时可领取的奖励估值。 */
    private double directedStartReward(int destination) {
        if (destination != me.startPosition) return 0;
        return nightmare ? startRewardValue() : startIncome();
    }

    /** 输入保守标记，返回公开阶段允许的活动操作；含真人的结果等待手动关闭，全机器人活动自行结束。 */
    private Action activity(boolean conservative) {
        ActivityVo a = state.activity;
        if (a.stage.equals("result") && a.participants.contains(me.id)) {
            if (state.players.stream().anyMatch(p -> a.participants.contains(p.id) && !p.bankrupt && p.botDifficulty == null)) return null;
            Action close = action("activityInput"); close.activityId = a.id; close.activityRound = a.round; return close;
        }
        if (a.endsAt != null || !a.participants.contains(me.id)) return null;
        if (a.kind.equals("roulette")) {
            if (!me.id.equals(a.stage.equals("select") ? a.triggerId : a.currentPlayerId) || !Set.of("select", "duel").contains(a.stage)) return null;
        } else if (a.kind.equals("treasure")) {
            if (!me.id.equals(a.triggerId) || !Set.of("select", "treasure_choice").contains(a.stage)) return null;
        } else {
            if ((!a.stage.equals("select") && !(a.kind.equals("bridge") && a.stage.equals("bridge_select"))) || a.submitted.contains(me.id)) return null;
            if ((a.kind.equals("rps") || a.stage.equals("bridge_select")) && !a.contenders.contains(me.id)) return null;
        }
        Action input = action("activityInput"); input.activityId = a.id; input.activityRound = a.round;
        switch (a.kind) {
            case "packet", "blindbox" -> {
                int count = a.kind.equals("packet") ? a.participants.size() : a.blindBoxCount;
                List<Integer> available = new ArrayList<>(); for (int i = 1; i <= count; i++) if (!a.packetSelections.containsValue(i)) available.add(i);
                input.selection = available.get(ThreadLocalRandom.current().nextInt(available.size()));
            }
            case "rps" -> input.selection = ThreadLocalRandom.current().nextInt(3);
            case "minority" -> input.selection = ThreadLocalRandom.current().nextInt(2);
            case "horse" -> input.selection = !conservative && bet(money("horseStake"), money("horsePrize") / 8.0) ? ThreadLocalRandom.current().nextInt(1, 9) : 0;
            case "bridge" -> input.selection = a.stage.equals("bridge_select") ? ThreadLocalRandom.current().nextInt(1, 3) : !conservative && bet(money("horseStake"), money("horsePrize") / 8.0) ? 1 : 0;
            case "casino" -> {
                boolean small = horizon > 1 || ThreadLocalRandom.current().nextBoolean();
                input.selection = !conservative && bet(money(small ? "casinoSmallStake" : "casinoPointStake"), money(small ? "casinoSmallPrize" : "casinoPointPrize") / (small ? 2.0 : 6.0)) ? small ? 1 : 2 : 0;
                input.point = ThreadLocalRandom.current().nextInt(1, small ? 3 : 7);
            }
            case "treasure" -> {
                boolean play = !conservative && (a.level == 0 ? bet(money("treasureStake"), money("treasureStake")) : horizon == 1 && ThreadLocalRandom.current().nextBoolean());
                input.selection = !conservative && play ? ThreadLocalRandom.current().nextInt(1, 3) : 0;
            }
            case "roulette" -> {
                input.selection = 1;
                if (a.stage.equals("select")) {
                    PublicPlayerVo target = state.players.stream().filter(p -> !p.bankrupt && !p.id.equals(me.id)).max(Comparator.comparingDouble(this::threat)).orElse(null);
                    if (conservative || target == null || me.cash < reserve + money("rouletteDebt")) input.selection = 0;
                    else input.playerId = target.id;
                }
            }
            default -> throw new GameError("机器人尚未支持的角落活动：" + a.kind);
        }
        return input;
    }

    /** 输入公开玩家，返回有界前瞻中的折扣落点次数；仅枚举公平骰子，不调用正式随机源。 */
    private double[] forecast(PublicPlayerVo p) {
        int size = state.board.size(); double[] total = new double[size], distribution = new double[size]; distribution[p.position] = 1;
        for (int turn = 0; turn < horizon; turn++) {
            if (turn < p.skipTurns) continue;
            double[] next = new double[size];
            for (int from = 0; from < size; from++) if (distribution[from] > 0) for (int point = 1; point <= 6; point++) next[destination(p, from, point, turn == p.skipTurns)] += distribution[from] / 6;
            for (int i = 0; i < size; i++) total[i] += next[i] * Math.pow(.85, turn);
            distribution = next;
        }
        return total;
    }

    /** 输入移动者、起点、基础步数及首次移动标记，返回考虑移动翻倍及现有路障的预测落点。 */
    private int destination(PublicPlayerVo p, int from, int steps, boolean first) {
        int base = first && p.nextRollHalf ? Math.floorDiv(steps,2) : steps;
        int finalSteps = first && p.nextMoveDouble ? base * 2 : base, position = from;
        for (int i = 0; i < Math.abs(finalSteps); i++) {
            position = Math.floorMod(position + Integer.signum(finalSteps), state.board.size());
            if (p.trapImmunityTurns == 0 && !PropertyEffects.frozen(state.board.get(position)) && (state.board.get(position).barrier || state.board.get(position).meteorCharges>0)) break;
        }
        return position;
    }

    /** 输入移动者和基础步数，返回落点价值与沿途起点收入；只估计尚未发生的随机事件。 */
    private double movementValue(PublicPlayerVo p, int from, int steps) {
        if (nightmare) return walkValue(p, walk(p, from, rollSteps(p, steps, 0), -1, -1, 0));
        int to = destination(p, from, steps, true);
        return landingValue(p, to) + movementIncome(p, from, steps, true) + (horizon == 1 ? 0 : .85 * future(p)[to]);
    }

    /** 输入玩家、起点、基础步数及首次移动标记，返回遵守路障的起点收入；仅正向经过或最终停留领奖。 */
    private double movementIncome(PublicPlayerVo p, int from, int steps, boolean first) {
        int base = first && p.nextRollHalf ? Math.floorDiv(steps,2) : steps;
        int count = first && p.nextMoveDouble ? base * 2 : base, position = from; double income = 0;
        if (count == 0) return from == p.startPosition ? startIncome() : 0;
        for (int i = 0; i < Math.abs(count); i++) {
            position = Math.floorMod(position + Integer.signum(count), state.board.size());
            if (position == p.startPosition && count > 0) income += startIncome();
            if (p.trapImmunityTurns == 0 && !PropertyEffects.frozen(state.board.get(position)) && (state.board.get(position).barrier || state.board.get(position).meteorCharges>0)) break;
        }
        if (count < 0 && position == p.startPosition) income += startIncome();
        return income;
    }
    /** 输入公开玩家，动态规划其后续公平移动的折扣收益，比较当前行动对后续位置的影响。 */
    private double[] future(PublicPlayerVo p) {
        return futureValues.computeIfAbsent(p.id, id -> {
            int size = state.board.size(); double[] values = new double[size];
            for (int turn = 1; turn < horizon; turn++) {
                double[] next = new double[size];
                for (int from = 0; from < size; from++) for (int point = 1; point <= 6; point++) {
                    int to = destination(p, from, point, false);
                    next[from] += (landingValue(p, to) + movementIncome(p, from, point, false) + .85 * values[to]) / 6;
                }
                values = next;
            }
            return values;
        });
    }
    /** 输入玩家、起点及掷骰加码，返回六种公平骰子落点的平均价值。 */
    private double rollValue(PublicPlayerVo p, int from, int bonus) {
        double result = 0;
        for (int point = 1; point <= 6; point++) {
            result += (nightmare ? walkRollValue(p, from, point, bonus) : movementValue(p, from, point + bonus)) / 6;
        }
        return result;
    }

    /** 输入玩家、起点、骰点和已生效加码，返回实际路径的策略估值。 */
    private double walkRollValue(PublicPlayerVo p, int from, int point, int bonus) {
        return walkValue(p, walk(p, from, rollSteps(p, point, bonus), -1, -1, 0));
    }

    /** 输入已揭晓骰点和本次加码，只有重掷的平均收益足以覆盖留牌价值时才重掷。 */
    private boolean shouldRewind(int point, int bonus) {
        double current = walkRollValue(me, me.position, point, bonus);
        double expected = 0;
        for (int roll = 1; roll <= 6; roll++) expected += walkRollValue(me, me.position, roll, bonus) / 6;
        return expected - current > startIncome() * .25;
    }

    /** 输入玩家和落点，评估可见租金、投资机会及入狱的收入损失，不推测隐藏卡面。 */
    private double landingValue(PublicPlayerVo p, int id) { return landingValue(p, id, p.cash); }

    /** 输入玩家、落点和沿途收入结算后的现金，估计该次落点的买地机会或付款风险。 */
    private double landingValue(PublicPlayerVo p, int id, long cash) {
        Tile t = state.board.get(id);
        return landingValue(p,t,cash,t.level,false);
    }

    /** 输入玩家、落点、现金与预测建筑等级，按本次移动是否半租估计落点收益。 */
    private double landingValue(PublicPlayerVo p, Tile t, long cash, int level, boolean halfRent) {
        if (t.type.equals("jail")) return -startIncome() * .5;
        if (t.type.equals("supply")) return startIncome() * .2;
        if (!t.type.equals("property")) return 0;
        if (PropertyEffects.frozen(t)) return 0;
        if (t.treasure) return PropertyEffects.treasureReward(economics,t);
        if (t.ownerId == null) return cash - t.price >= (nightmare && !conservative ? reserves.get(p.id) : reserve) ? Math.max(0, value(t, p.id) - t.price) : 0;
        if (t.ownerId.equals(p.id) || person(t.ownerId).jailed) return 0;
        if (halfRent && AnimeService.iced(t)) return 0;
        if (halfRent && t.petalCasterId!=null && Objects.equals(t.petalOwnerId,t.ownerId)) level=Math.max(0,level-1);
        long amount = rent(t, level, p.nextRentDouble ? 2 : 1);
        if (halfRent) amount /= 2;
        if (p.nextPaymentWaiver) amount = 0;
        return -amount - (nightmare && !conservative ? rentRisk(p, amount, cash) : Math.max(0, amount - cash) * (horizon == 6 ? 2 : 1));
    }

    /** 输入付款人、预测租金和可用现金，返回因被迫变现或付不清而增加的损失。 */
    private double rentRisk(PublicPlayerVo p, double amount, double cash) {
        double shortfall = Math.max(0, amount - cash);
        return 2 * shortfall + 4 * Math.max(0, shortfall - liquidAssets.getOrDefault(p.id, 0L));
    }

    /** 输入计划支出，返回下一次公平掷骰的额外现金风险；不把刚投入的钱视为可用现金。 */
    private double investmentRisk(long cost) {
        if (!nightmare || cost > me.cash || me.nextPaymentWaiver) return 0;
        double risk = 0;
        for (int point = 1; point <= 6; point++) {
            Tile t = state.board.get(destination(me, me.position, point, true));
            if (!t.type.equals("property") || t.treasure || t.ownerId == null || me.id.equals(t.ownerId) || person(t.ownerId).jailed) continue;
            double amount = rent(t, t.level, me.nextRentDouble ? 2 : 1);
            double cash = me.cash + movementIncome(me, me.position, point, true);
            risk += (rentRisk(me, amount, cash - cost) - rentRisk(me, amount, cash)) / 6;
        }
        return risk;
    }

    /** 输入己方地产和拟升级等级，按对手下一次掷骰可能撞上该格的概率估计资金压力。 */
    private double upgradePressure(Tile t, int level) {
        if (!nightmare || conservative || me.jailed || t.mortgaged || PropertyEffects.frozen(t) || t.treasure) return 0;
        double pressure = 0;
        for (PublicPlayerVo p : state.players) {
            if (p.bankrupt || p.id.equals(me.id) || p.skipTurns > 0 || p.nextPaymentWaiver) continue;
            double before = rent(t, t.level, p.nextRentDouble ? 2 : 1);
            double after = rent(t, level, p.nextRentDouble ? 2 : 1);
            for (int point = 1; point <= 6; point++) {
                if (destination(p, p.position, point, true) != t.id) continue;
                double cash = p.cash + movementIncome(p, p.position, point, true);
                pressure += Math.min(startIncome(), rentRisk(p, after, cash) - rentRisk(p, before, cash)) * threat(p) / 6;
            }
        }
        return pressure;
    }

    /** 输入地产与持有人，返回结合公开位置、未来收入和赎回负担的持有价值。 */
    private double value(Tile t, String owner) { return valueAtLevel(t, owner, t.level); }
    /** 输入地产、假设持有人和等级，返回无状态修改的资产估值。 */
    private double valueAtLevel(Tile t, String owner, int level) {
        double capital = t.price + level * Rules.buildCost(economics, t);
        double income = rentWhenActive(t, level) * traffic(t, owner);
        double result = capital * (horizon == 1 ? .95 : 1) + income * (horizon == 1 ? .8 : 1.4);
        return t.mortgaged ? Math.max(0, result - Rules.redeemCost(t)) : result;
    }
    /** 输入己方地产与升级后的等级，返回资产和租金收益，噩梦档计入短期资金压力。 */
    private double upgradeValue(Tile t, int level) { return valueAtLevel(t, me.id, level) - value(t, me.id) + upgradePressure(t, level); }
    /** 输入地产与持有人，累计对手前瞻落点与长期平均客流，服刑期间折减近期收入。 */
    private double traffic(Tile t, String owner) {
        double sum = 0;
        for (PublicPlayerVo p : state.players) if (!p.bankrupt && !p.id.equals(owner)) sum += visits.get(p.id)[t.id] + (horizon == 1 ? 1 : 3) / (double) state.board.size();
        PublicPlayerVo holder = person(owner); return holder.jailed ? sum * .6 : sum;
    }
    /** 输入换地选择和保守模式，选择预估收益为正且不挤占现金储备的配对。 */
    private void chooseLandSwap(Action action, ContentChoiceVo choice, boolean conservative) {
        action.accept=false;
        if (conservative) return;
        double best=0;
        for (LandSwap.Target target : choice.landSwapTargets) {
            Tile received=state.board.get(target.tileId());
            PublicPlayerVo opponent=person(received.ownerId);
            for (LandSwap.Pair pair : target.pairs()) {
                if (pair.cashDue()>0 && me.cash-pair.cashDue()<reserve) continue;
                Tile given=state.board.get(pair.ownTileId());
                double gain=pair.receivedRent()*traffic(received,me.id)-rent(given,given.level)*traffic(given,me.id)
                        +threat(opponent)*(target.rent()*traffic(received,opponent.id)-pair.givenRent()*traffic(given,opponent.id))-pair.cashDue()*.2;
                if (gain>best) { best=gain; action.accept=true; action.tileIds=List.of(received.id,given.id); }
            }
        }
    }
    /** 输入地产与假设等级，返回无临时或永久修正的基础租金。 */
    private long baseRent(Tile t, int level) { return state.economy.derived("rent." + t.price + "." + level, t.price * state.economy.rentBasePercent / 100 * Rules.RENT_MULTIPLIERS[level]); }
    /** 输入地产与假设等级，返回含永久、连片和全城加成的长期租金。 */
    private long rentWhenActive(Tile t, int level) { return PropertyEffects.boostedRent(baseRent(t,level), t, PropertyEffects.connectedRentPercent(state.board, t), state.cityRentPercent); }
    /** 输入地产与等级，返回未计付款人翻倍的租金预估。 */
    private long rent(Tile t, int level) { return rent(t, level, 1); }
    /** 输入地产、等级和倍率，按当前产权计算租金预估。 */
    private long rent(Tile t, int level, int multiplier) { return rent(t, level, multiplier, PropertyEffects.connectedRentPercent(state.board, t)); }
    /** 输入地产、等级、付款人倍率和连片加成，返回含全城涨租的预估，停租时为零。 */
    private long rent(Tile t, int level, int multiplier, int connectedPercent) {
        return t.mortgaged || PropertyEffects.frozen(t) || AnimeService.iced(t) ? 0
                : PropertyEffects.boostedRent(Math.multiplyExact(PropertyEffects.concertRent(baseRent(t, level), t.concertStacks), multiplier), t, connectedPercent, state.cityRentPercent);
    }
    /** 输入地产列表与持有人，返回合计主观价值。 */
    private double tileValues(List<Integer> ids, String owner) { return ids.stream().mapToDouble(id -> value(state.board.get(id), owner)).sum(); }
    /** 输入玩家，返回其公开实力对策略的影响权重。 */
    private double threat(PublicPlayerVo p) { return horizon == 1 ? .35 : .4 + .4 * Math.min(2, p.netWorth / (double) Math.max(1, me.netWorth)); }
    /** 输入本人卡牌，根据用途、金额及稀缺性返回保留价值；防御卡同时考虑公开地产的下一级租金风险。 */
    private double keepValue(Card c) {
        double base = startIncome() * .25;
        if (nightmare && movementKeepValue(c) > 0) return movementKeepValue(c);
        return switch (c.kind) {
            case "cash" -> parameter(c, "amount", 0);
            case "immunity", "halfPayment" -> defenseKeepValue(c);
            case "release", "remote" -> base * 1.5;
            case "freeUpgrade", "fullUpgrade" -> Math.max(base, state.board.stream().filter(t -> me.id.equals(t.ownerId) && !PropertyEffects.frozen(t) && !t.mortgaged && t.level < Rules.MAX_LEVEL).mapToDouble(t -> upgradeValue(t, c.kind.equals("fullUpgrade") ? Rules.MAX_LEVEL : t.level + 1)).max().orElse(0));
            case "fullDemolish" -> Math.max(base, state.board.stream().filter(t -> t.ownerId != null && !me.id.equals(t.ownerId) && t.level > 0).mapToDouble(t -> value(t, t.ownerId) - valueAtLevel(t, t.ownerId, 0)).max().orElse(0));
            default -> base;
        };
    }

    /** 输入卡牌，返回噩梦档对下次抢起点、绕租或封锁对手所保留的机会价值，其他卡返回零。 */
    private double movementKeepValue(Card c) {
        return startIncome() * switch (c.kind) {
            case "voidTears", "swapAny" -> 1;
            case "swap", "remote", "shadowstep" -> .8;
            case "fixed", "move", "stay", "bonus", "homeTeleport" -> .55;
            default -> 0;
        };
    }
    /** 输入本人防御卡，返回经济规模及当前、可升级地产租金形成的保留价值；减半卡保留通用费用用途。 */
    private double defenseKeepValue(Card c) {
        double risk = state.board.stream().filter(t -> t.ownerId != null && !me.id.equals(t.ownerId) && !t.mortgaged && !PropertyEffects.frozen(t))
                .mapToDouble(t -> Math.max(rent(t, t.level), rentWhenActive(t, Math.min(Rules.MAX_LEVEL, t.level + 1)) * .6)).max().orElse(0);
        return c.kind.equals("immunity") ? Math.max(startIncome() * .5, risk * .8) : Math.max(startIncome() * .35, risk * .4);
    }
    /** 输入已公开的赌博参数，依据期望收益和现金储备决定是否承担下注。 */
    private boolean gamble(ContentResult c) { return bet(parameter(c, "wager", 0), parameter(c, "prize", 0) * parameter(c, "probability", 0) / 100.0); }
    /** 输入本金和期望总返款，返回现金安全且收益合理时是否参与；简单难度允许小幅估值偏差。 */
    private boolean bet(long stake, double expected) { return stake <= me.cash && me.cash - stake >= reserve && expected >= stake * (horizon == 1 ? .9 : 1) && (horizon == 1 || expected > stake || me.cash > reserve + stake * 4); }
    /** 输入已冻结卡面、参数名和旧牌默认值，返回本人的合法卡面参数。 */
    private Long parameter(ContentResult c, String key, long fallback) { return c.parameters.getOrDefault(key, fallback); }
    /** 输入公开活动金额键，返回本局冻结值。 */
    private long money(String key) { return state.activityRotation.money.get(key); }
    /** 无入参，返回本局经过起点的公开收入。 */
    private long startIncome() { return state.economy.money("startIncome", Rules.START_INCOME); }
    /** 输入公开玩家身份，返回对应的白名单玩家。 */
    private PublicPlayerVo person(String id) { return state.players.stream().filter(p -> p.id.equals(id)).findFirst().orElseThrow(); }
    /** 输入操作类型，返回尚未执行的领域意图。 */
    private static Action action(String type) { Action a = new Action(); a.type = type; return a; }
    /** 输入资产操作与地产，返回领域意图。 */
    private static Action tileAction(String type, int tile) { Action a = action(type); a.tileId = tile; return a; }
    /** 输入接收人，返回默认零现金与空地产列表的合法报价容器。 */
    private static Action trade(String to) { Action a = action("tradeOffer"); a.toId = to; a.giveCash = 0L; a.wantCash = 0L; a.giveTiles = List.of(); a.wantTiles = List.of(); a.debtCredit = 0L; return a; }
    /** 输入候选报价，屏蔽完全重复报价，并在三轮内屏蔽同一对象和地产状态的换价重报。 */
    private boolean repeated(Action action) {
        String key = quoteKey(state, action);
        if (previousQuotes.containsKey(key)) return true;
        long interval = state.players.stream().filter(p -> !p.bankrupt).count() * 3;
        String assets = key.substring(key.indexOf('|'));
        return previousQuotes.entrySet().stream().anyMatch(entry -> state.turnNumber - entry.getValue() <= interval
                && entry.getKey().startsWith(action.toId + ":") && entry.getKey().substring(entry.getKey().indexOf('|')).equals(assets));
    }
    /** 输入安全公开局面和报价，返回与随机数、聊天和房间版本无关的报价条件键。 */
    public static String quoteKey(PublicRoomVo state, Action action) {
        StringBuilder key = new StringBuilder().append(action.toId).append(':').append(action.giveCash).append(':').append(action.wantCash).append(':').append(action.debtCredit);
        for (List<Integer> ids : List.of(action.giveTiles, action.wantTiles)) {
            key.append('|');
            for (int id : ids.stream().sorted().toList()) {
                Tile tile = state.board.get(id);
                key.append(id).append(':').append(tile.ownerId).append(':').append(tile.level).append(':').append(tile.mortgaged).append(':').append(tile.mortgageBase).append(';');
            }
        }
        if (state.pending != null && Set.of("rent", "debt").contains(state.pending.type)) key.append('|').append(state.pending.id).append(':').append(state.pending.amount);
        return key.toString();
    }
}
