<template>
  <svg class="brick-wordmark" viewBox="0 0 520 244" role="img" aria-label="大富翁 · 奇迹大陆">
    <defs>
      <linearGradient id="brick-title-face" x2="0" y2="1">
        <stop stop-color="#fffabe"/><stop offset=".41" stop-color="#ffe86b"/><stop offset="1" stop-color="#ffb325"/>
      </linearGradient>
      <g id="title-peg"><ellipse cy="3" rx="11" ry="5" fill="#112f4e" opacity=".3"/><ellipse rx="11" ry="5" fill="currentColor"/><path d="M-9-2Q0-7 9-2" fill="none" stroke="#fff" stroke-width="2" opacity=".68"/></g>
      <g id="title-star" fill="#fff8b3" stroke="#ffb31c" stroke-width="4" stroke-linejoin="round"><path d="M0-20 6-5 19 0 5 6 0 20-5 5-19 0-5-5Z"/></g>
      <text id="brick-title-text" x="290" y="133" text-anchor="middle" font-size="121" font-weight="1000" letter-spacing="3">大富翁</text>
    </defs>
    <g transform="rotate(-4 260 122)" stroke-linejoin="round">
      <g transform="translate(99 83) rotate(-11)">
        <path d="M-85-24-63-46 6-46 6 36-15 55-85 55Z" fill="#164467" stroke="#143753" stroke-width="16"/>
        <path d="M-87-28-63-50 8-50-15-28Z" fill="#ffeabb"/>
        <path d="M-15-28 8-50V31L-15 51" fill="#dab575"/>
        <rect x="-87" y="-28" width="72" height="80" rx="9" fill="#fffdf0" stroke="#f2d597" stroke-width="3"/>
        <path d="M-73-38-62-44H-21L-31-38" fill="#fffdf7"/>
        <g fill="#204866"><circle cx="-69" cy="-10" r="6"/><circle cx="-32" cy="-10" r="6"/><circle cx="-69" cy="34" r="6"/><circle cx="-32" cy="34" r="6"/></g>
        <circle cx="-50" cy="12" r="10" fill="#ef4937"/>
      </g>
      <g transform="translate(366 8) rotate(8)">
        <rect x="-6" y="6" width="78" height="37" rx="5" fill="#bd2f26"/><rect x="-6" width="78" height="31" rx="5" fill="#ff5542"/>
        <use href="#title-peg" x="14" color="#ff6452"/><use href="#title-peg" x="52" color="#ff6452"/>
      </g>
      <g transform="translate(163 38) rotate(-7)">
        <rect width="78" height="32" rx="5" fill="#04998e"/>
        <use href="#title-peg" x="18" color="#21d4b0"/><use href="#title-peg" x="57" color="#21d4b0"/>
      </g>
      <g paint-order="stroke">
        <use href="#brick-title-text" y="11" stroke="#113651" stroke-width="26" fill="#113651"/>
        <use href="#brick-title-text" stroke="#185584" stroke-width="25" fill="#185584"/>
        <use href="#brick-title-text" y="6" stroke="#c9671c" stroke-width="9" fill="#c9671c"/>
        <use href="#brick-title-text" stroke="#fff7da" stroke-width="6" fill="url(#brick-title-face)"/>
      </g>
      <g v-for="(ch,i) in '奇迹大陆'" :key="ch" :transform="`translate(${119+i*73} 155)`">
        <g class="letter" :style="{animationDelay: (i*54+90)+'ms'}">
          <rect y="7" width="73" height="64" rx="9" fill="#103b61"/>
          <rect width="73" height="63" rx="9" :fill="['#ef5342','#ff8c2d','#00af99','#268dee'][i]" stroke="#123e62" stroke-width="4"/>
          <path d="M9 5H64" stroke="#ffffff80" stroke-linecap="round" stroke-width="3"/>
          <circle v-for="x in [10,63]" :key="x" :cx="x" cy="51" r="3" fill="#fff6"/>
          <text x="36.5" y="49" text-anchor="middle" font-weight="900" font-size="44" fill="#fffef2" style="text-shadow:0 3px #13355042">{{ ch }}</text>
        </g>
      </g>
      <use href="#title-star" x="478" y="168"/><use href="#title-star" x="74" y="23"/>
    </g>
  </svg>
</template>
<style scoped>
.brick-wordmark { display: block; width: 100%; overflow: visible; font-family: 'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif; }
.letter { animation: snap-in .39s cubic-bezier(.22,.82,.36,1.2) both; }
@keyframes snap-in {
  from { opacity: 0; transform: translateY(-30px); }
  76% { opacity: 1; transform: translateY(4px); }
  to { transform: none; }
}
</style>
