// 旧数据导入「计划」：读表 → 猜表头 → 猜列 → 逐行校验 → 同人合并。
// 只算不写库；确认后由 store 的 importXlsx / importEntries 入库。
import { cellText, excelDateText } from './xlsx.js'
import { toCents, nowText } from './format.js'

const NAME = ['姓名', '用户名', '会员姓名', '客户姓名', '名字', '车主姓名', '会员名称', '客户名称', '名称']
const PHONE = ['手机', '手机号', '手机号码', '电话号码', '联系电话', '电话', '联系方式', '车主电话', '客户电话']
const KIND = ['卡类型', '会员类型', '类型', '卡种', '卡片类型', '卡名称']
const TYPE_NAME = ['套餐名称', '卡种名称', '套餐', '卡名', '服务名称']
const TIMES = ['计次卡剩余次数', '剩余次数', '洗车次数', '次数', '剩余洗车次数', '可用次数', '余次']
const BALANCE = ['储值卡余额', '余额', '卡余额', '储值余额', '账户余额', '预存余额', '可用余额']
const GIFT = ['赠金金额', '赠送金额', '赠金', '赠送余额', '赠款']
const OPENED = ['开卡时间', '开始时间', '办理时间', '开卡日期', '启用时间', '生效日期', '购买日期']
const EXPIRE = ['开卡结束时间', '有效期', '到期时间', '结束时间', '过期时间', '失效时间', '截止日期']
const REMARK = ['备注', '备注信息', '说明', '其它说明']
const PLATES = ['车牌号', '车牌', '车牌号码', '车牌信息']
const PAID = ['实收金额', '开卡金额', '实收', '收款金额', '实收合计']
const PAY = ['收款方式', '支付方式', '收款', '支付']

export const FIELDS = [
  { key: 'name', label: '姓名', aliases: NAME },
  { key: 'phone', label: '手机号', aliases: PHONE },
  { key: 'kind', label: '卡类型', aliases: KIND },
  { key: 'typeName', label: '套餐 / 卡名', aliases: TYPE_NAME },
  { key: 'times', label: '剩余次数', aliases: TIMES },
  { key: 'balance', label: '余额', aliases: BALANCE },
  { key: 'gift', label: '赠金', aliases: GIFT },
  { key: 'opened', label: '开卡时间', aliases: OPENED },
  { key: 'expire', label: '到期时间', aliases: EXPIRE },
  { key: 'remark', label: '备注', aliases: REMARK },
  { key: 'plates', label: '车牌号', aliases: PLATES },
  { key: 'paid', label: '实收金额', aliases: PAID },
  { key: 'pay', label: '收款方式', aliases: PAY }
]

const FIELD_KEYS = FIELDS.map((f) => f.key)

// 统一写法：去首尾空格、去所有空白/全角空格、全角转半角、小写
function norm(v) {
  let s = String(v == null ? '' : v).replace(/\s+/g, '')
  s = s.replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
  return s.toLowerCase()
}

function overlap(a, b) {
  const sa = new Set(a.split(''))
  const sb = new Set(b.split(''))
  let inter = 0
  for (const ch of sa) if (sb.has(ch)) inter++
  const union = sa.size + sb.size - inter
  return union ? inter / union : 0
}

function scoreCell(cell, field) {
  const c = norm(cell)
  if (!c) return 0
  let best = 0
  for (const alias of field.aliases) {
    const a = norm(alias)
    if (!a) continue
    let s = 0
    if (c === a) s = 100
    else if (c.indexOf(a) >= 0) s = 70 + Math.round((20 * a.length) / c.length)
    else if (a.indexOf(c) >= 0) s = 60 + Math.round((20 * c.length) / a.length)
    else {
      const j = overlap(c, a)
      if (j >= 0.5) s = 40 + Math.round(20 * j)
    }
    if (s > best) best = s
  }
  return best
}

function emptyMapping() {
  const m = {}
  for (const k of FIELD_KEYS) m[k] = -1
  return m
}

/** 自动把表头单元格认成字段：完全相等 > 包含 > 字符重叠 ≥ 0.5；一列只给一个字段 */
function autoMapping(header, colCount) {
  const n = Math.max(colCount || 0, (header || []).length)
  const pairs = []
  for (let fi = 0; fi < FIELDS.length; fi++) {
    for (let c = 0; c < n; c++) {
      const s = scoreCell(header && header[c], FIELDS[fi])
      if (s > 0) pairs.push({ fi, c, s })
    }
  }
  pairs.sort((a, b) => b.s - a.s || a.fi - b.fi || a.c - b.c)
  const mapping = emptyMapping()
  const usedFields = new Set()
  const usedCols = new Set()
  for (const p of pairs) {
    if (p.s < 40) continue
    if (usedFields.has(p.fi) || usedCols.has(p.c)) continue
    usedFields.add(p.fi)
    usedCols.add(p.c)
    mapping[FIELD_KEYS[p.fi]] = p.c
  }
  return mapping
}

