<template>
  <view class="page" v-if="member">
    <view class="hero">
      <view class="row">
        <view class="avatar">{{ (member.name || '?').slice(0, 1) }}</view>
        <view class="grow">
          <view class="name">{{ member.name }}<text v-if="member.deleted" class="badge badge-red" style="margin-left: 10rpx">已删除</text></view>
          <view class="sub">{{ member.phone }}<text v-if="plates.length"> · {{ plates.join(' / ') }}</text></view>
        </view>
        <view class="edit" @tap="edit">编辑</view>
      </view>
    </view>

    <view class="section-title">卡包（{{ cards.length }}）</view>
    <view v-if="!cards.length" class="card empty">还没有卡，点下方「开新卡」</view>
    <view class="card card-item" v-for="c in cards" :key="c.id" :class="{ off: c.status !== 1 }">
      <view class="x-btn" v-if="c.status === 1" @tap.stop="removeCard(c)">×</view>
      <view class="add-btn" v-else @tap.stop="restoreCard(c)">+</view>
      <view class="between">
        <view class="row">
          <text class="bold">{{ c.card_type_name || kindTitle(c.kind) }}</text>
          <text class="badge" :class="c.kind === 'count' ? 'badge-blue' : 'badge-green'" style="margin-left: 12rpx">
            {{ kindTag(c.kind) }}
          </text>
          <text v-if="c.status !== 1" class="badge badge-red" style="margin-left: 8rpx">已停用</text>
        </view>
      </view>
      <view class="balance-row">
        <view v-if="c.kind === 'count'">
          <text class="big">{{ c.remain_times }}</text>
          <text class="unit">次 / 共 {{ Math.max(c.total_times, c.remain_times) }} 次</text>
        </view>
        <view v-else-if="c.kind === 'year'">
          <text class="big big-text">不限次</text>
        </view>
        <view v-else>
          <text class="big">{{ plainMoney(c.balance_cents) }}</text>
          <text class="unit">元</text>
        </view>
      </view>
      <view class="tiny muted" v-if="c.kind !== 'year'">开卡 {{ dt(c.opened_at) }} · {{ c.expire_at ? '到期 ' + dt(c.expire_at) : '长期有效' }}</view>
      <view class="tiny muted" v-else>开卡 {{ dt(c.opened_at) }}</view>
      <view class="card-actions" v-if="c.status === 1">
        <view class="mini-btn" @tap="recharge(c.id)">充值 / 续次</view>
        <view class="mini-btn" @tap="consume(c.id)">消费</view>
      </view>
    </view>

    <view class="section-title">最近流水</view>
    <view class="card" v-if="transactions.length">
      <view class="tx" v-for="t in transactions" :key="t.id">
        <view class="grow">
          <view class="row">
            <text class="bold tx-type">{{ typeLabel(t.type) }}</text>
            <text v-if="t.service_name" class="tiny muted" style="margin-left: 10rpx">{{ t.service_name }}</text>
            <text v-if="t.ref_tx_id" class="badge badge-gray" style="margin-left: 10rpx">冲正 #{{ t.ref_tx_id }}</text>
          </view>
          <view class="tiny muted">{{ dt(t.created_at) }} · {{ payText(t) }}<text v-if="t.remark && !String(t.remark).includes('旧系统导入')"> · {{ t.remark }}</text></view>
        </view>
        <view class="tx-amount">
          <view v-if="t.times_delta" :class="t.times_delta > 0 ? 'success' : 'danger'" class="bold">
            {{ t.times_delta > 0 ? '+' : '' }}{{ t.times_delta }} 次
          </view>
          <view v-if="t.amount_cents" :class="t.amount_cents > 0 ? 'success' : 'danger'" class="bold">
            {{ t.amount_cents > 0 ? '+' : '' }}{{ money(t.amount_cents) }}
          </view>
          <view v-if="t.paid_cents" class="tiny muted">实收 {{ money(t.paid_cents) }}</view>
          <view v-if="canRefund(t) && t.type !== 'open_card'" class="refund" @tap.stop="refund(t)">冲正</view>
        </view>
      </view>
    </view>
    <view class="card empty" v-else>暂无流水</view>

    <view style="height: 180rpx"></view>

    <view class="danger-zone">
      <view class="del-btn" @tap="removeMember">删除会员</view>
    </view>

    <view class="bottom">
      <view class="b-ghost" @tap="goOpen">开新卡</view>
      <view class="b-primary" @tap="consume(null)">消费划卡</view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { money, plainMoney, dt, typeLabel, payLabel } from '../../common/format'

