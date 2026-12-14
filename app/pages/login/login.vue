<template>
  <view class="wrap">
    <view class="brand">
      <image class="logo" src="/static/logo.png" mode="aspectFit" />
      <view class="name">{{ appName }}</view>
      <view class="slogan">{{ initialized ? '输入密码，开始今天的生意' : '第一次使用，先设一个只有你知道的密码' }}</view>
    </view>

    <view class="panel">
      <!-- 首次初始化：先填店名，再设登录密码 -->
      <block v-if="!initialized">
        <view class="label">门店名称</view>
        <input class="input" v-model="shopName" maxlength="20" placeholder="如：阳光洗车店（以后可在「门店信息」里改）" placeholder-class="ph" />
        <view class="label">设置登录密码</view>
        <input class="input" v-model="password" password maxlength="32" placeholder="至少 6 位，别忘了" placeholder-class="ph" />
        <view class="label">再输一遍</view>
        <input class="input" v-model="password2" password maxlength="32" placeholder="两次要一样" placeholder-class="ph" />
        <view class="btn-primary" :class="{ disabled: loading }" @tap="doSetup">{{ loading ? '正在创建…' : '开始使用' }}</view>
        <view class="tips">
          <view class="tip">· 这个密码只有你自己知道，请记牢；忘了可以用密保问题找回</view>
          <view class="tip">· 全部数据只存在这台手机上，不会上传到任何服务器</view>
        </view>
      </block>

      <!-- 日常登录 -->
      <block v-else>
        <view class="label">登录密码</view>
        <input class="input" v-model="password" password maxlength="32" placeholder="请输入密码" placeholder-class="ph" @confirm="doLogin" />
        <view class="btn-primary" :class="{ disabled: loading }" @tap="doLogin(false)">{{ loading ? '登录中…' : '登录' }}</view>
        <view class="hint" @tap="goRecover">{{ hasSecurity ? '忘记密码？用密保问题找回' : '忘记密码？' }}</view>
      </block>
    </view>

    <!-- 底部提醒：密码要记住 -->
    <view class="remember">
      <text class="remember-title">请一定记住这个密码</text>
      <text class="remember-sub">密码只存在这台手机上，没有客服能帮你重置。忘记了只能用你设置的密保问题找回。</text>
    </view>

    <view class="footer">
      <text class="ver">版本 {{ version }}</text>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../api'
import { loadSession, setSession } from '../../common/store'
import { SHOP_NAME } from '../../common/schema'
import { APP_VERSION } from '../../common/version'

const appName = ref(SHOP_NAME + '会员')
const version = APP_VERSION

const initialized = ref(true)
const hasSecurity = ref(false)
const shopName = ref('')
const password = ref('')
const password2 = ref('')
const loading = ref(false)

onShow(async () => {
  loadSession()
  try {
    const d = await api.isInitialized()
    initialized.value = !!(d && d.initialized)
    hasSecurity.value = !!(d && d.has_security)
    if (initialized.value) {
      // 店名由店长填写，登录页标题跟着店名走
      try {
        const s = await api.shops()
        const shop = ((s && s.list) || [])[0]
        if (shop && shop.name) appName.value = shop.name + '会员'
      } catch (e) {
        // 读不到就沿用默认品牌名
      }
    }
  } catch (e) {
    initialized.value = true
  }
})

async function doSetup() {
  if (loading.value) return
  const name = String(shopName.value || '').trim()
  if (!name) {
    return uni.showToast({ title: '请填写门店名称', icon: 'none' })
  }
  if (!password.value || password.value.length < 6) {
    return uni.showToast({ title: '登录密码至少 6 位', icon: 'none' })
  }
  if (password.value !== password2.value) {
    return uni.showToast({ title: '两次输入的密码不一样', icon: 'none' })
  }
  loading.value = true
  try {
    const pwd = password.value
    await api.setup(pwd, name)
    initialized.value = true
    password.value = ''
    password2.value = ''
    // 初始化完成后直接登录，再去设置密保问题
    await doLogin(true, pwd)
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    loading.value = false
  }
}

async function doLogin(afterSetup, pwd) {
  const isSetup = afterSetup === true
  if (loading.value && !isSetup) return
  const secret = pwd || password.value
  if (!secret) {
    return uni.showToast({ title: '请输入密码', icon: 'none' })
  }
  loading.value = true
  try {
    const data = await api.login('', secret)
    setSession(data.token, data.account, data.shops)
    password.value = ''
    if (isSetup) {
      // 刚建好账号：直接引导去设密保问题（跳过后也能在「我的」里补设）
      uni.redirectTo({ url: '/pages/password/security?mode=setup&first=1' })
    } else {
      uni.switchTab({ url: '/pages/home/home' })
    }
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    loading.value = false
  }
}

function goRecover() {
  uni.navigateTo({ url: '/pages/password/security?mode=recover' })
}
</script>

<style scoped>
.wrap {
  min-height: 100vh;
  background: linear-gradient(170deg, #1552b8 0%, #1a6ff0 52%, #f4f6f9 52%, #f4f6f9 100%);
  padding: 0 48rpx;
  box-sizing: border-box;
}
.brand { padding: 150rpx 8rpx 56rpx; color: #fff; }
.logo { width: 144rpx; height: 144rpx; border-radius: 32rpx; background: #fff; }
.name { font-size: 56rpx; font-weight: 700; margin-top: 28rpx; letter-spacing: 2rpx; }
.slogan { font-size: 27rpx; color: rgba(255, 255, 255, 0.82); margin-top: 10rpx; }

.panel { background: #fff; border-radius: 28rpx; padding: 36rpx 32rpx 40rpx; box-shadow: 0 6rpx 32rpx rgba(16, 42, 84, 0.12); }
.label { font-size: 27rpx; color: #6b7280; margin: 24rpx 0 12rpx; }
.label:first-child { margin-top: 0; }
.input { height: 96rpx; background: #f5f7fa; border-radius: 16rpx; padding: 0 28rpx; font-size: 32rpx; color: #111827; }
.ph { color: #b6bec9; }
.btn-primary { height: 104rpx; line-height: 104rpx; text-align: center; border-radius: 20rpx; background: #1a6ff0; color: #fff; font-size: 34rpx; font-weight: 600; margin-top: 36rpx; }
.btn-primary.disabled { opacity: 0.6; }
.hint { text-align: center; font-size: 26rpx; color: #6b7280; margin-top: 28rpx; }
.tips { margin-top: 24rpx; }
.tip { font-size: 24rpx; color: #6b7280; line-height: 1.6; }

.remember { margin-top: 36rpx; background: rgba(255, 255, 255, 0.92); border-radius: 20rpx; padding: 24rpx 28rpx; }
.remember-title { display: block; font-size: 28rpx; font-weight: 600; color: #b45309; }
.remember-sub { display: block; font-size: 24rpx; color: #6b7280; line-height: 1.6; margin-top: 8rpx; }

.footer { padding: 36rpx 0 40rpx; text-align: center; }
.ver { font-size: 22rpx; color: #b6bec9; }
</style>
