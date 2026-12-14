<template>
  <view class="page-pad">
    <view class="search row">
      <input class="grow input" v-model="keyword" confirm-type="search" placeholder="车牌 / 手机号后四位 / 姓名" @confirm="load" />
      <view class="go" @tap="load">搜索</view>
    </view>

    <view v-if="loading" class="empty">搜索中…</view>
    <view v-else-if="!list.length" class="empty">没有找到会员<br />试试车牌后几位或手机号后四位</view>
    <view v-else>
      <view class="muted small count">共 {{ total }} 位会员</view>
      <view class="card member" v-for="m in list" :key="m.id" @tap="open(m.id)">
        <view class="avatar">{{ (m.name || '?').slice(0, 1) }}</view>
        <view class="grow">
          <view class="row">
            <text class="bold name">{{ m.name }}</text>
            <text class="tiny muted plate">{{ (m.plates_list || []).join(' / ') || '无车牌' }}</text>
          </view>
          <view class="tiny muted">{{ m.phone }}</view>
        </view>
        <view class="right">
          <view v-if="m.remain_times" class="badge badge-blue">次卡 {{ m.remain_times }} 次</view>
          <view v-if="m.balance_cents" class="badge badge-green">余额 {{ money(m.balance_cents) }}</view>
          <view v-if="!m.remain_times && !m.balance_cents" class="badge badge-gray">无有效卡</view>
        </view>
      </view>
      <view v-if="list.length < total" class="load-more" @tap="more">加载更多</view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { money } from '../../common/format'

const keyword = ref('')
const list = ref([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)

onLoad((q) => {
  keyword.value = decodeURIComponent(q.keyword || '')
  load()
})

onShow(() => {
  // 同一个搜索页被反复跳进来时，按当前页面参数刷新关键词
  const pages = getCurrentPages()
  const cur = pages[pages.length - 1] || {}
  const opt = (cur.options || (cur.$page && cur.$page.options)) || {}
  const kw = decodeURIComponent(opt.keyword || '')
  if (kw !== keyword.value) keyword.value = kw
  load()
})

async function load() {
  if (!keyword.value.trim()) {
    list.value = []
    total.value = 0
    return
  }
  loading.value = true
  page.value = 1
  try {
    const data = await api.members(keyword.value.trim(), 1, 20)
    list.value = resultOf(data)
    total.value = (data && data.total) || 0
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    loading.value = false
  }
}

async function more() {
  page.value += 1
  try {
    const data = await api.members(keyword.value.trim(), page.value, 20)
    list.value = list.value.concat(resultOf(data))
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

function resultOf(data) {
  if (!data) return []
  return data.list || data.items || (Array.isArray(data) ? data : [])
}

function open(id) {
  uni.navigateTo({ url: `/pages/member/detail?id=${id}` })
}
</script>

<style scoped>
.search { margin-bottom: 24rpx; }
.search .input { background: #fff; }
.go { margin-left: 20rpx; height: 96rpx; line-height: 96rpx; padding: 0 32rpx; border-radius: 16rpx; background: #1a6ff0; color: #fff; font-size: 30rpx; }
.count { margin: 8rpx 4rpx 16rpx; }
.member { display: flex; align-items: center; margin: 0 0 20rpx; padding: 26rpx 28rpx; }
.avatar { width: 80rpx; height: 80rpx; border-radius: 50%; background: #eaf1ff; color: #1a6ff0; text-align: center; line-height: 80rpx; font-weight: 700; margin-right: 20rpx; }
.name { font-size: 32rpx; }
.plate { margin-left: 14rpx; }
.right { display: flex; flex-direction: column; align-items: flex-end; }
.right .badge { margin-top: 6rpx; }
.load-more { text-align: center; color: #1a6ff0; font-size: 28rpx; padding: 20rpx 0 40rpx; }
</style>
