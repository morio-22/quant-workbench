import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { archiveInfo, searchArchive, archiveBars } from '../server/archive.mjs'

const query = { mode: 'archive', symbol: '600519', start: '2024-01-02', end: '2024-01-08' }
function fixture(t, setup = true) {
  const root = mkdtempSync(join(tmpdir(), 'archive-test-'))
  const saved = process.env.ARCHIVE_DB
  const path = join(root, 'market.sqlite')
  process.env.ARCHIVE_DB = path
  t.after(() => {
    if (saved === undefined) delete process.env.ARCHIVE_DB
    else process.env.ARCHIVE_DB = saved
    rmSync(root, { recursive: true, force: true })
  })
  if (!setup) return path
  const db = new DatabaseSync(path)
  try {
    db.exec(`
      CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE symbols(code TEXT PRIMARY KEY,exchange TEXT,kind TEXT,first TEXT,last TEXT,
        total INTEGER,valid INTEGER,invalid INTEGER,zero INTEGER,hash TEXT);
      CREATE TABLE bars(code TEXT,date TEXT,open REAL,high REAL,low REAL,close REAL,volume INTEGER,
        amount REAL,status TEXT,PRIMARY KEY(code,date)) WITHOUT ROWID;`)
    const meta = { start: query.start, end: query.end, calendarDays: 5, symbolCount: 4,
      rowCount: 20, validCount: 18, zeroCount: 1, invalidCount: 1, datasetHash: 'a'.repeat(64),
      source: '本地日线存档 · 测试', adjustment: 'unknown' }
    const addMeta = db.prepare('INSERT INTO meta VALUES (?, ?)')
    for (const [key, value] of Object.entries(meta)) addMeta.run(key, String(value))
    const addSymbol = db.prepare('INSERT INTO symbols VALUES(?,?,?,?,?,?,?,?,?,?)')
    const addBar = db.prepare('INSERT INTO bars VALUES (?,?,?,?,?,?,?,?,?)')
    for (const [code, exchange] of [['000905', 'SZ'], ['000905.SH','SH'], ['600519','SH'], ['000001','SZ']]) {
      const index = code === '000905.SH'
      const special = code === '600519'
      addSymbol.run(code, exchange, index ? 'index' : 'stock', query.start, query.end, 5,
        special ? 3 : 5, +special, +special, 'b'.repeat(64))
      for (const day of ['08','04','05','02','03']) {
        const bad = special && day === '03'
        const zero = special && day === '04'
        const n = index ? 100 : 10
        addBar.run(code, '2024-01-' + day, bad ? null : n, n + 1, n - 1, n,
          zero ? 0 : 200, zero ? 0 : 2000, bad ? 'invalid' : zero ? 'no_volume' : 'ok')
      }
    }
  } finally { db.close() }
  return path
}

test('缺库不会创建空文件，损坏的库不会回退到其他数据源或暴露文件路径', t => {
  const path = fixture(t, false)
  assert.equal(archiveInfo().available, false)
  assert.throws(() => archiveBars(query), /存档/)
  assert.throws(() => searchArchive(), /存档/)
  assert.equal(existsSync(path), false)
  writeFileSync(path, 'not a database')
  const result = archiveInfo()
  assert.equal(result.available, false)
  assert.ok(result.reason && !result.reason.includes(path))
})

test('只读查询提供数据体量、标的类型和原始数据摘要，不改变库文件', t => {
  const path = fixture(t)
  const original = readFileSync(path)
  const info = archiveInfo()
  assert.deepEqual([info.available,info.symbolCount,info.stockCount,info.indexCount,
    info.rowCount,info.validCount,info.invalidCount,info.zeroCount,info.calendarDays],
    [true,4,3,1,20,18,1,1,5])
  assert.equal(info.datasetHash, 'a'.repeat(64))
  searchArchive('000')
  archiveBars(query)
  assert.deepEqual(readFileSync(path), original)
})

test('按代码前缀和名称搜索，可分页，保留前导零和同号的不同市场', t => {
  fixture(t)
  const page = searchArchive('000', '2', '1')
  assert.equal(page.total, 3)
  assert.deepEqual(page.items.map(x => x.code), ['000905', '000905.SH'])
  assert.equal(page.items[0].kind, 'stock')
  assert.equal(page.items[1].kind, 'index')
  assert.equal(searchArchive('茅台').items[0].code,'600519')
  assert.equal(searchArchive('中证500').items[0].code, '000905.SH')
  assert.equal(searchArchive('000905.sz').items[0].code, '000905')
  assert.equal(searchArchive('SH000905').items[0].code, '000905.SH')
  assert.equal(searchArchive('000905').total, 2)
  assert.equal(searchArchive("1' OR 1=1 --").total, 0)
  assert.equal(searchArchive('%').total, 0)
  assert.equal(searchArchive('', 2, 100).items.length, 0)
  assert.throws(() => searchArchive('', 0, 0), /分页/)
})

test('保留原始成交量和异常状态，隔离无法交易的行，不伪造价格、复权或涨跌停', t => {
  fixture(t)
  const { bars, quality, source, adjustment, notes } = archiveBars(query)
  assert.deepEqual(quality,{total:5,valid:3,invalid:1,zero:1})
  assert.deepEqual(bars.map(x=>x.date), ['02','03','04','05','08'].map(d => '2024-01-'+d))
  assert.equal(bars[0].volume, 200)
  assert.equal(bars[0].amount, 2000)
  assert.equal(bars[1].open, null)
  assert.equal(bars[1].status, 'invalid')
  assert.equal(bars[2].status, 'no_volume')
  assert.ok(bars[1].suspended && bars[2].suspended)
  assert.ok(!bars[0].suspended && !('limitUp' in bars[0]) && !('limitDown' in bars[0]))
  assert.match(source, /存档/)
  assert.match(adjustment, /未核实/)
  assert.match(notes.join(''), /成交量/)
  assert.match(notes.join(''), /涨跌停/)
  assert.equal(archiveBars({...query,start:'2024-01-05'}).quality.valid, 2)
  assert.equal(archiveBars({...query,symbol:'000905'}).bars[0].close,10)
  assert.equal(archiveBars({...query,symbol:'000905.SH'}).bars[0].close,100)
  assert.equal(archiveBars({...query,symbol:'000905.SZ'}).bars[0].close,10)
})

test('拒绝日期越界、未知代码、模式混用、空区间与无有效价格的日期', t => {
  fixture(t)
  for (const patch of [
    {start:'2024-01-01'}, {end:'2024-01-09'}, {start:'2024-02-30'},
    {symbol:'600519.SZ'}, {symbol:'600520'}, {symbol:"' OR 1=1"}, {mode:'demo'},
    {start:'2024-01-06',end:'2024-01-07'}, {start:'2024-01-03',end:'2024-01-04'},
    {start:'2024-01-08',end:'2024-01-05'},
  ]) assert.throws(() => archiveBars({...query,...patch}))
})
