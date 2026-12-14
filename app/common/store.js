// 业务层：页面只调这里，不直接碰 SQL / 内存表。
// 全部函数统一返回 { ok: true, data } 或 { ok: false, msg: '中文原因' }。
import {
  ensureReady, model, commit, insert, update, findById, nextId,
  setting, setSetting, buildRow, replaceAll, isBooted
} from './db'
import { hashSecret, verifySecret } from './crypto'
import { nowText, today, monthStart, toCents, daysSince, plainMoney } from './format'
import { WEEK_MS, parseStamp, modeFromLegacy, needsUnlock as lockExpired } from './lock'
import { SHOP_ID, SHOP_NAME, TABLES } from './schema'
import { session } from './session'
import {
  writeBackup, listBackups, readBackup, removeBackup, copyToDownloads, stampName,
  pickXlsx, listPhoneXlsx, readPhoneXlsx, openBackup
} from './backup'
import { buildXlsx, parseXlsx, headerIndex, cellText } from './xlsx'

const ADJUST_ACTIONS = ['login']

function fail(msg) {
  throw new Error(msg)
}

async function run(fn) {
  try {
    await ensureReady()
    const data = await fn()
    return { ok: true, data }
  } catch (e) {
    return { ok: false, msg: (e && e.message) || '操作失败' }
  }
}

function shopName() {
  const s = model.shops.find((x) => x.id === SHOP_ID) || model.shops[0]
  return (s && s.name) || SHOP_NAME
}

function logOp(action, targetType, targetId, summary) {
  return {
    table: 'operation_logs',
    row: buildRow('operation_logs', {
      shop_id: SHOP_ID,
      account_id: session.accountId || 0,
      action,
      target_type: targetType || '',
      target_id: Number(targetId || 0),
      summary: String(summary || ''),
      created_at: nowText()
    })
  }
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n
}

