<script setup>
import { onLaunch, onShow } from '@dcloudio/uni-app'
import { loadSession, isLogin, clearSession, store, settings, backup } from './common/store'
import { ensureReady } from './common/db'

onLaunch(async () => {
  // 先把本地库打开并载入内存，任何页面拿数据前都已是就绪状态
  try {
    await ensureReady()
  } catch (e) {
    // 库打不开时页面会给出中文提示，这里不吞掉后续流程
  }
  // 每天第一次打开自动存一份本机快照，保留最近 7 份
  try {
    await backup.dailySnapshot()
  } catch (e) {}
  loadSession()
  // 密码锁：距上次输对密码满 7 天（或从没记录）就清掉登录态，回登录页
  if (store.account && settings.needsUnlock()) {
    clearSession()
    uni.reLaunch({ url: '/pages/login/login' })
  }
})

onShow(() => {
  loadSession()
  // 后台挂过 7 天回来，同样要重新输密码；跳转交给下面的 !isLogin() 分支
  if (store.account && settings.needsUnlock()) {
    clearSession()
  }
  if (!isLogin()) {
    const pages = getCurrentPages ? getCurrentPages() : []
    const cur = pages.length ? pages[pages.length - 1].route || '' : ''
    const opts = pages.length ? pages[pages.length - 1].options || {} : {}
    // 登录页本身、以及未登录时的「用密保问题找回密码」页，不强制回登录页
    const free = cur.indexOf('pages/login/login') >= 0 ||
      (cur.indexOf('pages/password/security') >= 0 && opts.mode === 'recover')
    if (!free) {
      uni.reLaunch({ url: '/pages/login/login' })
    }
  }
})
</script>

<style>
/* 统一按 border-box 计算，避免「宽度 48% + 内边距」把两列布局挤成一列 */
view,
uni-view,
scroll-view,
uni-scroll-view,
text,
uni-text,
input,
uni-input,
textarea,
uni-textarea {
  box-sizing: border-box;
}

page {
  background: #f4f6f9;
  color: #111827;
  font-size: 32rpx;
  line-height: 1.55;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Helvetica Neue', 'Microsoft YaHei', sans-serif;
}

.row { display: flex; align-items: center; }
.between { display: flex; align-items: center; justify-content: space-between; }
.grow { flex: 1; min-width: 0; }
.muted { color: #6b7280; }
.small { font-size: 26rpx; }
.tiny { font-size: 24rpx; }
.bold { font-weight: 600; }
.danger { color: #dc2626; }
.success { color: #16a34a; }
.primary { color: #1a6ff0; }
.center { text-align: center; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.page-pad { padding: 24rpx 32rpx 48rpx; }

.card {
  background: #fff;
  border-radius: 24rpx;
  padding: 32rpx;
  box-shadow: 0 2rpx 16rpx rgba(17, 24, 39, 0.05);
}

.section-title {
  font-size: 30rpx;
  font-weight: 600;
  color: #374151;
  margin: 36rpx 32rpx 16rpx;
}

.btn-primary {
  height: 104rpx;
  line-height: 104rpx;
  text-align: center;
  border-radius: 20rpx;
  background: #1a6ff0;
  color: #fff;
  font-size: 34rpx;
  font-weight: 600;
}
.btn-primary.disabled { opacity: 0.55; }
.btn-ghost {
  height: 96rpx;
  line-height: 96rpx;
  text-align: center;
  border-radius: 20rpx;
  background: #eef4ff;
  color: #1a6ff0;
  font-size: 32rpx;
  font-weight: 600;
}
.btn-plain {
  height: 88rpx;
  line-height: 88rpx;
  text-align: center;
  border-radius: 18rpx;
  border: 2rpx solid #dbe2ea;
  color: #374151;
  font-size: 30rpx;
  background: #fff;
}

.input {
  height: 96rpx;
  background: #fff;
  border-radius: 16rpx;
  padding: 0 28rpx;
  font-size: 32rpx;
  color: #111827;
}
.field-label { font-size: 28rpx; color: #6b7280; margin: 28rpx 0 12rpx; }

.badge {
  display: inline-block;
  padding: 4rpx 16rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  line-height: 1.6;
}
.badge-blue { background: #eaf1ff; color: #1a6ff0; }
.badge-green { background: #e8f7ee; color: #15803d; }
.badge-gray { background: #eef1f5; color: #6b7280; }
.badge-red { background: #fdecec; color: #b91c1c; }

.empty { padding: 80rpx 0; text-align: center; color: #6b7280; font-size: 28rpx; }

.divider { height: 2rpx; background: #eef1f5; }

/* H5 tabBar：默认字号 10px 偏小、未选中色对比不足 */
.uni-tabbar__label { font-size: 12px !important; color: #4b5563 !important; }
.uni-tabbar__item--active .uni-tabbar__label { color: #1a6ff0 !important; font-weight: 600; }
</style>
