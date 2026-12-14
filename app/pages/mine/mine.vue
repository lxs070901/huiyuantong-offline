<template>
  <view class="page">
    <view class="head">
      <image class="logo" src="/static/logo.png" mode="aspectFit" />
      <view class="grow">
        <view class="name">{{ shopName }}</view>
      </view>
    </view>

    <view class="card stats">
      <view class="between">
        <text class="stats-title">收款统计</text>
        <view class="seg">
          <view class="seg-item" :class="{ active: period === 'today' }" @tap="setPeriod('today')">今日</view>
          <view class="seg-item" :class="{ active: period === 'month' }" @tap="setPeriod('month')">本月</view>
        </view>
      </view>
      <view class="stat-num">{{ money(metrics.receive && metrics.receive.total_cents) }}</view>
      <view class="tiny muted">{{ period === 'today' ? '今日收款' : '本月收款' }} · {{ shopName }}</view>
      <view class="stat-row">
        <view class="stat-item"><view class="n">{{ metrics.consume_count || 0 }}</view><view class="l">消费笔数</view></view>
        <view class="stat-item"><view class="n">{{ metrics.card_consume_count || 0 }}</view><view class="l">划卡笔数</view></view>
        <view class="stat-item"><view class="n">{{ metrics.times_used || 0 }}</view><view class="l">扣次合计</view></view>
        <view class="stat-item"><view class="n">{{ plainMoney(metrics.balance_used_cents) }}</view><view class="l">扣款(元)</view></view>
      </view>
      <view class="divider"></view>
      <view class="kv"><text class="k">开卡收款</text><text class="v">{{ money(metrics.receive && metrics.receive.open_card_cents) }}</text></view>
      <view class="kv"><text class="k">充值收款</text><text class="v">{{ money(metrics.receive && metrics.receive.recharge_cents) }}</text></view>
      <view class="kv"><text class="k">现金消费</text><text class="v">{{ money(metrics.receive && metrics.receive.cash_consume_cents) }}</text></view>
      <view class="kv"><text class="k">冲正（负）</text><text class="v danger">{{ money(metrics.receive && metrics.receive.refund_cents) }}</text></view>
    </view>

    <view class="card group">
      <view class="item" @tap="go('/pages/shop/edit')">
        <text class="label">门店信息</text><text class="arrow">›</text>
      </view>
      <view class="item" @tap="go('/pages/cardtype/list')">
        <text class="label">卡种管理</text><text class="arrow">›</text>
      </view>
      <view class="item" @tap="go('/pages/service/list')">
        <text class="label">服务项目</text><text class="arrow">›</text>
      </view>
    </view>

    <view class="card group">
      <view class="item" @tap="go('/pages/backup/status')">
        <view class="grow">
          <text class="label">数据备份</text>
          <view class="tiny muted" v-if="lastExport">{{ lastExport }}</view>
          <view class="tiny warn" v-else>还没有导出过，建议今天导一份</view>
        </view>
        <text class="arrow">›</text>
      </view>
      <view class="item" @tap="go('/pages/oplogs/list')">
        <text class="label">操作日志</text><text class="arrow">›</text>
      </view>
    </view>

    <view class="card group">
      <view class="item">
        <view class="grow">
          <text class="label">密码锁（7 天输一次）</text>
          <view class="tiny muted">{{ lockHint }}</view>
        </view>
        <switch :checked="lockEnabled" color="#1a6ff0" @change="toggleLock" />
      </view>
      <view class="item" @tap="go('/pages/password/change')">
        <text class="label">修改登录密码</text><text class="arrow">›</text>
      </view>
      <view class="item" @tap="go('/pages/password/security')">
        <text class="label">找回密码（密保问题）</text>
        <text class="tiny muted">{{ hasSecurity ? '已设置，可修改' : '还没设置，建议现在设' }}</text>
        <text class="arrow">›</text>
      </view>
    </view>

    <view class="logout" @tap="logout">退出登录</view>
    <view class="ver">{{ appName }} v{{ version }}（{{ buildTag }}）· 离线版（无网络功能）</view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { store, currentShop, clearSession, loadSession } from '../../common/store'
import { settings } from '../../common/store'
import { SHOP_NAME } from '../../common/schema'
import { money, plainMoney, dt } from '../../common/format'
import { remainText } from '../../common/lock'

import { APP_VERSION, BUILD_TAG } from '../../common/version'
const version = APP_VERSION
const buildTag = BUILD_TAG
const lockEnabled = ref(true)
const lockInfo = ref({})
const lastExport = ref('')
const period = ref('today')
const metrics = ref({})
const hasSecurity = ref(false)