const id = ref(null)
const member = ref(null)
const cards = ref([])
const transactions = ref([])
const plates = computed(() => {
  const m = member.value || {}
  const list = m.plates_list || (m.plate_no ? [m.plate_no] : [])
  return list.filter(Boolean)
})

onLoad((q) => {
  id.value = Number(q.id)
})

onShow(() => {
  // 同一路由换 id 进来时（从搜索结果点到另一个会员），以当前页面参数为准
  const pages = getCurrentPages()
  const cur = pages[pages.length - 1] || {}
  const opt = (cur.options || (cur.$page && cur.$page.options)) || {}
  if (opt.id && Number(opt.id) !== id.value) id.value = Number(opt.id)
  if (id.value) load()
})

async function load() {
  try {
    const d = await api.member(id.value)
    member.value = d.member || d
    cards.value = d.cards || []
    transactions.value = d.transactions || []
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

function kindTitle(k) {
  return k === 'count' ? '计次卡' : k === 'year' ? '年卡' : '储值卡'
}

function kindTag(k) {
  return k === 'count' ? '计次' : k === 'year' ? '年卡' : '储值'
}

async function restoreCard(c) {
  const r = await uni.showModal({
    title: '恢复这张卡',
    content: `恢复「${c.card_type_name}」？恢复正常后可以继续消费。`,
    confirmText: '恢复',
    cancelText: '取消'
  })
  if (!r.confirm) return
  try {
    await api.restoreCard(c.id)
    uni.showToast({ title: '已恢复', icon: 'success' })
    await load()
  } catch (e) {
    uni.showModal({ title: '恢复失败', content: e.message || '未知错误', showCancel: false })
  }
}

async function removeCard(c) {
  const c2 = c || {}
  const left = c2.kind === 'count'
    ? `还剩 ${c2.remain_times} 次`
    : c2.kind === 'balance'
      ? `余额 ${plainMoney(c2.balance_cents)} 元`
      : '年卡'
  const ok = await new Promise((resolve) => {
    uni.showModal({
      title: '删除这张卡',
      content: `确定删除「${c2.card_type_name || ''}」吗？\n这张卡${left}，删除后作废、不退款，历史流水会保留。`,
      confirmText: '删除',
      confirmColor: '#e5484d',
      cancelText: '取消',
      success: (r) => resolve(!!r.confirm),
      fail: () => resolve(false)
    })
  })
  if (!ok) return
  try {
    await api.deleteCard(c2.id, '')
    uni.showToast({ title: '已删除', icon: 'success' })
    await load()
  } catch (e) {
    uni.showModal({ title: '删除失败', content: e.message, showCancel: false, confirmText: '知道了' })
  }
}

async function removeMember() {
  const m = member.value || {}
  const ok = await new Promise((resolve) => {
    uni.showModal({
      title: '删除会员',
      content: `确定删除「${m.name}」吗？卡里还有次数或余额时必须先退卡；历史流水会保留。`,
      confirmText: '删除',
      confirmColor: '#e5484d',
      cancelText: '取消',
      success: (r) => resolve(!!r.confirm),
      fail: () => resolve(false)
    })
  })
  if (!ok) return
  try {
    await api.removeMember(id.value)
    uni.showToast({ title: '已删除', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 600)
  } catch (e) {
    uni.showModal({ title: '不能删除', content: e.message, showCancel: false, confirmText: '知道了' })
  }
}

function payText(t) {
  if (t.remark && String(t.remark).includes('旧系统导入')) return '导入'
  return payLabel(t.pay_method)
}

function canRefund(t) {
  return (t.type === 'consume' || t.type === 'recharge' || t.type === 'open_card') && !t.refunded
}

function edit() {
  uni.navigateTo({ url: `/pages/member/edit?id=${id.value}` })
}

function goOpen() {
  uni.navigateTo({ url: `/pages/card/open?member_id=${id.value}` })
}

function consume(cardId) {
  const q = `member_id=${id.value}` + (cardId ? `&card_id=${cardId}` : '')
  uni.navigateTo({ url: `/pages/consume/consume?${q}` })
}

function recharge(cardId) {
  if (!cards.value.length) {
    uni.showToast({ title: '该会员还没有卡', icon: 'none' })
    return
  }
  if (cardId) {
    uni.navigateTo({ url: `/pages/card/recharge?card_id=${cardId}&member_id=${id.value}` })
    return
  }
  const valid = cards.value.filter((c) => c.status === 1)
  if (!valid.length) {
    uni.showToast({ title: '没有可充值的卡', icon: 'none' })
    return
  }
  if (valid.length === 1) {
    recharge(valid[0].id)
    return
  }
  uni.showActionSheet({
    itemList: valid.map((c) => `${c.card_type_name || c.kind}（${c.kind === 'count' ? c.remain_times + ' 次' : plainMoney(c.balance_cents) + ' 元'}）`),
    success: ({ tapIndex }) => recharge(valid[tapIndex].id)
  })
}

function refund(t) {
  const isReturn = t.type === 'open_card'
  uni.showModal({
    title: isReturn ? '退卡（只退剩余价值）' : '冲正这笔流水',
    content: isReturn ? '计次卡按剩余次数折算退款，储值卡退剩余余额，已消费部分不退。' : '',
    editable: true,
    placeholderText: '请输入原因（必填）',
    success: async (res) => {
      if (!res.confirm) return
      const reason = (res.content || '').trim()
      if (!reason) {
        uni.showToast({ title: '原因不能为空', icon: 'none' })
        return
      }
      try {
        const d = await api.refund(t.id, reason)
        const back = d && d.refund_cents != null ? `已退 ${money(d.refund_cents)}` : '已冲正'
        uni.showToast({ title: back, icon: 'success' })
        load()
      } catch (e) {
        uni.showToast({ title: e.message, icon: 'none' })
      }
    }
  })
}
</script>

<style scoped>
.page { padding-bottom: 20rpx; }
.hero { background: linear-gradient(135deg, #1a6ff0, #3b8ef7); padding: 40rpx 36rpx 44rpx; color: #fff; }
.avatar { width: 108rpx; height: 108rpx; border-radius: 50%; background: rgba(255, 255, 255, 0.2); text-align: center; line-height: 108rpx; font-size: 44rpx; font-weight: 700; margin-right: 24rpx; }
.name { font-size: 42rpx; font-weight: 700; }
.sub { font-size: 26rpx; opacity: 0.88; margin-top: 6rpx; }
.edit { padding: 12rpx 28rpx; border-radius: 999rpx; background: rgba(255, 255, 255, 0.18); font-size: 26rpx; }
.off { opacity: 0.62; }
.card-item { margin: 0 32rpx 20rpx; position: relative; }
.x-btn { position: absolute; top: 6rpx; right: 8rpx; width: 68rpx; height: 68rpx; line-height: 62rpx; text-align: center; font-size: 46rpx; color: #ef4444; }
.add-btn { position: absolute; top: 6rpx; right: 8rpx; width: 68rpx; height: 68rpx; line-height: 60rpx; text-align: center; font-size: 46rpx; color: #1a6ff0; }
.x-btn:active { color: #ef4444; }
.card-item .between { padding-right: 52rpx; }
.balance-row { margin: 22rpx 0 8rpx; }
.big { font-size: 64rpx; font-weight: 700; letter-spacing: -1rpx; }
.big-text { font-size: 44rpx; }
.unit { font-size: 26rpx; color: #6b7280; margin-left: 10rpx; }
.card-actions { display: flex; margin-top: 24rpx; }
.mini-btn { flex: 1; height: 72rpx; line-height: 72rpx; text-align: center; border-radius: 14rpx; background: #eef4ff; color: #1a6ff0; font-size: 28rpx; margin-right: 16rpx; }
.mini-btn:last-child { margin-right: 0; }

.tx { display: flex; padding: 22rpx 0; border-bottom: 2rpx solid #f1f4f8; }
.tx:last-child { border-bottom: none; }
.tx-type { font-size: 30rpx; }
.tx-amount { text-align: right; margin-left: 16rpx; }
.refund { margin-top: 8rpx; font-size: 22rpx; color: #b91c1c; text-decoration: underline; }

.danger-zone { padding: 30rpx 32rpx 10rpx; text-align: center; }
.del-btn { height: 88rpx; line-height: 88rpx; border-radius: 18rpx; border: 2rpx solid #f3c9cb; color: #e5484d; font-size: 30rpx; margin-bottom: 12rpx; }
.bottom { position: fixed; left: 0; right: 0; bottom: 0; background: #fff; padding: 20rpx 32rpx calc(20rpx + env(safe-area-inset-bottom)); display: flex; border-top: 2rpx solid #eef1f5; }
.b-ghost { width: 240rpx; height: 96rpx; line-height: 96rpx; text-align: center; border-radius: 18rpx; background: #eef4ff; color: #1a6ff0; font-weight: 600; font-size: 30rpx; margin-right: 20rpx; }
.b-primary { flex: 1; height: 96rpx; line-height: 96rpx; text-align: center; border-radius: 18rpx; background: #1a6ff0; color: #fff; font-weight: 600; font-size: 32rpx; }
</style>
