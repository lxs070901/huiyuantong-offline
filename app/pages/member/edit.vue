<template>
  <view class="page">
    <view class="searchbar">
      <text class="s-icon">⌕</text>
      <input
        class="s-input grow"
        v-model="keyword"
        placeholder="搜索会员导入已有会员信息"
        placeholder-class="ph"
        confirm-type="search"
        @confirm="doSearch"
      />
      <view class="s-btn" @tap="doSearch">搜索</view>
    </view>
    <view class="hint" v-if="keyword && !results.length && searched">没有匹配的会员，可以直接新建</view>
    <view class="search-list" v-if="results.length">
      <view class="s-row" v-for="m in results" :key="m.id" @tap="pick(m)">
        <text class="bold">{{ m.name }}</text>
        <text class="tiny muted">{{ m.phone }}</text>
        <text class="tiny muted">{{ (m.plates_list || []).join(' / ') }}</text>
      </view>
    </view>

    <view class="form">
      <view class="frow">
        <text class="lbl req">用户姓名</text>
        <input class="inp" v-model="form.name" placeholder="请输入用户姓名" placeholder-class="ph" />
      </view>
      <view class="frow">
        <text class="lbl req">手机号</text>
        <input class="inp" v-model="form.phone" type="number" maxlength="11" placeholder="请输入手机号" placeholder-class="ph" />
      </view>

      <view class="frow plate-row" v-for="(p, i) in form.plates" :key="'p' + i">
        <text class="lbl req">车牌号{{ form.plates.length > 1 ? i + 1 : '' }}</text>
        <view class="plate-box">
          <picker :range="PROVINCES" :value="provIndex(p)" @change="(e) => setProv(i, e.detail.value)">
            <view class="plate-seg">{{ plateProv(p) }} ▾</view>
          </picker>
          <picker :range="LETTERS" :value="letterIndex(p)" @change="(e) => setLetter(i, e.detail.value)">
            <view class="plate-seg">{{ plateLetter(p) }} ▾</view>
          </picker>
          <input
            class="inp plate-tail"
            :value="plateTail(p)"
            maxlength="6"
            placeholder="后 5 位"
            placeholder-class="ph"
            @input="(e) => setTail(i, e.detail.value)"
          />
        </view>
        <text class="rm" v-if="form.plates.length > 1" @tap="removePlate(i)">删除</text>
      </view>
      <view class="frow add-row" @tap="addPlate">
        <text class="lbl">添加车牌</text>
        <text class="add">＋ 添加</text>
      </view>

      <view class="frow" v-if="!isEdit">
        <text class="lbl req">会员类型</text>
        <view class="radios">
          <view class="radio" :class="{ on: form.kind === 'count' }" @tap="form.kind = 'count'">
            <text class="dot">{{ form.kind === 'count' ? '✓' : '' }}</text><text>计次卡</text>
          </view>
          <view class="radio" :class="{ on: form.kind === 'year' }" @tap="form.kind = 'year'">
            <text class="dot">{{ form.kind === 'year' ? '✓' : '' }}</text><text>年卡</text>
          </view>
          <view class="radio" :class="{ on: form.kind === 'balance' }" @tap="form.kind = 'balance'">
            <text class="dot">{{ form.kind === 'balance' ? '✓' : '' }}</text><text>储值卡</text>
          </view>
        </view>
      </view>

      <view class="frow" v-if="!isEdit">
        <text class="lbl req">开卡金额</text>
        <input class="inp" v-model="form.paid" type="digit" placeholder="请输入开卡金额" placeholder-class="ph" />
        <text class="unit">元</text>
      </view>

      <view class="frow" v-if="!isEdit && form.kind === 'count'">
        <text class="lbl req">洗车次数</text>
        <input class="inp" v-model="form.times" type="number" placeholder="请输入洗车次数" placeholder-class="ph" />
        <text class="unit">次</text>
      </view>

      <view class="frow" v-if="!isEdit && form.kind === 'balance'">
        <text class="lbl">赠送金额</text>
        <input class="inp" v-model="form.gift" type="digit" placeholder="不需要则不填" placeholder-class="ph" />
        <text class="unit">元</text>
      </view>

      <view class="frow" v-if="!isEdit">
        <text class="lbl">有效期</text>
        <input class="inp" v-model="form.days" type="number" placeholder="不填按长期有效" placeholder-class="ph" />
        <text class="unit">天</text>
      </view>

      <view class="frow">
        <text class="lbl">备注信息</text>
        <input class="inp" v-model="form.remark" placeholder="请输入备注信息" placeholder-class="ph" />
      </view>

      <view class="frow" v-if="!isEdit">
        <text class="lbl">支付方式</text>
        <view class="pays">
          <view class="pay" :class="{ on: form.pay === 'cash' }" @tap="form.pay = 'cash'">现金</view>
          <view class="pay" :class="{ on: form.pay === 'wechat' }" @tap="form.pay = 'wechat'">微信</view>
          <view class="pay" :class="{ on: form.pay === 'alipay' }" @tap="form.pay = 'alipay'">支付宝</view>
        </view>
      </view>
    </view>

    <view class="btn-primary submit" :class="{ disabled: saving }" @tap="save">
      {{ saving ? '提交中…' : (isEdit ? '保存修改' : '立即添加') }}
    </view>
  </view>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../api'