function addDaysText(text, days) {
  const m = String(text).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  d.setDate(d.getDate() + Number(days || 0))
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function activeCards(memberId) {
  const t = today()
  return model.cards.filter(
    (c) => c.member_id === memberId && c.status === 1 && (!c.expire_at || c.expire_at >= t)
  )
}

// 会员删除是「标记删除」：流水一条不动，只是不再出现在列表里
function isDeleted(m) {
  return !!m && (m.status === 0 || m.status === '0')
}

function plateList(m) {
  let extra = []
  try {
    const raw = JSON.parse(m.plates || '[]')
    if (Array.isArray(raw)) extra = raw
  } catch (e) {
    extra = []
  }
  const all = [m.plate_no, ...extra].map((x) => String(x || '').trim().toUpperCase()).filter(Boolean)
  return Array.from(new Set(all))
}

function encodePlates(primary, list) {
  const all = Array.from(new Set((list || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean)))
  const plate = String(primary || '').trim().toUpperCase() || all[0] || ''
  const rest = all.filter((x) => x !== plate)
  return { plate_no: plate, plates: JSON.stringify(rest) }
}

function enrichMember(m) {
  const cards = activeCards(m.id)
  let remain = 0
  let balance = 0
  for (const c of cards) {
    remain += Number(c.remain_times || 0)
    balance += Number(c.balance_cents || 0)
  }
  return Object.assign({}, m, {
    remain_times: remain,
    balance_cents: balance,
    card_count: cards.length,
    deleted: isDeleted(m),
    plates_list: plateList(m)
  })
}

function unitPrice(card) {
  const total = Number(card.total_times || 0)
  if (!total) return 0
  return Math.round(Number(card.price_cents || 0) / total)
}

// 流水行带上会员姓名，页面上就不用再查一次
function withMemberName(rows) {
  const names = {}
  for (const m of model.members) names[m.id] = m.name
  return rows.map((r) => Object.assign({}, r, { member_name: names[r.member_id] || '' }))
}

function markRefunded(rows) {
  const refundedIds = {}
  for (const r of model.transactions) {
    if (r.type === 'refund' && r.ref_tx_id) refundedIds[r.ref_tx_id] = true
  }
  return rows.map((r) => Object.assign({}, r, { refunded: !!refundedIds[r.id] }))
}

function txSummary(rows) {
  const s = {
    consume_count: 0,
    card_consume_count: 0,
    times_used: 0,
    balance_used_cents: 0,
    receive: { open_card_cents: 0, recharge_cents: 0, cash_consume_cents: 0, refund_cents: 0, total_cents: 0 }
  }
  for (const t of rows) {
    const paid = Number(t.paid_cents || 0)
    if (t.type === 'open_card') s.receive.open_card_cents += paid
    else if (t.type === 'recharge') s.receive.recharge_cents += paid
    else if (t.type === 'consume') {
      s.consume_count += 1
      if (Number(t.times_delta) < 0) s.times_used += -Number(t.times_delta)
      if (t.pay_method === 'cash') {
        s.receive.cash_consume_cents += paid
      } else {
        s.card_consume_count += 1
        if (!Number(t.times_delta)) s.balance_used_cents += Number(t.amount_cents || 0)
      }
    } else if (t.type === 'refund') {
      s.receive.refund_cents += paid
    }
  }
  s.receive.total_cents =
    s.receive.open_card_cents + s.receive.recharge_cents + s.receive.cash_consume_cents - s.receive.refund_cents
  return s
}

/* -------------------------------------------------- 首次初始化 / 登录 */

export const auth = {
  isInitialized() {
    return run(async () => {
      const acc = model.accounts[0] || null
      return {
        initialized: !!acc,
        must_change_password: !!(acc && acc.must_change_password),
        has_security: !!(acc && acc.security)
      }
    })
  },

  // 首次使用：只设登录密码（维护口令已取消）
  // 首次初始化：店名由店长自己填，密码也是；两者一次提交，不会出现半初始化
  setup(password, shopName) {
    return run(async () => {
      if (model.accounts.length) fail('已经初始化过了')
      if (!password || String(password).length < 6) fail('登录密码至少 6 位')
      const name = String(shopName || '').trim()
      if (!name) fail('请填写门店名称')
      if (name.length > 20) fail('门店名称最多 20 个字')
      const now = nowText()
      const row = buildRow('accounts', {
        shop_id: SHOP_ID,
        phone: '',
        password_hash: hashSecret(password),
        maint_hash: '',
        security: '',
        must_change_password: 0,
        role: 'owner',
        created_at: now,
        last_login_at: now
      })
      const ops = [
        { table: 'accounts', row },
        logOp('setup', 'account', row.id, `完成首次初始化，门店「${name}」，设置登录密码`)
      ]
      const shop = model.shops.find((s) => s.id === SHOP_ID) || model.shops[0]
      if (shop) ops.push({ table: 'shops', row: Object.assign({}, shop, { name, sign_name: name }) })
      await commit(ops)
      // 设置密码也等于输对了一次密码，7 天计时从这里开始
      await setSetting('unlock_at', now)
      return { account: row, shop: model.shops[0] || null }
    })
  },

  // 密保问题由店长自设两题，答案只存哈希
  hasSecurity() {
    return !!(model.accounts[0] && model.accounts[0].security)
  },

  // 读已设置的密保问题（只返回题干，不碰答案）；没设过返回空数组
  securityQuestions() {
    return run(async () => {
      const acc = model.accounts[0]
      if (!acc || !acc.security) return { questions: [] }
      try {
        const list = JSON.parse(acc.security)
        return { questions: list.map((x) => String(x.q || '')) }
      } catch (e) {
        return { questions: [] }
      }
    })
  },

  setSecurity(question1, answer1, question2, answer2) {
    return run(async () => {
      const acc = model.accounts[0]
      if (!acc) fail('还没有初始化')
      const q1 = String(question1 || '').trim()
      const q2 = String(question2 || '').trim()
      const a1 = normAnswer(answer1)
      const a2 = normAnswer(answer2)
      if (!q1) fail('请填写第一个密保问题')
      if (!q2) fail('请填写第二个密保问题')
      if (q1.length > 24 || q2.length > 24) fail('密保问题最多 24 个字')
      if (q1 === q2) fail('两个密保问题不能一样')
      if (!a1) fail('请填写第一个问题的答案')
      if (!a2) fail('请填写第二个问题的答案')
      const sec = JSON.stringify([
        { q: q1, h: hashSecret(a1) },
        { q: q2, h: hashSecret(a2) }
      ])
      const row = Object.assign({}, acc, { security: sec })
      await commit([{ table: 'accounts', row }, logOp('security_set', 'account', acc.id, '设置密保问题')])
      return { ok: true }
    })
  },

  // 校验两个答案（找回密码时用）
  verifySecurity(answer1, answer2) {
    return run(async () => {
      const acc = model.accounts[0]
      if (!acc) fail('还没有初始化')
      if (!acc.security) fail('还没有设置密保问题，先在「我的 → 找回密码」里设置')
      const list = JSON.parse(acc.security)
      if (!verifySecret(normAnswer(answer1), list[0].h)) fail('第一个问题的答案不对')
      if (!verifySecret(normAnswer(answer2), list[1].h)) fail('第二个问题的答案不对')
      return { ok: true, questions: list.map((x) => x.q) }
    })
  },

  // 答对两题后重设登录密码
  resetBySecurity(answer1, answer2, newPassword) {
    return run(async () => {
      const acc = model.accounts[0]
      if (!acc) fail('还没有初始化')
      if (!acc.security) fail('还没有设置密保问题，无法找回密码')
      const list = JSON.parse(acc.security)
      if (!verifySecret(normAnswer(answer1), list[0].h)) fail('第一个问题的答案不对')
      if (!verifySecret(normAnswer(answer2), list[1].h)) fail('第二个问题的答案不对')
      if (!newPassword || String(newPassword).length < 6) fail('新密码至少 6 位')
      const row = Object.assign({}, acc, { password_hash: hashSecret(newPassword), must_change_password: 1 })
      await commit([{ table: 'accounts', row }, logOp('password_reset', 'account', acc.id, '通过密保问题重设登录密码')])
      return { ok: true }
    })
  },

  verify(password) {
    return run(async () => {
      const acc = model.accounts[0]
      if (!acc) fail('还没有初始化')
      if (!verifySecret(password, acc.password_hash)) fail('密码不正确')
      const now = nowText()
      const row = Object.assign({}, acc, { last_login_at: now })
      await commit([{ table: 'accounts', row }, logOp('login', 'account', acc.id, '登录成功')])
      // 每次输对密码都重置 7 天计时
      await setSetting('unlock_at', now)
      return { account: row, shop: model.shops[0] || null }
    })
  },

  changePassword(oldPassword, newPassword) {
    return run(async () => {
      const acc = model.accounts[0]
      if (!acc) fail('还没有初始化')
      if (!verifySecret(oldPassword, acc.password_hash)) fail('原密码不正确')
      if (!newPassword || String(newPassword).length < 6) fail('新密码至少 6 位')
      if (oldPassword === newPassword) fail('新密码不能与原密码相同')
      const row = Object.assign({}, acc, { password_hash: hashSecret(newPassword), must_change_password: 0 })
      await commit([{ table: 'accounts', row }, logOp('change_password', 'account', acc.id, '修改登录密码')])
      return { ok: true }
    })
  },

}

// 答案统一：去空格、去首尾空白、转小写，避免大小写/空格导致答对也过不了
export function normAnswer(text) {
  return String(text == null ? '' : text).replace(/\s+/g, '').toLowerCase()
}

/* -------------------------------------------------- 店铺（单店：只读信息 + 改店名） */

export const shops = {
  list() {
    return run(async () => ({ list: model.shops.slice(), current: SHOP_ID }))
  },

  update(data) {
    return run(async () => {
      const shop = model.shops.find((s) => s.id === SHOP_ID)
      if (!shop) fail('店铺不存在')
      const name = String((data && data.name) || '').trim()
      if (!name) fail('店铺名称不能为空')
      const row = Object.assign({}, shop, {
        name,
        sign_name: String((data && data.sign_name) || shop.sign_name || '').trim(),
        contact_phone: String((data && data.contact_phone) || '').trim()
      })
      await commit([{ table: 'shops', row }, logOp('shop_update', 'shop', shop.id, `修改店铺信息为「${name}」`)])
      return { shop: row }
    })
  }
}

/* -------------------------------------------------- 会员 */

export const members = {
  search(keyword, page = 1, size = 20) {
    return run(async () => {
      const k = String(keyword || '').trim().toLowerCase()
      let list = model.members.filter((m) => !isDeleted(m))
      if (k) {
        list = list.filter(
          (m) =>
            String(m.name || '').toLowerCase().indexOf(k) >= 0 ||
            String(m.phone || '').indexOf(k) >= 0 ||
            plateList(m).some((p) => p.toLowerCase().indexOf(k) >= 0)
        )
      }
      list.sort((a, b) => (a.id < b.id ? 1 : -1))
      const total = list.length
      const start = (Number(page) - 1) * Number(size)
      const rows = list.slice(start, start + Number(size)).map(enrichMember)
      return { list: rows, total }
    })
  },

  get(id) {
    return run(async () => {
      const m = findById('members', Number(id))
      if (!m) fail('会员不存在')
      const cards = model.cards
        .filter((c) => c.member_id === m.id)
        .sort((a, b) => String(b.opened_at || '').localeCompare(String(a.opened_at || '')) || (a.id < b.id ? 1 : -1))
      const txs = model.transactions
        .filter((t) => t.member_id === m.id)
        .sort((a, b) => String(b.opened_at || '').localeCompare(String(a.opened_at || '')) || (a.id < b.id ? 1 : -1))
        .slice(0, 30)
      return { member: enrichMember(m), cards, transactions: markRefunded(withMemberName(txs)) }
    })
  },

  // 删除会员：卡里还有次数/余额必须先退卡；删除只打标记，历史流水全部保留
  remove(id) {
    return run(async () => {
      const m = findById('members', Number(id))
      if (!m) fail('会员不存在')
      if (isDeleted(m)) fail('这个会员已经删除过了')
      const alive = activeCards(m.id).filter(
        (c) => c.kind === 'year' || Number(c.remain_times || 0) > 0 || Number(c.balance_cents || 0) > 0
      )
      if (alive.length) {
        fail(`该会员还有 ${alive.length} 张没用完的卡，请先退卡再删除`)
      }
      const row = Object.assign({}, m, { status: 0, updated_at: nowText() })
      await commit([
        { table: 'members', row },
        logOp('member_delete', 'member', m.id, `删除会员 ${m.name}（${m.phone}），历史流水保留`)
      ])
      return { member: row }
    })
  },

  create(data) {
    return run(async () => {
      const name = String((data && data.name) || '').trim()
      const phone = String((data && data.phone) || '').trim()
      const plateInput = Array.isArray(data && data.plates) ? data.plates : [data && data.plate_no]
      const plates = encodePlates(plateInput[0], plateInput)
      const plate = plates.plate_no
      if (!name) fail('请输入姓名')
      if (!/^1\d{10}$/.test(phone)) fail('请输入 11 位手机号')
      const exist = model.members.find((m) => m.phone === phone)
      if (exist && !isDeleted(exist)) return { member: enrichMember(exist), existed: true }
      if (exist && isDeleted(exist)) {
        // 删过的会员又拿同一个手机号建档：复活这条老记录，卡和流水都还在
        const back = Object.assign({}, exist, {
          name,
          plate_no: plate,
          plates: plates.plates,
          remark: String((data && data.remark) != null ? data.remark : exist.remark || '').trim(),
          status: 1,
          updated_at: nowText()
        })
        await commit([
          { table: 'members', row: back },
          logOp('member_create', 'member', back.id, `重新建档会员 ${name}（${phone}）${plate ? '，车牌 ' + plate : ''}`)
        ])
        return { member: enrichMember(back), existed: true, restored: true }
      }
      const now = nowText()
      const row = buildRow('members', {
        shop_id: SHOP_ID,
        name,
        phone,
        plate_no: plate,
        plates: plates.plates,
        remark: String((data && data.remark) || '').trim(),
        status: 1,
        created_at: now,
        updated_at: now
      })
      await commit([
        { table: 'members', row },
        logOp('member_create', 'member', row.id, `新增会员 ${name}（${phone}）${plate ? '，车牌 ' + plate : ''}`)
      ])
      return { member: enrichMember(row), existed: false }
    })
  },

  update(id, data) {
    return run(async () => {
      const m = findById('members', Number(id))
      if (!m) fail('会员不存在')
      const name = String((data && data.name) || m.name).trim()
      const phone = String((data && data.phone) || m.phone).trim()
      if (!name) fail('请输入姓名')
      if (!/^1\d{10}$/.test(phone)) fail('请输入 11 位手机号')
      if (phone !== m.phone) {
        if (!data || !data.phone_confirm) fail('修改手机号需要二次确认')
        const dup = model.members.find((x) => x.phone === phone && x.id !== m.id)
        if (dup) fail('该手机号已被其他会员使用')
      }
      let plates = { plate_no: m.plate_no || '', plates: m.plates || '[]' }
      if (data && (data.plates || data.plate_no != null)) {
        const input = Array.isArray(data.plates) ? data.plates : [data.plate_no]
        plates = encodePlates(input[0], input)
      }
      const row = Object.assign({}, m, {
        name,
        phone,
        plate_no: plates.plate_no,
        plates: plates.plates,
        remark: String((data && data.remark) != null ? data.remark : m.remark || '').trim(),
        updated_at: nowText()
      })
      const changed = row.phone !== m.phone ? `，手机号 ${m.phone} → ${row.phone}` : ''
      await commit([
        { table: 'members', row },
        logOp('member_update', 'member', m.id, `修改会员 ${m.name} 资料${changed}`)
      ])
      return { member: enrichMember(row) }
    })
  },

  transactions(id, page = 1, size = 30) {
    return run(async () => {
      const all = model.transactions
        .filter((t) => t.member_id === Number(id))
        .sort((a, b) => String(b.opened_at || '').localeCompare(String(a.opened_at || '')) || (a.id < b.id ? 1 : -1))
      const start = (Number(page) - 1) * Number(size)
      return { list: markRefunded(withMemberName(all.slice(start, start + Number(size)))), total: all.length }
    })
  }
}

/* -------------------------------------------------- 卡种 */

export const cardTypes = {
  list(includeDisabled = true) {
    return run(async () => {
      const list = model.card_types
        .filter((c) => includeDisabled || c.status === 1)
        .sort((a, b) => a.id - b.id)
      return { list }
    })
  },

  create(data) {
    return run(async () => {
      const d = normalizeCardType(data)
      if (model.card_types.some((c) => c.name === d.name)) fail('卡种名称重复')
      const row = buildRow('card_types', Object.assign({ shop_id: SHOP_ID, status: 1, created_at: nowText() }, d))
      await commit([
        { table: 'card_types', row },
        logOp('card_type_create', 'card_type', row.id, `新增卡种「${row.name}」`)
      ])
      return { cardType: row }
    })
  },

  update(id, data) {
    return run(async () => {
      const ct = findById('card_types', Number(id))
      if (!ct) fail('卡种不存在')
      const d = normalizeCardType(Object.assign({}, ct, data))
      const dup = model.card_types.find((c) => c.name === d.name && c.id !== ct.id)
      if (dup) fail('卡种名称重复')
      const row = Object.assign({}, ct, d)
      await commit([
        { table: 'card_types', row },
        logOp('card_type_update', 'card_type', ct.id, `修改卡种「${row.name}」`)
      ])
      return { cardType: row }
    })
  },

  disable(id) {
    return run(async () => {
      const ct = findById('card_types', Number(id))
      if (!ct) fail('卡种不存在')
      const row = Object.assign({}, ct, { status: 0 })
      await commit([
        { table: 'card_types', row },
        logOp('card_type_disable', 'card_type', ct.id, `停用卡种「${ct.name}」`)
      ])
      return { cardType: row }
    })
  }
}

function normalizeCardType(data) {
  const name = String((data && data.name) || '').trim()
  const kind = data && data.kind === 'balance' ? 'balance' : 'count'
  if (!name) fail('请输入卡种名称')
  const price = Number((data && data.price_cents) || 0)
  if (!Number.isFinite(price) || price < 0) fail('价格不正确')
  const validDays = Number((data && data.valid_days) || 0)
  if (!Number.isInteger(validDays) || validDays < 0) fail('有效期不正确')
  const out = { name, kind, price_cents: Math.trunc(price), valid_days: validDays, total_times: 0, face_cents: 0, gift_cents: 0 }
  if (kind === 'count') {
    const times = Number((data && data.total_times) || 0)
    if (!Number.isInteger(times) || times <= 0 || times > 9999) fail('总次数需在 1–9999 之间')
    out.total_times = times
  } else {
    const face = Number((data && data.face_cents) || 0)
    const gift = Number((data && data.gift_cents) || 0)
    if (!Number.isFinite(face) || face <= 0) fail('请输入面值')
    if (!Number.isFinite(gift) || gift < 0) fail('赠送金额不正确')
    out.face_cents = Math.trunc(face)
    out.gift_cents = Math.trunc(gift)
  }
  return out
}

/* -------------------------------------------------- 服务项目 */

export const services = {
  list(includeDisabled = true) {
    return run(async () => {
      const list = model.services
        .filter((s) => includeDisabled || s.status === 1)
        .sort((a, b) => (a.sort_no || 0) - (b.sort_no || 0) || a.id - b.id)
      return { list }
    })
  },

  create(data) {
    return run(async () => {
      const d = normalizeService(data)
      // 同名但扣次不同是合法的（例如「标准洗车」既有按次扣、也有按价收）
      const sameKey = (x, y) => x.name === y.name && Number(x.cost_times || 0) === Number(y.cost_times || 0)
      if (model.services.some((s) => sameKey(s, d))) fail('同名且扣次相同的项目已存在')
      const maxSort = model.services.reduce((m, s) => Math.max(m, Number(s.sort_no || 0)), 0)
      const row = buildRow('services', Object.assign({ shop_id: SHOP_ID, status: 1, sort_no: maxSort + 1, created_at: nowText() }, d))
      await commit([
        { table: 'services', row },
        logOp('service_create', 'service', row.id, `新增服务项目「${row.name}」`)
      ])
      return { service: row }
    })
  },

  update(id, data) {
    return run(async () => {
      const svc = findById('services', Number(id))
      if (!svc) fail('项目不存在')
      const d = normalizeService(Object.assign({}, svc, data))
      const sameKey = (x, y) => x.name === y.name && Number(x.cost_times || 0) === Number(y.cost_times || 0)
      const dup = model.services.find((s) => s.id !== svc.id && sameKey(s, d))
      if (dup) fail('同名且扣次相同的项目已存在')
      const row = Object.assign({}, svc, d)
      await commit([
        { table: 'services', row },
        logOp('service_update', 'service', svc.id, `修改服务项目「${row.name}」`)
      ])
      return { service: row }
    })
  },

  disable(id) {
    return run(async () => {
      const svc = findById('services', Number(id))
      if (!svc) fail('项目不存在')
      const row = Object.assign({}, svc, { status: 0 })
      await commit([
        { table: 'services', row },
        logOp('service_disable', 'service', svc.id, `停用服务项目「${svc.name}」`)
      ])
      return { service: row }
    })
  },

  enable(id) {
    return run(async () => {
      const svc = findById('services', Number(id))
      if (!svc) fail('项目不存在')
      if (svc.status === 1) return { service: svc }
      const row = Object.assign({}, svc, { status: 1 })
      await commit([
        { table: 'services', row },
        logOp('service_enable', 'service', svc.id, `恢复服务项目「${svc.name}」`)
      ])
      return { service: row }
    })
  }
}

function normalizeService(data) {
  const name = String((data && data.name) || '').trim()
  if (!name) fail('请输入项目名称')
  const cost = Number((data && data.cost_times) || 0)
  if (!Number.isInteger(cost) || cost < 0 || cost > 999) fail('扣次需在 0–999 之间')
  const price = Number((data && data.price_cents) || 0)
  if (!Number.isFinite(price) || price < 0) fail('价格不正确')
  return { name, cost_times: cost, price_cents: Math.trunc(price) }
}

/* -------------------------------------------------- 卡（开卡 / 充值 / 消费 / 退卡） */

// 会员卡列表：按会员聚合，带有效卡；无卡会员也返回，供「充值划卡」页直接开卡
export function cardBoard(keyword) {
  const k = String(keyword || '').trim().toLowerCase()
  const t = today()
  const out = []
  for (const m of model.members) {
    if (isDeleted(m)) continue
    const list = model.cards
      .filter((c) => c.member_id === m.id && c.status === 1 && (!c.expire_at || c.expire_at >= t))
      .sort((a, b) => String(b.opened_at || '').localeCompare(String(a.opened_at || '')) || (a.id < b.id ? 1 : -1))
    if (k) {
      const hay = [m.name, m.phone].concat(plateList(m)).map((x) => String(x || '').toLowerCase())
      const hit = hay.some((x) => x.indexOf(k) >= 0) ||
        list.some((c) => String(c.card_type_name || '').toLowerCase().indexOf(k) >= 0)
      if (!hit) continue
    }
    out.push({
      member: enrichMember(m),
      cards: list.map((c) => ({
        id: c.id,
        kind: c.kind,
        card_type_name: c.card_type_name,
        remain_times: Number(c.remain_times || 0),
        total_times: Number(c.total_times || 0),
        balance_cents: Number(c.balance_cents || 0),
        gift_cents: Number(c.gift_cents || 0),
        expire_at: c.expire_at || '',
        opened_at: c.opened_at || '',
        remark: c.remark || ''
      }))
    })
  }
  const newest = (e) => e.cards.reduce((mx, c) => (String(c.opened_at || '') > mx ? String(c.opened_at || '') : mx), '')
  out.sort((a, b) => {
    if (a.cards.length && !b.cards.length) return -1
    if (!a.cards.length && b.cards.length) return 1
    const d = newest(b).localeCompare(newest(a))
    if (d) return d
    return String(b.member.updated_at || '').localeCompare(String(a.member.updated_at || ''))
  })
  return out
}


export const cards = {
  open(data) {
    return run(async () => {
      const member = findById('members', Number(data && data.member_id))
      if (!member) fail('会员不存在')
      const ct = findById('card_types', Number(data && data.card_type_id))
      if (!ct) fail('卡种不存在')
      if (ct.status !== 1) fail('该卡种已停用')
      const paid = Number((data && data.paid_cents) || 0)
      if (!Number.isFinite(paid) || paid < 0) fail('实收金额不正确')
      const now = nowText()
      const isCount = ct.kind === 'count'
      const card = buildRow('cards', {
        shop_id: SHOP_ID,
        member_id: member.id,
        card_type_id: ct.id,
        card_type_name: ct.name,
        kind: ct.kind,
        total_times: isCount ? ct.total_times : 0,
        remain_times: isCount ? ct.total_times : 0,
        face_cents: isCount ? 0 : ct.face_cents,
        gift_cents: isCount ? 0 : ct.gift_cents,
        balance_cents: isCount ? 0 : Number(ct.face_cents || 0) + Number(ct.gift_cents || 0),
        price_cents: ct.price_cents,
        opened_at: now,
        expire_at: ct.valid_days > 0 ? addDaysText(now, ct.valid_days) : '',
        status: 1,
        remark: String((data && data.remark) || '').trim()
      })
      const faceValue = isCount ? Number(ct.price_cents || 0) : Number(ct.face_cents || 0) + Number(ct.gift_cents || 0)
      const tx = buildRow('transactions', {
        shop_id: SHOP_ID,
        member_id: member.id,
        card_id: card.id,
        type: 'open_card',
        service_id: 0,
        service_name: '',
        times_delta: isCount ? ct.total_times : 0,
        amount_cents: faceValue,
        paid_cents: Math.trunc(paid),
        pay_method: String((data && data.pay_method) || 'cash'),
        ref_tx_id: 0,
        refunded: 0,
        operator_account_id: session.accountId || 0,
        remark: String((data && data.remark) || '').trim(),
        created_at: now
      })
      await commit([
        { table: 'cards', row: card },
        { table: 'transactions', row: tx },
        logOp('open_card', 'card', card.id, `${member.name} 开卡「${ct.name}」，实收 ¥${plainMoney(paid)}`)
      ])
      return { card, tx }
    })
  },

  // 表单直接开卡：计次卡 / 年卡（不限次）/ 储值卡，不依赖卡种模板
  openDirect(data) {
    return run(async () => {
      const member = findById('members', Number(data && data.member_id))
      if (!member) fail('会员不存在')
      const kind = String((data && data.kind) || 'count')
      if (['count', 'year', 'balance'].indexOf(kind) < 0) fail('会员类型不正确')
      const paid = Math.trunc(Number((data && data.paid_cents) || 0))
      if (!Number.isFinite(paid) || paid < 0) fail('开卡金额不正确')
      const now = nowText()
      let cardName = '计次卡'
      let totalTimes = 0
      let remainTimes = 0
      let face = 0
      let gift = 0
      let balance = 0
      let days = 0
      let faceValue = paid

      if (kind === 'count') {
        const times = Number((data && data.times) || 0)
        if (!Number.isInteger(times) || times <= 0 || times > 9999) fail('请输入 1–9999 的洗车次数')
        totalTimes = times
        remainTimes = times
        days = Number((data && data.valid_days) || 0)
        cardName = `计次卡（${times} 次）`
      } else if (kind === 'year') {
        days = Number((data && data.valid_days) || 365)
        if (!Number.isInteger(days) || days <= 0) fail('年卡有效期不正确')
        cardName = `年卡（${days} 天）`
      } else {
        const add = Math.trunc(Number((data && data.add_cents) || paid))
        gift = Math.trunc(Number((data && data.gift_cents) || 0))
        if (gift < 0) fail('赠送金额不正确')
        if (add <= 0 && gift <= 0) fail('请输入开卡金额')
        face = add
        balance = add + gift
        faceValue = balance
        days = Number((data && data.valid_days) || 0)
        cardName = `储值卡（¥${plainMoney(add)}）`
      }

      const card = buildRow('cards', {
        shop_id: SHOP_ID,
        member_id: member.id,
        card_type_id: 0,
        card_type_name: cardName,
        kind,
        total_times: totalTimes,
        remain_times: remainTimes,
        face_cents: face,
        gift_cents: gift,
        balance_cents: balance,
        price_cents: kind === 'balance' ? face : paid,
        opened_at: now,
        expire_at: days > 0 ? addDaysText(now, days) : '',
        status: 1,
        remark: String((data && data.remark) || '').trim()
      })
      const tx = buildRow('transactions', {
        shop_id: SHOP_ID,
        member_id: member.id,
        card_id: card.id,
        type: 'open_card',
        service_id: 0,
        service_name: '',
        times_delta: totalTimes,
        amount_cents: faceValue,
        paid_cents: paid,
        pay_method: String((data && data.pay_method) || 'cash'),
        ref_tx_id: 0,
        refunded: 0,
        operator_account_id: session.accountId || 0,
        remark: String((data && data.remark) || '').trim(),
        created_at: now
      })
      await commit([
        { table: 'cards', row: card },
        { table: 'transactions', row: tx },
        logOp('open_card', 'card', card.id, `${member.name} 开卡「${cardName}」，实收 ¥${plainMoney(paid)}`)
      ])
      return { card, tx, member: enrichMember(member) }
    })
  },

  recharge(cardId, payload) {
    return run(async () => {
      const card = findById('cards', Number(cardId))
      if (!card) fail('卡不存在')
      if (card.status !== 1) fail('这张卡已停用')
      if (card.expire_at && card.expire_at < today()) fail('这张卡已过期')
      const p = payload || {}
      const paidRaw = p.paid_cents
      let paid = paidRaw == null || Number.isNaN(Number(paidRaw)) ? null : Math.trunc(Number(paidRaw))
      if (paid != null && paid < 0) fail('实收金额不正确')
      const now = nowText()
      let row
      let tx
      if (card.kind === 'count') {
        const addTimes = Number(p.add_times)
        if (!Number.isInteger(addTimes) || addTimes <= 0 || addTimes > 9999) fail('请输入 1–9999 的整数次数')
        // 续次要把实收计进「卡面总价」，否则 unitPrice（price/total）会被越续越薄
        const addPrice = paid == null ? addTimes * unitPrice(card) : paid
        row = Object.assign({}, card, {
          remain_times: Number(card.remain_times || 0) + addTimes,
          total_times: Number(card.total_times || 0) + addTimes,
          price_cents: Number(card.price_cents || 0) + addPrice
        })
        tx = buildRow('transactions', {
          shop_id: card.shop_id,
          member_id: card.member_id,
          card_id: card.id,
          type: 'recharge',
          service_id: 0,
          service_name: '',
          times_delta: addTimes,
          amount_cents: addTimes * unitPrice(card),
          paid_cents: paid == null ? 0 : paid,
          pay_method: String(p.pay_method || 'cash'),
          ref_tx_id: 0,
          refunded: 0,
          operator_account_id: session.accountId || 0,
          remark: String(p.remark || '').trim(),
          created_at: now
        })
      } else if (card.kind === 'year') {
        const addDays = Number(p.add_days)
        if (!Number.isInteger(addDays) || addDays <= 0 || addDays > 3650) fail('请输入 1–3650 天的续期天数')
        const baseDate = card.expire_at && card.expire_at > now.slice(0, 10) ? card.expire_at : now.slice(0, 10)
        row = Object.assign({}, card, { expire_at: addDaysText(baseDate, addDays) })
        tx = buildRow('transactions', {
          shop_id: card.shop_id,
          member_id: card.member_id,
          card_id: card.id,
          type: 'recharge',
          service_id: 0,
          service_name: '',
          times_delta: 0,
          amount_cents: paid == null ? 0 : paid,
          paid_cents: paid == null ? 0 : paid,
          pay_method: String(p.pay_method || 'cash'),
          ref_tx_id: 0,
          refunded: 0,
          operator_account_id: session.accountId || 0,
          remark: String(p.remark || '').trim() || `续期 ${addDays} 天`,
          created_at: now
        })
      } else {
        const add = Math.trunc(Number(p.add_cents || 0))
        const gift = Math.trunc(Number(p.gift_cents || 0))
        if (!Number.isFinite(add) || add <= 0) fail('请输入充值金额')
        if (!Number.isFinite(gift) || gift < 0) fail('赠送金额不正确')
        row = Object.assign({}, card, { balance_cents: Number(card.balance_cents || 0) + add + gift })
        tx = buildRow('transactions', {
          shop_id: card.shop_id,
          member_id: card.member_id,
          card_id: card.id,
          type: 'recharge',
          service_id: 0,
          service_name: '',
          times_delta: 0,
          amount_cents: add + gift,
          paid_cents: paid == null ? add : paid,
          pay_method: String(p.pay_method || 'cash'),
          ref_tx_id: 0,
          refunded: 0,
          operator_account_id: session.accountId || 0,
          remark: String(p.remark || '').trim(),
          created_at: now
        })
      }
      await commit([
        { table: 'cards', row },
        { table: 'transactions', row: tx },
        logOp('recharge', 'card', card.id, `「${card.card_type_name}」充值/续次，实收 ¥${plainMoney(tx.paid_cents)}`)
      ])
      return { card: row, tx }
    })
  },

  consume(cardId, payload) {
    return run(async () => {
      const payModeRaw = payload && payload.pay_mode === 'cash' ? 'cash' : 'card'
      // 现金收款不需要卡：散客、还没开卡的会员都能直接记一笔现金消费
      const card = Number(cardId) > 0 ? findById('cards', Number(cardId)) : null
      if (payModeRaw === 'card') {
        if (!card) fail('卡不存在')
        if (card.status !== 1) fail('这张卡已停用')
        if (card.expire_at && card.expire_at < today()) fail('这张卡已过期')
      }
      let memberId = card ? card.member_id : Number(payload && payload.member_id)
      if (payModeRaw === 'cash' && !memberId) fail('找不到会员')
      if (payModeRaw === 'cash' && !card) {
        const m = findById('members', Number(memberId))
        if (!m) fail('会员不存在')
        if (isDeleted(m)) fail('这个会员已删除')
      }
      const svc = findById('services', Number(payload && payload.service_id))
      if (!svc) fail('服务项目不存在')
      if (svc.status !== 1) fail('该服务项目已停用')
      const payMode = payModeRaw
      const now = nowText()
      let row = card || null
      let timesUsed = 0
      let balanceUsed = 0
      let paid = 0
      let amount = 0

      if (payMode === 'cash') {
        paid = Number(svc.price_cents || 0)
        amount = paid
      } else if (Number(svc.cost_times) > 0) {
        const need = Number(svc.cost_times)
        if (card.kind === 'year') {
          // 年卡不限次数，只记流水不动次数
          timesUsed = need
          amount = 0
        } else if (card.kind === 'count') {
          if (Number(card.remain_times || 0) < need) fail(`剩余次数不足（需要 ${need} 次，剩 ${card.remain_times || 0} 次）`)
          timesUsed = need
          amount = need * unitPrice(card)
          row = Object.assign({}, card, { remain_times: Number(card.remain_times || 0) - need })
        } else {
          fail('这个项目要划计次卡或年卡')
        }
      } else {
        if (card.kind !== 'balance') fail('这个项目要划储值卡')
        const need = Number(svc.price_cents || 0)
        if (Number(card.balance_cents || 0) < need) fail(`卡内余额不足（需要 ¥${plainMoney(need)}，剩 ¥${plainMoney(card.balance_cents)}）`)
        balanceUsed = need
        amount = need
        row = Object.assign({}, card, { balance_cents: Number(card.balance_cents || 0) - need })
      }

      const tx = buildRow('transactions', {
        shop_id: SHOP_ID,
        member_id: memberId,
        card_id: card ? card.id : 0,
        type: 'consume',
        service_id: svc.id,
        service_name: svc.name,
        times_delta: timesUsed > 0 ? -timesUsed : 0,
        amount_cents: amount,
        paid_cents: paid,
        pay_method: payMode === 'cash' ? 'cash' : 'card',
        ref_tx_id: 0,
        refunded: 0,
        operator_account_id: session.accountId || 0,
        remark: String((payload && payload.remark) || '').trim(),
        created_at: now
      })

      if (payMode === 'card') {
        await commit([
          { table: 'cards', row },
          { table: 'transactions', row: tx },
          logOp('consume', 'card', card.id, `${svc.name}${timesUsed ? ' 扣 ' + timesUsed + ' 次' : ' 扣 ¥' + plainMoney(balanceUsed)}`)
        ])
      } else {
        await commit([
          { table: 'transactions', row: tx },
          logOp('consume', 'card', card ? card.id : 0, `${svc.name} 现金 ¥${plainMoney(paid)}`)
        ])
      }
      return { card: row, tx, times_used: timesUsed, balance_used_cents: balanceUsed, paid_cents: paid }
    })
  },

  // 退卡：只退剩余价值，卡置为停用
  close(cardId, reason) {
    return run(async () => {
      const card = findById('cards', Number(cardId))
      if (!card) fail('卡不存在')
      if (card.status !== 1) fail('这张卡已经是停用状态')
      const why = String(reason || '').trim()
      if (!why) fail('请填写退卡原因')
      const remainTimes = Number(card.remain_times || 0)
      const balance = Number(card.balance_cents || 0)
      const refund = card.kind === 'count' ? remainTimes * unitPrice(card) : card.kind === 'balance' ? balance : 0
      const row = Object.assign({}, card, { status: 0, remain_times: 0, balance_cents: 0 })
      const tx = buildRow('transactions', {
        shop_id: card.shop_id,
        member_id: card.member_id,
        card_id: card.id,
        type: 'refund',
        service_id: 0,
        service_name: '',
        times_delta: card.kind === 'count' ? -remainTimes : 0,
        amount_cents: refund,
        paid_cents: refund,
        pay_method: 'cash',
        ref_tx_id: 0,
        refunded: 0,
        operator_account_id: session.accountId || 0,
        remark: why,
        created_at: nowText()
      })
      await commit([
        { table: 'cards', row },
        { table: 'transactions', row: tx },
        logOp('card_close', 'card', card.id, `退卡「${card.card_type_name}」，退 ¥${plainMoney(refund)}：${why}`)
      ])
      return { card: row, refund_cents: refund }
    })
  },

  // 删除卡：只打停用标记（流水一条不动、不退款），用于录错卡/作废卡
  restore(cardId) {
    return run(async () => {
      const card = findById('cards', Number(cardId))
      if (!card) fail('卡不存在')
      if (card.status === 1) fail('这张卡还在使用中')
      if (card.expire_at && card.expire_at < today()) fail('这张卡已经过期，不能恢复，请重新开卡')
      const row = Object.assign({}, card, { status: 1 })
      await commit([
        { table: 'cards', row },
        logOp('card_restore', 'card', card.id, `恢复卡「${card.card_type_name}」`)
      ])
      return { card: row }
    })
  },
  remove(cardId, reason) {
    return run(async () => {
      const card = findById('cards', Number(cardId))
      if (!card) fail('卡不存在')
      if (card.status !== 1) fail('这张卡已经是停用状态')
      const why = String(reason || '').trim()
      const remainTimes = Number(card.remain_times || 0)
      const balance = Number(card.balance_cents || 0)
      const row = Object.assign({}, card, { status: 0 })
      await commit([
        { table: 'cards', row },
        logOp('card_delete', 'card', card.id,
          `删除卡「${card.card_type_name}」${card.kind === 'count' ? `（剩 ${remainTimes} 次）` : card.kind === 'balance' ? `（余额 ¥${plainMoney(balance)}）` : ''}${why ? '：' + why : ''}，未退款`)
      ])
      return { card: row }
    })
  }
}

/* -------------------------------------------------- 流水 / 冲正 */

export const transactions = {
  byDate(date, type, page = 1, size = 50) {
    return run(async () => {
      const d = String(date || today())
      let rows = model.transactions.filter((t) => String(t.created_at || '').slice(0, 10) === d)
      if (type) rows = rows.filter((t) => t.type === type)
      rows.sort((a, b) => (a.id < b.id ? 1 : -1))
      const summary = txSummary(rows)
      const start = (Number(page) - 1) * Number(size)
      return {
        list: markRefunded(withMemberName(rows.slice(start, start + Number(size)))),
        total: rows.length,
        summary
      }
    })
  },

  refund(txId, reason) {
    return run(async () => {
      const tx = findById('transactions', Number(txId))
      if (!tx) fail('流水不存在')
      if (tx.type === 'refund') fail('冲正流水不能再冲正')
      const why = String(reason || '').trim()
      if (!why) fail('请填写冲正原因')
      const done = model.transactions.some((t) => t.type === 'refund' && t.ref_tx_id === tx.id)
      if (done) fail('这笔已经冲正过了')

      const card = tx.card_id ? findById('cards', tx.card_id) : null
      let cardRow = null
      let timesBack = 0
      let moneyBack = 0
      let paidBack = 0
      let summary = ''

      if (tx.type === 'open_card') {
        if (!card) fail('找不到对应的卡')
        if (card.status !== 1) fail('这张卡已停用，无法按退卡处理')
        const remain = Number(card.remain_times || 0)
        const balance = Number(card.balance_cents || 0)
        timesBack = remain
        moneyBack = card.kind === 'count' ? remain * unitPrice(card) : balance
        paidBack = moneyBack
        cardRow = Object.assign({}, card, { status: 0, remain_times: 0, balance_cents: 0 })
        summary = `退卡「${card.card_type_name}」，退 ¥${plainMoney(moneyBack)}`
      } else if (tx.type === 'recharge') {
        if (!card) fail('找不到对应的卡')
        const times = Number(tx.times_delta || 0)
        const amount = Number(tx.amount_cents || 0)
        const nextRemain = Number(card.remain_times || 0) - times
        const nextBalance = Number(card.balance_cents || 0) - amount
        // 按卡的种类分别校验，别拿次数卡去对余额（年卡续期两边都不适用）
        if (card.kind === 'count' && nextRemain < 0) fail('这部分次数已被消费，不能整笔冲正')
        if (card.kind === 'balance' && nextBalance < 0) fail('这部分余额已被消费，不能整笔冲正')
        timesBack = -times
        moneyBack = amount
        paidBack = Number(tx.paid_cents || 0)
        cardRow = Object.assign({}, card, {
          remain_times: nextRemain,
          balance_cents: nextBalance,
          total_times: card.kind === 'count' ? Math.max(0, Number(card.total_times || 0) - times) : Number(card.total_times || 0),
          price_cents: card.kind === 'count' ? Math.max(0, Number(card.price_cents || 0) - amount) : Number(card.price_cents || 0)
        })
        summary = `冲正充值 ¥${plainMoney(paidBack)}`
      } else if (tx.type === 'consume') {
        const times = Number(tx.times_delta || 0)
        const amount = Number(tx.amount_cents || 0)
        const paid = Number(tx.paid_cents || 0)
        if (card) {
          if (tx.pay_method === 'card' && card.kind !== 'year') {
            cardRow = Object.assign({}, card, {
              remain_times: Number(card.remain_times || 0) + (times < 0 ? -times : 0),
              balance_cents: Number(card.balance_cents || 0) + (tx.pay_method === 'card' && times === 0 ? amount : 0)
            })
          }
          timesBack = times < 0 ? -times : 0
          moneyBack = amount
          paidBack = paid
        } else {
          timesBack = 0
          moneyBack = amount
          paidBack = paid
        }
        summary = `冲正消费「${tx.service_name || ''}」`
      } else {
        fail('这笔流水不支持冲正')
      }

      const refundTx = buildRow('transactions', {
        shop_id: tx.shop_id,
        member_id: tx.member_id,
        card_id: tx.card_id || 0,
        type: 'refund',
        service_id: tx.service_id || 0,
        service_name: tx.service_name || '',
        times_delta: timesBack,
        amount_cents: moneyBack,
        paid_cents: paidBack,
        pay_method: 'cash',
        ref_tx_id: tx.id,
        refunded: 0,
        operator_account_id: session.accountId || 0,
        remark: why,
        created_at: nowText()
      })

      const ops = []
      if (cardRow) ops.push({ table: 'cards', row: cardRow })
      ops.push({ table: 'transactions', row: refundTx })
      ops.push(logOp('refund', 'transaction', tx.id, `${summary}：${why}`))
      await commit(ops)
      return { refund_cents: paidBack, tx: refundTx }
    })
  }
}

/* -------------------------------------------------- 统计 */

function statsBetween(fromText, toText) {
  const rows = model.transactions.filter((t) => {
    const d = String(t.created_at || '')
    return d >= fromText && d <= toText
  })
  return txSummary(rows)
}

export const stats = {
  today() {
    return run(async () => statsBetween(today(), today() + ' 99:99:99'))
  },
  month() {
    return run(async () => statsBetween(monthStart(), today() + ' 99:99:99'))
  },
  // 单店版没有“全店汇总”，保留接口给页面兼容，返回同一份数据
  all(period) {
    return run(async () => {
      const s = period === 'month' ? statsBetween(monthStart(), today() + ' 99:99:99') : statsBetween(today(), today() + ' 99:99:99')
      return {
        shops: [{ shop_id: SHOP_ID, name: shopName(), stats: s }],
        total: s
      }
    })
  }
}

/* -------------------------------------------------- 操作日志 */

export const logs = {
  list(params = {}, page = 1, size = 50) {
    return run(async () => {
      const p = params || {}
      const date = String(p.date || '')
      const action = String(p.action || '')
      let rows = model.operation_logs.slice()
      if (date) rows = rows.filter((r) => String(r.created_at || '').slice(0, 10) === date)
      if (action) rows = rows.filter((r) => r.action === action)
      rows.sort((a, b) => (a.id < b.id ? 1 : -1))
      const start = (Number(page) - 1) * Number(size)
      return { list: rows.slice(start, start + Number(size)), total: rows.length }
    })
  }
}

/* -------------------------------------------------- 设置 */

export const settings = {
  get(key, def = '') {
    return run(async () => ({ key, value: setting(key, def) }))
  },
  set(key, value) {
    return run(async () => {
      await setSetting(key, value)
      return { key, value: setting(key, '') }
    })
  },
  lockEnabled() {
    return this.lockMode() === 'week'
  },
  // 密码锁模式：'week' 每 7 天输一次，'off' 不锁。老库只有 lock_enabled，按它迁移
  lockMode() {
    if (!isBooted()) return 'week'
    return modeFromLegacy(setting('lock_mode', ''), setting('lock_enabled', '1'))
  },
  // 切到 'week' 时从这一刻重新计时，免得刚打开就被踢去登录页
  async setLockMode(mode) {
    const next = mode === 'off' ? 'off' : 'week'
    await setSetting('lock_mode', next)
    await setSetting('lock_enabled', next === 'week' ? '1' : '0')
    if (next === 'week') await setSetting('unlock_at', nowText())
    return { ok: true, mode: next }
  },
  // 计时锚点：优先 unlock_at；升级首启还没有它时，退回上次登录时间
  lockAnchor() {
    if (!isBooted()) return ''
    const stored = setting('unlock_at', '')
    if (stored) return stored
    const acc = model.accounts[0] || null
    return (acc && acc.last_login_at) || ''
  },
  lockInfo() {
    if (!isBooted()) return { mode: 'week', at: '', expireAt: 0, remainMs: 0, expired: false }
    const mode = this.lockMode()
    const at = this.lockAnchor()
    const atMs = parseStamp(at)
    const now = Date.now()
    return {
      mode,
      at,
      expireAt: atMs ? atMs + WEEK_MS : 0,
      remainMs: atMs ? Math.max(0, atMs + WEEK_MS - now) : 0,
      expired: lockExpired(mode, at, now)
    }
  },
  needsUnlock() {
    if (!isBooted()) return false
    return lockExpired(this.lockMode(), this.lockAnchor(), Date.now())
  }
}

/* -------------------------------------------------- 备份（xlsx 清单） */

// 列跟老系统的表格一致，老板拿去 Excel / 微信里能直接看
export const SHEET_HEAD = [
  '用户名', '手机号', '卡类型', '计次卡剩余次数', '开始时间', '开卡结束时间',
  '储值卡余额', '赠金金额', '折扣', '开卡时间', '备注', '赠送项目', '车牌号', '套餐名称', '商品详情',
  '实收金额', '收款方式'
]

function yuanOf(cents) {
  const v = Number(cents || 0) / 100
  return v ? Math.round(v * 100) / 100 : 0
}

function kindLabel(kind) {
  if (kind === 'year') return '年卡'
  if (kind === 'balance') return '储值卡'
  return '计次卡'
}

function lastPaid(txs) {
  const t = (txs || [])[0]
  return t ? Number(t.paid_cents || 0) : 0
}

function payLabelOf(tx) {
  if (!tx) return ''
  const p = tx.pay_method
  if (p === 'wechat') return '微信'
  if (p === 'alipay') return '支付宝'
  if (p === 'card') return '划卡'
  return '现金'
}

function platesText(m) {
  return plateList(m).join(' ')
}

// 一行一张卡；没有卡的会员也占一行，恢复时会员资料不会丢
export function buildMemberRows() {
  const rows = [SHEET_HEAD.slice()]
  const members = model.members.filter((m) => !isDeleted(m))
  for (const m of members) {
    const cards = model.cards.filter((c) => c.member_id === m.id && Number(c.status) === 1)
    const base = [m.name || '', m.phone || '']
    if (!cards.length) {
      rows.push(base.concat(['', '', '', '', '', '', '', '', '', platesText(m), '', '', '', '']))
      continue
    }
    for (const c of cards) {
      rows.push([
        base[0],
        base[1],
        kindLabel(c.kind),
        c.kind === 'count' ? Number(c.remain_times || 0) : c.kind === 'year' ? '不限次' : '',
        c.opened_at || '',
        c.expire_at || '',
        c.kind === 'balance' ? yuanOf(c.balance_cents) : '',
        yuanOf(c.gift_cents),
        '',
        c.opened_at || '',
        c.remark || '',
        '',
        platesText(m),
        c.card_type_name || '',
        '',
        c.kind === 'balance' || c.kind === 'count' ? yuanOf(lastPaid(model.transactions.filter((t) => t.card_id === c.id && t.type === 'open_card'))) : 0,
        payLabelOf(model.transactions.find((t) => t.card_id === c.id && t.type === 'open_card'))
      ])
    }
  }
  return rows
}

/** 解析会员卡清单（备份文件与老系统导出共用一个格式） */
// 从剪贴板/Excel 复制的文本转成二维数组（制表符优先，其次逗号）
export function parseClipboardSheet(text) {
  const raw = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim()
  if (!raw) return []
  const lines = raw.split('\n').filter((l) => l.trim() !== '')
  const sep = lines.some((l) => l.indexOf('\t') >= 0) ? '\t' : ','
  return lines.map((l) =>
    l
      .split(sep)
      .map((c) => String(c).trim().replace(/^"|"$/g, '').replace(/""/g, '"'))
  )
}

export function parseMemberSheet(rows) {
  if (!Array.isArray(rows) || !rows.length) return []
  // 表头不一定在第一行（有的文件上面有空行或标题行），往下找最多 5 行
  let headRow = 0
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const r = rows[i] || []
    if (headerIndex(r, ['用户名', '姓名', '会员姓名']) >= 0 || headerIndex(r, ['手机号', '手机', '电话']) >= 0) {
      headRow = i
      break
    }
  }
  const head = rows[headRow] || []
  const idx = {
    name: headerIndex(head, ['用户名', '姓名', '会员姓名']),
    phone: headerIndex(head, ['手机号', '手机', '电话']),
    kind: headerIndex(head, ['卡类型', '会员类型']),
    times: headerIndex(head, ['计次卡剩余次数', '剩余次数', '洗车次数']),
    balance: headerIndex(head, ['储值卡余额', '余额']),
    gift: headerIndex(head, ['赠金金额', '赠送金额']),
    opened: headerIndex(head, ['开卡时间', '开始时间']),
    expire: headerIndex(head, ['开卡结束时间', '有效期', '到期时间']),
    remark: headerIndex(head, ['备注', '备注信息']),
    plates: headerIndex(head, ['车牌号', '车牌']),
    typeName: headerIndex(head, ['套餐名称', '卡种名称']),
    paid: headerIndex(head, ['实收金额', '开卡金额', '实收']),
    pay: headerIndex(head, ['收款方式', '支付方式'])
  }
  const get = (row, i, isDate) => (i >= 0 ? cellText(row[i], isDate) : '')

  const map = new Map()
  for (let i = headRow + 1; i < rows.length; i++) {
    const row = rows[i] || []
    const name = get(row, idx.name)
    const phone = get(row, idx.phone).replace(/\D/g, '')
    if (!name && !phone) continue
    const key = phone || 'name:' + name
    let entry = map.get(key)
    if (!entry) {
      entry = { name, phone, plates: [], cards: [] }
      map.set(key, entry)
    }
    const plateRaw = get(row, idx.plates)
    const plates = plateRaw.split(/[\s,，、/／;；]+/).map((x) => x.trim().toUpperCase()).filter(Boolean)
    for (const p of plates) if (entry.plates.indexOf(p) < 0) entry.plates.push(p)

    const kindRaw = get(row, idx.kind)
    const timesText = get(row, idx.times)
    const balanceText = get(row, idx.balance)
    const times = timesText && timesText !== '不限次' ? Math.max(0, Math.trunc(Number(timesText) || 0)) : 0
    const balanceCents = balanceText ? toCents(balanceText) : 0
    const giftCents = idx.gift >= 0 ? toCents(get(row, idx.gift) || '0') : 0

    let kind = ''
    if (kindRaw.indexOf('年卡') >= 0) kind = 'year'
    else if (kindRaw.indexOf('储值') >= 0) kind = 'balance'
    else if (kindRaw.indexOf('计次') >= 0) kind = times > 0 ? 'count' : ''
    if (!kind && times > 0) kind = 'count'
    if (!kind && balanceCents > 0) kind = 'balance'
    if (!kind) continue

    entry.cards.push({
      kind,
      times: kind === 'count' ? times : 0,
      unlimited: kind === 'year',
      balance_cents: kind === 'balance' ? balanceCents : 0,
      gift_cents: giftCents,
      opened_at: get(row, idx.opened, true) || nowText(),
      expire_at: get(row, idx.expire, true),
      remark: get(row, idx.remark),
      card_type_name: get(row, idx.typeName),
      paid_cents: idx.paid >= 0 ? Math.max(0, toCents(get(row, idx.paid) || '0') || 0) : 0,
      pay_method: payCodeOf(get(row, idx.pay))
    })
  }
  return Array.from(map.values())
}

