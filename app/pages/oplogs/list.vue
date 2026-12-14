<template>
  <view class="page-pad">
    <view class="card filters">
      <view class="row">
        <picker mode="date" :value="date" @change="onDate">
          <view class="date">{{ date }} ⌄</view>
        </picker>
        <view class="grow"></view>
        <text class="tiny muted">{{ total }} 条</text>
      </view>
      <scroll-view scroll-x class="chips">
        <view class="chip" v-for="a in actionChips" :key="a.v" :class="{ active: action === a.v }" @tap="setAction(a.v)">{{ a.label }}</view>
      </scroll-view>
    </view>

    <view v-if="!list.length" class="empty">这一天没有操作记录</view>
    <view class="card" v-else>
      <view class="log" v-for="l in list" :key="l.id">
        <view class="grow">
          <view class="row">
            <text class="bold">{{ actionLabel(l.action) }}</text>
            <text v-if="l.shop_id === 0" class="badge badge-gray" style="margin-left: 10rpx">账号级</text>
          </view>
          <view class="sum" v-if="l.summary">{{ l.summary }}</view>
          <view class="tiny muted">{{ dt(l.created_at) }}<text v-if="l.account_phone_tail"> · 尾号 {{ l.account_phone_tail }}</text><text v-if="l.ip"> · {{ l.ip }}</text></view>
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
import { dt, today } from '../../common/format'

// 动作名对照规格里的 operation_logs.action 枚举，全部显示成人话
const LABELS = {
  setup: '首次设置',
  login: '登录',
  logout: '退出登录',
  change_password: '修改密码',
  password_reset: '用密保问题重设密码',
  shop_update: '修改门店信息',
  member_create: '新增会员',
  member_update: '修改会员',
  card_type_create: '新增卡种',
  card_type_update: '修改卡种',
  card_type_disable: '停用卡种',
  service_create: '新增项目',
  service_update: '修改项目',
  service_disable: '停用项目',
  open_card: '开卡',
  recharge: '充值 / 续次',
  consume: '消费',
  refund: '冲正',
  card_close: '退卡',
  card_delete: '删除卡',
  card_restore: '恢复卡',
  data_import: '数据导入',
  backup_export: '导出备份',
  backup_import: '恢复备份'
}
const actionChips = [
  { v: '', label: '全部' },
  { v: 'open_card', label: '开卡' },
  { v: 'recharge', label: '充值' },
  { v: 'consume', label: '消费' },
  { v: 'refund', label: '冲正' },
  { v: 'member_create', label: '新增会员' },
  { v: 'data_import', label: '导入' },
  { v: 'backup_export', label: '备份' }
]

const date = ref(today())
const action = ref('')
const list = ref([])
const total = ref(0)
const page = ref(1)

onShow(() => load())

function actionLabel(a) {
  return LABELS[a] || a
}

function onDate(e) {
  date.value = e.detail.value
  load()
}

function setAction(a) {
  action.value = a
  load()
}

async function load() {
  page.value = 1
  try {
    const d = await api.oplogs(date.value, action.value, 1, 50)
    list.value = d.list || []
    total.value = d.total || 0
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

async function more() {
  page.value += 1
  try {
    const d = await api.oplogs(date.value, action.value, page.value, 50)
    list.value = list.value.concat(d.list || [])
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}
</script>

<style scoped>
.filters { padding: 24rpx 28rpx; margin-bottom: 20rpx; }
.date { font-size: 30rpx; font-weight: 600; padding: 8rpx 0; }
.chips { white-space: nowrap; margin-top: 16rpx; }
.chip { display: inline-block; padding: 10rpx 24rpx; border-radius: 999rpx; background: #f2f4f7; color: #6b7280; font-size: 25rpx; margin-right: 14rpx; }
.chip.active { background: #eef4ff; color: #1a6ff0; font-weight: 600; }
.log { padding: 22rpx 0; border-bottom: 2rpx solid #f1f4f8; }
.log:last-child { border-bottom: none; }
.sum { font-size: 28rpx; color: #374151; margin: 6rpx 0; }
.load-more { text-align: center; color: #1a6ff0; font-size: 28rpx; padding: 24rpx 0; }
</style>
