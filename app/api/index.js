// 本地门面：页面原本调用 HTTP 接口，这里全部改成本地 store（离线、不联网）。
// 返回值形状与 v1 后端保持一致，页面无需改动；失败时抛 Error(中文原因)，页面用 try/catch + toast 展示。
import {
  auth, shops, members, cardTypes, services, cards, cardBoard, transactions, stats, logs, settings, backup, dataImport, planImport
} from '@/common/store'
import { session, signIn, forgetLogin } from '@/common/session'

function pick(res) {
  if (res && res.ok) return res.data
  throw new Error((res && res.msg) || '操作失败')
}

const api = {
  /* ---------------- 登录 ---------------- */
  isInitialized() {
    return auth.isInitialized().then(pick)
  },
  async login(phone, password) {
    const data = pick(await auth.verify(password))
    signIn(data.account, data.shop)
    return {
      token: 'local',
      account: {
        id: data.account.id,
        name: '店主',
        phone: data.account.phone || '',
        username: 'owner'
      },
      shops: (await shops.list()).data.list,
      shop: data.shop
    }
  },
  async logout() {
    forgetLogin()
    return { ok: true }
  },
  setup(password, shopName) {
    return auth.setup(password, shopName).then(pick)
  },
  changePassword(oldPassword, newPassword) {
    return auth.changePassword(oldPassword, newPassword).then(pick)
  },
  securityQuestions() {
    return auth.securityQuestions().then((res) => pick(res).questions)
  },
  hasSecurity() {
    return Promise.resolve(auth.hasSecurity())
  },
  setSecurity(question1, answer1, question2, answer2) {
    return auth.setSecurity(question1, answer1, question2, answer2).then(pick)
  },
  verifySecurity(answer1, answer2) {
    return auth.verifySecurity(answer1, answer2).then(pick)
  },
  resetBySecurity(answer1, answer2, newPassword) {
    return auth.resetBySecurity(answer1, answer2, newPassword).then(pick)
  },

  /* ---------------- 店铺（单店） ---------------- */
  shops() {
    return shops.list().then(pick)
  },
  updateShop(data) {
    return shops.update(data).then(pick)
  },
  createShop() {
    return Promise.reject(new Error('离线版只支持一个门店'))
  },

  /* ---------------- 会员 ---------------- */
  members(keyword, page = 1, size = 20) {
    return members.search(keyword, page, size).then(pick)
  },
  member(id) {
    return members.get(id).then(pick)
  },
  createMember(data) {
    return members.create(data).then(pick)
  },
  updateMember(id, data) {
    return members.update(id, data).then(pick)
  },
  removeMember(id) {
    return members.remove(id).then(pick)
  },
  memberTransactions(id, page, size) {
    return members.transactions(id, page, size).then(pick)
  },

  /* ---------------- 卡种 ---------------- */
  // 会员卡列表（充值划卡页）：按会员聚合，带有效卡
  memberCards(keyword) {
    return Promise.resolve(cardBoard(keyword))
  },
  cardTypes() {
    return cardTypes.list().then(pick)
  },
  createCardType(data) {
    return cardTypes.create(data).then(pick)
  },
  updateCardType(id, data) {
    return cardTypes.update(id, data).then(pick)
  },
  deleteCardType(id) {
    return cardTypes.disable(id).then(pick)
  },

  /* ---------------- 服务项目 ---------------- */
  services(includeDisabled = true) {
    return services.list(includeDisabled).then(pick)
  },
  createService(data) {
    return services.create(data).then(pick)
  },
  updateService(id, data) {
    return services.update(id, data).then(pick)
  },
  deleteService(id) {
    return services.disable(id).then(pick)
  },
  enableService(id) {
    return services.enable(id).then(pick)
  },

  /* ---------------- 卡与流水 ---------------- */
  openCard(data) {
    return cards.open(data).then(pick)
  },
  openCardDirect(data) {
    return cards.openDirect(data).then(pick)
  },
  rechargeCard(id, data) {
    return cards.recharge(id, data).then(pick)
  },
  consume(cardId, data) {
    return cards.consume(cardId, data).then(pick)
  },
  restoreCard(cardId) {
    return cards.restore(cardId).then(pick)
  },

  deleteCard(cardId, reason) {
    return cards.remove(cardId, reason).then(pick)
  },
  closeCard(cardId, reason) {
    return cards.close(cardId, reason).then(pick)
  },
  transactions(date, type, page = 1, size = 50) {
    return transactions.byDate(date, type, page, size).then(pick)
  },
  refund(txId, reason) {
    return transactions.refund(txId, reason).then(pick)
  },

  /* ---------------- 统计 ---------------- */
  statsToday() {
    return stats.today().then(pick)
  },
  statsMonth() {
    return stats.month().then(pick)
  },
  statsAll(period) {
    return stats.all(period).then(pick)
  },

  /* ---------------- 日志 ---------------- */
  oplogs(date, action, page = 1, size = 50) {
    return logs.list({ date, action }, page, size).then(pick)
  },

  /* ---------------- 备份 ---------------- */
  backupStatus() {
    return backup.summary().then(pick)
  },
  backupExport() {
    return backup.export().then(pick)
  },
  backupList() {
    return backup.list().then(pick)
  },
  backupOpen(name) {
    return backup.open(name).then(pick)
  },

  backupRestore(name) {
    return backup.restore(name).then(pick)
  },
  // 从手机里选中的 xlsx 直接恢复（页面拿到文件字节后调）
  restoreFromBytes(bytes, label) {
    return backup.restoreFromBytes(bytes, label).then(pick)
  },
  // 旧数据导入：直接吃 xlsx 文件字节
  importEntries(entries) {
    return dataImport.importEntries(entries).then(pick)
  },
  importXlsx(bytes, opts) {
    return dataImport.importXlsx(bytes, opts).then(pick)
  },
  // 导入向导：解析 + 标出已存在的手机号，只出计划不写库
  importPlan(rows, opts) {
    return planImport(rows, opts).then(pick)
  },
  backupRemove(name) {
    return backup.remove(name).then(pick)
  },
  dailySnapshot() {
    return backup.dailySnapshot().then(pick)
  },

  /* ---------------- 设置 ---------------- */
  settings,
  session
}

export default api
export { api }