function payCodeOf(text) {
  const t = String(text || '')
  if (t.indexOf('微信') >= 0) return 'wechat'
  if (t.indexOf('支付宝') >= 0) return 'alipay'
  if (t.indexOf('划卡') >= 0) return 'card'
  return 'cash'
}

// 按清单重建会员和卡。replace=true 时会清掉现有会员/卡/流水（从备份恢复）。
async function rebuildPeople(entries, opts = {}) {
  const now = nowText()
  const ops = []
  let created = 0
  let skipped = 0
  let cardsMade = 0
  // 恢复是整表重建，id 从 1 开始重新排，避免跟被清掉的行号打架
  let mSeq = 1
  let cSeq = 1
  let tSeq = 1

  for (const e of entries) {
    const phone = String(e.phone || '').trim()
    if (phone && !/^1\d{10}$/.test(phone)) {
      skipped += 1
      continue
    }
    if (!phone && !e.name) {
      skipped += 1
      continue
    }
    // 恢复时整表重建，不跟现有数据比对；导入时同号会员直接跳过
    if (!opts.replace) {
      const exist = phone ? model.members.find((m) => m.phone === phone && !isDeleted(m)) : null
      if (exist) {
        skipped += 1
        continue
      }
    }
    if (phone && opts.replace && (opts.seen || (opts.seen = new Set())).has(phone)) {
      skipped += 1
      continue
    }
    if (phone) (opts.seen || (opts.seen = new Set())).add(phone)
    const plates = Array.from(new Set((e.plates || []).map((p) => String(p).toUpperCase()).filter(Boolean)))
    const member = buildRow('members', {
      id: opts.replace ? mSeq++ : undefined,
      shop_id: SHOP_ID,
      name: String(e.name || '老会员').trim() || '老会员',
      phone,
      plate_no: plates[0] || '',
      plates: JSON.stringify(plates),
      remark: opts.replace ? '从备份恢复' : '旧系统导入',
      status: 1,
      created_at: now,
      updated_at: now
    })
    ops.push({ table: 'members', row: member })
    created += 1

    for (const c of e.cards || []) {
      let row
      if (c.kind === 'count') {
        const times = Math.max(1, Math.trunc(Number(c.times || 0)))
        row = buildRow('cards', {
          id: opts.replace ? cSeq++ : undefined,
          shop_id: SHOP_ID, member_id: member.id, card_type_id: 0,
          card_type_name: c.card_type_name || `计次卡（${times} 次）`,
          kind: 'count', total_times: times, remain_times: times, face_cents: 0, gift_cents: 0,
          balance_cents: 0, price_cents: Math.max(0, Number(c.paid_cents || 0)), opened_at: c.opened_at || now, expire_at: c.expire_at || '',
          status: 1, remark: c.remark || ''
        })
      } else if (c.kind === 'year') {
        row = buildRow('cards', {
          id: opts.replace ? cSeq++ : undefined,
          shop_id: SHOP_ID, member_id: member.id, card_type_id: 0,
          card_type_name: c.card_type_name || '年卡',
          kind: 'year', total_times: 0, remain_times: 0, face_cents: 0, gift_cents: 0,
          balance_cents: 0, price_cents: 0, opened_at: c.opened_at || now, expire_at: c.expire_at || '',
          status: 1, remark: c.remark || ''
        })
      } else {
        const bal = Math.max(0, Number(c.balance_cents || 0))
        if (!bal) continue
        row = buildRow('cards', {
          id: opts.replace ? cSeq++ : undefined,
          shop_id: SHOP_ID, member_id: member.id, card_type_id: 0,
          card_type_name: c.card_type_name || `储值卡（¥${yuanOf(bal)}）`,
          kind: 'balance', total_times: 0, remain_times: 0, face_cents: bal,
          gift_cents: Math.max(0, Number(c.gift_cents || 0)), balance_cents: bal,
          price_cents: 0, opened_at: c.opened_at || now, expire_at: c.expire_at || '',
          status: 1, remark: c.remark || ''
        })
      }
      ops.push({ table: 'cards', row })
      // 恢复时把「开卡」流水也补一条，统计里能看到这批卡的价值
      if (opts.replace) {
        ops.push({
          table: 'transactions',
          row: buildRow('transactions', {
            id: opts.replace ? tSeq++ : undefined,
            shop_id: SHOP_ID, member_id: member.id, card_id: row.id, type: 'open_card',
            service_id: 0, service_name: '', times_delta: row.kind === 'count' ? row.total_times : 0,
            amount_cents: row.kind === 'balance' ? row.balance_cents : Math.max(0, Number(c.paid_cents || 0)),
            paid_cents: Math.max(0, Number(c.paid_cents || 0)),
            pay_method: c.pay_method || 'cash', ref_tx_id: 0, refunded: 0, operator_account_id: session.accountId || 0,
            remark: '从备份恢复', created_at: now
          })
        })
      }
      cardsMade += 1
    }
  }

  if (opts.replace) {
    const tables = {}
    for (const t of Object.keys(TABLES)) tables[t] = JSON.parse(JSON.stringify(model[t]))
    tables.members = []
    tables.cards = []
    tables.transactions = []
    ops.forEach((op) => {
      if (op.table === 'members' || op.table === 'cards' || op.table === 'transactions') tables[op.table].push(op.row)
    })
    tables.operation_logs = tables.operation_logs.concat([
      buildRow('operation_logs', {
        shop_id: SHOP_ID, account_id: session.accountId || 0, action: 'backup_import',
        target_type: 'backup', target_id: 0,
        summary: `从备份恢复：会员 ${created} 人，卡 ${cardsMade} 张`, created_at: now
      })
    ])
    await replaceAll(tables)
    return { created, skipped, cards: cardsMade }
  }

  ops.push(logOp('data_import', 'member', 0, `旧数据导入：新增 ${created} 人，跳过 ${skipped} 人，开卡 ${cardsMade} 张`))
  await commit(ops)
  return { created, skipped, cards: cardsMade }
}

