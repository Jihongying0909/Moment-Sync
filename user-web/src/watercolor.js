// 本地照片转绘：保边柔化、淡彩色阶、铅笔轮廓与确定性的纸纹。
// 输入保持不变，输出可直接写入 Canvas；不会将用户照片发送给外部服务。
export function watercolorPixels(input,strength=.75){
 const {width:w,height:h,data}=input
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||data.length!==w*h*4)throw Error('无效的图片像素')
 const amount=Number.isFinite(strength)?Math.max(0,Math.min(1,strength)):.75
 if(amount===0)return new Uint8ClampedArray(data)
 let src=new Uint8ClampedArray(data)
 // 两轮邻域色差加权，柔化摄影噪声，但保留建筑和植物边界。
 for(let pass=0;pass<2;pass++){
  const dest=new Uint8ClampedArray(src.length)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=(y*w+x)*4;let weight=0,r=0,g=0,b=0
   for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
    const j=(Math.max(0,Math.min(h-1,y+dy))*w+Math.max(0,Math.min(w-1,x+dx)))*4
    const d=(src[i]-src[j])**2+(src[i+1]-src[j+1])**2+(src[i+2]-src[j+2])**2
    const k=1/((1+(dx*dx+dy*dy)*.7)*(1+d/1500));weight+=k;r+=src[j]*k;g+=src[j+1]*k;b+=src[j+2]*k
   }
   dest[i]=r/weight;dest[i+1]=g/weight;dest[i+2]=b/weight;dest[i+3]=src[i+3]
  }src=dest
 }
 const light=new Float32Array(w*h)
 for(let i=0;i<light.length;i++)light[i]=src[i*4]*.299+src[i*4+1]*.587+src[i*4+2]*.114
 const output=new Uint8ClampedArray(src.length)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const p=y*w+x,i=p*4
  const at=(dx,dy)=>light[Math.max(0,Math.min(h-1,y+dy))*w+Math.max(0,Math.min(w-1,x+dx))]
  const gx=-at(-1,-1)+at(1,-1)-2*at(-1,0)+2*at(1,0)-at(-1,1)+at(1,1)
  const gy=-at(-1,-1)-2*at(0,-1)-at(1,-1)+at(-1,1)+2*at(0,1)+at(1,1)
  const ink=Math.min(.38,Math.max(0,(Math.hypot(gx,gy)-35)/500))
  const grain=(((Math.imul(x+17,374761393)^Math.imul(y+23,668265263))>>>0)%97/96-.5)*6+Math.sin(x*.8+y*.4)*1.4
  const paper=[249,244,225],l=light[p]
  for(let c=0;c<3;c++){
   const tone=Math.pow(Math.max(0,Math.min(255,l+(src[i+c]-l)*.8))/255,.74)*255
   const wash=Math.round(tone/18)*18
   const color=(wash*.82+paper[c]*.18)*(1-ink)+grain
   output[i+c]=data[i+c]*(1-amount)+color*amount
  }output[i+3]=data[i+3]
 }
 return output
}

export function paintWatercolor(image,strength=.75){
 const c=document.createElement('canvas');const scale=Math.min(1,600/Math.max(image.width,image.height));c.width=Math.max(1,Math.round(image.width*scale));c.height=Math.max(1,Math.round(image.height*scale))
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,c.width,c.height)
 const pixels=ctx.getImageData(0,0,c.width,c.height);pixels.data.set(watercolorPixels(pixels,strength));ctx.putImageData(pixels,0,0);return c
}
