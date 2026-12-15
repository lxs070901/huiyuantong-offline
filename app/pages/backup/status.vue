<template>
  <view class="page-pad">
    <view class="card hero">
      <view class="tiny muted">上次导出备份</view>
      <view class="big">{{ status.last_export_at || '还没有导出过' }}</view>
      <view class="tiny muted">导出的是一份 Excel（.xlsx），可以在手机或电脑上直接用 Excel / WPS 打开核对。⚠️ 里面有全部会员的姓名、手机号、车牌和余额，不要乱发，只发给自己保存</view>
      <view class="btn-primary" style="margin-top: 28rpx" @tap="doExport">{{ exporting ? '正在导出…' : '立即导出备份' }}</view>
    </view>

    <view class="section-title">备份文件（本机 {{ files.length }} 份）</view>
    <view class="card" v-if="files.length">
      <view class="file" v-for="f in files" :key="f.name">
        <view class="fname ellipsis">{{ f.name }}</view>
        <view class="file-sub">
          <text class="tiny muted grow">{{ fmtSize(f.size) }}</text>
          <view class="op" @tap="doOpen(f.name)">打开</view>
          <view class="op" @tap="doRestore(f.name)">恢复</view>
          <view class="op danger" @tap="doRemove(f.name)">删除</view>
        </view>
      </view>
    </view>
    <view class="card empty" v-else>还没有备份文件</view>

    <view class="section-title">从 Excel 导入会员</view>
    <view class="card">
      <view class="step-head">
        <text class="step-no">1</text>
        <text class="step-name">选择表格文件，或直接粘贴表格</text>
      </view>
      <view class="row tools">
        <view class="btn-plain grow" @tap="chooseXlsx">从手机选文件</view>
        <view class="btn-plain grow" style="margin-left: 16rpx" @tap="refreshPhoneFiles">刷新文件列表</view>
      </view>
      <view v-if="fileName" class="file-chosen">
        <text class="bold ellipsis">{{ fileName }}</text>
        <text class="tiny muted" style="margin-left: 12rpx">已读入</text>
      </view>
      <view v-if="fileList.length" class="pick-list">
        <view class="pick-item" v-for="f in fileList" :key="f.path" @tap="pickFromList(f)">
          <text class="grow ellipsis">{{ f.name }}</text>
          <text class="tiny muted">{{ fmtSize(f.size) }}</text>
        </view>
      </view>
      <view class="tiny muted" style="margin-top: 12rpx">选不到文件时会列出手机「下载」目录里的 xlsx 表格，点文件名直接读。</view>

      <view class="field-label">也可以粘贴：WPS / Excel 里全选复制，粘到下面</view>
      <textarea class="input paste-area" v-model="pasted" auto-height maxlength="-1" placeholder="从 Excel 复制的表格，或 CSV 文本" />
      <view class="row tools" style="margin-top: 16rpx">
        <view class="btn-plain grow" @tap="parsePasted">解析粘贴的表格</view>
        <view class="btn-plain" style="margin-left: 16rpx" @tap="clearPasted">清空</view>
      </view>
    </view>

    <block v-if="rows.length && plan && step === 1">
      <view class="section-title">2. 确认表头行与列对应</view>
      <view class="card">
        <block v-if="sheets.length > 1">
          <view class="field-label">工作表（共 {{ sheets.length }} 张，点一个切换）</view>
          <scroll-view class="chips" scroll-x>
            <view class="chip" :class="{ on: i === sheetIndex }" v-for="(s, i) in sheets" :key="s.sheetPath" @tap="switchSheet(i)">{{ s.name }}</view>
          </scroll-view>
        </block>

        <view class="field-label">表头行（点一行把它当表头；前 10 行可选）</view>
        <view class="hc-list">
          <view class="hc-item" :class="{ on: r.row === plan.headerRow }" v-for="r in candidateRows" :key="r.row" @tap="setHeaderRow(r.row)">
            <text class="hc-no">第 {{ r.row + 1 }} 行</text>
            <text class="hc-hint" :class="{ hit: r.hits > 0 }">{{ r.hits ? '认出 ' + r.hits + ' 列' : '没认出' }}</text>
            <text class="hc-text tiny muted ellipsis">{{ rowPreview(r.row) }}</text>
          </view>
        </view>

        <view class="field-label">列对应（每列对应哪个字段，选「不导入」就忽略这列）</view>
        <view class="map-row" v-for="c in columnList" :key="c.index">
          <view class="map-head">
            <text class="map-orig ellipsis">{{ c.label }}</text>
            <text v-if="c.hint" class="tiny muted">像「{{ fieldLabel(c.hint) }}」</text>
          </view>
          <picker :range="fieldOptions" range-key="label" :value="pickerIndex(c.index)" @change="onPick(c.index, $event)">
            <view class="map-pick" :class="{ off: pickerIndex(c.index) === 0 }">{{ fieldOptions[pickerIndex(c.index)].label }} ▾</view>
          </picker>
        </view>

        <view class="btn-primary" style="margin-top: 28rpx" @tap="goPreview">下一步：预览校验结果</view>
      </view>
    </block>

    <block v-if="step === 2 && plan">
      <view class="section-title">3. 预览并确认导入</view>
      <view class="card">
        <view class="summary">
          <text class="sum-main">{{ selectedPeople }} 人 · {{ selectedCards }} 张卡</text>
          <text class="tiny muted">本次勾选</text>
        </view>
        <view class="tiny muted sum-detail">
          共 {{ plan.summary.rows }} 行：正常 {{ okCount }}，警告 {{ warnCount }}，错误 {{ badCount }}<text v-if="existsCount">，已存在 {{ existsCount }} 行（会跳过）</text>
        </view>
        <view v-if="!plan.records.length" class="tiny muted center" style="padding: 30rpx 0">没有可导入的数据：这张表只有表头，没有数据行。</view>
        <view class="row tools" v-if="selectableCount">
          <text class="tiny primary" @tap="selectAll">全选可导入</text>
          <text class="tiny muted" style="margin-left: 24rpx" @tap="selectNone">全不选</text>
          <text class="tiny muted grow" style="text-align: right">默认只勾了「正常」的行</text>
        </view>

        <view class="rec-list">
          <view class="rec" v-for="r in previewRecords" :key="r.row" :class="{ off: !isSelectable(r) }">
            <view class="ck" :class="{ on: isChecked(r), dis: !isSelectable(r) }" @tap="toggleRow(r)">{{ isChecked(r) ? '✓' : '' }}</view>
            <view class="rec-body">
              <view class="rec-line">
                <text class="rec-name ellipsis">{{ r.name || '（没有姓名）' }}</text>
                <text class="rec-phone">{{ r.phone || '无手机号' }}</text>
              </view>
              <view class="rec-line">
                <text class="tiny muted">{{ cardText(r) }}</text>
                <text class="badge" :class="badgeClass(r)">{{ statusText(r) }}</text>
              </view>
              <view class="tiny" :class="reasonClass(r)" v-if="r.reason">{{ r.reason }}</view>
            </view>
          </view>
        </view>
        <view v-if="plan.records.length > previewRecords.length" class="tiny muted center" style="margin-top: 12rpx">
          只显示前 {{ previewRecords.length }} 行（共 {{ plan.records.length }} 行，勾选按整张表统计）
        </view>

        <view class="row tools" style="margin-top: 24rpx">
          <view class="btn-plain grow" @tap="backToMapping">改表头 / 列对应</view>
          <view class="btn-primary grow" style="margin-left: 16rpx" @tap="doImport">导入选中的 {{ selectedPeople }} 人</view>
        </view>
        <view class="tiny muted" style="margin-top: 16rpx">手机号已存在的会员会跳过，不覆盖现有的卡；预览阶段不写库。</view>
      </view>
    </block>
  </view>