export const backup = {
  summary() {
    return run(async () => {
      const last = setting('last_export_at', '')
      const files = await listBackups()
      files.sort((a, b) => (a.name < b.name ? 1 : -1))
      return {
        last_export_at: last,
        days_since: last ? daysSince(last) : 0,
        need_remind: last ? daysSince(last) >= 7 : true,
        files,
        count: files.length,
        table_rows: Object.keys(TABLES).reduce((acc, t) => {
          acc[t] = model[t].length
          return acc
        }, {})
      }
    })
  },

  // 导出：生成一份 xlsx 清单，写本机备份目录，再复制一份到手机「下载」目录
  export() {
    return run(async () => {
      const bytes = buildXlsx(buildMemberRows(), '会员卡')
      const name = stampName()
      const written = await writeBackup(bytes, name)
      const copied = await copyToDownloads(bytes, name)
      await setSetting('last_export_at', nowText())
      await commit([logOp('backup_export', 'backup', 0, `导出备份 ${name}`)])
      await pruneAutoFiles()
      return { name, path: written.path, copied_path: copied, size: bytes.length }
    })
  },

  // 每天第一次打开时自动存一份，保留最近 7 份
  dailySnapshot() {
    return run(async () => {
      // 还没初始化（没有账号）或还没录会员时不做快照，避免存出只有表头的空备份
      if (!model.accounts.length) return { created: false }
      if (!model.members.filter((m) => !isDeleted(m)).length) return { created: false }
      const todayText = today()
      if (setting('last_snapshot_date', '') === todayText) return { created: false }
      const bytes = buildXlsx(buildMemberRows(), '会员卡')
      const name = `会员通备份-${todayText.replace(/-/g, '')}-自动.xlsx`
      await writeBackup(bytes, name)
      await setSetting('last_snapshot_date', todayText)
      await pruneAutoFiles()
      return { created: true, name }
    })
  },

  list() {
    return run(async () => {
      const files = await listBackups()
      files.sort((a, b) => (a.name < b.name ? 1 : -1))
      return { files }
    })
  },

  // 恢复：把 xlsx 清单里的会员和卡逐行重建（账号/密码保留，历史流水会重建为开卡记录）
  restore(name) {
    return run(async () => {
      const bytes = await readBackup(name)
      return await restoreFromXlsxBytes(bytes, name)
    })
  },

  // 让页面把选中的文件直接丢进来（旧数据导入 / 从手机文件恢复）
  restoreFromBytes(bytes, label) {
    return run(async () => restoreFromXlsxBytes(bytes, label || '所选文件'))
  },

  open(name) {
    return run(async () => await openBackup(name))
  },

  remove(name) {
    return run(async () => {
      const ok = await removeBackup(name)
      if (!ok) fail('删除失败')
      return { name }
    })
  }
}

