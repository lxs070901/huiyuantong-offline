<template>
  <view class="page-pad">
    <view class="card ct" v-for="c in list" :key="c.id" :class="{ off: c.status === 0 }" @tap="edit(c.id)">
      <view class="grow">
        <view class="row">
          <text class="bold">{{ c.name }}</text>
          <text class="badge" :class="c.kind === 'count' ? 'badge-blue' : 'badge-green'" style="margin-left: 12rpx">{{ c.kind === 'count' ? '计次' : '储值' }}</text>
          <text v-if="c.status === 0" class="badge badge-gray" style="margin-left: 8rpx">已停用</text>
        </view>
        <view class="tiny muted">
          {{ c.kind === 'count' ? c.total_times + ' 次' : '面值 ' + plainMoney(c.face_cents) + ' 元' }}
          <text v-if="c.gift_cents && c.kind === 'balance'"> + 送 {{ plainMoney(c.gift_cents) }} 元</text>
          · 售价 {{ money(c.price_cents) }}
          <text v-if="c.valid_days > 0"> · {{ c.valid_days }} 天有效</text>
        </view>
      </view>
      <text class="act" v-if="c.status === 1" @tap.stop="disable(c)">停用</text>
    </view>
    <view class="card empty" v-if="!list.length">当前店铺还没有卡种</view>
    <view class="btn-primary" style="margin-top: 32rpx" @tap="edit(null)">新增卡种</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { money, plainMoney } from '../../common/format'

const list = ref([])

onShow(() => load())

async function load() {
  try {
    const d = await api.cardTypes()
    list.value = (d && d.list) || []
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

function edit(id) {
  uni.navigateTo({ url: `/pages/cardtype/edit${id ? '?id=' + id : ''}` })
}

function disable(c) {
  uni.showModal({
    title: '停用卡种',
    content: `停用「${c.name}」后不能再开这种卡，已售出的卡不受影响。`,
    success: async (res) => {
      if (!res.confirm) return
      try {
        await api.deleteCardType(c.id)
        await load()
      } catch (e) {
        uni.showToast({ title: e.message, icon: 'none' })
      }
    }
  })
}
</script>

<style scoped>
.ct { display: flex; align-items: center; margin: 0 0 18rpx; padding: 26rpx 28rpx; }
.off { opacity: 0.6; }
.act { color: #dc2626; font-size: 27rpx; margin-left: 20rpx; }
.tip { margin-top: 24rpx; font-size: 24rpx; color: #6b7280; line-height: 1.6; }
</style>