</template>

<script setup>
import { ref, shallowRef, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { parseClipboardSheet, pickXlsx, listPhoneXlsx, readPhoneXlsx } from '../../common/store'
import { listSheets, readSheetRows } from '../../common/xlsx'
import { FIELDS, headerCandidates, buildImportPlan } from '../../common/sheetimport'

const status = ref({})
const files = ref([])
const exporting = ref(false)
const pasted = ref('')

/* ---------- 导入向导 ---------- */
let fileBytes = null
const fileName = ref('')
const fileList = ref([])
const sheets = ref([])
const sheetIndex = ref(0)
const rows = shallowRef([])
const step = ref(0) // 1 = 选表头 / 列对应，2 = 预览确认
const plan = ref(null)
const candidates = shallowRef([])
const selected = ref({})

const fieldOptions = [{ key: '', label: '不导入' }].concat(FIELDS.map((f) => ({ key: f.key, label: f.label })))

function toast(title) {
  uni.showToast({ title: String(title || ''), icon: 'none' })
}

function fieldLabel(key) {
  const f = FIELDS.find((x) => x.key === key)
  return f ? f.label : key
}

function currentSheetName() {
  const s = sheets.value[sheetIndex.value]
  return s ? s.name : ''
}

function makePlan(opts) {
  const o = Object.assign({ sheet: currentSheetName(), sheetNames: sheets.value.map((s) => s.name) }, opts || {})
  return api.importPlan(rows.value, o)
}

const candidateRows = computed(() => candidates.value)

const columnList = computed(() => {
  const p = plan.value
  if (!p) return []
  const header = rows.value[p.headerRow] || []
  let n = header.length
  for (const r of rows.value) if (r && r.length > n) n = r.length
  const out = []
  for (let i = 0; i < n; i++) {
    const label = String((header[i] === undefined || header[i] === null ? '' : header[i])).trim()
    out.push({ index: i, label: label || '（第 ' + (i + 1) + ' 列，无表头）', hint: p.mappingCandidates[i] || '' })
  }
  return out
})

function pickerIndex(col) {
  if (!plan.value) return 0
  const m = plan.value.mapping
  for (let i = 0; i < FIELDS.length; i++) if (m[FIELDS[i].key] === col) return i + 1
  return 0
}

function rowPreview(row) {
  const r = rows.value[row] || []
  return r.map((c) => String(c === undefined || c === null ? '' : c).trim()).filter(Boolean).join(' | ').slice(0, 80)
}

function clearPasted() {
  pasted.value = ''
}

function resetWizard() {
  fileBytes = null
  fileName.value = ''
  fileList.value = []
  sheets.value = []
  sheetIndex.value = 0
  rows.value = []
  candidates.value = []
  plan.value = null
  selected.value = {}
  step.value = 0
  pasted.value = ''
}

function loadXlsx(name, bytes) {
  try {
    const list = listSheets(bytes)
    if (!list.length) throw new Error('这个 xlsx 里没有工作表')
    fileBytes = bytes
    fileName.value = name || '所选文件'
    sheets.value = list
    sheetIndex.value = 0
    rows.value = readSheetRows(bytes, list[0].sheetPath)
    candidates.value = headerCandidates(rows.value)
    plan.value = null
    selected.value = {}
    step.value = 1
    makePlan()
      .then((p) => { plan.value = p })
      .catch((e) => toast((e && e.message) || '解析失败'))
  } catch (e) {
    fileBytes = null
    rows.value = []
    plan.value = null
    step.value = 0
    toast('打不开这个表格，另存为 .xlsx 再试')
  }
}

async function refreshPhoneFiles() {
  try {
    fileList.value = (await listPhoneXlsx()) || []
  } catch (e) {
    fileList.value = []
  }
}

async function chooseXlsx() {
  let picked
  try {
    picked = await pickXlsx()
  } catch (e) {
    return toast('打不开文件选择')
  }
  if (!picked) return
  if (picked.list) {
    fileList.value = picked.list
    if (!picked.list.length) toast('手机「下载」目录里没有 xlsx 文件')
    return
  }
  loadXlsx(picked.name, picked.bytes)
}

async function pickFromList(f) {
  try {
    const bytes = await readPhoneXlsx(f.path)
    loadXlsx(f.name, bytes)
  } catch (e) {
    toast((e && e.message) || '读取失败')
  }
}

function parsePasted() {
  const text = String(pasted.value || '').trim()
  if (!text) return toast('先粘贴表格内容')
  const data = parseClipboardSheet(text)
  if (!data.length) return toast('没有读到内容')
  fileBytes = null
  fileName.value = ''
  sheets.value = []
  sheetIndex.value = 0
  rows.value = data
  candidates.value = headerCandidates(data)
  plan.value = null
  selected.value = {}
  step.value = 1
  makePlan()
    .then((p) => { plan.value = p })
    .catch((e) => toast((e && e.message) || '解析失败'))
}

async function switchSheet(i) {
  if (!fileBytes || i === sheetIndex.value) return
  try {
    sheetIndex.value = i
    rows.value = readSheetRows(fileBytes, sheets.value[i].sheetPath)
    candidates.value = headerCandidates(rows.value)
    plan.value = null
    selected.value = {}
    step.value = 1
    plan.value = await makePlan()
  } catch (e) {
    toast((e && e.message) || '读取工作表失败')
  }
}

async function setHeaderRow(row) {
  if (!plan.value || plan.value.headerRow === row) return
  try {
    plan.value = await makePlan({ headerRow: row })
  } catch (e) {
    toast((e && e.message) || '解析失败')
  }
}

async function onPick(col, e) {
  if (!plan.value) return
  const idx = Number(e.detail.value)
  const opt = fieldOptions[idx]
  if (!opt) return
  const mapping = { ...plan.value.mapping }
  for (const k of Object.keys(mapping)) if (mapping[k] === col) mapping[k] = -1
  if (opt.key) mapping[opt.key] = col
  try {
    plan.value = await makePlan({ headerRow: plan.value.headerRow, mapping })
  } catch (err) {
    toast((err && err.message) || '解析失败')
  }
}

function isSelectable(r) {
  return r.status === 'ok' || r.status === 'warn'
}

function isChecked(r) {
  return !!selected.value[r.row]
}

function toggleRow(r) {
  if (!isSelectable(r)) return
  const s = { ...selected.value }
  if (s[r.row]) delete s[r.row]
  else s[r.row] = true
  selected.value = s
}

function selectAll() {
  if (!plan.value) return
  const s = {}
  for (const r of plan.value.records) if (isSelectable(r)) s[r.row] = true
  selected.value = s
}

function selectNone() {
  selected.value = {}
}

const selectableCount = computed(() => (plan.value ? plan.value.records.filter(isSelectable).length : 0))
const previewRecords = computed(() => (plan.value ? plan.value.records.slice(0, 100) : []))
const okCount = computed(() => (plan.value ? plan.value.records.filter((r) => r.status === 'ok').length : 0))
const warnCount = computed(() => (plan.value ? plan.value.records.filter((r) => r.status === 'warn').length : 0))
const badCount = computed(() => (plan.value ? plan.value.records.filter((r) => r.status === 'bad').length : 0))
const existsCount = computed(() => (plan.value ? plan.value.records.filter((r) => r.status === 'exists').length : 0))
const selectedRecords = computed(() => (plan.value ? plan.value.records.filter((r) => isSelectable(r) && selected.value[r.row]) : []))
const selectedPeople = computed(() => {
  const keys = new Set()
  for (const r of selectedRecords.value) keys.add(r.phone ? 'p' + r.phone : 'n' + r.name)
  return keys.size
})
const selectedCards = computed(() => selectedRecords.value.reduce((n, r) => n + (r.cards || []).length, 0))

function statusText(r) {
  if (r.status === 'ok') return '正常'
  if (r.status === 'warn') return '警告'
  if (r.status === 'exists') return '已存在'
  return '错误'
}

function badgeClass(r) {
  if (r.status === 'ok') return 'badge-green'
  if (r.status === 'warn') return 'badge-blue'
  if (r.status === 'exists') return 'badge-gray'
  return 'badge-red'
}

function reasonClass(r) {
  if (r.status === 'warn' || r.status === 'exists') return 'warn'
  return 'danger'
}

function cardText(r) {
  if (!r.cards || !r.cards.length) return '没有卡信息'
  return r.cards.map((c) => {
    const name = c.card_type_name || (c.kind === 'year' ? '年卡' : c.kind === 'count' ? '计次卡' : '储值卡')
    if (c.kind === 'count') return name + ' ' + c.times + ' 次'
    if (c.kind === 'balance') return name + ' ¥' + Number((Number(c.balance_cents || 0) / 100).toFixed(2))
    return name + (c.unlimited ? ' · 不限次' : '')
  }).join('、')
}

async function goPreview() {
  if (!plan.value) return
  try {
    plan.value = await makePlan({ headerRow: plan.value.headerRow, mapping: { ...plan.value.mapping } })
  } catch (e) {
    return toast((e && e.message) || '解析失败')
  }
  const sel = {}
  for (const r of plan.value.records) if (r.status === 'ok') sel[r.row] = true
  selected.value = sel
  step.value = 2
}

function backToMapping() {
  step.value = 1
}

async function doImport() {
  const p = plan.value
  if (!p) return
  const picked = p.records.filter((r) => isSelectable(r) && selected.value[r.row])
  if (!picked.length) return toast('先勾选要导入的行')
  const onlyRows = picked.map((r) => r.row)
  uni.showLoading({ title: '导入中' })
  try {
    let d
    if (fileBytes) {
      d = await api.importXlsx(fileBytes, {
        sheetPath: sheets.value[sheetIndex.value].sheetPath,
        headerRow: p.headerRow,
        mapping: { ...p.mapping },
        onlyRows
      })
    } else {
      const built = buildImportPlan(rows.value, { headerRow: p.headerRow, mapping: { ...p.mapping }, onlyRows })
      if (!built.entries.length) {
        uni.hideLoading()
        return toast('勾选的行里没有可导入的会员')
      }
      d = await api.importEntries(built.entries)
    }
    uni.hideLoading()
    resetWizard()
    uni.showModal({
      title: '导入完成',
      content: `新增会员 ${d.created} 人，跳过已存在 ${d.skipped} 人，开了 ${d.cards} 张卡。`,
      showCancel: false
    })
  } catch (e) {
    uni.hideLoading()
    uni.showModal({ title: '导入失败', content: (e && e.message) || '未知错误', showCancel: false })
  }
}

/* ---------- 备份 / 恢复 ---------- */
async function doOpen(name) {
  try {
    const r = await api.backupOpen(name)
    if (!r || r.mode !== 'app') return
    const tip = () => uni.showModal({
      title: '打不开这个文件',
      content: '手机上没有能打开 Excel 的应用。可以先用微信发到电脑上打开。',
      showCancel: false
    })
    const fallback = () => uni.openDocument({
      filePath: r.rel || r.abs,
      fileType: 'xlsx',
      showMenu: true,
      fail: tip
    })
    try {
      if (typeof plus !== 'undefined' && plus.runtime && plus.runtime.openFile) {
        plus.runtime.openFile(r.abs || r.rel, () => {}, fallback)
      } else {
        fallback()
      }
    } catch (e) {
      fallback()
    }
  } catch (e) {
    uni.showModal({ title: '打开失败', content: (e && e.message) || '未知错误', showCancel: false })
  }
}

async function load() {
  try {
    const st = await api.backupStatus()
    status.value = st || {}
    files.value = (st && st.files) || []
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

onShow(() => {
  load()
  refreshPhoneFiles()
})

function fmtSize(n) {
  const b = Number(n || 0)
  if (!b) return '大小未知'
  if (b < 1024) return b + ' B'
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB'
  return (b / 1024 / 1024).toFixed(2) + ' MB'
}

async function doExport() {
  if (exporting.value) return
  exporting.value = true
  try {
    const r = await api.backupExport()
    uni.showModal({
      title: '导出完成',
      content: `已生成 ${r.name}\n${r.copied_path ? '并已复制到手机下载目录' : '（可在备份列表里看到）'}`,
      showCancel: false
    })
    await load()
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    exporting.value = false
  }
}

function doRestore(name) {
  uni.showModal({
    title: '确认恢复',
    content: `将用「${name}」按表格重建会员和卡，当前会员、卡、流水会被替换（登录密码保留）。确定吗？`,
    confirmText: '恢复',
    confirmColor: '#dc2626',
    success: async (res) => {
      if (!res.confirm) return
      uni.showLoading({ title: '恢复中' })
      try {
        const r = await api.backupRestore(name)
        uni.hideLoading()
        uni.showModal({
          title: '已恢复',
          content: `会员 ${r.created} 人，卡 ${r.cards} 张。历史流水已按要求重建，建议核对一下余额。`,
          showCancel: false
        })
        await load()
      } catch (e) {
        uni.hideLoading()
        uni.showModal({ title: '恢复失败', content: (e && e.message) || '未知错误', showCancel: false })
      }
    }
  })
}

function doRemove(name) {
  uni.showModal({
    title: '删除备份',
    content: `删除「${name}」？删了就找不回来了。`,
    confirmText: '删除',
    confirmColor: '#dc2626',
    success: async (res) => {
      if (!res.confirm) return
      try {
        await api.backupRemove(name)
        await load()
      } catch (e) {
        uni.showToast({ title: e.message, icon: 'none' })
      }
    }
  })
}
</script>

<style scoped>
.hero { padding: 32rpx; }
.big { font-size: 40rpx; font-weight: 700; margin: 8rpx 0 10rpx; word-break: break-all; }
.warn { color: #b45309; }
.file { padding: 22rpx 0; border-bottom: 2rpx solid #f1f4f8; }
.file-sub { display: flex; align-items: center; margin-top: 8rpx; }
.file:last-child { border-bottom: none; }
.fname { font-size: 27rpx; }
.op { font-size: 27rpx; color: #1a6ff0; margin-left: 24rpx; font-weight: 600; }
.op.danger { color: #dc2626; }
.row.tools { display: flex; gap: 16rpx; }
.btn-plain { height: 84rpx; line-height: 84rpx; text-align: center; border-radius: 16rpx; background: #eef4ff; color: #1a6ff0; font-size: 28rpx; padding: 0 22rpx; }
.grow { flex: 1; }
.paste-area { width: 100%; min-height: 120rpx; font-size: 26rpx; line-height: 1.5; padding: 18rpx 20rpx; border: 2rpx solid #dfe5ee; border-radius: 14rpx; background: #fbfcfe; box-sizing: border-box; }
.pick-list { margin-top: 18rpx; border-top: 2rpx solid #f1f4f8; }
.pick-item { display: flex; align-items: center; padding: 20rpx 0; border-bottom: 2rpx solid #f1f4f8; font-size: 27rpx; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.step-head { display: flex; align-items: center; margin-bottom: 16rpx; }
.step-no { width: 40rpx; height: 40rpx; line-height: 40rpx; text-align: center; border-radius: 50%; background: #1a6ff0; color: #fff; font-size: 24rpx; font-weight: 600; margin-right: 12rpx; flex-shrink: 0; }
.step-name { font-size: 28rpx; font-weight: 600; color: #2a3446; }
.file-chosen { margin-top: 16rpx; display: flex; align-items: center; font-size: 26rpx; }
.file-chosen .ellipsis { max-width: 70%; }

.chips { white-space: nowrap; }
.chip { display: inline-block; padding: 10rpx 24rpx; margin-right: 12rpx; border-radius: 999rpx; background: #f1f5f9; font-size: 26rpx; color: #374151; }
.chip.on { background: #1a6ff0; color: #fff; }

.hc-list { border: 2rpx solid #eef1f5; border-radius: 16rpx; overflow: hidden; }
.hc-item { display: flex; align-items: center; padding: 16rpx 18rpx; border-bottom: 2rpx solid #f1f4f8; font-size: 26rpx; }
.hc-item:last-child { border-bottom: none; }
.hc-item.on { background: #eaf1ff; }
.hc-no { width: 130rpx; flex-shrink: 0; font-size: 26rpx; color: #374151; }
.hc-hint { width: 130rpx; flex-shrink: 0; font-size: 22rpx; color: #9ca3af; }
.hc-hint.hit { color: #15803d; }
.hc-text { flex: 1; min-width: 0; margin-left: 8rpx; }

.map-row { display: flex; align-items: center; justify-content: space-between; padding: 14rpx 0; border-bottom: 2rpx solid #f6f8fb; }
.map-head { flex: 1; min-width: 0; margin-right: 16rpx; display: flex; flex-direction: column; }
.map-orig { font-size: 28rpx; color: #111827; }
.map-pick { font-size: 26rpx; color: #1a6ff0; background: #eef4ff; border-radius: 12rpx; padding: 10rpx 22rpx; min-width: 190rpx; text-align: center; }
.map-pick.off { color: #6b7280; background: #f1f5f9; }

.summary { display: flex; align-items: baseline; }
.sum-main { font-size: 36rpx; font-weight: 700; margin-right: 12rpx; }
.sum-detail { margin-top: 8rpx; line-height: 1.6; }
.rec-list { margin-top: 20rpx; border-top: 2rpx solid #eef1f5; }
.rec { display: flex; align-items: flex-start; padding: 20rpx 0; border-bottom: 2rpx solid #f1f4f8; }
.rec.off { opacity: 0.65; }
.ck { width: 44rpx; height: 44rpx; line-height: 40rpx; text-align: center; border: 2rpx solid #cbd5e1; border-radius: 10rpx; color: #fff; font-size: 26rpx; margin-right: 16rpx; flex-shrink: 0; }
.ck.on { background: #1a6ff0; border-color: #1a6ff0; }
.ck.dis { background: #f1f5f9; border-color: #e5e7eb; }
.rec-body { flex: 1; min-width: 0; }
.rec-line { display: flex; align-items: center; justify-content: space-between; }
.rec-name { font-size: 28rpx; font-weight: 600; }
.rec-phone { font-size: 26rpx; color: #374151; }
</style>
