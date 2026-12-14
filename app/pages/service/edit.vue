<template>
  <view class="page-pad">
    <view class="card">
      <view class="field-label">项目名称</view>
      <input class="input" v-model="form.name" maxlength="32" placeholder="如 标准洗车" />
      <view class="field-label">扣减次数（0 表示不走计次卡）</view>
      <input class="input" v-model="form.cost_times" type="number" placeholder="0" />
      <view class="field-label">现金价格（元）</view>
      <input class="input" v-model="form.price_yuan" type="digit" placeholder="如 30" />
    </view>
    <view class="btn-primary submit" :class="{ disabled: saving }" @tap="save">{{ saving ? '保存中…' : '保存' }}</view>
    <view class="tip">扣次 >0：计次卡按次数扣；扣次 =0：只能扣储值余额或收现金。</view>
  </view>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { plainMoney, toCents } from '../../common/format'

const id = ref(null)
const saving = ref(false)
const form = reactive({ name: '', cost_times: '0', price_yuan: '' })

onLoad(async (q) => {
  if (!q.id) uni.setNavigationBarTitle({ title: '新增项目' })
  if (q.id) {
    id.value = Number(q.id)
    try {
      const d = await api.services()
      const s = ((d && d.list) || []).find((x) => x.id === id.value)
      if (s) {
        form.name = s.name
        form.cost_times = String(s.cost_times || 0)
        form.price_yuan = String(plainMoney(s.price_cents))
      }
    } catch (e) {
      uni.showToast({ title: e.message, icon: 'none' })
    }
  }
})

async function save() {
  if (saving.value) return
  if (!form.name.trim()) {
    uni.showToast({ title: '请输入项目名称', icon: 'none' })
    return
  }
  const cost = Number(form.cost_times || 0)
  if (!Number.isInteger(cost) || cost < 0 || cost > 999) {
    uni.showToast({ title: '扣次需在 0–999 之间', icon: 'none' })
    return
  }
  const payload = { name: form.name.trim(), cost_times: cost, price_cents: toCents(form.price_yuan || 0) }
  saving.value = true
  try {
    if (id.value) await api.updateService(id.value, payload)
    else await api.createService(payload)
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
.submit { margin-top: 40rpx; }
.tip { margin-top: 24rpx; font-size: 24rpx; color: #6b7280; line-height: 1.6; }
</style>
