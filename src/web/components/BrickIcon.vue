<script setup lang="ts">
defineProps<{ name: 'pencil' | 'book' | 'expand' | 'save' | 'mail' | 'link' | 'cash' | 'worth' | 'cards' | 'property' | 'ranking' | 'trade' | 'smile' | 'send' | 'ready' }>();
</script>
<template>
  <svg class="brick-icon" viewBox="0 0 40 40" stroke-width="1.7" stroke-linejoin="round" stroke="#173756" fill="none" aria-hidden="true">
    <g v-if="name === 'pencil'" transform="rotate(38 20 20)">
      <path d="M14 4H26V28L20 37L14 28Z" fill="#ffcc34"/><path d="M14 28H26L20 37Z" fill="#ffebc8"/>
      <path d="M14 4H26V11H14Z" fill="#ff6957"/><path d="M18 12V27" stroke="#fff5af" stroke-width="3"/>
    </g>
    <g v-else-if="name === 'book'">
      <path d="M3 8H37V34H3Z" fill="#278fca"/><path d="M6 5L20 8L34 5V28L20 31L6 28Z" fill="#fffcdf"/>
      <path d="M20 8V31M10 12L16 13M10 17L16 18M10 22L16 23M24 14L30 13M24 19L30 18"/>
      <path d="M25 8V13L27 11L29 13V7Z" fill="#f34d38" stroke="none"/>
    </g>
    <g v-else-if="name === 'expand'" fill="#318cc7">
      <path v-for="a in [0,90,180,270]" :key="a" :transform="`rotate(${a} 20 20)`" d="M4 4H17V10H10V17H4Z"/>
      <rect x="15" y="15" width="10" height="10" rx="2" fill="#ffd332"/>
    </g>
    <g v-else-if="name === 'save'">
      <path d="M5 4H29L35 10V35H5Z" fill="#7860cf"/><path d="M11 4H27V15H11Z" fill="#fff9dc"/><path d="M22 6V13" stroke-width="4"/>
      <rect x="10" y="21" width="20" height="14" rx="2" fill="#fffaf1"/><path d="M14 26H26M14 30H22" stroke="#ec654a"/>
    </g>
    <g v-else-if="name === 'mail'">
      <rect x="3" y="9" width="34" height="24" rx="3" fill="#ffc344"/><path d="M4 10L20 24L36 10Z" fill="#fff9dd"/>
      <rect x="15" y="16" width="10" height="10" rx="3" fill="#f35240"/>
    </g>
    <g v-else-if="name === 'link'" transform="rotate(43 20 20)" stroke-width="5">
      <rect x="13" y="2" width="14" height="15" rx="4" stroke="#116ba8"/><rect x="13" y="23" width="14" height="15" rx="4" stroke="#14886a"/><path d="M20 10V30" stroke="#ffaf19"/>
    </g>
    <g v-else-if="name === 'cash'">
      <rect x="3" y="11" width="34" height="23" rx="4" fill="#137354"/><rect x="3" y="7" width="34" height="22" rx="4" fill="#56dc94"/>
      <circle cx="20" cy="18" r="8" fill="#ffdc54"/><path d="M16 14L20 18L24 14M16 19H24M20 18V23"/>
    </g>
    <g v-else-if="name === 'worth'">
      <path d="M4 15Q4 5 14 5H26Q36 5 36 15V34H4Z" fill="#ffb324"/><path d="M5 18H35M11 7V33M29 7V33"/>
      <rect x="15" y="14" width="10" height="11" rx="2" fill="#fff47b"/><path d="M20 18V22" stroke-width="3"/>
    </g>
    <g v-else-if="name === 'cards'">
      <rect x="5" y="6" width="21" height="29" rx="3" fill="#f9564c" transform="rotate(-12 16 21)"/>
      <g transform="rotate(11 24 20)"><rect x="13" y="4" width="21" height="30" rx="3" fill="#9275e2"/><path d="M16 9H31M17 29H30M24 13L30 20L24 26L18 20Z" fill="#ffce3e"/></g>
    </g>
    <g v-else-if="name === 'property'">
      <rect x="6" y="14" width="28" height="21" rx="2" fill="#ffe6a1"/><path d="M3 18V11H9V5H30V11H37V18Z" fill="#f55038"/>
      <path d="M12 5V2M20 5V2M27 5V2" stroke-width="5"/><path d="M16 35V23H24V35Z" fill="#3baae6"/>
    </g>
    <g v-else-if="name === 'ranking'">
      <rect x="3" y="16" width="11" height="19" rx="2" fill="#43c9ac"/><rect x="14" y="5" width="12" height="30" rx="2" fill="#ffca2f"/>
      <rect x="26" y="22" width="11" height="13" rx="2" fill="#f86550"/><path d="M8 12V16M20 1V5M31 18V22" stroke-width="6"/>
    </g>
    <g v-else-if="name === 'trade'">
      <path d="M4 8H23V3L36 13L23 22V17H4Z" fill="#ffcc42"/><path d="M36 32H17V37L4 27L17 18V23H36Z" fill="#31c5be"/>
    </g>
    <g v-else-if="name === 'smile'">
      <rect x="12" y="2" width="16" height="8" rx="2" fill="#ed9127"/><rect x="4" y="7" width="32" height="29" rx="7" fill="#ffcf44"/>
      <path d="M13 15V20M27 15V20M12 24Q20 33 28 24" stroke-width="3.2" stroke-linecap="round"/>
    </g>
    <g v-else-if="name === 'send'"><path d="M3 17L36 4L25 36L16 24Z" fill="#effbff"/><path d="M16 24L36 4L21 30L14 36Z" fill="#47c0ed"/></g>
    <g v-else-if="name === 'ready'">
      <rect x="3" y="5" width="34" height="32" rx="7" fill="#0f7e6d"/><rect x="3" y="2" width="34" height="31" rx="7" fill="#23c997"/>
      <path d="M10 17L17 24L30 11" stroke-width="5" stroke="#fffdf3"/>
    </g>
  </svg>
</template>
<style scoped>
.brick-icon { display: block; width: 1.2em; height: 1.2em; flex: none; pointer-events: none; filter: drop-shadow(0 1.5px 0 #183c5536); }
</style>
