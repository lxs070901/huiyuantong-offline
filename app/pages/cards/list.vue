<template>
  <view class="page">
    <view class="bar">
      <view class="search row">
        <text class="search-icon">⌕</text>
        <input
          class="search-input grow"
          v-model="keyword"
          placeholder="姓名 / 手机号 / 车牌"
          confirm-type="search"
          @confirm="load"
        />
        <view class="search-btn" @tap="load">搜索</view>
      </view>
    </view>

    <view class="hint">{{ keyword ? '找到 ' + total + ' 位会员' : '全部会员 ' + total + ' 位' }}</view>

    <view class="block" v-for="entry in list" :key="entry.member.id">
      <view class="tile" :class="colorOf(entry)">
        <view class="tile-top">
          <view class="who">
            <text class="phone">☎ {{ entry.member.phone }}</text>
            <text class="name">{{ entry.member.name }}</text>
          </view>
          <view class="badge">{{ entry.cards.length ? entry.cards.length + ' 张卡' : '无卡' }}</view>
        </view>
        <view class="plate">{{ (entry.member.plates_list || []).join(' / ') || '未登记车牌' }}</view>

        <view class="sum" v-if="entry.member.balance_cents > 0">
          储值余额：{{ plainMoney(entry.member.balance_cents) }} 元
        </view>
        <view class="sum" v-if="entry.member.remain_times > 0">
          剩余次数：{{ entry.member.remain_times }} 次
        </view>
        <view class="sum" v-if="!entry.member.balance_cents && !entry.member.remain_times && yearCount(entry)">
          年卡：{{ yearCount(entry) }} 张（不限次）
        </view>
        <view class="sum" v-if="!entry.cards.length">还没有有效卡</view>

        <view class="brief" v-if="entry.cards.length">{{ brief(entry) }}</view>

        <view class="one-act" @tap="open(entry.member.id)">{{ entry.cards.length ? '查看会员 · 划卡扣钱' : '查看会员 · 给他开卡' }}</view>
      </view>
    </view>

    <view v-if="!list.length" class="empty">
      <view class="empty-title">没有找到会员</view>
      <view class="tiny muted">换个姓名、手机号或车牌试试</view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { plainMoney } from '../../common/format'

const keyword = ref('')
const list = ref([])

const total = computed(() => list.value.length)

async function load() {
  try {
    list.value = await api.memberCards(keyword.value)
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}
function yearCount(entry) {
  return entry.cards.filter((c) => c.kind === 'year').length
}
// 每个会员固定一个色块（按 id 取模，重装重进都不变），无卡会员统一灰色
const PALETTE = 8
function colorOf(entry) {
  if (!entry.cards.length) return 'grey'
  const id = Number(entry.member.id) || 0
  return 'p' + (id % PALETTE)
}
function brief(entry) {
  return entry.cards
    .map((c) => {
      const name = c.kind === 'balance' ? '储值 ' + plainMoney(c.balance_cents) + ' 元'
        : c.kind === 'year' ? '年卡不限次'
        : '次卡 ' + c.remain_times + ' 次'
      return name
    })
    .join(' · ')
}
function open(id) {
  uni.navigateTo({ url: '/pages/member/detail?id=' + id })
}
onShow(load)
</script>

<style scoped>
.bar { padding: 20rpx 24rpx 0; }
.search { background: #fff; border-radius: 999rpx; padding: 10rpx 12rpx 10rpx 28rpx; }
.search-icon { font-size: 36rpx; color: #94a3b8; margin-right: 12rpx; }
.search-input { height: 72rpx; font-size: 30rpx; }
.search-btn { height: 72rpx; line-height: 72rpx; padding: 0 32rpx; border-radius: 999rpx; background: #1a6ff0; color: #fff; font-size: 28rpx; font-weight: 600; }
.hint { padding: 18rpx 32rpx 0; font-size: 24rpx; color: #94a3b8; }
.block { padding: 20rpx 24rpx 0; }
.tile { border-radius: 20rpx; padding: 26rpx; color: #fff; box-shadow: 0 6rpx 18rpx rgba(15, 23, 42, 0.08); }
.tile.p0 { background: linear-gradient(135deg, #6aa9ff, #2f6fe4); }
.tile.p1 { background: linear-gradient(135deg, #ff9a90, #ef5350); }
.tile.p2 { background: linear-gradient(135deg, #5fd6c4, #16a085); }
.tile.p3 { background: linear-gradient(135deg, #b18cff, #7c4dff); }
.tile.p4 { background: linear-gradient(135deg, #ffc46b, #f59e0b); }
.tile.p5 { background: linear-gradient(135deg, #5aa9e6, #2563eb); }
.tile.p6 { background: linear-gradient(135deg, #7ddc7d, #16a34a); }
.tile.p7 { background: linear-gradient(135deg, #ffa7c4, #db2777); }
.tile.grey { background: linear-gradient(135deg, #cfd8e3, #9aa7b8); }
.tile-top { display: flex; align-items: flex-start; justify-content: space-between; }
.who { display: flex; align-items: baseline; }
.phone { font-size: 38rpx; font-weight: 700; letter-spacing: 1rpx; }
.name { font-size: 28rpx; margin-left: 16rpx; opacity: 0.92; }
.badge { background: rgba(255, 255, 255, 0.94); color: #334155; font-size: 24rpx; font-weight: 700; padding: 10rpx 18rpx; border-radius: 14rpx; }
.plate { font-size: 24rpx; opacity: 0.9; margin-top: 8rpx; }
.sum { font-size: 34rpx; font-weight: 700; margin-top: 18rpx; }
.brief { font-size: 24rpx; opacity: 0.92; margin-top: 10rpx; }
.one-act { margin-top: 24rpx; height: 80rpx; line-height: 80rpx; text-align: center; font-size: 30rpx; font-weight: 600; background: rgba(255, 255, 255, 0.94); border-radius: 14rpx; color: #1f2d3d; }
.empty { padding: 120rpx 48rpx; text-align: center; }
.empty-title { font-size: 32rpx; font-weight: 600; margin-bottom: 12rpx; }
</style>
