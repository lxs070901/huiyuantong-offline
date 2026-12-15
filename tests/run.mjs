// 纯函数回归测试：node tests/run.mjs
// 只测不依赖 uni / SQLite 的模块（crypto、lock、format），改坏了立刻能发现。
import assert from 'node:assert'
import { sha256Hex, hashSecret, verifySecret } from '../app/common/crypto.js'
import { parseStamp, modeFromLegacy, needsUnlock, WEEK_MS } from '../app/common/lock.js'
import { yuan, toCents, maskPhone } from '../app/common/format.js'

let n = 0
const ok = (cond, msg) => { assert.ok(cond, msg); n++ }

// crypto：已知向量 + 哈希校验
ok(sha256Hex('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'sha256 abc 向量')
ok(sha256Hex('') === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'sha256 空串向量')
const h = hashSecret('123456')
ok(verifySecret('123456', h), '正确密码应通过')
ok(!verifySecret('123457', h), '错误密码应拒绝')
ok(hashSecret('123456') !== h, '两次哈希盐应不同')

// lock：7 天密码锁判定
ok(parseStamp('2026-02-31') === 0, '非法日期返回 0')
ok(parseStamp('garbage') === 0, '垃圾输入返回 0')
ok(modeFromLegacy('', '0') === 'off', '老字段 lock_enabled=0 → off')
ok(modeFromLegacy('', '') === 'week', '默认 week')
const now = Date.now()
const stamp = (ms) => { const d = new Date(ms); const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` }
ok(needsUnlock('week', stamp(now - WEEK_MS - 1000), now), '超过 7 天要解锁')
ok(!needsUnlock('week', stamp(now - 1000), now), '刚解锁不用再输')
ok(!needsUnlock('off', stamp(now - WEEK_MS * 10), now), '关闭密码锁永不拦截')

// format：金额分/元互转、手机号脱敏
ok(toCents('12.34') === 1234, '12.34 元 = 1234 分')
ok(toCents('0.1') === 10, '0.1 元 = 10 分')
ok(yuan(1234).includes('12.34'), '1234 分显示 12.34')
ok(maskPhone('13800138000') === '138****8000', '手机号脱敏')

console.log(`全部通过：${n} 条断言`)
