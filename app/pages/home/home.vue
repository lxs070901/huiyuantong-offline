<template>
  <view class="page-pad">
    <view class="card head">
      <view class="between">
        <view class="grow">
          <view class="tiny muted">当前门店</view>
          <view class="shop-name ellipsis">{{ shopName }}</view>
        </view>
        <image class="head-logo" src="/static/logo.png" mode="aspectFit" />
      </view>

      <view class="search row">
        <text class="search-icon">⌕</text>
        <input
          class="search-input grow"
          v-model="keyword"
          confirm-type="search"
          placeholder="姓名 / 手机号 / 车牌"
          placeholder-class="ph"
          @confirm="doSearch"
        />
        <view class="search-btn" @tap="doSearch">搜索</view>
      </view>
    </view>

    <view class="big-actions">
      <view class="big-btn blue" @tap="go('/pages/member/edit')">
        <text class="big-icon">＋</text>
        <text class="big-text">会员开卡</text>
      </view>
      <view class="big-btn green" @tap="go('/pages/cards/list')">
        <text class="big-icon">¥</text>
        <text class="big-text">充值划卡</text>
      </view>
    </view>

    <view class="section-title between">
      <text>今日流水</text>
      <text class="tiny muted" @tap="go('/pages/transactions/list')">查看全部 ›</text>
    </view>
    <view class="card" v-if="todayTx.length">
      <view class="tx-mini" v-for="t in todayTx" :key="t.id" @tap="openMember(t.member_id)">
        <view class="grow">
          <view class="bold small">{{ t.member_name || '会员' }}<text v-if="t.service_name" class="tiny muted"> · {{ t.service_name }}</text></view>
          <view class="tiny muted">{{ timeOnly(t.created_at) }} · {{ typeLabel(t.type) }}</view>
        </view>
        <view class="tx-right">
          <view v-if="t.times_delta" class="bold small" :class="t.times_delta > 0 ? 'success' : 'danger'">{{ t.times_delta > 0 ? '+' : '' }}{{ t.times_delta }} 次</view>
          <view v-if="t.paid_cents" class="bold small">{{ money(t.paid_cents) }}</view>
        </view>
      </view>
      <view class="tx-foot between tiny muted">
        <text>今日收款 {{ money(overview.receive && overview.receive.total_cents) }}</text>
        <text>{{ overview.consume_count || 0 }} 笔消费 · 划卡 {{ overview.times_used || 0 }} 次</text>
      </view>
    </view>
    <view class="card empty" v-else>今天还没有流水</view>

    <view class="section-title">最近会员</view>
    <view class="card" v-if="recent.length">
      <view class="member-row" v-for="m in recent" :key="m.id" @tap="openMember(m.id)">
        <view class="avatar">{{ (m.name || '?').slice(0, 1) }}</view>
        <view class="grow">
          <view class="bold">{{ m.name }}</view>
          <view class="tiny muted">{{ (m.plates_list || []).join(' / ') || '未登记车牌' }} · {{ m.phone }}</view>
        </view>
        <view class="tiny muted">{{ cardSummary(m) }}</view>
      </view>
    </view>
    <view class="card empty" v-else>还没有会员，点上方「会员开卡」建档</view>

    <view class="foot muted tiny center" @tap="go('/pages/mine/mine')">
      上次导出备份：{{ exportText }}
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { api } from '../../api'
import { store, loadSession, isLogin, currentShop } from '../../common/store'
import { money, typeLabel, today } from '../../common/format'

const keyword = ref('')
const overview = ref({})
const recent = ref([])
const todayTx = ref([])
const exportText = ref('还没有导出过')

const shopName = computed(() => {
  const s = currentShop()
  return (s && s.name) || (store.shops[0] && store.shops[0].name) || '门店'
})

async function load() {
  try {
    await loadOnce()
  } catch (e) {
    // 冷启动时首页可能比本地库先准备好，隔一会儿补一次，避免整页空着
    await new Promise((r) => setTimeout(r, 400))
    try {
      await loadOnce()
    } catch (err) {
      uni.showToast({ title: (err && err.message) || '数据加载失败', icon: 'none' })
    }
  }
}

async function loadOnce() {
  // 四块数据各自加载，任何一块出错都不该把整页打成空白
  const [stats, members, backup, txs] = await Promise.allSettled([
    api.statsToday(),
    api.members('', 1, 5),
    api.backupStatus(),
    api.transactions(today(), '', 1, 5)
  ])
  if (stats.status === 'fulfilled') overview.value = stats.value || {}
  if (members.status === 'fulfilled') recent.value = (members.value && members.value.list) || []
  if (txs.status === 'fulfilled') todayTx.value = (txs.value && txs.value.list) || []
  if (backup.status === 'fulfilled') {
    const b = backup.value || {}
    exportText.value = b.last_export_at ? `${b.last_export_at}（${b.days_since} 天前）` : '还没有导出过'
  }
  const failed = [stats, members, backup, txs].find((r) => r.status === 'rejected')
  if (failed) uni.showToast({ title: failed.reason && failed.reason.message ? failed.reason.message : '数据加载失败', icon: 'none' })
}

