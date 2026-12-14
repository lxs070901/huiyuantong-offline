<template>
  <view class="page-pad">
    <view class="tabs">
      <view class="tab" :class="{ active: period === 'today' }" @tap="setPeriod('today')">今日</view>
      <view class="tab" :class="{ active: period === 'month' }" @tap="setPeriod('month')">本月</view>
    </view>

    <view class="card hero">
        <view class="tiny muted">{{ period === 'today' ? '今日收款' : '本月收款' }} · {{ shopName }}</view>
        <view class="big-num">{{ money(metrics.receive && metrics.receive.total_cents) }}</view>
        <view class="row sub-row">
          <view class="sub-item"><text class="n">{{ metrics.consume_count || 0 }}</text><text class="l">消费笔数</text></view>
          <view class="sub-item"><text class="n">{{ metrics.card_consume_count || 0 }}</text><text class="l">划卡笔数</text></view>
          <view class="sub-item"><text class="n">{{ metrics.times_used || 0 }}</text><text class="l">扣次合计</text></view>
          <view class="sub-item"><text class="n">{{ plainMoney(metrics.balance_used_cents) }}</text><text class="l">扣款(元)</text></view>
        </view>
      </view>

      <view class="section-title">收款构成</view>
      <view class="card">
        <view class="kv"><text class="k">开卡收款</text><text class="v">{{ money(metrics.receive && metrics.receive.open_card_cents) }}</text></view>
        <view class="kv"><text class="k">充值收款</text><text class="v">{{ money(metrics.receive && metrics.receive.recharge_cents) }}</text></view>
        <view class="kv"><text class="k">现金消费</text><text class="v">{{ money(metrics.receive && metrics.receive.cash_consume_cents) }}</text></view>
        <view class="kv"><text class="k">冲正（负）</text><text class="v danger">{{ money(metrics.receive && metrics.receive.refund_cents) }}</text></view>
        <view class="divider" style="margin: 16rpx 0"></view>
        <view class="kv"><text class="k bold">合计</text><text class="v bold primary">{{ money(metrics.receive && metrics.receive.total_cents) }}</text></view>
      </view>


  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { store, currentShop, loadSession } from '../../common/store'
import { money, plainMoney } from '../../common/format'

const period = ref('today')
const metrics = ref({})
const shopName = computed(() => (currentShop() || {}).name || '')

onShow(() => {
  loadSession()
  load()
})

function setPeriod(p) {
  period.value = p
  load()
}

async function load() {
  try {
    metrics.value = period.value === 'today' ? await api.statsToday() : await api.statsMonth()
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}
</script>

<style scoped>
.tabs { display: flex; background: #fff; border-radius: 18rpx; padding: 6rpx; margin-bottom: 24rpx; }
.tab { padding: 0 28rpx; height: 72rpx; line-height: 72rpx; border-radius: 12rpx; font-size: 28rpx; color: #6b7280; }
.tab.active { background: #eef4ff; color: #1a6ff0; font-weight: 600; }
.spacer { flex: 1; }
.hero { padding: 36rpx 32rpx; }
.big-num { font-size: 64rpx; font-weight: 700; letter-spacing: -1rpx; margin: 8rpx 0 24rpx; }
.sub-row { justify-content: space-between; }
.sub-item { display: flex; flex-direction: column; }
.sub-item .n { font-size: 34rpx; font-weight: 700; }
.sub-item .l { font-size: 22rpx; color: #6b7280; }
.kv { display: flex; justify-content: space-between; padding: 14rpx 0; font-size: 30rpx; }
.k { color: #6b7280; }
.shop-row { display: flex; align-items: center; margin: 0 0 16rpx; padding: 26rpx 28rpx; }
.shop-amount { font-size: 34rpx; font-weight: 700; color: #111827; }
</style>