async function restoreFromXlsxBytes(bytes, label) {
  const rows = parseXlsx(bytes)
  const entries = parseMemberSheet(rows)
  if (!entries.length && rows.length <= 1) {
    fail('这份备份里还没有会员数据（是当天还没录会员时自动存的空备份），换一份再试')
  }
  if (!entries.length) {
    const sample = (rows.slice(0, 3) || []).map((r) => (r || []).slice(0, 6).join('|')).join(' ／ ')
    fail(`这个文件里没有会员数据（读到 ${rows.length} 行，前几行：${sample}）`)
  }
  // 只有店长主动导出才会生成备份文件，恢复过程本身不写文件
  const res = await rebuildPeople(entries, { replace: true })
  return Object.assign({ name: label, restored_at: nowText() }, res)
}

async function pruneAutoFiles() {
  const files = await listBackups()
  const auto = files.filter((f) => /自动\.xlsx$/.test(f.name)).sort((a, b) => (a.name < b.name ? 1 : -1))
  for (const f of auto.slice(7)) {
    await removeBackup(f.name)
  }
}

export { pickXlsx, listPhoneXlsx, readPhoneXlsx }

/* -------------------------------------------------- 旧系统导入 */

export const dataImport = {
  importRows(rows, opts = {}) {
    return run(async () => {
      const list = Array.isArray(rows) ? rows : []
      if (!list.length) fail('没有可导入的数据')
      const now = nowText()
      const ops = []
      let created = 0
      let skipped = 0
      let cardsOpened = 0

      let countType = model.card_types.find((c) => c.name === (opts.countTypeName || '旧系统计次卡'))
      let balanceType = model.card_types.find((c) => c.name === (opts.balanceTypeName || '旧系统储值卡'))
      // 卡种上显示的「规格」取这批导入里的最大值，避免卡种列表出现「1 次」这种怪数字
      const maxTimes = list.reduce((m, r) => Math.max(m, Number(r.times || 0)), 1)
      const maxBalance = list.reduce((m, r) => Math.max(m, Number(r.balance || 0)), 0)

      for (const r of list) {
        const phone = String(r.phone || '').trim()
        if (!/^1\d{10}$/.test(phone)) {
          skipped += 1
          continue
        }
        const exist = model.members.find((m) => m.phone === phone && !isDeleted(m))
        if (exist) {
          skipped += 1
          continue
        }
        // 之前删过的同号会员：直接复活同一条记录再给他开卡，否则会冒出两个同手机号的会员
        const revived = model.members.find((m) => m.phone === phone && isDeleted(m))
        let member
        if (revived) {
          member = Object.assign({}, revived, {
            name: String(r.name || revived.name || '老会员').trim() || revived.name,
            plate_no: String(r.plate_no || revived.plate_no || '').trim().toUpperCase(),
            status: 1,
            updated_at: now
          })
          ops.push({ table: 'members', row: member })
          created += 1
        } else {
          member = buildRow('members', {
            shop_id: SHOP_ID,
            name: String(r.name || '老会员').trim(),
            phone,
            plate_no: String(r.plate_no || '').trim().toUpperCase(),
            plates: '[]',
            remark: '旧系统导入',
            status: 1,
            created_at: now,
            updated_at: now
          })
          ops.push({ table: 'members', row: member })
          created += 1
        }

        const times = Number(r.times || 0)
        if (times > 0) {
          if (!countType) {
            countType = buildRow('card_types', {
              shop_id: SHOP_ID, name: opts.countTypeName || '旧系统计次卡', kind: 'count',
              price_cents: 0, total_times: maxTimes, face_cents: 0, gift_cents: 0, valid_days: 0,
              status: 1, created_at: now
            })
            ops.push({ table: 'card_types', row: countType })
          }
          const card = buildRow('cards', {
            shop_id: SHOP_ID, member_id: member.id, card_type_id: countType.id, card_type_name: countType.name,
            kind: 'count', total_times: times, remain_times: times, face_cents: 0, gift_cents: 0,
            balance_cents: 0, price_cents: 0, opened_at: now, expire_at: '', status: 1, remark: '旧系统导入'
          })
          ops.push({ table: 'cards', row: card })
          ops.push({
            table: 'transactions',
            row: buildRow('transactions', {
              shop_id: SHOP_ID, member_id: member.id, card_id: card.id, type: 'open_card',
              service_id: 0, service_name: '', times_delta: times, amount_cents: 0, paid_cents: 0,
              pay_method: 'cash', ref_tx_id: 0, refunded: 0, operator_account_id: session.accountId || 0,
              remark: '旧系统导入', created_at: now
            })
          })
          cardsOpened += 1
        }

        const balance = Number(r.balance || 0)
        if (balance > 0) {
          if (!balanceType) {
            balanceType = buildRow('card_types', {
              shop_id: SHOP_ID, name: opts.balanceTypeName || '旧系统储值卡', kind: 'balance',
              price_cents: 0, total_times: 0, face_cents: balance, gift_cents: 0, valid_days: 0,
              status: 1, created_at: now
            })
            ops.push({ table: 'card_types', row: balanceType })
          }
          const card = buildRow('cards', {
            shop_id: SHOP_ID, member_id: member.id, card_type_id: balanceType.id, card_type_name: balanceType.name,
            kind: 'balance', total_times: 0, remain_times: 0, face_cents: balance, gift_cents: 0,
            balance_cents: balance, price_cents: 0, opened_at: now, expire_at: '', status: 1, remark: '旧系统导入'
          })
          ops.push({ table: 'cards', row: card })
          ops.push({
            table: 'transactions',
            row: buildRow('transactions', {
              shop_id: SHOP_ID, member_id: member.id, card_id: card.id, type: 'open_card',
              service_id: 0, service_name: '', times_delta: 0, amount_cents: balance, paid_cents: 0,
              pay_method: 'cash', ref_tx_id: 0, refunded: 0, operator_account_id: session.accountId || 0,
              remark: '旧系统导入', created_at: now
            })
          })
          cardsOpened += 1
        }
      }

      ops.push(logOp('data_import', 'member', 0, `旧系统导入：新增 ${created} 人，跳过 ${skipped} 人，开卡 ${cardsOpened} 张`))
      await commit(ops)
      return { created, skipped, cards: cardsOpened }
    })
  },

  // 已经解析成 entries 的（粘贴导入）
  importEntries(entries) {
    return run(async () => {
      const list = Array.isArray(entries) ? entries : []
      if (!list.length) fail('没有可导入的数据')
      return await rebuildPeople(list, { replace: false })
    })
  },

  // 直接读 xlsx（老系统导出的表格或本机备份文件都能用）
  importXlsx(bytes) {
    return run(async () => {
      const rows = parseXlsx(bytes)
      const entries = parseMemberSheet(rows)
      if (!entries.length) fail('这个文件里没有会员数据，确认第一行是表头')
      return await rebuildPeople(entries, { replace: false })
    })
  }
}

/* -------------------------------------------------- 数据快照（内部兜底用） */

export function snapshot() {
  const out = { exported_at: nowText(), shop_id: SHOP_ID, shop_name: shopName(), tables: {} }
  for (const t of Object.keys(TABLES)) out.tables[t] = JSON.parse(JSON.stringify(model[t]))
  return out
}

export async function restoreSnapshot(data) {
  await replaceAll(data.tables || {})
  return { ok: true }
}

export const sms = {
  send() {
    return { ok: false, msg: '离线版不接入短信通道' }
  }
}

export { SHOP_ID, SHOP_NAME, ADJUST_ACTIONS }

// 登录态相关：页面历来从 common/store 引入，这里原样转出，避免逐页改 import。
export { session }
export {
  store, loadSession, setSession, setShops, setCurrentShop, currentShop,
  isLogin, clearSession, signIn, forgetLogin, rememberNextLogin, hadRemembered
} from './session'
