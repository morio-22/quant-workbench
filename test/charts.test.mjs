import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alignSeries, viewport, axisTicks, lineSegments, candleAvailable, candleOverlays, candleRows } from '../public/charts.js'

test('按快照绘制多条均线，未满窗口、缺少指标或停牌时不回退到默认均线', () => {
  const b = { open: 11, close: 10, low: 9, high: 12, volume: 800, ma: 111, averages: {5: 9.1, 30: null} }
  const bars = [b, { ...b, averages: {5: 9.3, 30: 15.07} }, { ...b, suspended: true }, { ...b, averages: {} }]
  const options = [{label:'MA5',color:'#df9a28',period:5}, {label:'MA30',color:'#5375df',period:30}]
  const indicators = candleOverlays(bars, options)
  assert.deepEqual(indicators.map(line => line.values), [[9.1, 9.3, null, null], [null, 15.07, null, null]])
  assert.deepEqual(candleOverlays(bars, []), [])
  assert.deepEqual(candleOverlays(bars, undefined, 'MA20')[0].values, [111, 111, null, 111])
  const rows = candleRows(bars[1], indicators, 1, [{side:'buy',quantity:300,price:10.12345}])
  assert.deepEqual(rows.filter(([label]) => label.startsWith('MA')), [['MA5','9.30','#df9a28'],['MA30','15.07','#5375df']])
  assert.equal(rows.at(-1)[1], '300 股 × 10.12345')
  assert.equal(candleRows(b, [], 0, [{side:'sell',quantity:100,price:13}]).at(-1)[1], '100 股 × 13.00000')
})

test('K 线不把停牌、无量或缺失价格画为可交易行情', () => {
  const bar = { open: 11, close: 10, low: 9, high: 12, volume: 800 }
  assert.equal(candleAvailable(bar), true)
  assert.equal(candleAvailable({ ...bar, suspended: true }), false)
  assert.equal(candleAvailable({ ...bar, volume: 0 }), false)
  assert.equal(candleAvailable({ ...bar, low: null }), false)
  assert.equal(candleAvailable({ ...bar, close: 0 }), false)
})

test('对比使用日期并集排序，缺失日和无效值都不补零，真实的零保留', () => {
  const a = [{ date: '2024-03-04', value: 1.2 }, { date: '2024-03-01', value: 0 }]
  const b = [{ date: '2024-03-02', value: 1.1 }, { date: '2024-03-04', value: null }]
  assert.deepEqual(alignSeries([{ points: a }, { points: b }]), {
    dates: ['2024-03-01', '2024-03-02', '2024-03-04'],
    values: [[0, null, 1.2], [null, 1.1, null]]
  })
  assert.equal(a[0].date, '2024-03-04')
})

test('绘图路径遇缺口断开，缩放后保留单独的观测点', () => {
  assert.deepEqual(lineSegments([0, .2, null, .5, .6, null, .7], 1, 7), [[1, 2], [3, 5], [6, 7]])
  assert.deepEqual(lineSegments([null, null], 0, 2), [])
})

test('缩放与成交定位保留视窗长度，首尾不越界', () => {
  assert.deepEqual(viewport(120, 40), [80, 120])
  assert.deepEqual(viewport(120, 40, 75), [55, 95])
  assert.deepEqual(viewport(120, 40, 5), [0, 40])
  assert.deepEqual(viewport(120, 40, 119), [80, 120])
  assert.deepEqual(viewport(120, 0), [0, 120])
  assert.deepEqual(viewport(5, 40), [0, 5])
  assert.deepEqual(viewport(0, 40), [0, 0])
})

test('纵轴覆盖正负收益、平坦净值和细微波动，回撤顶线为零', () => {
  for (const [lo, hi] of [[-2.3, 12.28], [1, 1], [0, 0], [.99998, 1.00018], [-11.2, 0]]) {
    const ticks = axisTicks(lo, hi, 5)
    assert.ok(ticks.length >= 2 && ticks.length <= 9)
    assert.ok(ticks[0] <= lo && ticks.at(-1) >= hi)
    assert.ok(ticks.every((v, i) => Number.isFinite(v) && (!i || v > ticks[i-1])))
  }
  assert.equal(axisTicks(-11.2, 0, 5).at(-1), 0)
})

test('Switching chart language keeps the original series, execution price and trade date', async t => {
  const {setLanguage, english} = await import('../public/i18n.js')
  const {detail, both} = await import('../public/results.js')
  const previous = english() ? 'en' : 'zh'
  t.after(() => setLanguage(previous))
  const bar = {date:'2025-02-11',open:10,high:11,low:9,close:10,volume:125000,nav:1.1,benchmark:1.2}
  const trade = {signalDate:'2025-02-10',date:bar.date,side:'buy',quantity:100,price:10.15427}
  const run = {status:'done',mode:'demo',symbol:'600519',version:1,start:trade.signalDate,end:bar.date,
    strategy:{name:'Original <name>',params:{lookback:60,ma:20}},result:{series:[bar],trades:[trade]}}
  const snapshot = structuredClone(run)
  const values = both(run).map(line => line.points)
  for (const language of ['zh','en','zh']) {
    setLanguage(language)
    const isEnglish = language === 'en'
    const rows = candleRows(bar, [], 0, [trade])
    assert.deepEqual(rows[2],isEnglish ? ['Volume','125.0K','#778298'] : ['成交量','12.5万','#778298'])
    assert.equal(rows.at(-1)[1],isEnglish ? '100 shares × 10.15427' : '100 股 × 10.15427')
    assert.deepEqual(both(run).map(line => line.points),values)
    const history = detail({tab:3},run)
    assert.ok(history.includes(isEnglish ? 'Signal date' : '信号日期'))
    assert.ok(history.includes('Original &lt;name&gt;'))
    assert.ok(history.includes('data-date="2025-02-11"'))
    assert.ok(detail({tab:1,focus:trade.date},run).includes(isEnglish ? 'Trade on 2025-02-11' : '成交定位 · 2025-02-11'))
  }
  assert.deepEqual(run,snapshot)
})