const shopName = computed(() => {
  const s = currentShop()
  return (s && s.name) || SHOP_NAME
})

// 登录页标题用门店名，这里也跟着店名走
const appName = computed(() => shopName.value + '会员')

const lockHint = computed(() => {
  const info = lockInfo.value || {}
  if (info.mode !== 'week') return '已关闭，打开 app 直接进入'
  if (!info.at) return '7 天内打开直接进入'
  if (info.expired) return '已超过 7 天，下次打开要输密码'
  return `上次输密码 ${dt(info.at).slice(5)}，${remainText(info.remainMs)}`
})

function refreshLock() {
  const info = settings.lockInfo()
  lockInfo.value = info
  lockEnabled.value = info.mode === 'week'
}

onShow(async () => {
  loadSession()
  refreshLock()
  hasSecurity.value = api.hasSecurity ? await api.hasSecurity() : false
  loadStats()
  try {
    const b = await api.backupStatus()
    lastExport.value = b && b.last_export_at ? `上次导出 ${b.last_export_at}（${b.days_since} 天前）` : ''
  } catch (e) {
    lastExport.value = ''
  }
})

function setPeriod(p) {
  period.value = p
  loadStats()
}

async function loadStats() {
  try {
    metrics.value = period.value === 'today' ? await api.statsToday() : await api.statsMonth()
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

function go(url) {
  uni.navigateTo({ url })
}

async function toggleLock(e) {
  const on = !!(e && e.detail && e.detail.value)
  await settings.setLockMode(on ? 'week' : 'off')
  refreshLock()
  uni.showToast({ title: on ? '已开启，7 天内直接进入' : '已关闭，打开 app 直接进入', icon: 'none' })
}

function logout() {
  uni.showModal({
    title: '退出登录',
    content: '退出后需要重新输入密码，数据不会删除。',
    confirmText: '退出',
    success: async (res) => {
      if (!res.confirm) return
      try {
        await api.logout()
      } catch (e) {
        // 退出失败也清本地
      }
      clearSession()
      uni.reLaunch({ url: '/pages/login/login' })
    }
  })
}
</script>

<style scoped>
.page { padding: 24rpx 32rpx 60rpx; }
.head { display: flex; align-items: center; background: linear-gradient(135deg, #1552b8, #1a6ff0); border-radius: 24rpx; padding: 32rpx; color: #fff; }
.logo { width: 104rpx; height: 104rpx; border-radius: 24rpx; background: #fff; margin-right: 24rpx; }
.name { font-size: 38rpx; font-weight: 700; }
.sub { font-size: 24rpx; opacity: 0.86; margin-top: 6rpx; }
.group { margin: 24rpx 0 0; padding: 8rpx 28rpx; }
.stats { margin-top: 24rpx; padding: 30rpx 32rpx; }
.stats-title { font-size: 32rpx; font-weight: 700; }
.seg { display: flex; background: #f4f6f9; border-radius: 12rpx; padding: 4rpx; }
.seg-item { padding: 0 22rpx; height: 56rpx; line-height: 56rpx; border-radius: 10rpx; font-size: 26rpx; color: #6b7280; }
.seg-item.active { background: #fff; color: #1a6ff0; font-weight: 600; }
.stat-num { font-size: 60rpx; font-weight: 700; letter-spacing: -1rpx; margin-top: 18rpx; }
.stat-row { display: flex; justify-content: space-between; margin: 22rpx 0 10rpx; }
.stat-item .n { font-size: 32rpx; font-weight: 700; }
.stat-item .l { font-size: 22rpx; color: #6b7280; }
.kv { display: flex; justify-content: space-between; padding: 12rpx 0; font-size: 29rpx; }
.k { color: #6b7280; }
.danger { color: #e5484d; }
.item { display: flex; justify-content: space-between; align-items: center; padding: 26rpx 0; border-bottom: 2rpx solid #f1f4f8; }
.item:last-child { border-bottom: none; }
.label { font-size: 31rpx; }
.arrow { color: #c3cad4; font-size: 34rpx; margin-left: 12rpx; }
.warn { color: #b45309; }
.logout { margin-top: 40rpx; height: 100rpx; line-height: 100rpx; text-align: center; border-radius: 20rpx; background: #fff; color: #dc2626; font-size: 32rpx; font-weight: 600; }
.ver { margin-top: 32rpx; text-align: center; font-size: 22rpx; color: #b6bec9; }
</style>
