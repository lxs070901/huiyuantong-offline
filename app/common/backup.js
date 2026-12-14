// 备份文件的落盘与读取（xlsx 二进制）。
// App（真机）：plus.io 写到 _doc/carwash_backup/，并另存一份到 _downloads，方便用微信/文件管理器发出去。
// H5（调试）：用浏览器下载 + localStorage 存 base64，逻辑与真机一致。
import { bytesToBase64, base64ToBytes } from './xlsx'

const APP_DIR = '_doc/carwash_backup'
const DOWNLOAD_DIR = '_downloads'
const H5_INDEX = 'carwash_backup_index'

export const FILE_PREFIX = '会员通备份-'

function isApp() {
  return typeof plus !== 'undefined' && plus.io && typeof plus.io.resolveLocalFileSystemURL === 'function'
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

export function stampName(d = new Date()) {
  return `${FILE_PREFIX}${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.xlsx`
}

function resolveDir(path) {
  return new Promise((resolve, reject) => {
    plus.io.resolveLocalFileSystemURL(
      path,
      (entry) => resolve(entry),
      () => reject(new Error('找不到目录：' + path))
    )
  })
}

function getDirectory(parent, name, create) {
  return new Promise((resolve, reject) => {
    parent.getDirectory(name, { create: !!create }, (dir) => resolve(dir), (e) => reject(e))
  })
}

function getFileEntry(dir, name, create) {
  return new Promise((resolve, reject) => {
    dir.getFile(name, { create: !!create }, (f) => resolve(f), (e) => reject(e))
  })
}

function writeBinary(fileEntry, bytes) {
  return new Promise((resolve, reject) => {
    fileEntry.createWriter((writer) => {
      writer.onwrite = () => resolve(fileEntry.fullPath)
      writer.onerror = () => reject(new Error('写入失败'))
      writer.truncate(0)
      setTimeout(() => {
        try {
          writer.writeAsBinary(bytesToBase64(bytes))
        } catch (e) {
          reject(new Error('写入失败'))
        }
      }, 30)
    }, () => reject(new Error('文件打开失败')))
  })
}

function readBinary(fileEntry) {
  return new Promise((resolve, reject) => {
    fileEntry.file((file) => {
      const reader = new plus.io.FileReader()
      reader.onloadend = (e) => {
        try {
          resolve(base64ToBytes(e.target.result))
        } catch (err) {
          reject(new Error('读取失败'))
        }
      }
      reader.onerror = () => reject(new Error('读取失败'))
      reader.readAsDataURL(file)
    }, () => reject(new Error('文件不可读')))
  })
}

function listDir(dir) {
  return new Promise((resolve) => {
    const reader = dir.createReader()
    reader.readEntries((entries) => resolve(entries || []), () => resolve([]))
  })
}

async function appDir(create) {
  const root = await resolveDir('_doc/')
  return getDirectory(root, 'carwash_backup', create)
}

/* ---------------- H5 ---------------- */

function h5Index() {
  try {
    const raw = uni.getStorageSync(H5_INDEX)
    return raw ? JSON.parse(raw) : []
  } catch (e) {
    return []
  }
}

function h5SaveIndex(list) {
  try {
    uni.setStorageSync(H5_INDEX, JSON.stringify(list.slice(0, 20)))
  } catch (e) {
    // 存不下就算了，文件本身已经下载到电脑
  }
}

function h5Download(bytes, name) {
  try {
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  } catch (e) {
    // 忽略：H5 只是调试环境
  }
}

/* ---------------- 对外 ---------------- */

export async function writeBackup(bytes, name) {
  const fileName = name || stampName()
  if (!isApp()) {
    h5Download(bytes, fileName)
    const list = h5Index()
    const item = { name: fileName, b64: bytesToBase64(bytes), at: new Date().toISOString() }
    h5SaveIndex([item].concat(list.filter((x) => x.name !== fileName)))
    return { name: fileName, path: 'browser:download', size: bytes.length }
  }
  const dir = await appDir(true)
  const file = await getFileEntry(dir, fileName, true)
  const path = await writeBinary(file, bytes)
  return { name: fileName, path, size: bytes.length }
}

// 再复制一份到手机「下载」目录，方便用文件管理器/微信导出去
export async function copyToDownloads(bytes, name) {
  if (!isApp()) return ''
  try {
    const root = await resolveDir(DOWNLOAD_DIR + '/')
    const file = await getFileEntry(root, name, true)
    return await writeBinary(file, bytes)
  } catch (e) {
    return ''
  }
}

export async function listBackups() {
  if (!isApp()) {
    return h5Index().map((x) => ({ name: x.name, size: x.b64 ? Math.round((x.b64.length * 3) / 4) : 0, h5: true }))
  }
  try {
    const dir = await appDir(false)
    const entries = await listDir(dir)
    return entries
      .filter((e) => e.isFile && /\.xlsx$/i.test(e.name))
      .map((e) => ({ name: e.name, path: e.fullPath, size: e.size || 0 }))
  } catch (e) {
    return []
  }
}

export async function readBackup(name) {
  if (!isApp()) {
    const item = h5Index().find((x) => x.name === name)
    if (!item) throw new Error('找不到这个备份文件')
    return base64ToBytes(item.b64)
  }
  const dir = await appDir(false)
  const file = await getFileEntry(dir, name, false)
  return readBinary(file)
}

/** 打开/预览一个备份文件：App 用系统应用打开，H5 新标签页打开 */
export async function openBackup(name) {
  if (!isApp()) {
    const item = h5Index().find((x) => x.name === name)
    if (!item) throw new Error('找不到这个备份文件')
    const bytes = base64ToBytes(item.b64)
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    return { mode: 'h5', url }
  }
  const dir = await appDir(false)
  await getFileEntry(dir, name, false)
  const rel = '_doc/carwash_backup/' + name
  let abs = ''
  try {
    abs = plus.io.convertLocalFileSystemURL(rel)
  } catch (e) {
    abs = ''
  }
  return { mode: 'app', rel, abs }
}

export async function removeBackup(name) {
  if (!isApp()) {
    h5SaveIndex(h5Index().filter((x) => x.name !== name))
    return true
  }
  try {
    const dir = await appDir(false)
    const file = await getFileEntry(dir, name, false)
    await new Promise((resolve, reject) => file.remove(resolve, reject))
    return true
  } catch (e) {
    return false
  }
}

/* ---------------- 让店长从手机里挑一个 xlsx（旧数据导入用） ---------------- */

// 记录系统选择器走到哪一步，出错时直接显示给店长看
export const pickDebug = { stage: 'init', detail: '' }

// H5：走浏览器选文件；App：列出「下载」目录里的 xlsx 让店长点
export async function pickXlsx() {
  if (!isApp()) {
    return new Promise((resolve) => {
      if (typeof uni.chooseFile !== 'function') return resolve(null)
      uni.chooseFile({
        count: 1,
        extension: ['.xlsx', '.xls'],
        success: async (res) => {
          const p = (res.tempFiles && res.tempFiles[0] && (res.tempFiles[0].path || res.tempFiles[0])) || (res.tempFilePaths && res.tempFilePaths[0])
          if (!p) return resolve(null)
          try {
            const r = await fetch(p)
            const buf = await r.arrayBuffer()
            resolve({ name: '所选文件', bytes: new Uint8Array(buf) })
          } catch (e) {
            resolve(null)
          }
        },
        fail: () => resolve(null)
      })
    })
  }
  // App 端：优先用系统文件选择器（Android Intent），能选到微信/下载目录里的文件
  if (isApp()) {
    try {
      const viaIntent = await pickByAndroidIntent()
      if (viaIntent && viaIntent.bytes && viaIntent.bytes.length) return viaIntent
    } catch (e) {
      // 忽略，继续尝试别的方式
    }
  }
  if (typeof uni.chooseFile === 'function') {
    const picked = await new Promise((resolve) => {
      uni.chooseFile({
        count: 1,
        extension: ['.xlsx', '.xls'],
        success: (r) => resolve(r),
        fail: () => resolve(null)
      })
    })
    const p = picked && ((picked.tempFilePaths && picked.tempFilePaths[0]) || (picked.tempFiles && picked.tempFiles[0] && picked.tempFiles[0].path))
    if (p) {
      try {
        const bytes = await readAnyXlsx(p)
        return { name: String(p).replace(/^.*\//, ''), bytes }
      } catch (e) {
        // 读不到就走下面的目录列表
      }
    }
  }
  const list = await listPhoneXlsx()
  return { list: list || [], debug: pickDebug.stage }
}

// Android 系统文件选择器：返回 { name, bytes }，用户取消或失败返回 null
// 注意：Intent.ACTION_GET_CONTENT 这类静态常量在 plus.android 里取不到，直接写字面量
function pickByAndroidIntent() {
  return new Promise((resolve) => {
    try {
      if (typeof plus === 'undefined' || !plus.android) {
        pickDebug.stage = 'no-plus-android'
        return resolve(null)
      }
      pickDebug.stage = 'runtime'
      const main = plus.android.runtimeMainActivity()
      if (!main) {
        pickDebug.stage = 'no-activity'
        return resolve(null)
      }
      pickDebug.stage = 'import-intent'
      const Intent = plus.android.importClass('android.content.Intent')
      const intent = new Intent('android.intent.action.GET_CONTENT')
      plus.android.invoke(intent, 'setType', '*/*')
      plus.android.invoke(intent, 'addCategory', 'android.intent.category.OPENABLE')
      const code = 43031
      main.onActivityResult = (requestCode, resultCode, data) => {
        if (requestCode !== code) return
        pickDebug.stage = 'result-' + resultCode
        try {
          main.onActivityResult = null
        } catch (e) {}
        if (resultCode !== -1 || !data) return resolve(null)
        try {
          const uri = plus.android.invoke(data, 'getData')
          if (!uri) return resolve(null)
          const cr = main.getContentResolver()
          const stream = plus.android.invoke(cr, 'openInputStream', uri)
          if (!stream) return resolve(null)
          const ByteCls = plus.android.importClass('java.lang.Byte')
          const byteType = plus.android.getAttribute(ByteCls, 'TYPE')
          const buf = plus.android.invoke('java.lang.reflect.Array', 'newInstance', byteType, 65536)
          let b64 = ''
          while (true) {
            const n = plus.android.invoke(stream, 'read', buf)
            if (!n || n <= 0) break
            b64 += plus.android.invoke('android.util.Base64', 'encodeToString', buf, 0, n, 2)
          }
          try {
            plus.android.invoke(stream, 'close')
          } catch (e) {}
          const name = String(uri).replace(/^.*\//, '') || '所选文件'
          resolve({ name, bytes: base64ToBytes(b64) })
        } catch (e) {
          resolve(null)
        }
      }
      pickDebug.stage = 'start'
      plus.android.invoke(main, 'startActivityForResult', intent, code)
      pickDebug.stage = 'waiting'
      setTimeout(() => {
        pickDebug.stage = 'timeout-120s'
        resolve(null)
      }, 120000)
    } catch (e) {
      resolve(null)
    }
  })
}

// 按 file:// 或相对路径读一个文件（系统选择器给的是临时路径）
export async function readAnyXlsx(url) {
  const u = /^file:/.test(url) ? url : url
  return new Promise((resolve, reject) => {
    plus.io.resolveLocalFileSystemURL(
      u,
      (entry) => {
        entry.file(
          (file) => {
            readBinary(file).then(resolve, reject)
          },
          (e) => reject(new Error('读不到这个文件'))
        )
      },
      () => reject(new Error('读不到这个文件'))
    )
  })
}

export async function listPhoneXlsx() {
  if (!isApp()) return []
  const out = []
  const dirs = [DOWNLOAD_DIR + '/', '_doc/', '/storage/emulated/0/Download/', '/storage/emulated/0/Documents/']
  for (const d of dirs) {
    try {
      const dir = await resolveDir(d)
      const entries = await listDir(dir)
      for (const e of entries) {
        if (e.isFile && /\.xlsx$/i.test(e.name)) out.push({ name: e.name, path: e.fullPath, size: e.size || 0 })
      }
    } catch (e) {
      // 目录不存在就跳过
    }
  }
  // 自己的备份目录也列出来，方便直接拿备份当导入文件
  try {
    const dir = await appDir(false)
    const entries = await listDir(dir)
    for (const e of entries) {
      if (e.isFile && /\.xlsx$/i.test(e.name) && !out.some((x) => x.fullPath === e.fullPath)) {
        out.push({ name: e.name, path: e.fullPath, size: e.size || 0 })
      }
    }
  } catch (e) {
    // 忽略
  }
  return out
}

export async function readPhoneXlsx(path) {
  const dir = path.replace(/\/[^/]+$/, '/')
  const name = path.replace(/^.*\//, '')
  const d = await resolveDir(dir)
  const file = await getFileEntry(d, name, false)
  return readBinary(file)
}

export { isApp }
