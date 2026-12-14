<template>
  <view class="page">
    <view class="card" v-if="!member">
      <view class="field-label">先找会员</view>
      <view class="row">
        <input class="input grow" v-model="keyword" confirm-type="search" placeholder="车牌 / 手机号后四位 / 姓名" @confirm="search" />
        <view class="mini" @tap="search">查找</view>
      </view>
      <view v-if="results.length" class="results">
        <view class="res-row" v-for="m in results" :key="m.id" @tap="pick(m)">
          <view class="grow">
            <view class="bold">{{ m.name }}</view>
            <view class="tiny muted">{{ m.phone }} {{ (m.plates_list || []).join(' / ') }}</view>
          </view>
          <text class="tiny primary">选择</text>
        </view>
      </view>
      <view class="empty" v-else-if="searched">没有找到，先去首页给他建档</view>
    </view>

    <template v-else>
      <view class="card member-line">
        <view class="avatar">{{ (member.name || '?').slice(0, 1) }}</view>
        <view class="grow">
          <view class="bold">{{ member.name }}</view>
          <view class="tiny muted">{{ member.phone }}<text v-if="(member.plates_list || []).length"> · {{ (member.plates_list || []).join(' / ') }}</text></view>
        </view>
      </view>

      <view class="section-title">卡类型</view>
      <view class="kinds">
        <view class="kind" :class="{ active: kind === 'count' }" @tap="setKind('count')">
          <view class="kind-name">计次卡</view>
          <view class="tiny muted">洗一次扣一次</view>
        </view>
        <view class="kind" :class="{ active: kind === 'balance' }" @tap="setKind('balance')">
          <view class="kind-name">储值卡</view>
          <view class="tiny muted">从余额里扣钱</view>
        </view>
      </view>

      <view class="section-title">收款</view>
      <view class="card">
        <view class="field-label">开卡金额（元）</view>
        <input class="input" v-model="paidYuan" type="digit" placeholder="顾客实际付了多少钱" />

        <template v-if="kind === 'count'">
          <view class="field-label">洗车次数</view>
          <input class="input" v-model="times" type="number" placeholder="这张卡包含多少次" />
          <view class="field-label">有效期（天）</view>
          <input class="input" v-model="days" type="number" placeholder="不填则为长期有效" />
        </template>

        <template v-else>
          <view class="field-label">赠送金额（元，选填）</view>
          <input class="input" v-model="giftYuan" type="digit" placeholder="充 500 送 100 就填 100" />
        </template>

        <view class="field-label">收款方式</view>
        <view class="seg">
          <view class="seg-item" v-for="p in pays" :key="p.v" :class="{ active: payMethod === p.v }" @tap="payMethod = p.v">{{ p.label }}</view>
        </view>
        <view class="field-label">备注（选填）</view>
        <input class="input" v-model="remark" maxlength="60" placeholder="如活动价、赠送说明" />
      </view>

      <view class="sum-line">顾客到手：<text class="bold">{{ summary }}</text></view>

      <view class="btn-primary submit" :class="{ disabled: loading }" @tap="submit">{{ loading ? '提交中…' : '确认开卡' }}</view>
    </template>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { plainMoney, toCents } from '../../common/format'

const member = ref(null)
const keyword = ref('')
const results = ref([])
const searched = ref(false)
const kind = ref('count')
const paidYuan = ref('')
const times = ref('')
const days = ref('')
const giftYuan = ref('')
const payMethod = ref('cash')
const remark = ref('')
const loading = ref(false)
const pays = [{ v: 'cash', label: '现金' }, { v: 'wechat', label: '微信' }, { v: 'alipay', label: '支付宝' }]

const summary = computed(() => {
  if (kind.value === 'count') {
    const t = Number(times.value || 0)
    return t > 0 ? t + ' 次' : '—'
  }
  const add = toCents(paidYuan.value || 0)
  const gift = toCents(giftYuan.value || 0)
  const total = (isFinite(add) ? add : 0) + (isFinite(gift) ? gift : 0)
  return total > 0 ? '余额 ¥' + plainMoney(total) : '—'
})

