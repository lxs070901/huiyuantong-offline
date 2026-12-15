// 零依赖 xlsx 读写（纯 JS，离线 App 里没有 node，也没有第三方库）
// 写：生成最小 OOXML + 不压缩的 zip（store），Excel / WPS / Numbers 都能打开。
// 读：自己解 zip（支持 store 与 deflate）+ 解析 sheet1 + sharedStrings。
// 只用字符串和数字两种单元格，够导出会员卡清单和导入老数据。

/* ---------------- CRC32 ---------------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/* ---------------- 字节工具 ---------------- */
function utf8(str) {
  const out = []
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i)
    if (c < 0x80) out.push(c)
    else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
    } else if (c >= 0xd800 && c <= 0xdbff) {
      const c2 = str.charCodeAt(++i)
      const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00)
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f))
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
    }
  }
  return new Uint8Array(out)
}

function fromUtf8(bytes, start, end) {
  let out = ''
  let i = start
  while (i < end) {
    const b = bytes[i++]
    if (b < 0x80) out += String.fromCharCode(b)
    else if (b < 0xe0) out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f))
    else if (b < 0xf0) out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f))
    else {
      const cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
      const v = cp - 0x10000
      out += String.fromCharCode(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff))
    }
  }
  return out
}

function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function xmlUnescape(s) {
  return String(s)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

/* ---------------- zip 写入（不压缩） ---------------- */
function zipStore(files) {
  // files: [{ name, data: Uint8Array }]
  const chunks = []
  const central = []
  let offset = 0
  const push = (u8) => {
    chunks.push(u8)
    offset += u8.length
  }
  const u16 = (v) => new Uint8Array([v & 0xff, (v >> 8) & 0xff])
  const u32 = (v) => new Uint8Array([v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff])

  for (const f of files) {
    const name = utf8(f.name)
    const crc = crc32(f.data)
    const head = new Uint8Array(30 + name.length)
    const dv = new DataView(head.buffer)
    dv.setUint32(0, 0x04034b50, true)
    dv.setUint16(4, 20, true) // version needed
    dv.setUint16(6, 0x0800, true) // utf8 flag
    dv.setUint16(8, 0, true) // stored
    dv.setUint16(10, 0, true)
    dv.setUint16(12, 0, true)
    dv.setUint32(14, crc, true)
    dv.setUint32(18, f.data.length, true)
    dv.setUint32(22, f.data.length, true)
    dv.setUint16(26, name.length, true)
    dv.setUint16(28, 0, true)
    head.set(name, 30)
    const entryOffset = offset
    push(head)
    push(f.data)

    const cd = new Uint8Array(46 + name.length)
    const cv = new DataView(cd.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, 0, true)
    cv.setUint16(14, 0, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, f.data.length, true)
    cv.setUint32(24, f.data.length, true)
    cv.setUint16(28, name.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, entryOffset, true)
    cd.set(name, 46)
    central.push(cd)
  }

  const cdStart = offset
  for (const c of central) push(c)
  const cdSize = offset - cdStart
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, cdStart, true)
  push(eocd)

  const total = chunks.reduce((n, c) => n + c.length, 0)
  const out = new Uint8Array(total)
  let p = 0
  for (const c of chunks) {
    out.set(c, p)
    p += c.length
  }
  return out
}

function colName(i) {
  let s = ''
  let n = i + 1
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function colIndex(ref) {
  const letters = String(ref).replace(/[^A-Z]/gi, '').toUpperCase()
  let n = 0
  for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64)
  return n - 1
}

