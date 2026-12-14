<template>
  <view class="page-pad">
    <view class="card">
      <view class="title">把老系统里的会员搬进来</view>
      <view class="tiny muted desc">
        老系统导出的 .xlsx 表格直接选进来就行：第一行是表头，需要有「用户名 / 手机号」，
        「卡类型、计次卡剩余次数、储值卡余额、赠金金额、车牌号、套餐名称」有就一起导，多余的列会自动忽略。
      </view>
    </view>

    <view class="section-title">1. 选择 Excel 文件</view>
    <view class="card">
      <view class="row tools">
        <view class="btn-plain grow" @tap="chooseXlsx">选择 xlsx 文件</view>
        <view class="btn-ghost grow" style="margin-left: 16rpx" @tap="refreshPhoneFiles">刷新手机里的文件</view>
      </view>
      <view v-if="fileList.length" class="file-list">
        <view class="file-row" v-for="f in fileList" :key="f.path" @tap="readPhoneFile(f)">
          <text class="grow ellipsis">{{ f.name }}</text>
          <text class="tiny muted">{{ sizeText(f.size) }}</text>
        </view>
      </view>
      <view v-if="xlsxInfo" class="xlsx-info">
        <text class="bold">{{ xlsxInfo.name }}</text>
        <text class="tiny muted"> · 会员 {{ xlsxInfo.people }} 人 / 卡 {{ xlsxInfo.cards }} 张</text>
      </view>
    </view>

    <view class="section-title">2. 也可以直接粘贴（CSV / 从 Excel 复制的表格）</view>
    <view class="card">
      <textarea
        class="paste"
        v-model="raw"
        placeholder="姓名,手机号,车牌,剩余次数,余额&#10;张三,13800138000,粤A12345,8,0&#10;李四,13900139000,,0,260"
        placeholder-class="ph"
        :maxlength="-1"
        auto-height
      />
      <view class="row tools">
        <view class="btn-plain grow" @tap="pasteFromClipboard">从剪贴板粘贴</view>
        <view class="btn-ghost grow" style="margin-left: 16rpx" @tap="parse">解析预览</view>
      </view>
    </view>

    <block v-if="rows.length">
      <view class="section-title">3. 预览（共 {{ rows.length }} 条）</view>
      <view class="card">
        <view class="preview-head">
          <text class="c-name">姓名</text>
          <text class="c-phone">手机号</text>
          <text class="c-num">次数</text>
          <text class="c-num">余额</text>
        </view>
        <view class="preview-row" v-for="(r, i) in rows.slice(0, 50)" :key="i">
          <text class="c-name ellipsis">{{ r.name || '—' }}</text>
          <text class="c-phone">{{ r.phone || '—' }}</text>
          <text class="c-num">{{ r.times || 0 }}</text>
          <text class="c-num">{{ money(r.balance) }}</text>
        </view>
        <view v-if="rows.length > 50" class="tiny muted center" style="margin-top: 12rpx">只显示前 50 条</view>
      </view>

      <view class="section-title">4. 确认导入</view>
      <view class="card">
        <view class="tiny muted">导入规则：手机号已存在的会员会跳过（不覆盖现有卡）；新会员会建档，车牌、年卡、次数、余额都按表格恢复。</view>
        <view class="btn-primary" style="margin-top: 28rpx" @tap="doImport">开始导入 {{ rows.length }} 条</view>
      </view>
    </block>

    <view class="card empty" v-else-if="parsed">没有解析出有效数据，检查一下表头和手机号列</view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { dataImport, parseMemberSheet, pickXlsx, listPhoneXlsx, readPhoneXlsx } from '../../common/store'
import { parseXlsx } from '../../common/xlsx'
import { money, today } from '../../common/format'

const raw = ref('')
const rows = ref([])
const parsed = ref(false)
const countTypeName = ref('旧系统计次卡')
const balanceTypeName = ref('旧系统储值卡')
const fileList = ref([])
const xlsxBytes = ref(null)
const xlsxInfo = ref(null)

function sizeText(n) {
  const v = Number(n || 0)
  if (!v) return ''
  return v > 1024 * 1024 ? (v / 1024 / 1024).toFixed(1) + ' MB' : Math.round(v / 1024) + ' KB'
}

onShow(() => {
  refreshPhoneFiles()
})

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
    return uni.showToast({ title: '打不开文件选择', icon: 'none' })
  }
  if (!picked) return
  if (picked.list) {
    fileList.value = picked.list
    if (!picked.list.length) {
      uni.showToast({ title: '手机「下载」目录里没有 xlsx 文件', icon: 'none' })
    }
    return
  }
  loadXlsx(picked.name, picked.bytes)
}

async function readPhoneFile(f) {
  try {
    const bytes = await readPhoneXlsx(f.path)
    loadXlsx(f.name, bytes)
  } catch (e) {
    uni.showToast({ title: (e && e.message) || '读取失败', icon: 'none' })
  }
}

