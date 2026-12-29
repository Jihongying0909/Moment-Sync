export const items = value => Array.isArray(value) ? value : value?.items || value?.messages || value?.posts || value?.events || []
export function createApi({fetcher=(...args)=>fetch(...args),token=()=>sessionStorage.getItem('moment_web_token')||'',expired=()=>window.dispatchEvent(new Event('session-expired'))}={}) {
 return async function api(path,{method='GET',data,signal}={}) {
  const headers={}; if(token()) headers.Authorization=`Bearer ${token()}`
  let body; if(data instanceof FormData) body=data; else if(data!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(data)}
  let response
  try { response=await fetcher(`/api${path}`,{method,headers,body,signal}) }
  catch(error) { if(error.name==='AbortError') throw error; throw new Error('无法连接服务，请检查网络和后端服务是否已启动') }
  let result
  try { result=await response.json() }
  catch { if(response.status===401) expired(); throw Object.assign(new Error(`接口响应异常（HTTP ${response.status}，${response.headers?.get('content-type')||'无内容类型'}），请检查后端或浏览器代理`),{statusCode:response.status}) }
  if(!result||typeof result!=='object') throw new Error('接口返回格式异常，请稍后重试')
  if(response.status===401||result.code===40101||result.code===40302) expired()
  if(!response.ok||result.code!==0) throw Object.assign(new Error(result.message||'请求失败，请稍后重试'),{statusCode:response.status})
  return result.data
 }
}
export const api=createApi()
