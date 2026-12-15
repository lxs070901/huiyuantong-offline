<template>
  <view class="page">
    <view class="step">
      <text class="step-no">1</text>
      <text class="step-title grow">选择服务项目</text>
      <view class="add-svc" @tap="toggleAdd">{{ adding ? '收起' : '＋ 新增项目' }}</view>
    </view>

    <view class="card add-panel" v-if="adding">
      <view class="panel-title">{{ editId ? '修改这一项' : '新增一个项目' }}</view>
      <view class="field-label">项目名称</view>
      <input class="input" v-model="nv.name" maxlength="20" placeholder="如 标准洗车" />
      <view class="field-label">扣次（0 表示按价扣储值/收现金）</view>
      <input class="input" v-model="nv.times" type="number" placeholder="0" />
      <view class="field-label">现金价（元）</view>
      <input class="input" v-model="nv.price" type="digit" placeholder="如 30" />
      <view class="add-actions">
        <view class="cancel" @tap="toggleAdd">取消</view>
        <view class="save" :class="{ disabled: saving }" @tap="saveService">{{ saving ? '保存中…' : editId ? '保存修改' : '保存并选用' }}</view>
      </view>
    </view>
    <view v-if="services.length">
      <view
        class="card sv"
        v-for="s in services"
        :key="s.id"
        :class="{ active: serviceId === s.id }"
        @tap="pickService(s)"
      >
        <view class="grow">
          <view class="row">
            <text class="bold">{{ s.name }}</text>
            <text class="badge badge-gray" style="margin-left: 12rpx">{{ s.cost_times > 0 ? '扣 ' + s.cost_times + ' 次' : '按价扣款' }}</text>
          </view>
          <view class="tiny muted">现金价 {{ money(s.price_cents) }}</view>
        </view>
        <text class="edit-svc" @tap.stop="openEdit(s)">编辑</text>
        <text class="pick">{{ serviceId === s.id ? '已选' : '选择' }}</text>
      </view>
    </view>
    <view class="card empty" v-else-if="!adding">还没有服务项目，点上方「＋ 新增项目」加一个</view>

    <template v-if="service">
      <view class="step">
        <text class="step-no">2</text>
        <text class="step-title">{{ payMode === 'cash' ? '收款方式' : '选择扣款卡' }}</text>
      </view>
      <view class="card" v-if="payMode === 'cash'">
        <view class="card-row">
          <view class="grow">
            <view class="bold">现金收款</view>
            <view class="tiny muted">不用划卡，直接收现金；这张卡不动</view>
          </view>
        </view>
      </view>
      <view v-else-if="matchedCards.length">
        <view
          class="card pick-card"
          v-for="c in matchedCards"
          :key="c.id"
          :class="{ active: cardId === c.id }"
          @tap="cardId = c.id"
        >
          <view class="grow">
            <view class="bold">{{ c.card_type_name || kindTitle(c.kind) }}</view>
            <view class="tiny muted">{{ c.kind === 'year' ? '年卡' : c.kind === 'count' ? '计次卡' : '储值卡' }} · {{ c.expire_at ? '到期 ' + dt(c.expire_at) : '长期有效' }}</view>
          </view>
          <view class="right">
            <view class="bold" :class="enough(c) ? '' : 'danger'">
              {{ c.kind === 'count' ? c.remain_times + ' 次' : c.kind === 'year' ? '不限次' : plainMoney(c.balance_cents) + ' 元' }}
            </view>
            <view class="tiny" :class="enough(c) ? 'success' : 'danger'">{{ enough(c) ? '可用' : '不足' }}</view>
          </view>
        </view>
      </view>
      <view class="card empty" v-else-if="payMode === 'card'">
        没有可用的{{ service.cost_times > 0 ? '计次卡或年卡' : '储值卡' }}，可以改用「现金收款」
      </view>

      <view class="step">
        <text class="step-no">3</text>
        <text class="step-title">收款方式</text>
      </view>
      <view class="seg">
        <view class="seg-item" :class="{ active: payMode === 'card' }" @tap="payMode = 'card'">划卡</view>
        <view class="seg-item" :class="{ active: payMode === 'cash' }" @tap="payMode = 'cash'">现金收款</view>
      </view>

      <view style="height: 200rpx"></view>
      <view class="bottom">
        <view class="summary" v-if="service">
          <view class="tiny muted">{{ service.name }} · {{ payMode === 'cash' ? '现金 ' + money(service.price_cents) : (service.cost_times > 0 ? '扣 ' + service.cost_times + ' 次' : plainMoney(service.price_cents) + ' 元') }}</view>
          <view class="tiny muted">{{ member ? member.name : '' }}</view>
        </view>
        <view class="next" :class="{ disabled: !canNext }" @tap="next">下一步</view>
      </view>
    </template>
  </view>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { money, plainMoney, dt, toCents } from '../../common/format'

