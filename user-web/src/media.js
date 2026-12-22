// 只在渲染时转换本项目的媒体路径。提交表单仍使用后端原值和原始 ticket。
export function mediaSrc(value, apiBase = import.meta.env?.VITE_API_BASE_URL || '/api') {
  if (typeof value !== 'string') return value
  const path = value.replace(/^http:\/\/(?:localhost|127\.0\.0\.1):8080(?=\/)/, '')
  if (/^\/api\/files\/(?:images|assets)\/[a-f0-9-]{36}\.(?:jpg|png|mp4)(?:\?[^#]*)?$/.test(path)) {
    return apiBase.replace(/\/$/, '') + path.slice(4)
  }
  if (/^\/uploads\/scenery\/[\w-]+\.(?:jpg|png|webp)$/.test(path)) {
    return apiBase.replace(/\/api\/?$/, '') + path
  }
  return value
}
