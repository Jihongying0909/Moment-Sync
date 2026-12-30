function drawTrail(ctx,campus,spots) {
 const name=campus==='LIHU'?'丽湖':'粤海'
 const visited=spots.filter(s=>s.count>0)
 const total=visited.reduce((n,s)=>n+s.count,0)
 const text=(value,x,y,font,color)=>{
   ctx.fillStyle=color;ctx.font=font+'px sans-serif';ctx.fillText(value,x,y)
 }
 ctx.fillStyle='#f9f4e5';ctx.fillRect(0,0,720,1000)
 ctx.strokeStyle='#a5b599';ctx.lineWidth=2;ctx.strokeRect(24,24,672,952)
 text('拾光同频    /    CAMPUS JOURNAL',62,92,21,'#667356')
 text(name+' · 我的校园足迹',60,171,48,'#294836')
 text('走过 '+visited.length+' / '+spots.length+' 处风物     收录 '+total+' 条印记',62,224,25,'#52664c')
 ctx.fillStyle='#e3ead8';ctx.fillRect(60,270,600,490)
 const point=s=>[95+Number(s.mapX)*5.3,300+Number(s.mapY)*4.3]
 ctx.beginPath()
 visited.forEach((s,i)=>{const [x,y]=point(s);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)})
 ctx.strokeStyle='#bd7b55';ctx.lineWidth=3;ctx.stroke()
 for(const s of spots){
   const [x,y]=point(s)
   ctx.fillStyle=s.count?'#416749':'#fffdf5'
   ctx.beginPath();ctx.arc(x,y,s.count?11:6,0,Math.PI*2);ctx.fill()
 }
 text('留下印记最多的地方',62,830,23,'#796944')
 const names=visited.slice().sort((a,b)=>b.count-a.count).slice(0,2).map(s=>s.name.slice(0,9))
 text(names.join('  ·  '),62,883,26,'#294836')
 text('足迹示意图   /   仅展示绑定校园风物的记录',62,940,19,'#67755b')
}
module.exports={drawTrail}
