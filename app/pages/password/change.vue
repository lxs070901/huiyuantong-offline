<template>
  <view class="page-pad">
    <view class="card" v-if="forced">
      <view class="warn">首次登录需要先修改密码，改完后需要重新登录。</view>
    </view>
    <view class="card">
      <view class="field-label">原密码</view>
      <input class="input" v-model="oldPwd" password placeholder="当前登录密码" />
      <view class="field-label">新密码（至少 6 位）</view>
      <input class="input" v-model="newPwd" password placeholder="新密码" />
      <view class="field-label">确认新密码</view>
      <input class="input" v-model="newPwd2" password placeholder="再输一次" />
    </view>
    <view class="btn-primary submit" :class="{ disabled: saving }" @tap="save">{{ saving ? '提交中…' : '保存并重新登录' }}</view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { clearSession } from '../../common/store'

const forced = ref(false)
const oldPwd = ref('')
const newPwd = ref('')
const newPwd2 = ref('')
const saving = ref(false)

onLoad((q) => {
  forced.value = q.forced === '1'
})

async function save() {
  if (saving.value) return
  if (!oldPwd.value) return uni.showToast({ title: '请输入原密码', icon: 'none' })
  if (newPwd.value.length < 6) return uni.showToast({ title: '新密码至少 6 位', icon: 'none' })
  if (newPwd.value === oldPwd.value) return uni.showToast({ title: '新密码不能与原密码相同', icon: 'none' })
  if (newPwd.value !== newPwd2.value) return uni.showToast({ title: '两次输入的新密码不一致', icon: 'none' })
  saving.value = true
  try {
    await api.changePassword(oldPwd.value, newPwd.value)
    clearSession()
    uni.showToast({ title: '密码已修改，请重新登录', icon: 'none' })
    setTimeout(() => uni.reLaunch({ url: '/pages/login/login' }), 700)
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.warn { color: #b45309; background: #fff7ed; border-radius: 12rpx; padding: 20rpx; font-size: 26rpx; line-height: 1.6; }
.submit { margin-top: 40rpx; }
</style>
