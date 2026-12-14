// 密码锁的时间判定。纯函数、不依赖 uni 与本地库，方便单独跑用例。
export const WEEK_MS = 7 * 86400000

// 'YYYY-MM-DD[ HH:mm:ss]' 解析成本地时间毫秒；非法返回 0（当作无法判断）
export function parseStamp(text) {
  const m = String(text || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/)
  if (!m) return 0
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]),
    Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0))
  const t = d.getTime()
  // 2026-02-31 这类会被 Date 顺延，按非法处理
  return Number.isFinite(t) && d.getDate() === Number(m[3]) ? t : 0
}

// 兼容老版本：只有 lock_enabled 或只有 lock_mode，都能得出模式
export function modeFromLegacy(lockMode, lockEnabled) {
  const mode = String(lockMode || '')
  if (mode === 'week' || mode === 'off') return mode
  return lockEnabled === '0' ? 'off' : 'week'
}

// 距上次输对密码满 7×24 小时就要重新输；时间戳缺失、非法或来自未来都按过期处理
export function needsUnlock(mode, unlockAtText, nowMs) {
  if (mode !== 'week') return false
  const at = parseStamp(unlockAtText)
  if (!at) return true
  const now = Number(nowMs) || Date.now()
  if (at > now + 5 * 60000) return true
  return now - at >= WEEK_MS
}

// 给「我的」页做剩余时间文案
export function remainText(ms) {
  const left = Number(ms)
  if (!Number.isFinite(left) || left <= 0) return '已过期'
  const hours = Math.floor(left / 3600000)
  if (hours < 1) return '不到 1 小时'
  const days = Math.floor(hours / 24)
  if (days <= 0) return `还有 ${hours} 小时`
  return `还有 ${days} 天 ${hours % 24} 小时`
}