onLoad(async (q) => {
  if (q.member_id) {
    try {
      const d = await api.member(Number(q.member_id))
      member.value = d.member || d
    } catch (e) {
      uni.showToast({ title: e.message, icon: 'none' })
    }
  }
})

async function search() {
  if (!keyword.value.trim()) return
  try {
    const d = await api.members(keyword.value.trim(), 1, 10)
    results.value = d.list || []
    searched.value = true
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

function pick(m) {
  member.value = m
  results.value = []
}

function setKind(k) {
  kind.value = k
}

async function submit() {
  if (loading.value) return
  if (!member.value) {
    uni.showToast({ title: '请先选择会员', icon: 'none' })
    return
  }
  if (paidYuan.value === '' || !isFinite(toCents(paidYuan.value))) {
    uni.showToast({ title: '请输入开卡金额', icon: 'none' })
    return
  }
  const paid = toCents(paidYuan.value)
  const payload = {
    member_id: member.value.id,
    kind: kind.value,
    paid_cents: paid,
    pay_method: payMethod.value,
    remark: remark.value.trim()
  }
  if (kind.value === 'count') {
    payload.times = Number(times.value || 0)
    payload.valid_days = Number(days.value || 0)
    if (!payload.times) {
      uni.showToast({ title: '请输入洗车次数', icon: 'none' })
      return
    }
  } else {
    payload.add_cents = paid
    payload.gift_cents = giftYuan.value === '' ? 0 : toCents(giftYuan.value)
    if (!isFinite(payload.gift_cents) || payload.gift_cents < 0) {
      uni.showToast({ title: '赠送金额不正确', icon: 'none' })
      return
    }
  }
  loading.value = true
  try {
    const res = await api.openCardDirect(payload)
    const card = res.card || {}
    const q = [
      'mode=open',
      'card_type=' + encodeURIComponent(card.card_type_name || ''),
      'paid=' + paid,
      'pay=' + payMethod.value,
      'remain=' + (card.remain_times || 0),
      'balance=' + (card.balance_cents || 0),
      'kind=' + kind.value
    ].join('&')
    uni.redirectTo({ url: '/pages/consume/success?' + q })
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.page { padding: 24rpx 32rpx 60rpx; }
.member-line { display: flex; align-items: center; margin: 0; }
.avatar { width: 76rpx; height: 76rpx; border-radius: 50%; background: #eaf1ff; color: #1a6ff0; text-align: center; line-height: 76rpx; font-weight: 700; margin-right: 20rpx; }
.kinds { display: flex; justify-content: space-between; }
.kind { box-sizing: border-box; width: 48.5%; background: #fff; border-radius: 20rpx; padding: 26rpx 24rpx; border: 3rpx solid transparent; }
.kind.active { border-color: #1a6ff0; background: #f6f9ff; }
.kind-name { font-size: 32rpx; font-weight: 600; margin-bottom: 6rpx; }
.seg { display: flex; background: #eef1f5; border-radius: 16rpx; padding: 6rpx; }
.seg-item { flex: 1; height: 76rpx; line-height: 76rpx; text-align: center; border-radius: 12rpx; font-size: 28rpx; color: #6b7280; }
.seg-item.active { background: #fff; color: #1a6ff0; font-weight: 600; }
.mini { margin-left: 16rpx; height: 96rpx; line-height: 96rpx; padding: 0 30rpx; border-radius: 16rpx; background: #1a6ff0; color: #fff; font-size: 28rpx; }
.res-row { display: flex; align-items: center; padding: 20rpx 0; border-top: 2rpx solid #f1f4f8; }
.sum-line { margin: 24rpx 8rpx 0; font-size: 28rpx; color: #4b5563; }
.sum-line .bold { color: #1a6ff0; font-size: 34rpx; }
.submit { margin-top: 28rpx; }
</style>