function detectHeaderRow(rows) {
  const limit = Math.min(15, rows.length)
  let best = -1
  let bestHits = 0
  for (let i = 0; i < limit; i++) {
    const m = autoMapping(rows[i] || [], Math.max((rows[i] || []).length, 0))
    let hits = 0
    for (const k of FIELD_KEYS) if (m[k] >= 0) hits++
    if (hits > bestHits && (m.name >= 0 || m.phone >= 0)) {
      bestHits = hits
      best = i
    }
  }
  return best
}

/** 给 UI：前 10 行作为表头候选时各命中多少列 */
export function headerCandidates(rows) {
  const list = Array.isArray(rows) ? rows : []
  const out = []
  for (let i = 0; i < Math.min(10, list.length); i++) {
    const m = autoMapping(list[i] || [], (list[i] || []).length)
    let hits = 0
    for (const k of FIELD_KEYS) if (m[k] >= 0) hits++
    out.push({ row: i, hits, hasKey: m.name >= 0 || m.phone >= 0 })
  }
  return out
}

/** 每列「看起来是什么」的提示：Array<字段key|''> */
function mappingHints(header) {
  const row = header || []
  const out = []
  for (let c = 0; c < row.length; c++) {
    let best = ''
    let bs = 0
    for (const f of FIELDS) {
      const s = scoreCell(row[c], f)
      if (s > bs) {
        bs = s
        best = f.key
      }
    }
    out.push(best)
  }
  return out
}

function cleanMoney(v) {
  const s = String(v == null ? '' : v)
    .replace(/[¥￥元圆，,\s]/g, '')
    .trim()
  if (!s) return 0
  const n = toCents(s)
  return isFinite(n) ? Math.max(0, Math.round(n)) : 0
}

function parseTimes(text) {
  const s = String(text == null ? '' : text).replace(/\s/g, '')
  if (!s) return { times: 0, unlimited: false }
  if (s.indexOf('不限') >= 0 || s.indexOf('无限') >= 0) return { times: 0, unlimited: true }
  const n = parseInt(s.replace(/[^\d]/g, ''), 10)
  return { times: isFinite(n) && n > 0 ? n : 0, unlimited: false }
}

function payCodeOf(text) {
  const t = String(text || '')
  if (t.indexOf('微信') >= 0) return 'wechat'
  if (t.indexOf('支付宝') >= 0) return 'alipay'
  if (t.indexOf('划卡') >= 0) return 'card'
  return 'cash'
}

function dateCell(v) {
  return cellText(v, true)
}

// 有效期里常见的「长期 / 永久 / -」都算没有到期日；认不出的文字不能原样写进 expire_at
function normalizeExpire(text) {
  const t = String(text == null ? '' : text).trim()
  if (!t) return { text: '', bad: false }
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return { text: t, bad: false }
  const c = t.replace(/[\s\u3000]/g, '')
  if (/^(长期|长期有效|长期卡|永久|永久有效|永久卡|不限期|无限期|无期限|无|无有效期|不限|不限时|不限时间|无限|常年)$/.test(c)) return { text: '', bad: false }
  if (/^[—–\-\/\\]+$/.test(c)) return { text: '', bad: false }
  return { text: '', bad: true }
}

