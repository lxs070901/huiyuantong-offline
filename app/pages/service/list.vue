<template>
  <view class="page-pad">
    <view class="btn-primary" style="margin-bottom: 24rpx" @tap="edit(null)">新增服务项目</view>
    <view class="card sv" v-for="s in list" :key="s.id" :class="{ off: s.status === 0 }" @tap="edit(s.id)">
      <view class="grow">
        <view class="row">
          <text class="bold">{{ s.name }}</text>
          <text class="badge badge-gray" style="margin-left: 12rpx">{{ s.cost_times > 0 ? '扣 ' + s.cost_times + ' 次' : '按价扣款' }}</text>
          <text v-if="s.status === 0" class="badge badge-gray" style="margin-left: 8rpx">已停用</text>
        </view>
        <view class="tiny muted">现金价 {{ money(s.price_cents) }}</view>
      </view>
      <text class="act" @tap.stop="edit(s.id)">编辑</text>
      <text class="act danger" v-if="s.status === 1" @tap.stop="disable(s)">停用</text>
      <text class="act success" v-else @tap.stop="enable(s)">恢复</text>
    </view>
    <view class="card empty" v-if="!list.length">当前店铺还没有服务项目</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { money } from '../../common/format'

const list = ref([])

onShow(() => load())

async function load() {
  try {
    const d = await api.services()
    list.value = (d && d.list) || []
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

async function enable(s) {
  const r = await uni.showModal({ title: '恢复项目', content: `恢复「${s.name}」？恢复后消费时可以选它。`, confirmText: '恢复' })
  if (!(r.confirm || (r[1] && r[1].confirm))) return
  try {
    await api.enableService(s.id)
    await load()
    uni.showToast({ title: '已恢复', icon: 'none' })
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

function edit(id) {
  uni.navigateTo({ url: `/pages/service/edit${id ? '?id=' + id : ''}` })
}

function disable(s) {
  uni.showModal({
    title: '停用项目',
    content: `停用「${s.name}」后消费页不再显示，历史流水不受影响。`,
    success: async (res) => {
      if (!res.confirm) return
      try {
        await api.deleteService(s.id)
        await load()
      } catch (e) {
        uni.showToast({ title: e.message, icon: 'none' })
      }
    }
  })
}
</script>

<style scoped>
.sv { display: flex; align-items: center; margin: 0 0 18rpx; padding: 26rpx 28rpx; }
.off { background: #f6f7f9; }
.off .bold { color: #8f97a6; }
.off .tiny { color: #a6adba; }
.act { color: #1a6ff0; font-size: 27rpx; margin-left: 20rpx; }
.act.danger { color: #dc2626; }
.act.success { color: #16a34a; }
.tip { margin-top: 24rpx; font-size: 24rpx; color: #6b7280; }
</style>
