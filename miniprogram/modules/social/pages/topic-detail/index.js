const social=require('../../services/client');const {getServices}=require('../../../../app');
Page({
    openPerson: require('../../../../services/open-person'),
data:{detail:null,loading:true,error:''},onLoad(o){social.getTopic(o.id).then(detail=>this.setData({detail})).catch(e=>this.setData({error:e.message})).finally(()=>this.setData({loading:false}))},openPost(e){getServices().router.openDetail(e.currentTarget.dataset.id)}});
