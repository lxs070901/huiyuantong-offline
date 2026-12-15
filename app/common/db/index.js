// 统一数据层：启动时把整库读进内存（洗车店的数据量几千行，完全够），
// 每次写操作先在 SQLite 事务里落盘，成功后再改内存，保证两边一致。
import { TABLES, DDL, INDEXES, TRIGGERS, DEFAULT_SETTINGS, seedRows, SHOP_ID, columnType } from '../schema'
import * as sqlite from './sqlite'
import { webLoad, webSave, webClear } from './web'
import { nowText } from '../format'

export const model = {}
Object.keys(TABLES).forEach((t) => {
  model[t] = []
})

let mode = 'web'
let booting = null
let booted = false

export function dbMode() {
  return mode
}
export function isBooted() {
  return booted
}

function applyRow(table, row) {
  if (table === 'settings') {
    const i = model[table].findIndex((r) => r.key === row.key)
    if (i >= 0) model[table][i] = row
    else model[table].push(row)
    return
  }
  const i = model[table].findIndex((r) => r.id === row.id)
  if (i >= 0) model[table][i] = row
  else model[table].push(row)
}

// 批内自增：buildRow 造行时内存还没更新，若只按 model 求最大值，
// 同一批里多行会拿到重复 id（INSERT OR REPLACE 会互相覆盖）。这里记住本批已发出去的号。
const pendingMax = {}

export function nextId(table) {
  let max = 0
  for (const r of model[table]) {
    if (typeof r.id === 'number' && r.id > max) max = r.id
  }
  const pend = pendingMax[table] || 0
  if (pend > max) max = pend
  const next = max + 1
  pendingMax[table] = next
  return next
}

function clearPending(tables) {
  for (const t of tables) delete pendingMax[t]
}

/**
 * 写入一批行（全部成功或全部回滚）。
 * ops: [{ table, row }]
 */
export async function commit(ops) {
  if (!ops || !ops.length) return
  if (mode === 'sqlite') {
    await sqlite.begin()
    try {
      for (const op of ops) {
        await sqlite.exec(sqlite.upsertSql(op.table, op.row))
      }
      await sqlite.commitTx()
    } catch (e) {
      await sqlite.rollbackSafe()
      throw e
    }
  }
  for (const op of ops) applyRow(op.table, op.row)
  clearPending(Array.from(new Set(ops.map((op) => op.table))))
  if (mode === 'web') webSave(model)
}

/** 直接在内存里造一行（不落盘），调用方负责把行交给 commit */
export function buildRow(table, values) {
  const row = {}
  if (table === 'settings') {
    return { key: values.key, value: values.value == null ? '' : String(values.value) }
  }
  row.id = values.id || nextId(table)
  for (const col of TABLES[table]) {
    if (col === 'id') continue
    if (values[col] !== undefined) row[col] = values[col]
  }
  return row
}

/** 插入一行并落盘 */
export async function insert(table, values, extraOps) {
  const row = buildRow(table, values)
  await commit([{ table, row }].concat(extraOps || []))
  return row
}

/** 更新一行（整行覆盖）并落盘 */
export async function update(table, id, patch, extraOps) {
  const cur = model[table].find((r) => r.id === id)
  if (!cur) throw new Error('数据不存在，请刷新重试')
  const row = Object.assign({}, cur, patch)
  await commit([{ table, row }].concat(extraOps || []))
  return row
}

export function findById(table, id) {
  return model[table].find((r) => r.id === id) || null
}

export function setting(key, def = '') {
  const row = model.settings.find((r) => r.key === key)
  return row ? row.value : def
}

export async function setSetting(key, value, extraOps) {
  const row = { key, value: value == null ? '' : String(value) }
  await commit([{ table: 'settings', row }].concat(extraOps || []))
  return row
}

async function createTables() {
  for (const sql of DDL) await sqlite.exec(sql)
  for (const sql of INDEXES) await sqlite.exec(sql)
  for (const sql of TRIGGERS) {
    try {
      await sqlite.exec(sql)
    } catch (e) {
      // 触发器已存在或方言不支持，不阻断启动
    }
  }
}

