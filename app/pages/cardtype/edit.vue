<template>
  <view class="page-pad">
    <view class="card">
      <view class="field-label">卡种名称</view>
      <input class="input" v-model="form.name" maxlength="32" placeholder="如 普洗计次卡（10次）" />
      <view class="field-label">类型</view>
      <view class="seg">
        <view class="seg-item" :class="{ active: form.kind === 'count' }" @tap="form.kind = 'count'">计次卡</view>
        <view class="seg-item" :class="{ active: form.kind === 'balance' }" @tap="form.kind = 'balance'">储值卡</view>
      </view>

      <template v-if="form.kind === 'count'">
        <view class="field-label">总次数</view>
        <input class="input" v-model="form.total_times" type="number" placeholder="如 10" />
      </template>
      <template v-else>
        <view class="field-label">面值（元）</view>
        <input class="input" v-model="form.face_yuan" type="digit" placeholder="如 500" />
        <view class="field-label">赠送金额（元，选填）</view>
        <input class="input" v-model="form.gift_yuan" type="digit" placeholder="如 50" />
      </template>

      <view class="field-label">售价（元）</view>
      <input class="input" v-model="form.price_yuan" type="digit" placeholder="开卡时默认实收金额" />
      <view class="field-label">有效期（天，0 表示长期）</view>
      <input class="input" v-model="form.valid_days" type="number" placeholder="0" />
    </view>
    <view class="btn-primary submit" :class="{ disabled: saving }" @tap="save">{{ saving ? '保存中…' : '保存' }}</view>
    <view class="tip" v-if="id">改动作业后，已售出的卡仍按开卡时的参数执行。</view>
  </view>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { plainMoney, toCents } from '../../common/format'

const id = ref(null)
const saving = ref(false)
const form = reactive({ name: '', kind: 'count', total_times: '10', face_yuan: '', gift_yuan: '', price_yuan: '', valid_days: '0' })

onLoad(async (q) => {
  if (!q.id) uni.setNavigationBarTitle({ title: '新增卡种' })
  if (q.id) {
    id.value = Number(q.id)
    try {
      const d = await api.cardTypes()
      const c = ((d && d.list) || []).find((x) => x.id === id.value)
      if (c) {
        form.name = c.name
        form.kind = c.kind
        form.total_times = String(c.total_times || '')
        form.face_yuan = c.face_cents ? String(plainMoney(c.face_cents)) : ''
        form.gift_yuan = c.gift_cents ? String(plainMoney(c.gift_cents)) : ''
        form.price_yuan = String(plainMoney(c.price_cents))
        form.valid_days = String(c.valid_days || 0)
      }
    } catch (e) {
      uni.showToast({ title: e.message, icon: 'none' })
    }
  }
})

function cents(v) {
  return toCents(v || 0)
}

async function save() {
  if (saving.value) return
  if (!form.name.trim()) {
    uni.showToast({ title: '请输入卡种名称', icon: 'none' })
    return
  }
  const payload = {
    name: form.name.trim(),
    kind: form.kind,
    price_cents: cents(form.price_yuan),
    valid_days: Number(form.valid_days || 0)
  }
  if (form.kind === 'count') {
    payload.total_times = Number(form.total_times)
    if (!payload.total_times || payload.total_times > 9999) {
      uni.showToast({ title: '总次数需在 1–9999 之间', icon: 'none' })
      return
    }
  } else {
    payload.face_cents = cents(form.face_yuan)
    payload.gift_cents = cents(form.gift_yuan)
    if (!payload.face_cents) {
      uni.showToast({ title: '请输入面值', icon: 'none' })
      return
    }
  }
  saving.value = true
  try {
    if (id.value) await api.updateCardType(id.value, payload)
    else await api.createCardType(payload)
    uni.showToast({ title: '已保存', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 500)
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.seg { display: flex; background: #eef1f5; border-radius: 16rpx; padding: 6rpx; }
.seg-item { flex: 1; height: 76rpx; line-height: 76rpx; text-align: center; border-radius: 12rpx; font-size: 28rpx; color: #6b7280; }
.seg-item.active { background: #fff; color: #1a6ff0; font-weight: 600; }
.submit { margin-top: 40rpx; }
.tip { margin-top: 24rpx; font-size: 24rpx; color: #6b7280; }
</style>
