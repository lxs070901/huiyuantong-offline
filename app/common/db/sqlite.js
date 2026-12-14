// 手机本地 SQLite 适配（App 端）。plus.sqlite 不支持参数绑定，这里统一做字符串转义。
import { TABLES } from '../schema'

export const DB_NAME = 'carwash_local'
export const DB_PATH = '_doc/carwash_local.db'

export function sqliteAvailable() {
  return typeof plus !== 'undefined' && !!plus.sqlite
}

let opening = null

export function openDb() {
  if (!sqliteAvailable()) return Promise.reject(new Error('当前环境不支持本地数据库'))
  if (opening) return opening
  opening = new Promise((resolve, reject) => {
    try {
      if (plus.sqlite.isOpenDatabase({ name: DB_NAME, path: DB_PATH })) return resolve()
    } catch (e) {
      // 老版本没有 isOpenDatabase，直接走打开
    }
    plus.sqlite.openDatabase({
      name: DB_NAME,
      path: DB_PATH,
      success: () => resolve(),
      fail: (e) => {
        opening = null
        reject(new Error((e && e.message) || '打开本地数据库失败'))
      }
    })
  })
  return opening
}

export function sqlValue(v) {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.trunc(v)) : 'NULL'
  if (typeof v === 'boolean') return v ? '1' : '0'
  return "'" + String(v).replace(/'/g, "''") + "'"
}

export function exec(sql) {
  return new Promise((resolve, reject) => {
    plus.sqlite.executeSql({
      name: DB_NAME,
      sql,
      success: () => resolve(),
      fail: (e) => reject(new Error((e && e.message) || '数据库写入失败'))
    })
  })
}

export function query(sql) {
  return new Promise((resolve, reject) => {
    plus.sqlite.selectSql({
      name: DB_NAME,
      sql,
      success: (rows) => resolve(rows || []),
      fail: (e) => reject(new Error((e && e.message) || '数据库读取失败'))
    })
  })
}

export function upsertSql(table, row) {
  const cols = TABLES[table]
  const values = cols.map((c) => sqlValue(row[c]))
  if (table === 'settings') {
    return `INSERT OR REPLACE INTO settings (${cols.join(', ')}) VALUES (${values.join(', ')})`
  }
  return `INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${values.join(', ')})`
}

export function begin() {
  return exec('BEGIN')
}
export function commitTx() {
  return exec('COMMIT')
}
export async function rollbackSafe() {
  try {
    await exec('ROLLBACK')
  } catch (e) {
    // 事务未开启时忽略
  }
}

export function closeDb() {
  if (!sqliteAvailable()) return Promise.resolve()
  return new Promise((resolve) => {
    try {
      plus.sqlite.closeDatabase({ name: DB_NAME, success: () => resolve(), fail: () => resolve() })
    } catch (e) {
      resolve()
    }
  })
}
