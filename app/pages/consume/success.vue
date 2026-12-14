<template>
  <view class="wrap">
    <view class="icon">✓</view>
    <view class="title">{{ title }}</view>
    <view class="sub">{{ subtitle }}</view>

    <view class="card info">
      <view class="kv" v-for="(row, i) in rows" :key="i">
        <text class="k">{{ row.k }}</text>
        <text class="v" :class="row.strong ? 'bold primary' : ''">{{ row.v }}</text>
      </view>
    </view>

    <view class="btn-primary" @tap="backHome">返回首页</view>
    <view class="link" @tap="back">继续操作</view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { money, plainMoney } from '../../common/format'

const q = ref({})

onLoad((query) => {
  q.value = query
})

const mode = computed(() => q.value.mode || 'consume')

const title = computed(() => ({
  consume: '消费成功',
  open: '开卡成功',
  recharge: '充值成功'
})[mode.value] || '操作成功')

const subtitle = computed(() => {
  const v = q.value
  if (mode.value === 'consume') {
    if (v.pay_mode === 'cash') return '已记录现金消费'
    return v.kind === 'year' ? '年卡记账，不扣次数' : '已按卡扣减'
  }
  if (mode.value === 'open') return '卡已开好，可以马上消费'
  if (mode.value === 'recharge') return '已到账'
  return ''
})

const rows = computed(() => {
  const v = q.value
  const list = []
  if (mode.value === 'consume') {
    list.push({ k: '服务项目', v: decodeURIComponent(v.service || '') })
    list.push({ k: '收款方式', v: v.pay_mode === 'cash' ? '现金' : '划卡（实收 0）' })
    if (Number(v.times) > 0) {
      list.push({ k: '本次扣次', v: v.times + ' 次' })
      if (v.kind === 'year') list.push({ k: '剩余次数', v: '年卡不限次', strong: true })
      else list.push({ k: '剩余次数', v: v.remain + ' 次', strong: true })
    }
    if (Number(v.balance_used) > 0) {
      list.push({ k: '本次扣款', v: money(v.balance_used) })
      list.push({ k: '卡内余额', v: plainMoney(v.balance) + ' 元', strong: true })
    }
    if (v.pay_mode === 'cash') list.push({ k: '实收', v: money(v.paid), strong: true })
    return list
  }

  list.push({ k: '卡种', v: decodeURIComponent(v.card_type || '') })
  if (mode.value === 'recharge' && v.kind === 'count') {
    list.push({ k: '本次续次', v: (v.added_times || 0) + ' 次' })
  }
  if (mode.value === 'recharge' && v.kind === 'balance') {
    list.push({ k: '本次充值', v: money(v.added_cents) })
    if (Number(v.gift) > 0) list.push({ k: '赠送', v: money(v.gift) })
  }
  list.push({ k: '实收', v: money(v.paid) + '（' + ({ cash: '现金', wechat: '微信', alipay: '支付宝' }[v.pay] || v.pay) + '）' })
  if (v.kind === 'count') list.push({ k: '剩余次数', v: v.remain + ' 次', strong: true })
  else if (v.kind === 'year') list.push({ k: '有效期', v: '年卡不限次', strong: true })
  else list.push({ k: '卡内余额', v: plainMoney(v.balance) + ' 元', strong: true })
  return list
})

function backHome() {
  uni.switchTab({ url: '/pages/home/home' })
}

function back() {
  const pages = getCurrentPages()
  if (pages.length > 1) uni.navigateBack({ delta: 2 })
  else uni.switchTab({ url: '/pages/home/home' })
}
</script>

<style scoped>
.wrap { min-height: 100vh; background: #f4f6f9; padding: 160rpx 40rpx 60rpx; box-sizing: border-box; }
.icon { width: 132rpx; height: 132rpx; border-radius: 50%; background: #16a34a; color: #fff; font-size: 72rpx; text-align: center; line-height: 132rpx; margin: 0 auto; }
.title { text-align: center; font-size: 44rpx; font-weight: 700; margin-top: 32rpx; }
.sub { text-align: center; color: #6b7280; font-size: 27rpx; margin-top: 10rpx; }
.info { margin: 56rpx 0 48rpx; }
.kv { display: flex; justify-content: space-between; padding: 16rpx 0; font-size: 30rpx; }
.k { color: #6b7280; }
.link { text-align: center; color: #6b7280; font-size: 28rpx; margin-top: 32rpx; }
</style>
