<template>
  <view class="page-pad">
    <view class="card intro" v-if="!(mode === 'recover' && !hasSecurity)">
      <view class="intro-title">{{ mode === 'recover' ? '答对两个问题就能重设密码' : '先给自己留两道只有你知道的题' }}</view>
      <view class="intro-sub" v-if="mode === 'recover'">答对下面两个问题，就能重设登录密码。答案不用一模一样，大小写和空格不影响。</view>
      <view class="intro-sub" v-else>问题由你自己出，答案也只有你知道。以后忘记密码，就靠它们找回来，请写清楚并记牢。</view>
    </view>

    <!-- 没设过密保问题（找回模式） -->
    <view class="card" v-if="mode === 'recover' && !hasSecurity">
      <view class="warn">这台手机还没有设置密保问题，无法找回密码。</view>
      <view class="tiny muted" style="margin-top: 12rpx">如果还记得密码：登录后在「我的 → 找回密码」里设置两个问题，以后就能自己找回。</view>
      <view class="btn-primary" style="margin-top: 28rpx" @tap="goBack">返回登录</view>
    </view>

    <block v-else>
      <!-- 设置模式：问题和答案都由店长自己写 -->
      <view class="card" v-if="mode === 'setup'">
        <view class="field-label">密保问题一</view>
        <input class="input" v-model="q1" maxlength="24" placeholder="如：你的出生城市是哪里" />
        <view class="field-label">问题一的答案</view>
        <input class="input" v-model="answer1" maxlength="20" placeholder="只有你知道，越短越好记" />
        <view class="field-label">密保问题二</view>
        <input class="input" v-model="q2" maxlength="24" placeholder="如：你第一辆车的车牌尾号" />
        <view class="field-label">问题二的答案</view>
        <input class="input" v-model="answer2" maxlength="20" placeholder="只有你知道，越短越好记" />
      </view>

      <!-- 找回模式：显示店长自己设的题，同时设新密码 -->
      <block v-else>
        <view class="card">
          <view class="field-label">{{ questions[0] }}</view>
          <input class="input" v-model="answer1" maxlength="20" placeholder="请输入答案" />
          <view class="field-label">{{ questions[1] }}</view>
          <input class="input" v-model="answer2" maxlength="20" placeholder="请输入答案" />
        </view>

        <view class="card" style="margin-top: 24rpx">
          <view class="field-label">新的登录密码（至少 6 位）</view>
          <input class="input" v-model="newPwd" password maxlength="32" placeholder="新密码" />
          <view class="field-label">再输一遍新密码</view>
          <input class="input" v-model="newPwd2" password maxlength="32" placeholder="再输一次" />
        </view>
      </block>

      <view class="btn-primary submit" :class="{ disabled: saving }" @tap="submit">
        {{ saving ? '处理中…' : mode === 'recover' ? '验证并重设密码' : '保存密保问题' }}
      </view>
      <view class="btn-plain" v-if="mode === 'setup' && first" style="margin-top: 20rpx" @tap="skip">稍后再说</view>
    </block>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { clearSession } from '../../common/store'

const mode = ref('setup')
const first = ref(false)
const questions = ref(['', ''])
const hasSecurity = ref(true)
const q1 = ref('')
const q2 = ref('')
const answer1 = ref('')
const answer2 = ref('')
const newPwd = ref('')
const newPwd2 = ref('')
const saving = ref(false)

onLoad(async (q) => {
  mode.value = q && q.mode === 'recover' ? 'recover' : 'setup'
  first.value = !!(q && q.first === '1')
  try {
    hasSecurity.value = await api.hasSecurity()
  } catch (e) {
    hasSecurity.value = false
  }

  if (mode.value === 'recover') {
    // 找回时显示店长自己设的两道题
    if (hasSecurity.value) {
      try {
        const list = await api.securityQuestions()
        if (list && list.length >= 2) questions.value = list
        else hasSecurity.value = false
      } catch (e) {
        hasSecurity.value = false
      }
    }
    uni.setNavigationBarTitle({ title: '找回密码' })
    return
  }

  // 设置模式：已经设过就把原题填进来，直接改
  if (hasSecurity.value) {
    try {
      const list = await api.securityQuestions()
      if (list && list.length >= 2) {
        q1.value = list[0]
        q2.value = list[1]
      }
    } catch (e) {
      // 保留空白，让店长重填
    }
  }
  if (!first.value) uni.setNavigationBarTitle({ title: '找回密码（密保问题）' })
})

async function submit() {
  if (saving.value) return
  if (mode.value === 'setup') {
    if (!String(q1.value || '').trim()) return uni.showToast({ title: '请填写第一个密保问题', icon: 'none' })
    if (!String(q2.value || '').trim()) return uni.showToast({ title: '请填写第二个密保问题', icon: 'none' })
  }
  if (!String(answer1.value || '').trim()) return uni.showToast({ title: '请填写第一个问题的答案', icon: 'none' })
  if (!String(answer2.value || '').trim()) return uni.showToast({ title: '请填写第二个问题的答案', icon: 'none' })
  saving.value = true
  try {
    if (mode.value === 'setup') {
      await api.setSecurity(q1.value, answer1.value, q2.value, answer2.value)
      uni.showToast({ title: '密保问题已保存', icon: 'success' })
      setTimeout(() => {
        if (first.value) uni.switchTab({ url: '/pages/home/home' })
        else uni.navigateBack()
      }, 600)
      return
    }
    // 找回
    if (newPwd.value.length < 6) return uni.showToast({ title: '新密码至少 6 位', icon: 'none' })
    if (newPwd.value !== newPwd2.value) return uni.showToast({ title: '两次输入的新密码不一致', icon: 'none' })
    await api.resetBySecurity(answer1.value, answer2.value, newPwd.value)
    uni.showToast({ title: '密码已重设，请登录', icon: 'none' })
    setTimeout(() => {
      clearSession()
      uni.reLaunch({ url: '/pages/login/login' })
    }, 800)
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    saving.value = false
  }
}

function skip() {
  uni.switchTab({ url: '/pages/home/home' })
}

function goBack() {
  uni.navigateBack()
}
</script>

<style scoped>
.input { border: 2rpx solid #dfe5ee; background: #fff; border-radius: 16rpx; height: 92rpx; padding: 0 26rpx; box-sizing: border-box; }
.intro { background: #f2f7ff; border: 2rpx solid #dbe9ff; }
.intro-title { font-size: 34rpx; font-weight: 700; color: #13356b; }
.intro-sub { font-size: 25rpx; color: #4b5563; line-height: 1.7; margin-top: 10rpx; }
.warn { color: #b45309; background: #fff7ed; border-radius: 12rpx; padding: 20rpx; font-size: 26rpx; line-height: 1.6; }
.submit { margin-top: 40rpx; }
.tip { margin-top: 24rpx; font-size: 24rpx; color: #6b7280; line-height: 1.6; }
</style>
