<script setup lang="ts">
import type { PublicRoomState, Tile } from '../../shared/types';
import { hasPropertyEffects } from '../../shared/rules';
import PropertyArt from './PropertyArt.vue';
import PropertyMetrics from './PropertyMetrics.vue';
defineProps<{ tile: Tile; room: PublicRoomState }>();
const emit = defineEmits<{ select: [tile: Tile] }>();
</script>
<template>
  <button type="button" class="property-tile-card" title="查看地产详情" @click="emit('select', tile)">
    <PropertyArt :tile="tile" :owner-color="room.players.find(player => player.id === tile.ownerId)?.color" :level="tile.level" :series="tile.buildingSeries" :mortgaged="tile.mortgaged" />
    <strong :title="tile.name">{{ tile.name }}{{ hasPropertyEffects(tile, room.constructionEffects) ? ' ✦' : '' }}</strong>
    <span v-if="tile.mortgaged || tile.barrier" class="property-tile-status">{{ tile.mortgaged ? '已抵押' : '' }}{{ tile.mortgaged && tile.barrier ? ' · ' : '' }}{{ tile.barrier ? '路障' : '' }}</span>
    <PropertyMetrics :tile="tile" :room="room" />
  </button>
</template>
<style scoped>
.property-tile-card { display: flex; flex-direction: column; align-items: center; gap: 7px; min-width: 0; padding: 8px 12px 12px; border: 2px solid #d9caa5; border-radius: 16px; background: linear-gradient(#fffef8, #f7f1df); color: #4e6347; box-shadow: inset 0 0 0 3px #fffdf5, 0 2px 0 #c5b69035; font-family: inherit; text-align: center; cursor: pointer; }
.property-tile-card > strong { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; height: 2.8em; flex-shrink: 0; overflow: hidden; font-size: 15px; font-weight: 800; line-height: 1.4; overflow-wrap: anywhere; }
.property-tile-status { color: #966144; font-size: 12px; line-height: 1.4; }
.property-tile-card:hover { border-color: #a4bc8c; background: #f4f8e9; }
.property-tile-card:focus-visible { outline: 3px solid #809d69; outline-offset: 2px; }
</style>
