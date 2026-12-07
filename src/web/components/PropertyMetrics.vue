<script setup lang="ts">
import type { PublicRoomState, Tile } from '../../shared/types';
import { landingRentFor, propertyValue, redeemCost } from '../../shared/rules';
import PropertyGrade from './PropertyGrade.vue';

defineProps<{ tile: Tile; room: PublicRoomState }>();
</script>

<template>
  <span class="property-metrics">
    <span><small>地价</small><b>¥{{ tile.price.toLocaleString() }}</b></span>
    <span><small>房屋等级</small><PropertyGrade :level="tile.level" /></span>
    <span><small>当前租金</small><b>¥{{ landingRentFor(tile, room).toLocaleString() }}</b></span>
    <span><small>地产估值</small><b>¥{{ propertyValue(tile, room.economy).toLocaleString() }}</b></span>
    <span v-if="tile.mortgaged"><small>赎回费用</small><b>¥{{ redeemCost(tile).toLocaleString() }}</b></span>
  </span>
</template>

<style scoped>
.property-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; width: 100%; text-align: left; }
.property-metrics > span { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
.property-metrics small { color: #6a785f; font-size: 12px; line-height: 1.3; }
.property-metrics b { color: #4c654a; font-size: 16px; line-height: 1.35; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.property-metrics :deep(.property-grade) { padding: 1px 6px; font-size: 12px; }
</style>
