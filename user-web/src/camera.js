export const CameraPal = {
 props:{pose:{default:'wave'}},
 template:`<svg class="camera-pal" :data-pose="pose" viewBox="0 0 132 128" aria-hidden="true" fill="#fff3d9" stroke="#553828" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round">
 <ellipse cx="66" cy="119" rx="39" ry="4" fill="#825735" opacity=".18" stroke="none"/>
 <g class="cam-body">
  <g fill="#777d48"><rect class="foot-l" x="39" y="105" width="15" height="15" rx="7"/><rect class="foot-r" x="80" y="105" width="15" height="15" rx="7"/></g>
  <g v-if="pose==='sleep'">
   <path fill="#a4b9c9" d="M37 45Q55 4 103 22L118 39Q105 33 98 46Z"/><circle cx="118" cy="38" r="7"/>
   <path class="dream" d="M17 27h10l-10 10h10M32 9h13L32 22h13" stroke="#506571" fill="none"/>
  </g>
  <g v-else class="instant">
   <g transform="rotate(12 82 30)">
    <rect x="57" y="10" width="49" height="43" rx="3" fill="#fffcf0"/>
    <path fill="#a6d1df" stroke="none" d="M62 15h39v30H62z"/>
    <circle cx="89" cy="23" r="5" fill="#ffe488" stroke="none"/>
    <path d="M62 30Q69 17 77 30Q92 23 101 29V40H62Z" fill="#95ac68" stroke="none"/>
    <path d="M62 36H101V44H62Z" fill="#82b8bf" stroke="none"/>
    <path d="M81 33V25H94V33" fill="#fff4dc" stroke="none"/><path d="M78 26L87 20L97 26" fill="#d97850" stroke="none"/>
   </g>
  </g>
  <g class="arm-l"><path d="M24 86Q1 78 7 61Q14 51 23 64L30 73"/></g>
  <rect x="29" y="38" width="20" height="12" rx="5" fill="#f08558"/>
  <path d="M20 68Q20 46 43 46H51Q53 34 63 34H81Q90 34 94 46Q112 46 112 68V87Q112 110 90 110H42Q20 110 20 87Z"/>
  <path d="M49 48Q53 34 63 34H81Q90 34 94 46Q107 46 110 59Q103 52 90 52H52Z" fill="#9aa867"/>
  <rect x="61" y="39" width="18" height="9" rx="3" fill="#e5e2cd" stroke-width="2.4"/>
  <path d="M22 86Q66 95 110 86Q110 108 90 108H42Q22 108 22 86" fill="#aab776" stroke="none"/>
  <g fill="#f69571" stroke="none"><ellipse cx="37" cy="74" rx="7" ry="4"/><ellipse cx="94" cy="74" rx="7" ry="4"/></g>
  <g v-if="pose==='sleep'" fill="none"><path d="M39 66q6 7 12 0M81 66q6 7 12 0"/></g>
  <g v-else class="cam-eyes" stroke="none" fill="#493024">
   <ellipse cx="45" cy="65" rx="5" ry="6"/><ellipse cx="87" cy="65" rx="5" ry="6"/>
   <circle cx="46" cy="63" r="1.8" fill="white"/><circle cx="88" cy="63" r="1.8" fill="white"/>
  </g>
  <path d="M59 66q2 5 7 1q5 4 7-1" stroke-width="2.8" fill="none"/>
  <circle cx="66" cy="93" r="20" fill="#a6af6d"/><circle cx="66" cy="93" r="15" stroke-width="2.6"/>
  <circle cx="66" cy="93" r="12" fill="#274849" stroke="none"/>
  <path d="M58 92Q59 86 64 86" stroke="#c4d8cf"/>
  <path d="M71 88L73 92L77 94L73 96L71 100L69 96L65 94L69 92Z" stroke="none" fill="#ffd473"/>
  <g v-if="pose==='read'">
    <path d="M34 88Q51 85 66 94Q81 85 98 88V113Q80 110 66 119Q51 110 34 113Z" fill="#668e81"/>
    <path class="page-turn" d="M66 94Q78 83 92 82V107Q78 107 66 117Z" stroke-width="2"/>
    <path d="M66 94V116M43 96L55 99M43 102L52 104" stroke="#f3e4bd" stroke-width="2"/>
    <circle cx="32" cy="99" r="7"/><circle cx="100" cy="99" r="7"/>
  </g>
  <g v-else class="arm-r">
   <g v-if="pose==='wave'" transform="rotate(-13 103 86)" stroke-width="2.4"><rect x="91" y="77" width="28" height="20" rx="3" fill="#ffcf69"/><path d="M92 79L105 89L118 79" fill="#ffe8a6"/><path d="M105 91Q96 84 105 85Q114 84 105 91" fill="#f67959" stroke="#c05436"/></g>
   <ellipse cx="116" cy="86" rx="8" ry="10"/>
  </g>
  <path v-if="pose==='photo'" class="flash" d="M70 38L74 20L78 37L96 43L78 47L73 66L67 47L50 42Z" fill="#fffde5" stroke="#ffcc59" stroke-width="2"/>
  <path v-if="pose==='run'" class="speed" d="M6 92h9M8 101h14M17 110h8" stroke="#c78344"/>
  <path v-if="pose==='wave'" class="glint" d="M15 38L18 45L25 48L18 51L15 58L12 51L5 48L12 45Z" fill="#ffdb6e" stroke="#dc922c" stroke-width="2"/>
 </g></svg>`
}
