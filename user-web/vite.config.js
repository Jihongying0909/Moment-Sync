import { defineConfig } from 'vite'
const target=process.env.API_PROXY_TARGET||'http://localhost:8080'
// 开发期同源代理：避免浏览器的 5174 Origin 被上游 CORS 当作跨域拒绝。
const proxy=()=>({target,changeOrigin:true,configure(proxy){proxy.on('proxyReq',(request)=>request.setHeader('Origin',new URL(target).origin))}})
export default defineConfig({define:{__VUE_OPTIONS_API__:true,__VUE_PROD_DEVTOOLS__:false,__VUE_PROD_HYDRATION_MISMATCH_DETAILS__:false},resolve:{alias:{vue:'vue/dist/vue.esm-bundler.js'}},server:{port:5174,proxy:{'/api':proxy(),'/uploads':proxy(),'/ws':{...proxy(),ws:true,rewriteWsOrigin:true}}}})
