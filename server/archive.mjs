import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { names } from '../public/ui.js'

// 存档未提供证券名称。沿用工作台中可核对的名称，其他证券仅按代码展示。
const labels = { ...names, '000905.SH': '中证500' }
const aliases = {
  '600519':'贵州茅台 GZMT GUIZHOUMAOTAI', '000001':'平安银行 PAYH PINGANYINHANG',
  '600036':'招商银行 ZSYH ZHAOSHANGYINHANG', '300750':'宁德时代 NDSD NINGDESHIDAI',
  '002594':'比亚迪 BYD BIYADI', '601318':'中国平安 ZGPA ZHONGGUOPINGAN',
  '000858':'五粮液 WLY WULIANGYE', '000333':'美的集团 MDJT MEIDIJITUAN',
  '000651':'格力电器 GLDQ GELIDIANQI', '601012':'隆基绿能 LJLN LONGJILVNENG',
  '688981':'中芯国际 ZXGJ ZHONGXINGUOJI', '300059':'东方财富 DFCF DONGFANGCAIFU',
  '601899':'紫金矿业 ZJKY ZIJINKUANGYE', '002463':'沪电股份 HDGF HUDIANGUFEN',
  '002415':'海康威视 HKWS HAIKANGWEISHI', '600900':'长江电力 CJDL CHANGJIANGDIANLI',
  '000905.SH':'中证500 ZZ500 ZHONGZHENG500 CSI500',
}
const defaultPath = fileURLToPath(new URL('../data/market.sqlite', import.meta.url))
const dateOK = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
const withName = row => ({ ...row, name: labels[row.code] || '' })
class ArchiveError extends Error {}
const requireValue = (condition, message) => { if (!condition) throw new ArchiveError(message) }

// 一次请求只打开一个只读句柄。结束即关闭，便于离线更新或重新导入时原子替换文件。
function read(use, file) {
  const path = file || process.env.ARCHIVE_DB?.trim() || defaultPath
  requireValue(existsSync(path), '未找到历史行情存档。请在侧栏选择「添加历史行情库」。')
  let db
  try {
    db = new DatabaseSync(path, { readOnly: true, allowExtension: false })
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN')
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('meta','bars','symbols') AND sql NOT LIKE 'CREATE VIRTUAL TABLE%'").all()
    requireValue(tables.length === 3, '历史行情存档结构不完整，请检查导入结果。')
    const meta = Object.fromEntries(db.prepare('SELECT key,value FROM meta').all().map(r => [r.key, r.value]))
    const info = { available:true, start:meta.start, end:meta.end, source:meta.source,
      adjustment:meta.adjustment, datasetHash:meta.datasetHash }
    const invalid = '历史行情存档元数据不完整或统计不一致，请重新检查导入结果。'
    requireValue(dateOK(info.start) && dateOK(info.end) && info.start <= info.end &&
      info.source && info.adjustment === 'unknown' && /^[a-f\d]{64}$/i.test(info.datasetHash), invalid)
    for (const key of ['symbolCount','rowCount','validCount','invalidCount','zeroCount','calendarDays']) {
      const value = Number(meta[key])
      requireValue(Number.isSafeInteger(value) && value >= 0 && meta[key] != null && meta[key] !== '', invalid)
      info[key] = value
    }
    info.stockCount = 0
    info.indexCount = 0
    for (const row of db.prepare('SELECT kind,count(*) AS n FROM symbols GROUP BY kind').all()) {
      if (row.kind === 'stock') info.stockCount = row.n
      if (row.kind === 'index') info.indexCount = row.n
    }
    requireValue(info.symbolCount > 0 && info.rowCount > 0 && info.calendarDays > 0 &&
      info.stockCount + info.indexCount === info.symbolCount &&
      info.validCount + info.invalidCount + info.zeroCount === info.rowCount, invalid)
    return use(db, info)
  } catch (error) {
    if (error instanceof ArchiveError) throw error
    throw new ArchiveError('历史行情存档读取失败，请检查数据库文件和读取权限。')
  } finally {
    db?.close()
  }
}

export function archiveInfo(file) {
  try { return read((db, info) => info, file) }
  catch (error) { return { available:false, reason:error.message } }
}

const fields = 'code,exchange,kind,first,last,total,valid,invalid,zero,hash'
function predicate(q) {
  if (!q) return { where:'', params:[] }
  const code = q.match(/^(SH|SZ)?(\d{1,6})(?:\.(SH|SZ))?$/)
  if (code && !(code[1] && code[3])) {
    const exchange = code[1] || code[3]
    return { where:'WHERE code GLOB ?' + (exchange ? ' AND exchange=?' : ''),
      params: [code[2]+'*', ...(exchange ? [exchange] : [])] }
  }
  const ids = Object.keys(labels).filter(k => labels[k].includes(q) || aliases[k]?.includes(q))
  return ids.length ? { where:'WHERE code IN (' + ids.map(() => '?').join(',') + ')', params:ids }
    : { where:'WHERE 0', params:[] }
}