import { store } from '../../common/store'
import { toCents } from '../../common/format'

const id = ref(null)
const isEdit = ref(false)
const saving = ref(false)
// 车牌：省简称 + 字母 + 后 5/6 位，默认「京」
const PROVINCES = ['京', '津', '冀', '晋', '蒙', '辽', '吉', '黑', '沪', '苏', '浙', '皖', '闽', '赣', '鲁', '豫', '鄂', '湘', '粤', '桂', '琼', '渝', '川', '贵', '云', '藏', '陕', '甘', '青', '宁', '新']
const LETTERS = 'ABCDEFGHJKLMNOPQRSTUVWXYZ'.split('')

function plateProv(p) {
  const s = String(p || '').toUpperCase()
  return PROVINCES.indexOf(s.charAt(0)) >= 0 ? s.charAt(0) : '京'
}
function plateLetter(p) {
  const s = String(p || '').toUpperCase()
  const ch = s.charAt(1)
  return LETTERS.indexOf(ch) >= 0 ? ch : 'A'
}
function plateTail(p) {
  const s = String(p || '').toUpperCase()
  if (PROVINCES.indexOf(s.charAt(0)) < 0) return s
  if (LETTERS.indexOf(s.charAt(1)) < 0) return s.slice(1)
  return s.slice(2)
}
function provIndex(p) {
  const i = PROVINCES.indexOf(plateProv(p))
  return i < 0 ? 0 : i
}
function letterIndex(p) {
  const i = LETTERS.indexOf(plateLetter(p))
  return i < 0 ? 0 : i
}
function rebuildPlate(i, prov, letter, tail) {
  const t = String(tail || '').replace(/[^0-9A-Z]/gi, '').toUpperCase().slice(0, 6)
  form.plates[i] = t ? prov + letter + t : ''
}
function setProv(i, idx) {
  const p = form.plates[i]
  rebuildPlate(i, PROVINCES[Number(idx)] || '京', plateLetter(p), plateTail(p))
}
function setLetter(i, idx) {
  const p = form.plates[i]
  rebuildPlate(i, plateProv(p), LETTERS[Number(idx)] || 'A', plateTail(p))
}
function setTail(i, val) {
  const p = form.plates[i]
  rebuildPlate(i, plateProv(p), plateLetter(p), val)
}

const keyword = ref('')
const results = ref([])
const searched = ref(false)
const originalPhone = ref('')

const form = reactive({
  name: '',
  phone: '',
  plates: [''],
  kind: 'count',
  paid: '',
  times: '',
  gift: '',
  days: '',
  remark: '',
  pay: 'cash'
})

