<template>
  <view class="page" v-if="service">
    <view class="card">
      <view class="between title-row">
        <text class="h">确认消费</text>
        <text class="badge" :class="payMode === 'cash' ? 'badge-gray' : 'badge-blue'">{{ payMode === 'cash' ? '现金收款' : '划卡扣款' }}</text>
      </view>
      <view class="divider" style="margin: 24rpx 0"></view>
      <view class="kv"><text class="k">会员</text><text class="v">{{ member.name }} · {{ member.phone }}</text></view>
      <view class="kv"><text class="k">服务项目</text><text class="v">{{ service.name }}</text></view>
      <view class="kv" v-if="payMode === 'card'"><text class="k">卡</text><text class="v">{{ card.card_type_name }}</text></view>
      <view class="kv" v-if="payMode === 'card'">
        <text class="k">{{ service.cost_times > 0 ? '扣次' : '扣款' }}</text>
        <text class="v">{{ service.cost_times > 0 ? service.cost_times + ' 次' : money(service.price_cents) }}</text>
      </view>
      <view class="kv"><text class="k">收款</text><text class="v">{{ payMode === 'cash' ? money(service.price_cents) : '¥0.00（划卡）' }}</text></view>
      <view class="divider" style="margin: 24rpx 0"></view>
      <view class="kv" v-if="payMode === 'card' && service.cost_times > 0 && card.kind === 'year'">
        <text class="k">剩余次数</text>
        <text class="v bold primary">年卡不限次，不扣次数</text>
      </view>
      <view class="kv" v-if="payMode === 'card' && service.cost_times > 0 && card.kind !== 'year'">
        <text class="k">剩余次数</text>
        <text class="v"><text class="muted">{{ card.remain_times }}</text> → <text class="bold primary">{{ card.remain_times - service.cost_times }}</text> 次</text>
      </view>
      <view class="kv" v-if="payMode === 'card' && service.cost_times === 0">
        <text class="k">卡内余额</text>
        <text class="v"><text class="muted">{{ plainMoney(card.balance_cents) }}</text> → <text class="bold primary">{{ plainMoney(card.balance_cents - service.price_cents) }}</text> 元</text>
      </view>
    </view>

    <view class="warn" v-if="payMode === 'card'">扣次 / 扣款提交后立即生效，错账请用「冲正」处理，不能删除流水。</view>

    <view class="btn-primary fixed" :class="{ disabled: loading }" @tap="submit">
      {{ loading ? '提交中…' : (payMode === 'cash' ? '确认收款' : '确认扣款') }}
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { money, plainMoney } from '../../common/format'

const member = ref({})
const card = ref(null)
const service = ref(null)
const payMode = ref('card')
const loading = ref(false)

onLoad(async (q) => {
  payMode.value = q.pay_mode === 'cash' ? 'cash' : 'card'
  try {
    const [detail, svcList] = await Promise.all([api.member(Number(q.member_id)), api.services()])
    member.value = detail.member || detail
    card.value = (detail.cards || []).find((c) => c.id === Number(q.card_id)) || null
    service.value = ((svcList && svcList.list) || []).find((s) => s.id === Number(q.service_id)) || null
    if (!service.value) uni.showToast({ title: '数据已变化，请返回重选', icon: 'none' })
    else if (payMode.value === 'card' && !card.value) uni.showToast({ title: '数据已变化，请返回重选', icon: 'none' })
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
})

async function submit() {
  if (loading.value) return
  loading.value = true
  try {
    const res = await api.consume(card.value ? card.value.id : 0, {
      service_id: service.value.id,
      pay_mode: payMode.value,
      member_id: member.value && member.value.id
    })
    const q = [
      'mode=consume',
      `service=${encodeURIComponent(service.value.name)}`,
      `pay_mode=${payMode.value}`,
      `times=${res.times_used || 0}`,
      `remain=${(res.card && res.card.remain_times) || 0}`,
      `balance_used=${res.balance_used_cents || 0}`,
      `balance=${(res.card && res.card.balance_cents) || 0}`,
      `paid=${service.value.price_cents}`,
      `kind=${card.value ? card.value.kind : ''}`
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
.page { padding: 24rpx 32rpx; }
.h { font-size: 36rpx; font-weight: 700; }
.kv { display: flex; justify-content: space-between; padding: 14rpx 0; font-size: 30rpx; }
.k { color: #6b7280; flex-shrink: 0; margin-right: 24rpx; }
.v { text-align: right; max-width: 62%; }
.warn { margin: 24rpx 8rpx; font-size: 24rpx; color: #b45309; line-height: 1.6; }
.fixed { position: fixed; left: 32rpx; right: 32rpx; bottom: calc(32rpx + env(safe-area-inset-bottom)); }
</style>
