const images=require('../../services/cloud-images');
Component({
  properties:{
    src:{type:String,value:'',observer:'loadImage'},
    mode:{type:String,value:'scaleToFill'}
  },
  data:{local:'',error:false},
  methods:{
    loadImage(url){
      const n=this.loadId=(this.loadId||0)+1;
      this.setData({local:'',error:false});
      if(!url)return;
      images.resolve(url).then(local=>{
        if(n===this.loadId)this.setData({local});
      }).catch(()=>{if(n===this.loadId)this.setData({error:true});});
    },
    retry(){this.loadImage(this.properties.src);},
    loaded(){this.triggerEvent('loaded');},
    failed(){this.setData({error:true});}
  }
});
