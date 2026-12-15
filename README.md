# 会员通（离线版）

给洗车 / 汽车美容门店店长用的单机离线会员管理系统，只打 Android 包、不联网：会员、计次卡与储值卡、开卡充值、划卡消费、冲正退卡、流水统计、操作日志、xlsx 备份导入，全在一台手机上完成。

![License](https://img.shields.io/badge/License-MIT-yellow.svg)
![Platform](https://img.shields.io/badge/Platform-Android-3ddc84.svg)
![uni-app](https://img.shields.io/badge/uni--app-Vue%203-2b9939.svg)

## 界面预览

<p>
  <img src="docs/screenshots/open-card.jpg" width="260" alt="会员开卡" />
  <img src="docs/screenshots/member-detail.jpg" width="260" alt="会员详情" />
  <img src="docs/screenshots/consume-card.jpg" width="260" alt="消费划卡" />
</p>

会员开卡 · 会员详情（卡包与最近流水）· 消费划卡（选项目 → 选卡 → 收款方式），截图为演示数据。

## 为什么是离线版

- 数据只存手机本地（SQLite），没有任何服务器地址、没有业务网络请求，飞行模式下全流程可用；
- 一个店主账号管一台手机，不做多端同步——手机丢了数据就没了，所以**备份是这版的生命线**（见下方「数据与备份」）。

## 功能

| 模块 | 内容 |
| --- | --- |
| 会员 | 姓名、手机号、车牌（可多个）、备注；按车牌 / 手机号后四位 / 姓名搜索；手机号全店查重 |
| 卡种 | 计次卡、储值卡；售价、次数、面值、赠送金额、有效期 |
| 服务项目 | 名称、计次消耗、单价 |
| 开卡 / 充值 | 计次卡续次、储值卡充值（含赠送），记收款方式（现金 / 微信 / 支付宝） |
| 划卡消费 | 选项目 → 选卡 → 确认页 → 事务内扣减并写流水；余额/次数不足拒绝；防连点重复扣款 |
| 冲正 / 退卡 | 流水只增不改；错了走冲正生成反向流水；退卡只退剩余价值 |
| 流水与统计 | 按会员、按日查流水；今日 / 本月消费笔数、划卡次数、收款金额 |
| 操作日志 | 关键操作按日、按动作筛查看 |
| 备份 | 一键导出 xlsx、导入恢复、每天自动快照保留 7 份；旧系统 Excel 导入 |
| 密码 | 「7 天输一次」密码锁、修改密码；两道密保题由店长自己出，忘记密码自己找回 |

## 快速开始

需要 [HBuilderX](https://www.dcloud.io/hbuilderx.html)（App 开发版）。

1. 用 HBuilderX 打开 **`app/` 目录**（不是仓库根目录）；
2. 连上安卓手机，菜单「运行 → 运行到手机或模拟器」（首次会装自定义基座）；
3. 出正式包：「发行 → 原生 App-云打包」，需要 DCloud 账号；`manifest.json` 已配好 SQLite 模块与 Android 权限（无额外权限），应用图标在 `app/unpackage/res/`。

> `app/manifest.json` 的 `appid` 故意留空：第一次用 HBuilderX 打开会提示「appid 为空，是否重新获取」，
> 用你自己的 DCloud 账号点一下生成即可。云打包和 Android Studio 离线打包都需要这个 appid，并且要绑定你自己的账号。

## 目录结构

```text
.
├── app/                      # uni-app 应用本体（HBuilderX 打开这个目录）
│   ├── App.vue               # 冷启动 / 回前台时的密码锁检查
│   ├── pages/                # 页面：login、home、member、cards、consume、stats、backup...
│   ├── api/index.js          # 页面调用的门面，负责登录态与数据层转发
│   ├── common/
│   │   ├── store.js          # 业务数据层（页面只调它，不写 SQL）
│   │   ├── db/               # SQLite（plus.sqlite）与浏览器 localStorage 两套适配
│   │   ├── crypto.js         # 零依赖 SHA-256 加盐哈希
│   │   ├── xlsx.js           # 零依赖 xlsx 读写（多工作表、指定表读取）
│   │   ├── sheetimport.js    # 外部 Excel 导入：表头探测、列映射、逐行校验
│   │   ├── backup.js         # 备份文件落盘 / 读取
│   │   ├── lock.js           # 7 天密码锁的纯函数
│   │   ├── schema.js         # 表结构与默认设置
│   │   └── version.js        # 应用版本号
│   ├── static/logo.png
│   └── manifest.json         # 应用名、appid、Android 配置、图标
├── docs/设计文档.md           # 需求规格、表结构、数据层接口清单
├── .gitignore
├── LICENSE
└── README.md
```

## 数据与备份

- 数据库：`_doc/carwash_local.db`（SQLite，App 私有目录），页面不直接碰 SQL。
- 导出：生成 xlsx 清单（会员 + 名下卡），写 `_doc/carwash_backup/` 并另存一份到 `_downloads`，方便微信或文件管理器发出去；文件名 `会员通备份-YYYYMMDD-HHmm.xlsx`。
- 自动快照：每天首次打开且已有会员时存一份 `会员通备份-YYYYMMDD-自动.xlsx`，保留最近 7 份。
- ⚠️ 备份文件是明文 Excel，里面有全部会员的姓名、手机号、车牌和余额，**不要乱发**——不要发到群里、不要传不明网盘，只发给自己保存。
- 导入恢复：以备份为准覆盖会员与卡，账号与密码保留，历史流水按开卡记录重建（原流水明细不还原）。**建议先用一份旧备份在另一台机器上走一遍再动真数据。**

## 外部 Excel 导入

老系统 / 别家收银软件导出的 xlsx 格式五花八门，导入按「先预览、再入库」三步走（粘贴表格也走同一套校验）：

1. **选表**：选文件或直接粘贴，多工作表可下拉切换（隐藏表也能读）；
2. **定表头、配列**：自动在前 15 行里探测表头行（也可手动点选），按列名别名 / 包含 / 字符重叠匹配姓名、手机号、卡类型、剩余次数、余额、车牌等字段；识别不准可手动改或选「不导入」；
3. **预览确认**：逐行显示正常 / 警告 / 错误 / 已存在及原因，可勾选要导入的行，确认前不写库。

校验规则：姓名和手机号都没有的行跳过；手机号不是 11 位标错误不导；没有手机号只建会员卡（警告，默认导）；卡类型认不出时按次数 / 余额兜底；同手机号多行合并成一个会员、多张卡，车牌可用空格或逗号等分隔多个；金额支持 ￥ 和千分位，日期支持 Excel 序列号，「不限次」按不限次卡处理；手机号已存在的会员导入时跳过，不覆盖已有卡。空行跳过，合并单元格取左上角值；只有表头没数据、或文件不是 .xlsx 时会有明确提示。

实现：`app/common/xlsx.js`（`listSheets` / `readSheetRows`，`parseXlsx` 保留为兼容封装）、`app/common/sheetimport.js`（`buildImportPlan`：表头探测 + 列映射 + 逐行校验 + 同人合并，纯计算）、`app/common/store.js` 的 `planImport` / `importXlsx`、`app/api/index.js` 的 `importPlan`、页面 `app/pages/backup/status.vue`。不改数据库表结构，入库仍走 `rebuildPeople(entries, { replace: false })`；列映射存列下标（字段 → 列）。

## 密码锁

- 默认「7 天输一次」：上次输对密码后 7×24 小时内打开 App 直接进首页；满 7 天后重新输密码并重新计时。
- 「我的」页可关闭密码锁；忘记密码用店长自己设置的两道密保题找回。
- 店名在首次使用时由店长自己填，之后可在「我的 → 门店信息」里改，登录页标题跟着店名走。
- 纯本地时间判断，改系统时间可以绕过——这是单机离线应用的固有限制，不做防篡改。

## 版本核对

`app/common/version.js` 里 `APP_VERSION` 是应用版本号，会显示在登录页和「我的」页底部。改完代码重新打包安装即可，旧包会直接覆盖。

## 已知限制

- 单机单账号，不做多台手机同步；多店汇总接口保留，但当前只有单店口径。
- 恢复备份只还原会员与卡，历史流水按开卡记录重建。
- 外部导入依赖识别与人工确认，导入前请先用几条数据试导核对。
- 只在 Android 上打包验证过；没有 iOS 包。

## 开发约定

- 金额一律用「分」存整数，页面负责换算显示；次数用整数。
- 流水只增不改不删，错了走冲正。
- 不允许出现服务器地址或业务网络请求。
- xlsx 读写用 `app/common/xlsx.js` 自带实现，不引 SheetJS 等第三方库；预览用 `planImport`，确认后 `importXlsx` 才写库。
- 规格以 `docs/设计文档.md` 为准，改动先改文档再改代码。

## 许可证

[MIT](LICENSE)
