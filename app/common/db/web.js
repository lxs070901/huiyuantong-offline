// 浏览器 / H5 预览用的本地存储适配（只用于开发调试，App 端走 SQLite）
const KEY = 'carwash_local_web_v1'

export function webLoad() {
  try {
    const raw = uni.getStorageSync(KEY)
    if (!raw) return null
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch (e) {
    return null
  }
}

export function webSave(model) {
  try {
    uni.setStorageSync(KEY, JSON.stringify(model))
    return true
  } catch (e) {
    console.warn('[db] 浏览器存储写入失败', e)
    return false
  }
}

export function webClear() {
  try {
    uni.removeStorageSync(KEY)
  } catch (e) {
    // ignore
  }
}