// 装过老版本的手机上，表是旧结构（CREATE TABLE IF NOT EXISTS 不会补列）。
// 这里对着 schema 逐列比对，缺的列用 ALTER TABLE 补上——只加不删，不动已有数据。
async function migrateColumns() {
  for (const table of Object.keys(TABLES)) {
    let cols = []
    try {
      const info = await sqlite.query(`PRAGMA table_info(${table})`)
      cols = (info || []).map((r) => String((r && r.name) || ''))
    } catch (e) {
      cols = []
    }
    if (!cols.length) {
      // 有些基座的 selectSql 不认 PRAGMA，退一步用空表探测列名
      try {
        const probe = await sqlite.query(`SELECT * FROM ${table} LIMIT 1`)
        if (probe && probe.length) cols = Object.keys(probe[0])
      } catch (e) {
        cols = []
      }
    }
    // 列名探测失败（空表 + 基座不支持 PRAGMA）：盲补一遍，重复列的报错直接忽略
    const blind = !cols.length
    for (const col of TABLES[table]) {
      if (!blind && cols.indexOf(col) >= 0) continue
      try {
        await sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${columnType(table, col)}`)
      } catch (e) {
        if (!blind) throw e
      }
    }
  }
}

// plus.sqlite 有的机型把整数列读回来是字符串，这里按 schema 的类型归一回数字，
// 否则 findById 的 r.id === id、c.status === 1 这类严格比较会全部失配。
function normalizeRow(table, row) {
  if (table === 'settings') return { key: String(row.key), value: row.value == null ? '' : String(row.value) }
  const out = {}
  for (const col of TABLES[table]) {
    const v = row[col]
    if (columnType(table, col) === 'INTEGER') {
      const n = Number(v)
      if (v == null || v === '' || !Number.isFinite(n)) {
        // 旧数据可能没写 status（NULL），按「正常」处理；其余数字列缺省为 0
        out[col] = col === 'status' ? 1 : 0
      } else {
        out[col] = Math.trunc(n)
      }
    } else {
      out[col] = v == null ? '' : v
    }
  }
  return out
}

async function loadFromSqlite() {
  const data = {}
  for (const table of Object.keys(TABLES)) {
    const rows = await sqlite.query(`SELECT * FROM ${table}`)
    data[table] = (rows || []).map((r) => normalizeRow(table, r))
  }
  return data
}

async function seedIfEmpty() {
  if (model.shops.length) return
  const now = nowText()
  const seed = seedRows(now)
  const ops = []
  for (const table of Object.keys(seed)) {
    for (const row of seed[table]) ops.push({ table, row })
  }
  const settingsOps = Object.keys(DEFAULT_SETTINGS).map((k) => ({
    table: 'settings',
    row: { key: k, value: DEFAULT_SETTINGS[k] }
  }))
  await commit(ops.concat(settingsOps))
  // 单店版：店铺 id 固定 1，记录到 settings 便于核对
  await setSetting('shop_id', String(SHOP_ID))
}

// 旧版 Excel 导入把「长期」「-」等文字直接写进了 expire_at。这类值不是日期，
// 会让 activeCards / cardBoard 的日期比较把它当成已过期（列表显示「无卡」）。
// 这里统一清成空，按长期有效处理；日期格式的过期时间原样不动。
async function repairImportedExpiry() {
  const bad = model.cards.filter((c) => c.expire_at && !/^\d{4}-\d{2}-\d{2}/.test(String(c.expire_at).trim()))
  if (!bad.length) return
  await commit(bad.map((c) => ({ table: 'cards', row: Object.assign({}, c, { expire_at: '' }) })))
}

async function boot() {
  if (sqlite.sqliteAvailable()) {
    mode = 'sqlite'
    await sqlite.openDb()
    await createTables()
    await migrateColumns()
    const data = await loadFromSqlite()
    for (const table of Object.keys(TABLES)) model[table] = data[table] || []
    await seedIfEmpty()
    // 缺的默认设置补齐
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (!model.settings.some((r) => r.key === k)) {
        await setSetting(k, DEFAULT_SETTINGS[k])
      }
    }
  } else {
    mode = 'web'
    const saved = webLoad()
    if (saved) {
      for (const table of Object.keys(TABLES)) model[table] = saved[table] || []
    }
    await seedIfEmpty()
    if (!saved) webSave(model)
  }
  await repairImportedExpiry()
  booted = true
  console.info(`[db] 就绪（${mode === 'sqlite' ? '手机本地 SQLite' : '浏览器调试存储'}），店铺：${(model.shops[0] || {}).name || '-'}`)
}

export function ensureReady() {
  if (booted) return Promise.resolve()
  if (!booting) booting = boot()
  return booting
}

export function shopId() {
  return SHOP_ID
}

/** 全量覆盖（导入备份用）：先清空再写入，失败整体回滚内存 */
export async function replaceAll(data) {
  const backup = JSON.parse(JSON.stringify(model))
  try {
    if (mode === 'sqlite') {
      // 恢复是唯一允许清空流水的场景：先摘掉“流水禁删”触发器，写完再装回去
      await sqlite.exec('DROP TRIGGER IF EXISTS tx_no_update')
      await sqlite.exec('DROP TRIGGER IF EXISTS tx_no_delete')
      await sqlite.begin()
      try {
        for (const table of Object.keys(TABLES)) {
          await sqlite.exec(`DELETE FROM ${table}`)
          for (const row of data[table] || []) await sqlite.exec(sqlite.upsertSql(table, row))
        }
        await sqlite.commitTx()
      } catch (e) {
        await sqlite.rollbackSafe()
        for (const sql of TRIGGERS) {
          try {
            await sqlite.exec(sql)
          } catch (err) {
            // ignore
          }
        }
        throw e
      }
      for (const sql of TRIGGERS) {
        try {
          await sqlite.exec(sql)
        } catch (err) {
          // ignore
        }
      }
    }
    for (const table of Object.keys(TABLES)) model[table] = (data[table] || []).slice()
    if (mode === 'web') webSave(model)
  } catch (e) {
    for (const table of Object.keys(TABLES)) model[table] = backup[table]
    throw e
  }
}

export async function clearWebCache() {
  webClear()
}

export { sqlite }
