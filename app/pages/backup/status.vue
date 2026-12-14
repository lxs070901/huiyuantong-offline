<template>
  <view class="page-pad">
    <view class="card hero">
      <view class="tiny muted">上次导出备份</view>
      <view class="big">{{ status.last_export_at || '还没有导出过' }}</view>
      <view class="tiny muted">导出的是一份 Excel（.xlsx），可以在手机或电脑上直接用 Excel / WPS 打开核对</view>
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
      <view class="step-name">粘贴表格导入</view>
      <view class="paste-wrap">
        <textarea class="input paste-area" v-model="pasted" auto-height maxlength="-1" placeholder="WPS / Excel 打开表格，全选复制，粘贴到这里" />
        <view class="row tools" style="margin-top: 16rpx">
          <view class="btn-plain grow" @tap="parsePasted">解析粘贴的表格</view>
          <view class="btn-plain" @tap="clearPasted">清空</view>
        </view>
      </view>

      <view v-if="importInfo" class="xlsx-info">
        <text class="bold">{{ importInfo.name }}</text>
        <text class="tiny muted"> · 会员 {{ importInfo.people }} 人 / 卡 {{ importInfo.cards }} 张</text>
      </view>
      <view class="btn-primary" style="margin-top: 24rpx" :class="{ disabled: !ready }" @tap="doImport">开始导入</view>
    </view>

  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { parseMemberSheet, parseClipboardSheet } from '../../common/store'
import { computed } from 'vue'

const status = ref({})
const files = ref([])
const exporting = ref(false)
const importEntries = ref(null)
const importInfo = ref(null)
const pasted = ref('')
const ready = computed(() => !!(importEntries.value && importEntries.value.length))

function clearPasted() {
  pasted.value = ''
}

function parsePasted() {
  const rows = parseClipboardSheet(pasted.value)
  if (!rows.length) return uni.showToast({ title: '先粘贴表格内容', icon: 'none' })
  const entries = parseMemberSheet(rows)
  if (!entries.length) return uni.showToast({ title: '没认出表头，需要包含「用户名」「手机号」这类列名', icon: 'none' })
  importEntries.value = entries
  importInfo.value = { name: '粘贴的表格', people: entries.length, cards: entries.reduce((n, e) => n + (e.cards || []).length, 0) }
  uni.showToast({ title: '认出 ' + entries.length + ' 位会员', icon: 'none' })
}

async function doImport() {
  if (!ready.value) return uni.showToast({ title: '先粘贴表格并点「解析粘贴的表格」', icon: 'none' })
  uni.showLoading({ title: '导入中' })
  try {
    const d = await api.importEntries(importEntries.value)
    uni.hideLoading()
    importEntries.value = null
    importInfo.value = null
    pasted.value = ''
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

onShow(load)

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
.step-name { font-size: 26rpx; font-weight: 600; color: #2a3446; margin-bottom: 14rpx; }
.paste-wrap { margin-top: 0; }
.paste-area { width: 100%; min-height: 120rpx; font-size: 26rpx; line-height: 1.5; padding: 18rpx 20rpx; border: 2rpx solid #dfe5ee; border-radius: 14rpx; background: #fbfcfe; box-sizing: border-box; }
.pick-list { margin-top: 18rpx; border-top: 2rpx solid #f1f4f8; }
.pick-item { display: flex; align-items: center; padding: 20rpx 0; border-bottom: 2rpx solid #f1f4f8; font-size: 27rpx; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.xlsx-info { margin-top: 18rpx; padding: 18rpx 20rpx; background: #f5f8fd; border-radius: 12rpx; font-size: 26rpx; }
.note { margin: 32rpx 8rpx 0; }
.note-title { font-size: 26rpx; font-weight: 600; color: #374151; }
.note-line { font-size: 24rpx; color: #6b7280; line-height: 1.7; margin-top: 6rpx; }
</style>