function loadXlsx(name, bytes) {
  try {
    const sheet = parseXlsx(bytes)
    const entries = parseMemberSheet(sheet)
    if (!entries.length) {
      return uni.showToast({ title: '这个文件里没有会员数据，确认第一行是表头', icon: 'none' })
    }
    xlsxBytes.value = bytes
    xlsxInfo.value = {
      name,
      people: entries.length,
      cards: entries.reduce((n, e) => n + (e.cards || []).length, 0)
    }
    rows.value = entries.map((e) => {
      const countCard = (e.cards || []).find((c) => c.kind === 'count')
      const balCard = (e.cards || []).find((c) => c.kind === 'balance')
      const yearCard = (e.cards || []).find((c) => c.kind === 'year')
      return {
        name: e.name,
        phone: e.phone,
        plate_no: (e.plates || [])[0] || '',
        plates: e.plates || [],
        times: countCard ? countCard.times : 0,
        balance: balCard ? balCard.balance_cents : 0,
        year: !!yearCard
      }
    })
    parsed.value = true
    raw.value = ''
  } catch (err) {
    uni.showToast({ title: (err && err.message) || 'xlsx 解析失败', icon: 'none' })
  }
}

function pasteFromClipboard() {
  uni.getClipboardData({
    success: (res) => {
      raw.value = (res && res.data) || ''
      if (raw.value) parse()
    },
    fail: () => uni.showToast({ title: '读取剪贴板失败', icon: 'none' })
  })
}

function splitLine(line) {
  // 支持逗号 / 制表符，字段里的英文引号包住逗号的情况简单处理
  if (line.indexOf('\t') >= 0 && line.indexOf(',') < 0) return line.split('\t')
  const out = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"'
        i++
      } else quoted = !quoted
    } else if (ch === ',' && !quoted) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

function parse() {
  const text = String(raw.value || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!text) {
    return uni.showToast({ title: '先粘贴老数据', icon: 'none' })
  }
  const lines = text.split('\n').filter((l) => l.trim())
  if (!lines.length) return
  const header = splitLine(lines[0]).map((h) => h.trim())
  const idx = (names) => {
    for (const n of names) {
      const i = header.findIndex((h) => h.indexOf(n) >= 0)
      if (i >= 0) return i
    }
    return -1
  }
  const iName = idx(['姓名', '名字', '会员名', '客户'])
  const iPhone = idx(['手机', '电话', '联系方式'])
  const iPlate = idx(['车牌', '车号'])
  const iTimes = idx(['次数', '剩余次', '卡次'])
  const iBalance = idx(['余额', '储值', '金额'])
  if (iPhone < 0) {
    return uni.showToast({ title: '表头里找不到「手机号」列', icon: 'none' })
  }
  const out = []
  for (let k = 1; k < lines.length; k++) {
    const cells = splitLine(lines[k])
    const phone = String(cells[iPhone] || '').replace(/[^\d]/g, '').slice(-11)
    if (!/^1\d{10}$/.test(phone)) continue
    const name = iName >= 0 ? String(cells[iName] || '').trim() : ''
    const plate = iPlate >= 0 ? String(cells[iPlate] || '').trim().toUpperCase() : ''
    const times = iTimes >= 0 ? parseInt(String(cells[iTimes] || '0').replace(/[^\d]/g, ''), 10) || 0 : 0
    const balance = iBalance >= 0 ? Math.round(parseFloat(String(cells[iBalance] || '0').replace(/[^\d.\-]/g, '')) * 100) || 0 : 0
    out.push({ name: name || '老会员', phone, plate_no: plate, times: times > 0 ? times : 0, balance: balance > 0 ? balance : 0 })
  }
  rows.value = out
  parsed.value = true
  if (!out.length) uni.showToast({ title: '没有有效行', icon: 'none' })
}

async function doImport() {
  let d
  if (xlsxBytes.value) {
    try {
      d = await api.importXlsx(xlsxBytes.value)
    } catch (e) {
      return uni.showToast({ title: (e && e.message) || '导入失败', icon: 'none' })
    }
  } else {
    const res = await dataImport.importRows(rows.value, { countTypeName: countTypeName.value, balanceTypeName: balanceTypeName.value })
    if (!res.ok) return uni.showToast({ title: res.msg, icon: 'none' })
    d = res.data
  }
  uni.showModal({
    title: '导入完成',
    content: `新增会员 ${d.created} 人，跳过已存在 ${d.skipped} 人，开了 ${d.cards} 张卡。`,
    showCancel: false,
    success: () => {
      rows.value = []
      raw.value = ''
      xlsxBytes.value = null
      xlsxInfo.value = null
      uni.navigateBack()
    }
  })
}
</script>

<style scoped>
.card { margin-bottom: 0; }
.title { font-size: 34rpx; font-weight: 700; }
.desc { margin-top: 10rpx; line-height: 1.6; }
.paste { width: 100%; min-height: 240rpx; background: #f5f7fa; border-radius: 16rpx; padding: 20rpx 22rpx; font-size: 26rpx; line-height: 1.5; box-sizing: border-box; }
.ph { color: #b6bec9; }
.tools { margin-top: 20rpx; }
.file-list { margin-top: 16rpx; border-top: 2rpx solid #eef1f5; }
.file-row { display: flex; align-items: center; padding: 20rpx 0; border-bottom: 2rpx solid #f1f4f8; font-size: 28rpx; }
.xlsx-info { margin-top: 18rpx; padding: 18rpx 20rpx; background: #eff6ff; border-radius: 14rpx; font-size: 28rpx; }
.preview-head, .preview-row { display: flex; align-items: center; font-size: 26rpx; padding: 12rpx 0; }
.preview-head { color: #6b7280; border-bottom: 2rpx solid #eef1f5; }
.preview-row { border-bottom: 2rpx solid #f6f8fb; }
.c-name { flex: 1; min-width: 0; }
.c-phone { width: 200rpx; }
.c-num { width: 110rpx; text-align: right; }
</style>
