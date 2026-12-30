const social=require('../../services/client')
const {getServices}=require('../../../../app')
const {echoes}=require('../../../../utils/echoes')
Page({
 data:{detail:null,rows:[],loading:false,error:'',more:false},
 onLoad(o){this.userId=o.userId;this.setData({friend:o.friend==='1'});this.events=[];this.page=0;this.load()},
 async load(){
   if(this.data.loading)return
   this.setData({loading:true,error:''})
   try{
     const detail=await social.getDualTimeline(this.userId,this.page+1)
     this.events=this.events.concat(detail.events||[])
     this.page++
     this.setData({detail,rows:echoes(this.events,this.userId,detail.otherUser.nickname),
       more:this.events.length<detail.eventCount&&!!detail.events.length})
   }catch(e){this.setData({error:e.message||'暂时无法加载'})}
   finally{this.setData({loading:false})}
 },
 createAlbum(){
   if(!this.data.friend||this.data.creating||this.data.albumId)return
   this.setData({creating:true})
   const name=this.data.detail.otherUser.nickname
   wx.showModal({title:'共建双人回忆册',content:'新建一本非公开故事集并邀请「'+name+'」共同编辑？不会自动收录印记。',
     success:async r=>{
       if(!r.confirm){this.setData({creating:false});return}
       try{
         const album=await social.createPairAlbum(this.userId,name)
         this.setData({albumId:album.id})
         wx.showToast({title:'已收入故事集'})
       }catch(e){wx.showToast({title:e.message||'创建失败',icon:'none'})}
       finally{this.setData({creating:false})}
     },fail:()=>this.setData({creating:false})})
 },
 openPost(e){const id=e.currentTarget.dataset.id;if(id)getServices().router.openDetail(id)}
})