onLoad(async (q) => {
  if (q && q.id) {
    id.value = Number(q.id)
    isEdit.value = true
    uni.setNavigationBarTitle({ title: '会员资料' })
    try {
      const d = await api.member(id.value)
      const m = d.member || d
      form.name = m.name || ''
      form.phone = m.phone || ''
      form.plates = (m.plates_list && m.plates_list.length) ? m.plates_list.slice() : [m.plate_no || '']
      form.remark = m.remark || ''
      originalPhone.value = m.phone || ''
    } catch (e) {
      uni.showToast({ title: e.message, icon: 'none' })
    }
  } else {
    uni.setNavigationBarTitle({ title: '会员开卡' })
  }
})

async function doSearch() {
  const k = keyword.value.trim()
  if (!k) return
  try {
    const d = await api.members(k, 1, 5)
    results.value = (d && d.list) || []
    searched.value = true
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  }
}

function pick(m) {
  form.name = m.name || ''
  form.phone = m.phone || ''
  form.plates = (m.plates_list && m.plates_list.length) ? m.plates_list.slice() : [m.plate_no || '']
  results.value = []
  keyword.value = ''
  uni.showToast({ title: '已导入会员信息', icon: 'none' })
}

function addPlate() {
  if (form.plates.length >= 4) {
    uni.showToast({ title: '最多登记 4 个车牌', icon: 'none' })
    return
  }
  form.plates.push('')
}

function removePlate(i) {
  form.plates.splice(i, 1)
  if (!form.plates.length) form.plates.push('')
}

function checkPlates() {
  const list = form.plates.map((p) => String(p || '').trim().toUpperCase()).filter(Boolean)
  if (!list.length) {
    uni.showToast({ title: '请填写车牌号', icon: 'none' })
    return null
  }
  for (const p of list) {
    if (p.length < 7) {
      uni.showToast({ title: `车牌「${p}」不完整，后 5 位还没填`, icon: 'none' })
      return null
    }
  }
  return list
}

