// 一套 32px 网格的双色手账图标
export const NotebookIcon={props:['name'],template:`
<span class="nav-illustration" aria-hidden="true">
<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
 <g v-if="name==='home'">
  <rect x="4" y="5" width="24" height="22" rx="5" fill="#fffdf4"/>
  <circle cx="21" cy="12" r="3" fill="#e9aa60" stroke="none"/>
  <path d="m5 21 6-7 7 7 4-4 5 5v1q0 4-5 4H9q-4 0-4-4Z" fill="#bfd3aa"/>
 </g>
 <g v-else-if="name==='social'">
  <circle cx="21" cy="11" r="5" fill="#ffdda2"/><path d="M20 18q9 0 9 8h-6"/>
  <circle cx="11" cy="12" r="5" fill="#fffdf4"/><path d="M3 26a8.5 8.5 0 0 1 17 0Z" fill="#bfd3aa"/>
 </g>
 <g v-else-if="name==='chat'">
  <rect x="3" y="7" width="26" height="19" rx="4" fill="#fffdf4"/>
  <path d="m4 9 10 8q2 2 4 0l10-8"/><circle cx="25" cy="7" r="4" fill="#ecaa86"/>
 </g>
 <g v-else-if="name==='scenery'">
  <ellipse cx="16" cy="26" rx="10" ry="3" fill="#bfd3aa"/>
  <path d="M25 13q0 6-9 13Q7 19 7 13a9 9 0 1 1 18 0Z" fill="#fffdf4"/>
  <circle cx="16" cy="13" r="3.5" fill="#ffcf86"/>
 </g>
 <g v-else-if="name==='memory'">
  <rect x="6" y="4" width="21" height="24" rx="3" fill="#fffdf4"/>
  <path d="M17 4v12l3-3 3 3V4Z" fill="#ffcf86"/><path d="M4 10h5m-5 6h5m-5 6h5m5 0h8"/>
 </g>
 <g v-else-if="name==='agent'">
  <path d="M8 9h2l2-4h8l2 4h2q5 0 5 5v7q0 5-5 5H8q-5 0-5-5v-7q0-5 5-5Z" fill="#ffdda2"/>
  <circle cx="16" cy="17" r="6" fill="#fffdf4"/><path d="M14 17q2 3 4 0m6-4h.1"/>
 </g>
 <g v-else>
  <circle cx="16" cy="16" r="13" fill="#fffdf4"/><circle cx="16" cy="12" r="4.5" fill="#ffdda2"/>
  <path d="M7 25q2-7 9-7t9 7q-9 8-18 0Z" fill="#bfd3aa"/>
 </g>
</svg></span>`}