/** 工作表内容 → 导入计划（纯计算，不碰数据库） */
export function buildImportPlan(rows, opts = {}) {
  const list = Array.isArray(rows) ? rows : []
  const o = opts && typeof opts === 'object' ? opts : {}
  const allowMemberOnly = !!o.allowMemberOnly

  let colCount = 0
  for (const r of list) if (r && r.length > colCount) colCount = r.length

  let headerRow
  if (o.headerRow !== undefined && o.headerRow !== null && o.headerRow !== '') {
    const n = Number(o.headerRow)
    headerRow = isFinite(n) && n >= 0 ? Math.min(Math.trunc(n), Math.max(0, list.length - 1)) : 0
  } else {
    headerRow = detectHeaderRow(list)
    if (headerRow < 0) headerRow = 0
  }
  const header = list[headerRow] || []

  let mapping
  if (o.mapping && typeof o.mapping === 'object') {
    mapping = emptyMapping()
    for (const k of FIELD_KEYS) {
      const v = o.mapping[k]
      if (v === undefined || v === null || v === '') continue
      const n = Number(v)
      if (Number.isInteger(n) && n >= 0) mapping[k] = n
    }
    // 一列只能给一个字段用：按 FIELDS 顺序先到先得
    const used = new Set()
    for (const k of FIELD_KEYS) {
      const c = mapping[k]
      if (c < 0) continue
      if (used.has(c)) mapping[k] = -1
      else used.add(c)
    }
  } else {
    mapping = autoMapping(header, colCount)
  }

  const col = (k) => (mapping[k] >= 0 ? mapping[k] : -1)
  const at = (row, k, isDate) => {
    const c = col(k)
    if (c < 0) return ''
    const v = (row || [])[c]
    return isDate ? dateCell(v) : cellText(v)
  }

  const only = Array.isArray(o.onlyRows) ? new Set(o.onlyRows.map(Number)) : null
  const records = []
  let blank = 0

  for (let i = headerRow + 1; i < list.length; i++) {
    const row = list[i] || []
    const isBlank = !row.some((c) => String(c == null ? '' : c).trim() !== '')
    if (isBlank) {
      blank += 1
      continue
    }
    const name = at(row, 'name').trim()
    const phone = String(at(row, 'phone')).replace(/\D/g, '')
    const kindRaw = at(row, 'kind').trim()
    const typeName = at(row, 'typeName').trim()
    const timesParsed = parseTimes(at(row, 'times'))
    const times = timesParsed.times
    const unlimited = timesParsed.unlimited
    const balanceCents = cleanMoney(at(row, 'balance'))
    const giftCents = cleanMoney(at(row, 'gift'))
    const paidCents = cleanMoney(at(row, 'paid'))
    const openedText = dateCell((row || [])[col('opened')] ?? '')
    const expireText = dateCell((row || [])[col('expire')] ?? '')
    const expireInfo = normalizeExpire(expireText)
    const remark = at(row, 'remark').trim()
    const platesRaw = at(row, 'plates').trim()
    const plates = []
    for (const p of platesRaw.split(/[\s,，、/／;；]+/)) {
      const up = p.trim().toUpperCase()
      if (up && plates.indexOf(up) < 0) plates.push(up)
    }

    const rec = {
      row: i,
      name,
      phone,
      plates,
      cards: [],
      status: 'ok',
      reason: ''
    }

    if (!name && !phone) {
      rec.status = 'bad'
      rec.reason = '缺少姓名和手机号'
      records.push(rec)
      continue
    }
    if (phone && !/^1\d{10}$/.test(phone)) {
      rec.status = 'bad'
      rec.reason = '手机号不是 11 位数字'
      records.push(rec)
      continue
    }

    let kind = ''
    if (kindRaw.indexOf('年卡') >= 0) kind = 'year'
    else if (kindRaw.indexOf('储值') >= 0) kind = 'balance'
    else if (kindRaw.indexOf('计次') >= 0) kind = unlimited ? 'year' : 'count'
    if (!kind && unlimited) kind = 'year'
    if (!kind && times > 0) kind = 'count'
    if (!kind && balanceCents > 0) kind = 'balance'

    let trouble = ''
    if (!kind) trouble = '认不出卡类型'
    else if (kind === 'count' && times <= 0) trouble = '计次卡没有剩余次数'
    else if (kind === 'balance' && balanceCents <= 0) trouble = '储值卡没有余额'

    if (trouble) {
      if (allowMemberOnly) {
        rec.status = phone ? 'ok' : 'warn'
        rec.reason = trouble + '，只建会员资料'
      } else {
        rec.status = 'bad'
        rec.reason = trouble
      }
    } else {
      const card = {
        kind,
        times: kind === 'count' ? times : 0,
        unlimited: kind === 'year',
        balance_cents: kind === 'balance' ? balanceCents : 0,
        gift_cents: giftCents,
        opened_at: openedText || nowText(),
        expire_at: expireInfo.text,
        remark,
        card_type_name: typeName || kindRaw || '',
        paid_cents: paidCents,
        pay_method: payCodeOf(at(row, 'pay'))
      }
      rec.cards.push(card)
      if (!phone) {
        rec.status = 'warn'
        rec.reason = '没有手机号，只建会员卡'
      }
      if (expireInfo.bad) {
        rec.status = 'warn'
        rec.reason = (rec.reason ? rec.reason + '；' : '') + `到期时间「${expireText}」认不出，按长期有效处理`
      }
    }
    records.push(rec)
  }

  // 同人合并：手机号优先，没手机号用姓名；一条 entry 多张卡
  const entries = []
  const byKey = new Map()
  for (const rec of records) {
    if (rec.status === 'bad') continue
    if (only && !only.has(rec.row)) continue
    const key = rec.phone ? 'p:' + rec.phone : 'n:' + rec.name
    let entry = byKey.get(key)
    if (!entry) {
      entry = { name: rec.name || '老会员', phone: rec.phone, plates: [], cards: [] }
      byKey.set(key, entry)
      entries.push(entry)
    }
    if (!entry.name && rec.name) entry.name = rec.name
    for (const p of rec.plates) if (entry.plates.indexOf(p) < 0) entry.plates.push(p)
    for (const c of rec.cards) entry.cards.push(c)
  }

  let ok = 0
  let warn = 0
  let bad = 0
  let cards = 0
  for (const r of records) {
    if (r.status === 'ok') ok += 1
    else if (r.status === 'warn') warn += 1
    else bad += 1
    cards += r.cards.length
  }

  return {
    sheet: o.sheet || '',
    sheetNames: Array.isArray(o.sheetNames) ? o.sheetNames : [],
    headerRow,
    mapping,
    mappingCandidates: mappingHints(header),
    records,
    entries,
    summary: {
      rows: records.length,
      people: entries.length,
      cards,
      ok,
      warn,
      bad,
      blank
    }
  }
}
