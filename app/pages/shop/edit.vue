<template>
  <view class="page-pad">
    <view class="card">
      <view class="field-label">门店名称</view>
      <input class="input" v-model="form.name" maxlength="32" placeholder="如 阳光洗车店" />
      <view class="field-label">招牌简称（选填）</view>
      <input class="input" v-model="form.sign_name" maxlength="16" placeholder="首页显示用，不填就用全名" />
      <view class="field-label">门店电话（选填）</view>
      <input class="input" v-model="form.contact_phone" maxlength="20" type="number" placeholder="顾客打过来的号码" />
    </view>
    <view class="btn-primary submit" :class="{ disabled: saving }" @tap="save">{{ saving ? '保存中…' : '保存' }}</view>
  </view>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { setShops } from '../../common/store'

const saving = ref(false)
const form = reactive({ name: '', sign_name: '', contact_phone: '' })

onLoad(async () => {
  try {
    const d = await api.shops()
    const s = ((d && d.list) || [])[0]
    if (s) {
      form.name = s.name
      form.sign_name = s.sign_name || ''
      form.contact_phone = s.contact_phone || ''
    }
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
})

async function save() {
  if (saving.value) return
  if (!form.name.trim()) {
    uni.showToast({ title: '请输入门店名称', icon: 'none' })
    return
  }
  saving.value = true
  try {
    const d = await api.updateShop({
      name: form.name.trim(),
      sign_name: form.sign_name.trim(),
      contact_phone: form.contact_phone.trim()
    })
    if (d && d.shop) setShops([d.shop])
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
