export const MailPrint = {
  props:['card'],
  data:()=>({back:false}),
  template:`<div class="mail-print">
    <button class="mail-flip" type="button" :aria-pressed="back" :aria-label="back?'翻回明信片正面':'翻看明信片寄语'" @click="back=!back">
      <img :src="$mediaSrc(card.imageUrl)" :alt="card.blessingText||'校园明信片'" :style="{visibility:back?'hidden':'visible'}">
      <span v-if="back" class="mail-note"><b>荔园来信</b>{{card.blessingText||'寄给你一张校园明信片。'}}</span>
    </button>
    <div class="mail-edge"><button type="button" @click="back=!back">{{back?'↶ 看正面':'↷ 读寄语'}}</button><a :href="$mediaSrc(card.imageUrl)" target="_blank" rel="noopener">原图 ↗</a></div>
  </div>`
}
