<script setup lang="ts">
import { computed } from 'vue';
import type { PendingDecision, PublicPlayer, Tile } from '../../shared/types';
import { seatName } from '../town/labels';
import CharacterPawn from './CharacterPawn.vue';

const props = defineProps<{ payment: PendingDecision; tile?: Tile; creditor?: PublicPlayer; cash: number }>();
// 防御、选支付方式和变现期间均以最新公开账单为准，现金中不计尚未抵押的资产。
const remaining = computed(() => props.cash - props.payment.amount);
</script>
<template>
  <div class="bill" role="status">
    <div class="payee">
      <CharacterPawn v-if="creditor" :avatar-id="creditor.avatarId" :color="creditor.color" />
      <svg v-else viewBox="0 0 32 32" aria-hidden="true">
        <path d="m16 3 14 8v2H2v-2Z" fill="#f0a934" /><circle cx="16" cy="9" r="2.2" fill="#fff3be" />
        <path d="M6 16v7m7-7v7m6-7v7m7-7v7M4 27h24" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" />
      </svg>
      <div>
        <strong>{{ payment.type === 'rent' && tile ? tile.name + ' · 房租' : '本次费用' }}</strong>
        <small>付给{{ creditor ? seatName(creditor) : '银行' }}</small>
      </div>
      <div class="due">
        <small v-if="payment.originalAmount && payment.originalAmount > payment.amount"><s>原额 ¥{{ payment.originalAmount.toLocaleString() }}</s></small>
        <small v-else>待支付</small>
        <strong>¥{{ payment.amount.toLocaleString() }}</strong>
      </div>
    </div>
    <div class="balance" :class="{ short: remaining < 0 }">
      <span>现金 ¥{{ cash.toLocaleString() }}</span>
      <strong>{{ remaining < 0 ? '还差' : '支付后余' }} ¥{{ Math.abs(remaining).toLocaleString() }}</strong>
    </div>
  </div>
</template>
<style scoped>
.bill { margin-bottom: 12px; border: 2px solid #e4d7b5; border-radius: 17px; overflow: hidden; font-variant-numeric: tabular-nums; }
.payee { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 14px; color: #234e4e; background: #fffdf2; }
.payee .character-pawn, .payee svg { width: 41px; height: 41px; border-radius: 14px; }
.payee svg { padding: 4px; background: #ffefc7; }
.payee strong, .payee small { display: block; overflow-wrap: anywhere; }
.payee small { color: #786342; font-size: 13px; margin-block: 2px; }
.due { text-align: right; }
.due strong { font-size: clamp(21px, 3.4cqw, 29px); line-height: 1.08; color: #a45119; }
.balance { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px 9px; padding: 11px 14px; color: #23574f; font-size: 14px; background: #e1f0dc; }
.balance strong { font-size: 16px; }
.short { background: #ffedce; color: #9b3a2c; }
@container town-stage (max-width: 430px) or (max-height: 425px) {
  .payee, .balance { padding: 7px 9px; gap: 6px; }
  .payee .character-pawn, .payee svg { width: 33px; height: 33px; }
  .balance, .payee small { font-size: 12px; }
  .payee strong, .balance strong { font-size: 14px; }
  .payee .due strong { font-size: 21px; }
  .bill { margin-bottom: 6px; }
}
</style>