export function searchArchive(q = '', limit = 30, offset = 0, file) {
  requireValue(typeof q === 'string' && q.length <= 80, '查询词过长或格式不正确。')
  const size = Number(limit), skip = Number(offset)
  requireValue(Number.isSafeInteger(size) && size > 0 && Number.isSafeInteger(skip) && skip >= 0, '分页参数不正确。')
  const { where, params } = predicate(q.normalize('NFKC').replace(/\s+/g, '').toUpperCase())
  return read(db => {
    const { total } = db.prepare('SELECT count(*) AS total FROM symbols ' + where).get(...params)
    const items = db.prepare('SELECT ' + fields + ' FROM symbols ' + where + ' ORDER BY code LIMIT ? OFFSET ?')
      .all(...params, Math.min(size, 100), skip).map(withName)
    return { total, items }
  }, file)
}

function instrument(db, symbol) {
  const parsed = typeof symbol === 'string' && symbol.toUpperCase().match(/^(\d{6})(?:\.(SZ|SH))?$/)
  requireValue(parsed, '请输入六位证券代码，或附带 .SH、.SZ 交易所后缀。')
  // 000905 同时对应深市股票和上证代码的指数，裸代码只允许命中股票。
  const row = parsed[2]
    ? db.prepare('SELECT ' + fields + ' FROM symbols WHERE code IN (?,?) AND exchange=?').get(parsed[1], parsed[0], parsed[2])
    : db.prepare('SELECT ' + fields + " FROM symbols WHERE code=? AND kind='stock'").get(parsed[1])
  requireValue(row, '历史存档中没有该证券，请核对证券代码及交易所。')
  return withName(row)
}

function rowStatus(row) {
  requireValue(['ok','no_volume','invalid'].includes(row.status), '历史存档存在未识别的质量标志。')
  const { open, high, low, close, volume } = row
  if (row.status === 'invalid' || ![open, high, low, close].every(n => Number.isFinite(n) && n > 0) ||
    low > Math.min(open, close) || high < Math.max(open, close)) return 'invalid'
  if (row.status === 'no_volume' || !Number.isFinite(volume) || volume <= 0) return 'no_volume'
  return 'ok'
}

export function archiveBars({ mode, symbol, start, end }, file) {
  requireValue(mode === 'archive', '请明确选择历史存档模式。')
  requireValue(dateOK(start) && dateOK(end) && start <= end, '请选择有效的起止日期。')
  return read((db, info) => {
    requireValue(start >= info.start && end <= info.end, '历史存档仅覆盖 ' + info.start + ' 至 ' + info.end + '，请调整区间。')
    const security = instrument(db, symbol)
    const rows = db.prepare('SELECT date,open,high,low,close,volume,amount,status FROM bars WHERE code=? AND date BETWEEN ? AND ? ORDER BY date')
      .all(security.code, start, end)
    requireValue(rows.length, '所选区间没有存档日线，请检查交易日或调整区间。')
    const quality = { total:rows.length, valid:0, invalid:0, zero:0 }
    const bars = rows.map(row => {
      requireValue(dateOK(row.date), '存档日线中存在异常日期，已停止读取。')
      const status = rowStatus(row)
      if (status === 'ok') quality.valid++
      else if (status === 'no_volume') quality.zero++
      else quality.invalid++
      return { ...row, status, suspended:status !== 'ok' }
    })
    requireValue(quality.valid, '所选区间没有有效日线，无效价格 ' + quality.invalid + ' 行，无量 ' + quality.zero + ' 行。请调整区间。')
    const notes = [
      '本地历史存档，原始供应商与复权方式未核实。仅供探索，不能据此确认真实投资收益。',
      '成交量和成交额保留源文件数值，单位未核实。存档没有涨跌停价格，未推算封板或成交限制。',
      '区间共 ' + quality.total + ' 行，有效 ' + quality.valid + ' 行，无效价格 ' + quality.invalid +
        ' 行，无量 ' + quality.zero + ' 行。异常行保留但不参与计算或成交，无法据此认定停牌。',
    ]
    if (security.kind === 'index') notes.push('这是指数序列，仅供行情分析，不可用作交易标的。')
    return { bars, source:info.source, adjustment:'复权口径未核实', notes, quality, security, datasetHash:info.datasetHash }
  }, file)
}