const memberId = ref(null)
const member = ref(null)
const cards = ref([])
const services = ref([])
const serviceId = ref(null)
const cardId = ref(null)
const payMode = ref('card')
const adding = ref(false)
const saving = ref(false)
const editId = ref(null)
const nv = reactive({ name: '', times: '0', price: '' })

const service = computed(() => services.value.find((s) => s.id === serviceId.value) || null)
const matchedCards = computed(() => {
  if (!service.value) return []
  const need = service.value.cost_times || 0
  return cards.value.filter((c) => c.status === 1 && (need > 0 ? (c.kind === 'count' || c.kind === 'year') : c.kind === 'balance'))
})
const canNext = computed(() => !!service.value && (payMode.value === 'cash' || !!cardId.value))

onLoad(async (q) => {
  memberId.value = Number(q.member_id)
  try {
    const [detail, svc] = await Promise.all([api.member(memberId.value), api.services(false)])
    member.value = detail.member || detail
    cards.value = detail.cards || []
    services.value = (svc && svc.list) || []
    if (q.card_id) cardId.value = Number(q.card_id)
    if (q.pay === 'cash') {
      payMode.value = 'cash'
      uni.setNavigationBarTitle({ title: '消费开单' })
    }
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
})

function toggleAdd() {
  adding.value = !adding.value
  if (!adding.value) return
  editId.value = null
  nv.name = ''
  nv.times = '0'
  nv.price = ''
}

function openEdit(s) {
  editId.value = s.id
  adding.value = true
  nv.name = s.name || ''
  nv.times = String(s.cost_times || 0)
  nv.price = money(s.price_cents).replace('¥', '')
}

async function saveService() {
  if (saving.value) return
  const name = nv.name.trim()
  if (!name) {
    uni.showToast({ title: '请输入项目名称', icon: 'none' })
    return
  }
  const cost = Number(nv.times || 0)
  if (!Number.isInteger(cost) || cost < 0) {
    uni.showToast({ title: '扣次请填 0 或正整数', icon: 'none' })
    return
  }
  saving.value = true
  try {
    const payload = { name, cost_times: cost, price_cents: toCents(nv.price || 0) }
    const res = editId.value ? await api.updateService(editId.value, payload) : await api.createService(payload)
    const svc = (res && (res.service || res)) || {}
    const list = await api.services(false)
    services.value = (list && list.list) || []
    const targetId = editId.value || (svc && svc.id)
    adding.value = false
    const wanted = services.value.find((x) => x.id === targetId) || services.value.find((x) => x.name === name)
    editId.value = null
    if (wanted) pickService(wanted)
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    saving.value = false
  }
}

function pickService(s) {
  serviceId.value = s.id
  const need = s.cost_times || 0
  const matched = cards.value.filter((c) => c.status === 1 && (need > 0 ? (c.kind === 'count' || c.kind === 'year') : c.kind === 'balance'))
  // 从会员卡列表「划卡」进来带了 card_id，优先用它
  const kept = matched.find((c) => c.id === cardId.value)
  cardId.value = (kept || matched[0] || {}).id || null
  // 从「开单」进来时强制现金收款，选项目不要把它改回划卡
  if (s.cost_times > 0 && payMode.value !== 'cash') payMode.value = 'card'
}

function kindTitle(k) {
  return k === 'count' ? '计次卡' : k === 'year' ? '年卡' : '储值卡'
}

function enough(c) {
  if (!service.value) return false
  if (payMode.value === 'cash') return true
  if (service.value.cost_times > 0) return c.kind === 'year' || c.remain_times >= service.value.cost_times
  return c.balance_cents >= service.value.price_cents
}

function next() {
  if (!canNext.value) {
    uni.showToast({ title: '请选择服务项目和卡', icon: 'none' })
    return
  }
  if (payMode.value === 'card') {
    const c = cards.value.find((x) => x.id === cardId.value)
    const ok = service.value.cost_times > 0
      ? (c.kind === 'year' || c.remain_times >= service.value.cost_times)
      : c.balance_cents >= service.value.price_cents
    if (!ok) {
      uni.showToast({ title: '卡内次数或余额不足', icon: 'none' })
      return
    }
  }
  const cardPart = cardId.value ? `&card_id=${cardId.value}` : ''
  uni.navigateTo({
    url: `/pages/consume/confirm?member_id=${memberId.value}${cardPart}&service_id=${serviceId.value}&pay_mode=${payMode.value}`
  })
}
</script>

<style scoped>
.page { padding: 24rpx 32rpx 0; }
.step { display: flex; align-items: center; margin: 24rpx 0 18rpx; }
.step-no { width: 40rpx; height: 40rpx; line-height: 40rpx; border-radius: 50%; background: #1a6ff0; color: #fff; text-align: center; font-size: 24rpx; margin-right: 14rpx; }
.step-title { font-size: 30rpx; font-weight: 600; color: #374151; }


.card-row { display: flex; align-items: center; padding: 24rpx 4rpx; border-bottom: 2rpx solid #f1f4f8; }
.card-row:last-child { border-bottom: none; }
.card-row.active .bold { color: #1a6ff0; }
.pick-card { display: flex; align-items: center; margin: 0 0 18rpx; padding: 26rpx 28rpx; }
.pick-card.active { border: 2rpx solid #1a6ff0; background: #f2f7ff; }
.pick-card.active .bold { color: #1a6ff0; }
.right { text-align: right; margin-left: 16rpx; }

.seg { display: flex; background: #eef1f5; border-radius: 16rpx; padding: 6rpx; }
.seg-item { flex: 1; height: 76rpx; line-height: 76rpx; text-align: center; border-radius: 12rpx; font-size: 28rpx; color: #6b7280; }
.seg-item.active { background: #fff; color: #1a6ff0; font-weight: 600; box-shadow: 0 2rpx 8rpx rgba(17, 24, 39, 0.08); }

.bottom { position: fixed; left: 0; right: 0; bottom: 0; background: #fff; padding: 20rpx 32rpx calc(20rpx + env(safe-area-inset-bottom)); display: flex; align-items: center; border-top: 2rpx solid #eef1f5; }
.summary { flex: 1; }
.next { width: 300rpx; height: 96rpx; line-height: 96rpx; text-align: center; border-radius: 18rpx; background: #1a6ff0; color: #fff; font-weight: 600; font-size: 32rpx; }
.next.disabled { opacity: 0.5; }
.add-svc { font-size: 26rpx; color: #1a6ff0; padding: 8rpx 18rpx; border-radius: 30rpx; background: #eef4ff; }
.add-panel { padding: 24rpx 26rpx; margin-bottom: 18rpx; }
.panel-title { font-size: 30rpx; font-weight: 600; margin-bottom: 16rpx; color: #374151; }
.edit-svc { font-size: 25rpx; color: #8a93a3; margin-left: 18rpx; padding: 6rpx 10rpx; }
.add-actions { display: flex; margin-top: 24rpx; }
.add-actions .cancel { flex: 1; height: 84rpx; line-height: 84rpx; text-align: center; border-radius: 16rpx; background: #f2f4f7; color: #6b7280; margin-right: 16rpx; }
.add-actions .save { flex: 2; height: 84rpx; line-height: 84rpx; text-align: center; border-radius: 16rpx; background: #1a6ff0; color: #fff; font-weight: 600; }
.add-actions .save.disabled { opacity: 0.6; }
.sv { display: flex; align-items: center; margin: 0 0 18rpx; padding: 26rpx 28rpx; }
.sv.active { border: 2rpx solid #1a6ff0; background: #f2f7ff; }
.pick { font-size: 27rpx; color: #1a6ff0; margin-left: 20rpx; }
.sv.active .pick { color: #1a6ff0; font-weight: 600; }
</style>
