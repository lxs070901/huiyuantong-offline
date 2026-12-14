// 数据库结构：9 张表，字段顺序即写库顺序，改结构要同步改这里和升级逻辑。
export const TABLES = {
  shops: ['id', 'name', 'sign_name', 'contact_phone', 'status', 'created_at'],
  accounts: ['id', 'shop_id', 'phone', 'password_hash', 'maint_hash', 'security', 'must_change_password', 'role', 'created_at', 'last_login_at'],
  members: ['id', 'shop_id', 'name', 'phone', 'plate_no', 'plates', 'remark', 'status', 'created_at', 'updated_at'],
  card_types: ['id', 'shop_id', 'name', 'kind', 'price_cents', 'total_times', 'face_cents', 'gift_cents', 'valid_days', 'status', 'created_at'],
  services: ['id', 'shop_id', 'name', 'cost_times', 'price_cents', 'status', 'sort_no', 'created_at'],
  cards: ['id', 'shop_id', 'member_id', 'card_type_id', 'card_type_name', 'kind', 'total_times', 'remain_times', 'face_cents', 'gift_cents', 'balance_cents', 'price_cents', 'opened_at', 'expire_at', 'status', 'remark'],
  transactions: ['id', 'shop_id', 'member_id', 'card_id', 'type', 'service_id', 'service_name', 'times_delta', 'amount_cents', 'paid_cents', 'pay_method', 'ref_tx_id', 'refunded', 'operator_account_id', 'remark', 'created_at'],
  operation_logs: ['id', 'shop_id', 'account_id', 'action', 'target_type', 'target_id', 'summary', 'created_at'],
  settings: ['key', 'value']
}

const COLUMN_TYPES = {
  INTEGER: ['id', 'shop_id', 'account_id', 'member_id', 'card_type_id', 'service_id', 'price_cents', 'total_times', 'face_cents', 'gift_cents', 'valid_days', 'status', 'cost_times', 'sort_no', 'remain_times', 'balance_cents', 'times_delta', 'amount_cents', 'paid_cents', 'ref_tx_id', 'refunded', 'target_id', 'operator_account_id', 'must_change_password'],
  REAL: []
}

export function columnType(table, col) {
  if (table === 'settings') return 'TEXT'
  if (col === 'key') return 'TEXT'
  if (col === 'total_times' || col === 'times_delta') return 'INTEGER'
  return COLUMN_TYPES.INTEGER.indexOf(col) >= 0 ? 'INTEGER' : 'TEXT'
}

function ddl(table, defs = {}) {
  const cols = TABLES[table].map((c) => {
    if (table === 'settings' && c === 'key') return 'key TEXT PRIMARY KEY'
    // id 必须是主键：写库用的是 INSERT OR REPLACE，没有主键时「改一行」会插成两行
    if (c === 'id') return 'id INTEGER PRIMARY KEY'
    return `${c} ${defs[c] || columnType(table, c)}`
  })
  return `CREATE TABLE IF NOT EXISTS ${table} (${cols.join(', ')})`
}

export const DDL = [
  ddl('shops'),
  ddl('accounts'),
  ddl('members'),
  ddl('card_types'),
  ddl('services'),
  ddl('cards'),
  ddl('transactions'),
  ddl('operation_logs'),
  ddl('settings')
]

export const INDEXES = [
  'CREATE INDEX IF NOT EXISTS idx_members_phone ON members (phone)',
  'CREATE INDEX IF NOT EXISTS idx_members_plate ON members (plate_no)',
  'CREATE INDEX IF NOT EXISTS idx_cards_member ON cards (member_id)',
  'CREATE INDEX IF NOT EXISTS idx_cards_status ON cards (status)',
  'CREATE INDEX IF NOT EXISTS idx_tx_created ON transactions (created_at)',
  'CREATE INDEX IF NOT EXISTS idx_tx_card ON transactions (card_id)',
  'CREATE INDEX IF NOT EXISTS idx_log_created ON operation_logs (created_at)'
]

// 流水只增不改不删：用触发器在库层兜底（应用层本来也不做这两种操作）
export const TRIGGERS = [
  "CREATE TRIGGER IF NOT EXISTS tx_no_update BEFORE UPDATE ON transactions BEGIN SELECT RAISE(ABORT, '流水不允许修改'); END",
  "CREATE TRIGGER IF NOT EXISTS tx_no_delete BEFORE DELETE ON transactions BEGIN SELECT RAISE(ABORT, '流水不允许删除'); END"
]

export const SHOP_ID = 1
export const SHOP_NAME = '洗车店'

export const DEFAULT_SETTINGS = {
  shop_id: String(SHOP_ID),
  lock_mode: 'week', // week：每 7 天输一次密码；off：不锁
  lock_enabled: '1', // 老版本的开关，保留只为兼容迁移
  unlock_at: '', // 最近一次输对密码的时间，7 天计时锚点
  last_export_at: '',
  backup_dir: '',
  schema_version: '1'
}

export function seedRows(now) {
  return {
    shops: [{ id: SHOP_ID, name: SHOP_NAME, sign_name: '', contact_phone: '', status: 1, created_at: now }],
    card_types: [
      { id: 1, shop_id: SHOP_ID, name: '普洗计次卡（10 次）', kind: 'count', price_cents: 20000, total_times: 10, face_cents: 0, gift_cents: 0, valid_days: 365, status: 1, created_at: now },
      { id: 2, shop_id: SHOP_ID, name: '储值卡（充 500）', kind: 'balance', price_cents: 50000, total_times: 0, face_cents: 50000, gift_cents: 0, valid_days: 0, status: 1, created_at: now }
    ],
    // 服务项目不预置，由店长在「服务项目」里自己加
    services: []
  }
}