/* ---------------- xlsx 生成 ---------------- */
export function buildXlsx(rows, sheetName = 'Sheet1') {
  const cells = []
  const body = rows
    .map((row, r) => {
      const cs = (row || []).map((val, c) => {
        if (val === null || val === undefined || val === '') return ''
        const ref = colName(c) + (r + 1)
        if (typeof val === 'number' && isFinite(val)) {
          return `<c r="${ref}"><v>${val}</v></c>`
        }
        const text = xmlEscape(typeof val === 'string' ? val : String(val))
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`
      })
      return `<row r="${r + 1}">${cs.join('')}</row>`
    })
    .join('')

  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEscape(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`

  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`

  void cells
  return zipStore([
    { name: '[Content_Types].xml', data: utf8(types) },
    { name: '_rels/.rels', data: utf8(rels) },
    { name: 'xl/workbook.xml', data: utf8(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: utf8(wbRels) },
    { name: 'xl/worksheets/sheet1.xml', data: utf8(sheet) }
  ])
}

/* ---------------- inflate（RFC1951） ---------------- */
const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258]
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0]
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577]
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13]
const CLEN_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]

function huffman(lengths) {
  // 返回 { map: Map<code, [sym, len]>, max }
  const map = new Map()
  let max = 0
  const blCount = new Array(16).fill(0)
  for (const l of lengths) if (l) blCount[l]++
  const nextCode = new Array(16).fill(0)
  let code = 0
  for (let bits = 1; bits <= 15; bits++) {
    code = (code + blCount[bits - 1]) << 1
    nextCode[bits] = code
  }
  for (let sym = 0; sym < lengths.length; sym++) {
    const len = lengths[sym]
    if (!len) continue
    if (len > max) max = len
    map.set((nextCode[len]++ << (16 - len)) | len, sym)
  }
  return { map, max }
}

function inflateRaw(input) {
  const out = []
  let pos = 0
  let bitBuf = 0
  let bitCnt = 0
  const bits = (n) => {
    while (bitCnt < n) {
      if (pos >= input.length) return 0
      bitBuf |= input[pos++] << bitCnt
      bitCnt += 8
    }
    const v = bitBuf & ((1 << n) - 1)
    bitBuf >>>= n
    bitCnt -= n
    return v
  }

  let fixedLit = null
  let fixedDist = null
  const ensureFixed = () => {
    if (fixedLit) return
    const l = new Array(288)
    for (let i = 0; i < 144; i++) l[i] = 8
    for (let i = 144; i < 256; i++) l[i] = 9
    for (let i = 256; i < 280; i++) l[i] = 7
    for (let i = 280; i < 288; i++) l[i] = 8
    fixedLit = huffman(l)
    fixedDist = huffman(new Array(30).fill(5))
  }

  const decodeSym = (h) => {
    let code = 0
    for (let len = 1; len <= 15; len++) {
      code = (code << 1) | bits(1)
      const k = (code << (16 - len)) | len
      const sym = h.map.get(k)
      if (sym !== undefined) return sym
    }
    return -1
  }

  let last = 0
  do {
    last = bits(1)
    const type = bits(2)
    if (type === 0) {
      // stored
      bitBuf = 0
      bitCnt = 0
      const len = input[pos] | (input[pos + 1] << 8)
      pos += 4
      for (let i = 0; i < len; i++) out.push(input[pos++])
    } else {
      let lit
      let dist
      if (type === 1) {
        ensureFixed()
        lit = fixedLit
        dist = fixedDist
      } else if (type === 2) {
        const hlit = bits(5) + 257
        const hdist = bits(5) + 1
        const hclen = bits(4) + 4
        const clen = new Array(19).fill(0)
        for (let i = 0; i < hclen; i++) clen[CLEN_ORDER[i]] = bits(3)
        const clHuff = huffman(clen)
        const lens = []
        while (lens.length < hlit + hdist) {
          const sym = decodeSym(clHuff)
          if (sym < 0) return new Uint8Array(out)
          if (sym < 16) lens.push(sym)
          else if (sym === 16) {
            const prev = lens[lens.length - 1] || 0
            const rep = 3 + bits(2)
            for (let i = 0; i < rep; i++) lens.push(prev)
          } else if (sym === 17) {
            const rep = 3 + bits(3)
            for (let i = 0; i < rep; i++) lens.push(0)
          } else {
            const rep = 11 + bits(7)
            for (let i = 0; i < rep; i++) lens.push(0)
          }
        }
        lit = huffman(lens.slice(0, hlit))
        dist = huffman(lens.slice(hlit))
      } else {
        return new Uint8Array(out)
      }

      for (;;) {
        const sym = decodeSym(lit)
        if (sym < 0) break
        if (sym < 256) out.push(sym)
        else if (sym === 256) break
        else {
          const li = sym - 257
          const len = LEN_BASE[li] + bits(LEN_EXTRA[li])
          const ds = decodeSym(dist)
          const d = DIST_BASE[ds] + bits(DIST_EXTRA[ds])
          const start = out.length - d
          for (let i = 0; i < len; i++) out.push(out[start + i])
        }
      }
    }
  } while (!last)
  return new Uint8Array(out)
}

/* ---------------- zip 读取 ---------------- */
function zipEntries(bytes) {
  // 从 EOCD 找中央目录
  let eocd = -1
  for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 65558; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('不是有效的 xlsx 文件')
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const count = dv.getUint16(eocd + 10, true)
  const cdOffset = dv.getUint32(eocd + 16, true)
  const entries = []
  let p = cdOffset
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break
    const method = dv.getUint16(p + 10, true)
    const compSize = dv.getUint32(p + 20, true)
    const size = dv.getUint32(p + 24, true)
    const nameLen = dv.getUint16(p + 28, true)
    const extraLen = dv.getUint16(p + 30, true)
    const commentLen = dv.getUint16(p + 32, true)
    const localOffset = dv.getUint32(p + 42, true)
    const name = fromUtf8(bytes, p + 46, p + 46 + nameLen)
    // 本地头：跳过 name/extra
    const lNameLen = dv.getUint16(localOffset + 26, true)
    const lExtraLen = dv.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + lNameLen + lExtraLen
    const raw = bytes.slice(dataStart, dataStart + compSize)
    let data
    if (method === 0) data = raw
    else if (method === 8) data = inflateRaw(raw)
    else throw new Error('xlsx 用了不支持的压缩方式：' + method)
    entries.push({ name, data, size })
    p += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

function entryText(entries, name) {
  const e = entries.find((x) => x.name.replace(/^\/+/, '') === name)
  return e ? fromUtf8(e.data, 0, e.data.length) : ''
}

/* ---------------- xlsx 读取 ---------------- */

function normalizePath(p) {
  const out = []
  for (const seg of String(p || '').replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue
    if (seg === '..') out.pop()
    else out.push(seg)
  }
  return out.join('/')
}

function zipIndex(entries) {
  const map = new Map()
  for (const e of entries) map.set(normalizePath(e.name), e)
  return map
}

const BUILTIN_DATE_IDS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36,
  45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58
])

function isDateFormat(numFmtId, code) {
  if (BUILTIN_DATE_IDS.has(numFmtId)) return true
  const c = String(code || '')
    .replace(/"[^"]*"/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\\./g, '')
  return /[ymdhs]/i.test(c) && !/[#?]/.test(c)
}

// 每个单元格样式下标（cellXfs）是不是日期格式
function buildDateStyles(entries) {
  const styles = entryText(entries, 'xl/styles.xml')
  if (!styles) return []
  const numFmts = {}
  const nfRe = /<numFmt\b[^>]*>/g
  let m
  while ((m = nfRe.exec(styles))) {
    const id = /\bnumFmtId="(\d+)"/.exec(m[0])
    const code = /\bformatCode="([^"]*)"/.exec(m[0])
    if (id && code) numFmts[id[1]] = xmlUnescape(code[1])
  }
  const xfs = []
  const block = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)
  if (block) {
    const xfRe = /<xf\b[^>]*\/?>/g
    let x
    while ((x = xfRe.exec(block[1]))) {
      const id = /\bnumFmtId="(\d+)"/.exec(x[0])
      xfs.push(id ? Number(id[1]) : 0)
    }
  }
  return xfs.map((id) => isDateFormat(id, numFmts[String(id)] || ''))
}

/** 列出工作簿里的工作表：[{ name, sheetPath }]（隐藏的也列出来） */
export function listSheets(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const entries = zipEntries(u8)
  const byName = zipIndex(entries)
  const relMap = new Map()
  const relsText = entryText(entries, 'xl/_rels/workbook.xml.rels')
  if (relsText) {
    const relRe = /<Relationship\b[^>]*>/g
    let m
    while ((m = relRe.exec(relsText))) {
      const id = /\bId="([^"]+)"/.exec(m[0])
      const target = /\bTarget="([^"]+)"/.exec(m[0])
      if (!id || !target) continue
      const raw = target[1]
      const p = raw.charAt(0) === '/' ? normalizePath(raw) : normalizePath('xl/' + raw)
      relMap.set(id[1], p)
    }
  }
  const out = []
  const wbText = entryText(entries, 'xl/workbook.xml')
  if (wbText) {
    const sheetRe = /<sheet\b[^>]*>/g
    let m
    let ordinal = 0
    while ((m = sheetRe.exec(wbText))) {
      ordinal += 1
      const nameM = /\bname="([^"]*)"/.exec(m[0])
      const ridM = /\br:id="([^"]+)"/.exec(m[0])
      let sheetPath = ridM ? relMap.get(ridM[1]) : ''
      if (!sheetPath || !byName.has(sheetPath)) sheetPath = `xl/worksheets/sheet${ordinal}.xml`
      if (!byName.has(sheetPath)) continue
      out.push({ name: nameM ? xmlUnescape(nameM[1]) : `工作表${ordinal}`, sheetPath })
    }
  }
  // 有些文件没有 workbook.xml（或 rels 对不上），按文件名兜底
  if (!out.length) {
    for (const e of entries) {
      const n = normalizePath(e.name)
      const m = /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(n)
      if (m) out.push({ name: `工作表${m[1]}`, sheetPath: n })
    }
    out.sort((a, b) => Number(/(\d+)\.xml$/.exec(a.sheetPath)[1]) - Number(/(\d+)\.xml$/.exec(b.sheetPath)[1]))
  }
  return out
}

/** 读指定工作表，返回二维数组（行号按 <row r> 对齐，空行补 []） */
export function readSheetRows(bytes, sheetPath) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const entries = zipEntries(u8)
  const byName = zipIndex(entries)
  const sheet = byName.get(normalizePath(sheetPath))
  if (!sheet) throw new Error('这个 xlsx 里没有这张工作表')
  const sheetXml = fromUtf8(sheet.data, 0, sheet.data.length)

  // sharedStrings（富文本 <r><t> 拼起来）
  const shared = []
  const ssXml = entryText(entries, 'xl/sharedStrings.xml')
  if (ssXml) {
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g
    let m
    while ((m = siRe.exec(ssXml))) {
      const parts = []
      const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g
      let t
      while ((t = tRe.exec(m[1]))) parts.push(xmlUnescape(t[1]))
      shared.push(parts.join(''))
    }
  }

  const dateStyles = buildDateStyles(entries)
  const rows = []
  const rowRe = /<row\b([^>]*?)\/>|<row\b([^>]*)>([\s\S]*?)<\/row>/g
  let rm
  while ((rm = rowRe.exec(sheetXml))) {
    const rowAttrs = rm[1] !== undefined ? rm[1] : rm[2]
    const inner = rm[3] || ''
    const rM = /\br="(\d+)"/.exec(rowAttrs || '')
    const rowIndex = rM ? Number(rM[1]) - 1 : rows.length
    while (rows.length <= rowIndex) rows.push([])
    const row = []
    let next = 0
    const cRe = /<c\b([^>]*?)\/>|<c\b([^>]*)>([\s\S]*?)<\/c>/g
    let cm
    while ((cm = cRe.exec(inner))) {
      const attrs = (cm[1] !== undefined ? cm[1] : cm[2]) || ''
      const body = cm[3] || ''
      const refM = /\br="([A-Za-z]+\d+)"/.exec(attrs)
      const idx = refM ? colIndex(refM[1]) : next
      next = idx + 1
      const typeM = /\bt="([^"]+)"/.exec(attrs)
      const t = typeM ? typeM[1] : ''
      const sm = /\bs="(\d+)"/.exec(attrs)
      const isDate = !!(sm && dateStyles[Number(sm[1])])
      let val = ''
      if (t === 's') {
        const vm = /<v>([\s\S]*?)<\/v>/.exec(body)
        val = vm ? shared[Number(vm[1])] || '' : ''
      } else if (t === 'inlineStr') {
        const parts = []
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g
        let tm
        while ((tm = tRe.exec(body))) parts.push(xmlUnescape(tm[1]))
        val = parts.join('')
      } else if (t === 'str' || t === 'd') {
        const vm = /<v>([\s\S]*?)<\/v>/.exec(body)
        val = vm ? xmlUnescape(vm[1]) : ''
      } else {
        const vm = /<v>([\s\S]*?)<\/v>/.exec(body)
        if (vm) {
          const n = Number(vm[1])
          val = isFinite(n) ? n : vm[1].trim()
          if (isDate && isFinite(n)) {
            const d = excelDateText(n)
            if (d) val = d
          }
        }
      }
      while (row.length < idx) row.push('')
      row[idx] = val
    }
    rows[rowIndex] = row
  }

  // 合并单元格：把左上角的值填到整个区域（只填空格）
  const mergeRe = /<mergeCell\b[^>]*\bref="([A-Za-z]+\d+:[A-Za-z]+\d+)"/g
  let mm
  while ((mm = mergeRe.exec(sheetXml))) {
    const [a, b] = mm[1].split(':')
    const am = /^([A-Za-z]+)(\d+)$/.exec(a)
    const bm = /^([A-Za-z]+)(\d+)$/.exec(b)
    if (!am || !bm) continue
    const c1 = colIndex(am[1]); const r1 = Number(am[2]) - 1
    const c2 = colIndex(bm[1]); const r2 = Number(bm[2]) - 1
    const top = (rows[r1] && rows[r1][c1]) || ''
    if (!top) continue
    for (let r = r1; r <= Math.min(r2, r1 + 1000); r++) {
      while (rows.length <= r) rows.push([])
      const line = rows[r] || []
      for (let c = c1; c <= Math.min(c2, c1 + 200); c++) {
        while (line.length < c) line.push('')
        if (line[c] === '' || line[c] === undefined || line[c] === null) line[c] = top
      }
      rows[r] = line
    }
  }
  return rows
}

export function parseXlsx(bytes) {
  const sheets = listSheets(bytes)
  if (!sheets.length) return []
  return readSheetRows(bytes, sheets[0].sheetPath)
}

/** 表头名 → 列号（模糊匹配，忽略空格与括号内容） */
export function headerIndex(row, names) {
  const clean = (s) => String(s || '').replace(/\s+/g, '').replace(/[（(].*?[)）]/g, '')
  const cells = (row || []).map(clean)
  for (const name of names) {
    const i = cells.indexOf(clean(name))
    if (i >= 0) return i
  }
  for (const name of names) {
    const i = cells.findIndex((c) => c.indexOf(clean(name)) >= 0)
    if (i >= 0) return i
  }
  return -1
}

/* ---------------- base64（App 端写文件用） ---------------- */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export function bytesToBase64(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    out += B64[a >> 2]
    out += B64[((a & 3) << 4) | ((b === undefined ? 0 : b) >> 4)]
    out += b === undefined ? '=' : B64[((b & 15) << 2) | ((c === undefined ? 0 : c) >> 6)]
    out += c === undefined ? '=' : B64[c & 63]
  }
  return out
}

export function base64ToBytes(b64) {
  const s = String(b64 || '').replace(/^data:[^,]*,/, '').replace(/[^A-Za-z0-9+/=]/g, '')
  const out = []
  for (let i = 0; i < s.length; i += 4) {
    const n = (B64.indexOf(s[i]) << 18) | (B64.indexOf(s[i + 1]) << 12) | ((B64.indexOf(s[i + 2]) & 63) << 6) | (B64.indexOf(s[i + 3]) & 63)
    out.push((n >> 16) & 255)
    if (s[i + 2] !== '=') out.push((n >> 8) & 255)
    if (s[i + 3] !== '=') out.push(n & 255)
  }
  return new Uint8Array(out)
}

/** Excel 的日期是数字序列（1900 起），转成「YYYY-MM-DD HH:mm:ss」 */
export function excelDateText(v) {
  const n = Number(v)
  if (!isFinite(n) || n < 1 || n > 60000) return ''
  const ms = Math.round((n - 25569) * 86400 * 1000)
  const d = new Date(ms)
  if (isNaN(d.getTime())) return ''
  const p = (x) => (x < 10 ? '0' + x : '' + x)
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
}

/** 文本日期 → 「YYYY-MM-DD HH:mm:ss」；认不出返回 '' */
function textDateText(s) {
  const t = String(s || '').trim()
  if (!t) return ''
  if (/^\d{5}(?:\.\d+)?$/.test(t)) return excelDateText(Number(t))
  const m = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[ T]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(t)
  if (!m) return ''
  const mo = Number(m[2])
  const d = Number(m[3])
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return ''
  const p = (x) => (String(x).length < 2 ? '0' + x : String(x))
  const date = `${m[1]}-${p(mo)}-${p(d)}`
  if (m[4] === undefined) return date + ' 00:00:00'
  return `${date} ${p(Number(m[4]))}:${p(Number(m[5]))}:${p(Number(m[6] || 0))}`
}

/** 单元格值转文本（数字日期 / 文本日期先按日期处理） */
export function cellText(v, isDate) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') {
    if (isDate) {
      const t = excelDateText(v)
      if (t) return t
    }
    return String(v)
  }
  const s = String(v).trim()
  if (isDate && s) {
    const t = textDateText(s)
    if (t) return t
  }
  return s
}