async function save() {
  if (saving.value) return
  if (!form.name.trim()) return uni.showToast({ title: '请输入用户姓名', icon: 'none' })
  if (!/^1\d{10}$/.test(form.phone)) return uni.showToast({ title: '请输入 11 位手机号', icon: 'none' })
  const plates = checkPlates()
  if (!plates) return

  const base = { name: form.name.trim(), phone: form.phone.trim(), plates, remark: form.remark.trim() }

  if (isEdit.value) {
    if (form.phone !== originalPhone.value) {
      const ok = await new Promise((resolve) => {
        uni.showModal({
          title: '确认改手机号',
          content: `手机号将改为 ${form.phone}，这个号码以后就是查找会员的凭证，确定要改吗？`,
          confirmText: '确认修改',
          cancelText: '再想想',
          success: (r) => resolve(!!r.confirm),
          fail: () => resolve(false)
        })
      })
      if (!ok) return
    }
    saving.value = true
    try {
      await api.updateMember(id.value, Object.assign({ phone_confirm: true }, base))
      uni.showToast({ title: '已保存', icon: 'success' })
      setTimeout(() => uni.navigateBack(), 500)
    } catch (e) {
      uni.showToast({ title: e.message, icon: 'none' })
    } finally {
      saving.value = false
    }
    return
  }

  const paid = toCents(form.paid)
  if (paid == null || paid < 0) return uni.showToast({ title: '请输入开卡金额', icon: 'none' })
  if (form.kind === 'count') {
    const n = Number(form.times)
    if (!Number.isInteger(n) || n <= 0) return uni.showToast({ title: '请输入洗车次数', icon: 'none' })
  }
  if (form.kind === 'balance' && paid <= 0 && !toCents(form.gift)) {
    return uni.showToast({ title: '请输入开卡金额', icon: 'none' })
  }

  saving.value = true
  try {
    const created = await api.createMember(Object.assign({ shop_id: store.currentShopId }, base))
    const member = created.member || created
    if (created.existed) {
      // 手机号已有会员：只把新填的车牌并进去，不改姓名/手机号（避免打错手机号把别人的名字改掉）
      try {
        const merged = Array.from(new Set([].concat(member.plates_list || [], base.plates).filter(Boolean)))
        await api.updateMember(member.id, { name: member.name, phone: member.phone, plates: merged })
      } catch (e) {
        // 同步失败不阻断开卡
      }
    }
    const payload = {
      member_id: member.id,
      kind: form.kind,
      paid_cents: paid,
      pay_method: form.pay,
      remark: form.remark.trim()
    }
    if (form.kind === 'count') payload.times = Number(form.times)
    if (form.kind === 'balance') {
      payload.add_cents = paid
      payload.gift_cents = toCents(form.gift) || 0
    }
    if (form.days) payload.valid_days = Number(form.days)
    const res = await api.openCardDirect(payload)
    const card = res.card || {}
    uni.showToast({
      title: created.existed ? `该手机号已是老会员「${member.name || ''}」，已给他开卡` : `已开卡：${card.card_type_name || ''}`,
      icon: 'none'
    })
    setTimeout(() => {
      uni.redirectTo({ url: `/pages/member/detail?id=${member.id}` })
    }, 700)
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' })
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.page { padding: 0 0 60rpx; background: #fff; min-height: 100vh; }
.searchbar { display: flex; align-items: center; background: #eef2f7; border-radius: 999rpx; margin: 20rpx 24rpx; padding: 6rpx 10rpx 6rpx 24rpx; }
.s-icon { font-size: 32rpx; color: #94a3b8; margin-right: 10rpx; }
.s-input { height: 68rpx; font-size: 28rpx; }
.s-btn { height: 64rpx; line-height: 64rpx; padding: 0 26rpx; border-radius: 999rpx; background: #1a6ff0; color: #fff; font-size: 26rpx; }
.ph { color: #b6bec9; }
.hint { margin: 0 32rpx 8rpx; font-size: 24rpx; color: #94a3b8; }
.search-list { margin: 0 24rpx 12rpx; border: 2rpx solid #eef2f7; border-radius: 16rpx; overflow: hidden; }
.s-row { display: flex; justify-content: space-between; align-items: center; padding: 22rpx 24rpx; border-bottom: 2rpx solid #f1f4f8; font-size: 28rpx; }
.s-row:last-child { border-bottom: none; }

.form { padding: 0 24rpx; }
.frow { display: flex; align-items: center; min-height: 104rpx; border-bottom: 2rpx solid #f1f4f8; }
.lbl { width: 190rpx; font-size: 30rpx; color: #374151; flex-shrink: 0; }
.req::before { content: '*'; color: #e5484d; margin-right: 6rpx; }
.inp { flex: 1; font-size: 30rpx; text-align: right; }
.unit { margin-left: 10rpx; font-size: 26rpx; color: #94a3b8; }
.rm { margin-left: 14rpx; font-size: 24rpx; color: #e5484d; }
.plate-row .lbl { width: 150rpx; }
.plate-box { flex: 1; display: flex; align-items: center; justify-content: flex-end; }
.plate-seg { padding: 10rpx 14rpx; margin-left: 10rpx; border: 2rpx solid #dfe6ef; border-radius: 12rpx; font-size: 30rpx; color: #1f2937; background: #f8fafc; }
.plate-tail { flex: 0 0 auto; width: 190rpx; text-align: center; letter-spacing: 3rpx; font-weight: 600; }
.add-row .add { color: #1a6ff0; font-size: 28rpx; }
.radios { display: flex; flex: 1; justify-content: flex-end; }
.radio { display: flex; align-items: center; margin-left: 28rpx; font-size: 28rpx; color: #374151; }
.dot { width: 38rpx; height: 38rpx; line-height: 36rpx; text-align: center; border-radius: 50%; border: 2rpx solid #cfd6df; color: #fff; font-size: 24rpx; margin-right: 10rpx; }
.radio.on .dot { background: #1a6ff0; border-color: #1a6ff0; }
.radio.on { color: #1a6ff0; font-weight: 600; }
.pays { display: flex; flex: 1; justify-content: flex-end; }
.pay { margin-left: 18rpx; padding: 10rpx 26rpx; border-radius: 999rpx; background: #f4f6f9; font-size: 26rpx; color: #6b7280; }
.pay.on { background: #eaf1ff; color: #1a6ff0; font-weight: 600; }
.submit { margin: 40rpx 32rpx 0; }
.tip { margin: 20rpx 32rpx 0; font-size: 24rpx; color: #94a3b8; line-height: 1.6; }
</style>
