// 金额、时间、标签的统一格式化。金额一律以「分」为整数在内部流转。
export function yuan(cents) {
  const n = Number(cents || 0)
  return (n / 100).toFixed(2)
}

export function money(cents) {
  return '¥' + yuan(cents)
}

export function plainMoney(cents) {
  const n = Number(cents || 0)
  return Number.isInteger(n / 100) ? String(n / 100) : (n / 100).toFixed(2)
}

// 元（文本）→ 分（整数）。禁止用 parseFloat*100，0.29 这类值会算错。
export function toCents(input) {
  const s = String(input == null ? '' : input).trim().replace(/[¥￥,\s]/g, '')
  if (!s) return 0
  if (!/^-?\d*(\.\d{0,2})?$/.test(s)) return NaN
  const neg = s.charAt(0) === '-'
  const body = neg ? s.slice(1) : s
  const parts = body.split('.')
  const intPart = parts[0] || '0'
  const decPart = ((parts[1] || '') + '00').slice(0, 2)
  const cents = Number(intPart) * 100 + Number(decPart)
  return neg ? -cents : cents
}

const pad = (n) => (n < 10 ? '0' + n : '' + n)

export function nowText(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function today(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function monthStart(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`
}

export function dt(s) {
  if (s === null || s === undefined || s === '') return ''
  if (typeof s === 'number' || /^\d{10,13}$/.test(String(s))) {
    const n = Number(s)
    const d = new Date(n < 1e12 ? n * 1000 : n)
    return nowText(d).slice(0, 16)
  }
  return String(s).replace('T', ' ').slice(0, 16)
}

// 两个日期文本（YYYY-MM-DD 或完整时间）之间差几天，向上取整
export function daysSince(text, now = new Date()) {
  if (!text) return null
  const m = String(text).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const then = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.floor((todayStart - then) / 86400000)
}

export function maskPhone(phone) {
  const s = String(phone || '')
  return s.length >= 11 ? s.slice(0, 3) + '****' + s.slice(-4) : s
}

export function payLabel(m) {
  return ({ cash: '现金', wechat: '微信', alipay: '支付宝', card: '划卡' })[m] || m || '-'
}

export function typeLabel(t) {
  return ({ open_card: '开卡', recharge: '充值/续次', consume: '消费', refund: '冲正' })[t] || t || '-'
}

export function kindLabel(k) {
  return k === 'count' ? '计次卡' : k === 'balance' ? '储值卡' : k || '-'
}


/** 流水金额怎么显示：钱进账为正、退钱为负、划卡只标「卡内」不当作收款 */
export function txFlow(t) {
  const amount = Number(t.amount_cents || 0)
  if (t.type === 'refund') return { text: '-¥' + plainMoney(amount), cls: 'danger' }
  if (t.type === 'consume' && t.pay_method !== 'cash') return { text: '卡内 ¥' + plainMoney(amount), cls: 'muted' }
  if (!amount) return { text: '', cls: '' }
  return { text: '+¥' + plainMoney(amount), cls: 'success' }
}
