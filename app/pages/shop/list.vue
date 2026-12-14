<template>
  <view class="page-pad">
    <view class="card shop" v-for="s in shops" :key="s.id">
      <view class="grow" @tap="edit(s.id)">
        <view class="row">
          <text class="bold name">{{ s.name }}</text>
          <text class="badge" :class="s.status === 1 ? 'badge-green' : 'badge-gray'" style="margin-left: 12rpx">{{ s.status === 1 ? '启用' : '停用' }}</text>
          <text v-if="s.id === currentId" class="badge badge-blue" style="margin-left: 8rpx">当前</text>
        </view>
        <view class="tiny muted">{{ s.contact_phone || '未填联系电话' }}</view>
      </view>
      <view class="acts">
        <text class="act" @tap="edit(s.id)">编辑</text>
        <text class="act" v-if="s.status === 1 && shops.length > 1" @tap="toggle(s, 0)">停用</text>
        <text class="act" v-else-if="s.status === 0" @tap="toggle(s, 1)">启用</text>
      </view>
    </view>

    <view class="btn-primary" style="margin-top: 32rpx" @tap="edit(null)">新增店铺</view>
    <view class="tip">停用店铺后不能切到该店消费，但历史流水和卡仍然保留。</view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { store, loadSession, setCurrentShop } from '../../common/store'

const shops = ref([])
const currentId = computed(() => store.currentShopId)

onShow(async () => {
  loadSession()
  await load()
})

async function load() {
  try {
    const d = await api.shops()
    shops.value = (d && d.list) || []
    store.shops = shops.value
    if (!shops.value.some((s) => s.id === store.currentShopId) && shops.value.length) {
      setCurrentShop(shops.value[0].id)
    }
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

function edit(id) {
  uni.navigateTo({ url: `/pages/shop/edit${id ? '?id=' + id : ''}` })
}

async function toggle(s, status) {
  try {
    await api.updateShop(s.id, { status })
    uni.showToast({ title: status ? '已启用' : '已停用', icon: 'none' })
    await load()
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}
</script>

<style scoped>
.shop { display: flex; align-items: center; margin: 0 0 18rpx; padding: 26rpx 28rpx; }
.name { font-size: 32rpx; }
.acts { display: flex; }
.act { color: #1a6ff0; font-size: 27rpx; margin-left: 24rpx; }
.tip { margin-top: 24rpx; font-size: 24rpx; color: #6b7280; line-height: 1.6; }
</style>
