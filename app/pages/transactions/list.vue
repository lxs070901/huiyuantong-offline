<template>
  <view class="page-pad">
    <view class="card filters">
      <view class="row">
        <picker mode="date" :value="date" @change="onDate">
          <view class="date">{{ date }} ⌄</view>
        </picker>
        <view class="grow"></view>
        <view class="sum">收款 <text class="bold primary">{{ money(summary && summary.receive && summary.receive.total_cents) }}</text></view>
      </view>
      <scroll-view scroll-x class="chips">
        <view
          class="chip"
          v-for="t in types"
          :key="t.v"
          :class="{ active: type === t.v }"
          @tap="setType(t.v)"
        >{{ t.label }}</view>
      </scroll-view>
    </view>

    <view v-if="!list.length" class="empty">这一天没有流水</view>
    <view class="card" v-else>
      <view class="tx" v-for="t in list" :key="t.id" @tap="openMember(t)">
        <view class="grow">
          <view class="row">
            <text class="bold">{{ t.member_name || '会员' }}</text>
            <text class="badge badge-gray" style="margin-left: 12rpx">{{ typeLabel(t.type) }}</text>
            <text v-if="t.service_name" class="tiny muted" style="margin-left: 10rpx">{{ t.service_name }}</text>
          </view>
          <view class="tiny muted">{{ dt(t.created_at) }} · {{ payText(t) }}<text v-if="t.card_type_name"> · {{ t.card_type_name }}</text></view>
        </view>
        <view class="right">
          <view v-if="t.times_delta" class="bold" :class="t.times_delta > 0 ? 'success' : 'danger'">{{ t.times_delta > 0 ? '+' : '' }}{{ t.times_delta }} 次</view>
          <view v-if="t.amount_cents" class="bold" :class="txFlow(t).cls">{{ txFlow(t).text }}</view>
          <view v-if="t.paid_cents > 0" class="tiny muted">实收 {{ money(t.paid_cents) }}</view>
        </view>
      </view>
    </view>

    <view v-if="list.length < total" class="load-more" @tap="more">加载更多</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { money, dt, typeLabel, payLabel, today, txFlow } from '../../common/format'

const date = ref(today())
const type = ref('')
const list = ref([])
const total = ref(0)
const summary = ref({})
const page = ref(1)
const types = [
  { v: '', label: '全部' },
  { v: 'open_card', label: '开卡' },
  { v: 'recharge', label: '充值/续次' },
  { v: 'consume', label: '消费' },
  { v: 'refund', label: '冲正' }
]

onShow(() => load())

function payText(t) {
  if (t.remark && String(t.remark).includes('旧系统导入')) return '导入'
  return payLabel(t.pay_method)
}

function onDate(e) {
  date.value = e.detail.value
  load()
}

function setType(t) {
  type.value = t
  load()
}

async function load() {
  page.value = 1
  try {
    const d = await api.transactions(date.value, type.value, 1, 50)
    list.value = d.list || []
    total.value = d.total || 0
    summary.value = d.summary || {}
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

async function more() {
  page.value += 1
  try {
    const d = await api.transactions(date.value, type.value, page.value, 50)
    list.value = list.value.concat(d.list || [])
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

function openMember(t) {
  if (t.member_id) uni.navigateTo({ url: `/pages/member/detail?id=${t.member_id}` })
}
</script>

<style scoped>
.filters { padding: 24rpx 28rpx; margin-bottom: 20rpx; }
.date { font-size: 30rpx; font-weight: 600; padding: 8rpx 0; }
.sum { font-size: 26rpx; color: #6b7280; }
.chips { white-space: nowrap; margin-top: 16rpx; }
.chip { display: inline-block; padding: 10rpx 24rpx; border-radius: 999rpx; background: #f2f4f7; color: #6b7280; font-size: 25rpx; margin-right: 14rpx; }
.chip.active { background: #eef4ff; color: #1a6ff0; font-weight: 600; }
.tx { display: flex; padding: 22rpx 0; border-bottom: 2rpx solid #f1f4f8; }
.tx:last-child { border-bottom: none; }
.right { text-align: right; margin-left: 16rpx; }
.load-more { text-align: center; color: #1a6ff0; font-size: 28rpx; padding: 24rpx 0; }
</style>
