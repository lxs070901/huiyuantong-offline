<template>
  <view class="page" v-if="card">
    <view class="card">
      <view class="between">
        <view>
          <view class="bold" style="font-size: 34rpx">{{ card.card_type_name }}</view>
          <view class="tiny muted">{{ card.kind === 'year' ? '年卡' : card.kind === 'count' ? '计次卡' : '储值卡' }}</view>
        </view>
        <view class="right">
          <view class="cur-num">{{ card.kind === 'count' ? card.remain_times + ' 次' : card.kind === 'year' ? '不限次' : plainMoney(card.balance_cents) + ' 元' }}</view>
          <view class="tiny muted">当前剩余</view>
        </view>
      </view>
    </view>

    <template v-if="card.kind === 'count'">
      <view class="section-title">续次</view>
      <view class="card">
        <view class="chips" v-if="countTypes.length">
          <view class="chip" v-for="ct in countTypes" :key="ct.id" @tap="pickSpec(ct)">{{ ct.name }} · {{ ct.total_times }} 次 / {{ money(ct.price_cents) }}</view>
        </view>
        <view class="field-label">本次增加次数</view>
        <input class="input" v-model="addTimes" type="number" placeholder="如 10" />
        <view class="field-label">实收金额（元）</view>
        <input class="input" v-model="paidYuan" type="digit" placeholder="默认按卡种价格或 0" />
      </view>
    </template>

    <template v-else-if="card.kind === 'year'">
      <view class="section-title">续期</view>
      <view class="card">
        <view class="tiny muted" style="margin-bottom: 16rpx">
          {{ card.expire_at ? '现在到期 ' + dt(card.expire_at) : '现在长期有效' }}，续期从到期日往后加
        </view>
        <view class="field-label">本次增加天数</view>
        <input class="input" v-model="addDays" type="number" placeholder="如 365" />
        <view class="field-label">实收金额（元）</view>
        <input class="input" v-model="paidYuan" type="digit" placeholder="默认 0" />
      </view>
    </template>

    <template v-else>
      <view class="section-title">充值</view>
      <view class="card">
        <view class="field-label">充值金额（元）</view>
        <input class="input" v-model="addYuan" type="digit" placeholder="如 500" />
        <view class="field-label">赠送金额（元，选填）</view>
        <input class="input" v-model="giftYuan" type="digit" placeholder="如 50，会一起进卡余额" />
        <view class="field-label">实收金额（元）</view>
        <input class="input" v-model="paidYuan" type="digit" placeholder="默认等于充值金额" />
      </view>
    </template>

    <view class="section-title">收款方式</view>
    <view class="card">
      <view class="seg">
        <view class="seg-item" v-for="p in pays" :key="p.v" :class="{ active: payMethod === p.v }" @tap="payMethod = p.v">{{ p.label }}</view>
      </view>
      <view class="field-label">备注（选填）</view>
      <input class="input" v-model="remark" maxlength="60" placeholder="如 充 500 送 50" />
    </view>

    <view class="btn-primary submit" :class="{ disabled: loading }" @tap="submit">{{ loading ? '提交中…' : '确认充值' }}</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { money, plainMoney, toCents, dt } from '../../common/format'

const card = ref(null)
const countTypes = ref([])
const addTimes = ref('')
const addDays = ref('')
const addYuan = ref('')
const giftYuan = ref('')
const paidYuan = ref('')
const payMethod = ref('cash')
const remark = ref('')
const loading = ref(false)
const pays = [{ v: 'cash', label: '现金' }, { v: 'wechat', label: '微信' }, { v: 'alipay', label: '支付宝' }]

onLoad(async (q) => {
  try {
    const [detail, types] = await Promise.all([api.member(Number(q.member_id)), api.cardTypes()])
    card.value = (detail.cards || []).find((c) => c.id === Number(q.card_id)) || null
    if (!card.value) {
      uni.showToast({ title: '卡不存在或已变化', icon: 'none' })
      return
    }
    countTypes.value = ((types && types.list) || []).filter((c) => c.kind === 'count' && c.status !== 0)
    if (card.value.kind === 'count') addTimes.value = '10'
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
})

function pickSpec(ct) {
  addTimes.value = String(ct.total_times)
  paidYuan.value = plainMoney(ct.price_cents)
}

async function submit() {
  if (loading.value || !card.value) return
  const payload = { pay_method: payMethod.value, remark: remark.value.trim() }
  if (card.value.kind === 'count') {
    const times = Number(addTimes.value)
    if (!Number.isInteger(times) || times <= 0 || times > 9999) {
      uni.showToast({ title: '请输入 1–9999 的整数次数', icon: 'none' })
      return
    }
    payload.add_times = times
    payload.paid_cents = paidYuan.value === '' ? 0 : toCents(paidYuan.value)
  } else if (card.value.kind === 'year') {
    const days = Number(addDays.value)
    if (!Number.isInteger(days) || days <= 0 || days > 3650) {
      uni.showToast({ title: '请输入 1–3650 天的续期天数', icon: 'none' })
      return
    }
    payload.add_days = days
    payload.paid_cents = paidYuan.value === '' ? 0 : toCents(paidYuan.value)
  } else {
    const add = toCents(addYuan.value || 0)
    const gift = toCents(giftYuan.value || 0)
    if (!add || add <= 0) {
      uni.showToast({ title: '请输入充值金额', icon: 'none' })
      return
    }
    payload.add_cents = add
    payload.gift_cents = gift > 0 ? gift : 0
    payload.paid_cents = paidYuan.value === '' ? add : toCents(paidYuan.value)
  }
  loading.value = true
  try {
    const res = await api.rechargeCard(card.value.id, payload)
    const c = res.card || {}
    const q = [
      'mode=recharge',
      `card_type=${encodeURIComponent(card.value.card_type_name || '')}`,
      `paid=${payload.paid_cents}`,
      `pay=${payload.pay_method}`,
      `remain=${c.remain_times || 0}`,
      `balance=${c.balance_cents || 0}`,
      `kind=${card.value.kind}`,
      `added_times=${payload.add_times || 0}`,
      `added_cents=${payload.add_cents || 0}`,
      `gift=${payload.gift_cents || 0}`
    ].join('&')
    uni.redirectTo({ url: `/pages/consume/success?${q}` })
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.page { padding: 24rpx 32rpx 60rpx; }
.cur-num { font-size: 44rpx; font-weight: 700; color: #1a6ff0; text-align: right; }
.right { text-align: right; }
.chips { display: flex; flex-wrap: wrap; margin-bottom: 8rpx; }
.chip { padding: 14rpx 22rpx; border-radius: 999rpx; background: #eef4ff; color: #1a6ff0; font-size: 25rpx; margin: 0 14rpx 14rpx 0; }
.seg { display: flex; background: #eef1f5; border-radius: 16rpx; padding: 6rpx; }
.seg-item { flex: 1; height: 76rpx; line-height: 76rpx; text-align: center; border-radius: 12rpx; font-size: 28rpx; color: #6b7280; }
.seg-item.active { background: #fff; color: #1a6ff0; font-weight: 600; }
.submit { margin-top: 40rpx; }
</style>