onShow(() => {
  loadSession()
  if (!isLogin()) {
    uni.reLaunch({ url: '/pages/login/login' })
    return
  }
  uni.setNavigationBarTitle({ title: shopName.value })
  load()
})

onPullDownRefresh(async () => {
  await load()
  uni.stopPullDownRefresh()
})

function cardSummary(m) {
  const parts = []
  if (m.remain_times) parts.push(`次卡 ${m.remain_times} 次`)
  if (m.balance_cents) parts.push(`余额 ¥${(m.balance_cents / 100).toFixed(2)}`)
  return parts.length ? parts.join(' · ') : '无有效卡'
}

function doSearch() {
  const k = keyword.value.trim()
  if (!k) {
    uni.showToast({ title: '请输入姓名、手机号或车牌', icon: 'none' })
    return
  }
  uni.navigateTo({ url: `/pages/search/search?keyword=${encodeURIComponent(k)}` })
}

function go(url) {
  uni.navigateTo({ url })
}

function timeOnly(text) {
  return String(text || '').slice(11, 16)
}

function openMember(id) {
  if (!id) return
  uni.navigateTo({ url: `/pages/member/detail?id=${id}` })
}
</script>

<style scoped>
.head { padding: 28rpx 32rpx 32rpx; }
.shop { margin-top: 4rpx; }
.shop-name { font-size: 40rpx; font-weight: 700; max-width: 420rpx; }
.caret { margin-left: 8rpx; color: #6b7280; font-size: 30rpx; }
.search { margin-top: 28rpx; background: #f5f7fa; border-radius: 999rpx; padding: 10rpx 12rpx 10rpx 28rpx; }
.search-icon { font-size: 36rpx; color: #94a3b8; margin-right: 12rpx; }
.search-input { height: 72rpx; font-size: 30rpx; }
.search-btn { height: 72rpx; line-height: 72rpx; padding: 0 32rpx; border-radius: 999rpx; background: #1a6ff0; color: #fff; font-size: 28rpx; font-weight: 600; }
.ph { color: #b6bec9; }

.quick { display: flex; margin: 24rpx 32rpx 0; background: #fff; border-radius: 24rpx; padding: 28rpx 8rpx; box-shadow: 0 2rpx 16rpx rgba(17, 24, 39, 0.05); }
.quick-item { flex: 1; text-align: center; }
.q-icon { width: 84rpx; height: 84rpx; line-height: 84rpx; border-radius: 24rpx; margin: 0 auto 12rpx; font-size: 36rpx; font-weight: 700; }
.q-icon.blue { background: #eaf1ff; color: #1a6ff0; }
.q-icon.green { background: #e8f7ee; color: #16a34a; }
.q-icon.orange { background: #fff2e6; color: #ea8a1f; }
.q-text { font-size: 26rpx; color: #374151; }

.metrics { display: flex; flex-wrap: wrap; }
.metric { width: 50%; padding: 12rpx 0; }
.m-num { font-size: 44rpx; font-weight: 700; color: #111827; letter-spacing: -0.5rpx; }
.m-label { font-size: 24rpx; color: #6b7280; margin-top: 4rpx; }

.tx-mini { display: flex; align-items: center; padding: 20rpx 0; border-bottom: 2rpx solid #f1f4f8; }
.tx-mini:last-child { border-bottom: none; }
.tx-right { text-align: right; }
.tx-foot { padding-top: 18rpx; border-top: 2rpx solid #f1f4f8; margin-top: 6rpx; }
.small { font-size: 28rpx; }
.success { color: #16a34a; }
.danger { color: #e5484d; }
.member-row { display: flex; align-items: center; padding: 22rpx 0; border-bottom: 2rpx solid #f1f4f8; }
.member-row:last-child { border-bottom: none; }
.avatar { width: 76rpx; height: 76rpx; border-radius: 50%; background: #eaf1ff; color: #1a6ff0; text-align: center; line-height: 76rpx; font-weight: 700; margin-right: 20rpx; }
.head-logo { width: 96rpx; height: 96rpx; border-radius: 22rpx; display: block; margin-left: 16rpx; }
.shop-name { font-size: 44rpx; font-weight: 700; margin-top: 6rpx; }
.big-actions { display: flex; gap: 24rpx; margin: 28rpx 32rpx 0; }
.big-btn { flex: 1; height: 168rpx; border-radius: 24rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff; }
.big-btn.blue { background: #1a6ff0; }
.big-btn.green { background: #16a34a; }
.big-icon { font-size: 52rpx; font-weight: 700; line-height: 1.1; }
.big-text { font-size: 30rpx; font-weight: 600; margin-top: 8rpx; }
.foot { margin: 40rpx 32rpx 8rpx; }
</style>
