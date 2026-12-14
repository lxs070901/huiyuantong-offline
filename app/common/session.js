// 登录态与当前店铺。单店版没有切换店铺的需求，但保留 v1 的 store 形状，页面不用改。
// 只存「谁登录了 + 店铺信息」，不存密码；密码校验永远走 common/store.js 的 auth。
import { reactive } from 'vue'

const KEY = 'carwash_session'

export const store = reactive({
  token: '',
  account: null,
  shops: [],
  currentShopId: 0
})

// 业务层只需要 accountId；对外用 store，对内置一个轻量视图。
export const session = reactive({
  loggedIn: false,
  accountId: 0,
  mustChangePassword: false,
  shop: null
})

let booted = false

function apply(account, shops, currentShopId) {
  store.account = account || null
  store.shops = shops || []
  store.currentShopId = Number(currentShopId || (store.shops[0] && store.shops[0].id) || 0)
  session.loggedIn = !!store.account
  session.accountId = store.account ? store.account.id : 0
  session.mustChangePassword = !!(store.account && store.account.must_change_password)
  session.shop = currentShop() || null
}

export function loadSession() {
  if (!booted) {
    booted = true
    try {
      const raw = uni.getStorageSync(KEY)
      if (raw) {
        const saved = typeof raw === 'string' ? JSON.parse(raw) : raw
        apply(saved.account, saved.shops, saved.currentShopId)
      }
    } catch (e) {
      // 存储损坏就当没登录
    }
  }
  return store
}

export function saveSession() {
  try {
    uni.setStorageSync(
      KEY,
      JSON.stringify({ account: store.account, shops: store.shops, currentShopId: store.currentShopId })
    )
  } catch (e) {
    // ignore
  }
}

export function setSession(token, account, shops) {
  store.token = token || 'local'
  apply(account, shops, 0)
  saveSession()
}

export function setShops(shops) {
  store.shops = shops || []
  if (!store.shops.some((s) => s.id === store.currentShopId)) {
    store.currentShopId = (store.shops[0] && store.shops[0].id) || 0
  }
  session.shop = currentShop() || null
  saveSession()
}

export function setCurrentShop(id) {
  store.currentShopId = Number(id || 0)
  session.shop = currentShop() || null
  saveSession()
}

export function currentShop() {
  return store.shops.find((s) => s.id === store.currentShopId) || store.shops[0] || null
}

export function isLogin() {
  return !!store.account
}

export function clearSession() {
  store.token = ''
  store.account = null
  store.shops = []
  store.currentShopId = 0
  session.loggedIn = false
  session.accountId = 0
  session.mustChangePassword = false
  session.shop = null
  try {
    uni.removeStorageSync(KEY)
  } catch (e) {
    // ignore
  }
}

/* 兼容 API 门面：登录成功后写入登录态 */
export function signIn(account, shop) {
  const acc = { id: account.id, name: '店主', phone: account.phone || '', username: 'owner', must_change_password: account.must_change_password }
  setSession('local', acc, shop ? [shop] : [])
  if (shop) setCurrentShop(shop.id)
}

export function forgetLogin() {
  clearSession()
}

export function rememberNextLogin(accountId) {
  try {
    uni.setStorageSync('carwash_auto_login', String(accountId || ''))
  } catch (e) {
    // ignore
  }
}

export function hadRemembered() {
  try {
    return String(uni.getStorageSync('carwash_auto_login') || '')
  } catch (e) {
    return ''
  }
}
