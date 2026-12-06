import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBacktest, validateStrategy } from '../server/engine.mjs';

const template = {
  name: '回落后上穿均线',
  buy: 'DRAWDOWN(lookback) >= threshold AND CROSSUP(close, MA(ma))',
  sell: 'CROSSDOWN(close, MA(ma))',
  params: { lookback: 3, threshold: 10, ma: 2, fast: 2, slow: 3 },
  position: 100, capital: 10000, commission: 0, minFee: 0, stamp: 0, slip: 0,
};
const hold = { ...template, buy: 'close > 0', sell: 'close < 0' };
const bars = prices => prices.map((close, i) => ({
  date: '2025-03-' + String(i + 3).padStart(2, '0'),
  open: close, high: close, low: close, close, volume: 1e6,
}));
const near = (actual, expected, tolerance = 1e-7) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} 与 ${expected} 不一致`);

test('收盘回撤恰好达到阈值并上穿，次日开盘成交，末日不强平', () => {
  const data = bars([100, 80, 90, 105, 75, 115]);
  Object.assign(data[3], { open: 100, low: 100 });
  Object.assign(data[5], { open: 120, high: 120 });
  const result = runBacktest(data, template);
  assert.deepEqual(result.trades.map(t => [t.signalDate, t.date, t.side, t.price, t.quantity]), [
    ['2025-03-05', '2025-03-06', 'buy', 100, 100],
    ['2025-03-07', '2025-03-08', 'sell', 120, 100],
  ]);
  assert.equal(result.series[2].priceDrawdown, 10);
  assert.equal(result.series[2].shares, 0);
  assert.equal(result.series[3].shares, 100);
  near(result.series[3].nav, 1.05);
  assert.equal(result.metrics.tradeCount, 2);
  near(result.metrics.returnPct, 20);
  near(result.metrics.turnover, 220);
  assert.equal(runBacktest(data.slice(0, 3), template).trades.length, 0);
  assert.equal(runBacktest(data.slice(0, 5), template).trades.length, 1);
});

test('修改或追加未来数据不会重写截至当天的指标、基准、净值和成交', () => {
  const prefix = bars([100, 80, 90, 100, 75]);
  const short = runBacktest(prefix, template);
  for (const future of [[80, 100, 90], [1, 2, 250]]) {
    const extended = runBacktest(bars([...prefix.map(b => b.close), ...future]), template);
    assert.deepEqual(extended.series.slice(0, prefix.length), short.series);
    assert.deepEqual(extended.trades.filter(t => t.date <= prefix.at(-1).date), short.trades);
  }
  assert.equal(short.series[0].ma, null);
  assert.equal(short.series[1].priceDrawdown, null);
  assert.equal(short.series[2].ma, 85);
});

test('双均线按实际快慢周期输出，跨买卖规则去重，预热和停牌均线留空', () => {
  const data = bars([10, 20, 99, 30, 40]);
  data[2].suspended = true;
  const result = runBacktest(data, {
    ...template, params: { ...template.params, ma: 4 },
    buy: 'CROSSUP(MA(fast), MA(slow))',
    sell: 'CROSSDOWN(MA(fast), MA(slow))',
  });
  assert.deepEqual(result.maPeriods, [2, 3]);
  assert.deepEqual(result.series.map(p => p.averages), [
    { 2: null, 3: null }, { 2: 15, 3: null }, { 2: null, 3: null },
    { 2: 25, 3: 20 }, { 2: 35, 3: 30 },
  ]);
  assert.deepEqual(result.series.map(p => p.ma), [null, null, null, null, 25]);
});

test('提取固定窗口、仅卖出使用的窗口及自定义周期，不把最高价和回撤窗口当作均线', () => {
  const data = bars([10, 20, 30, 40]);
  const result = runBacktest(data, {
    ...template, params: { ...template.params, ma: 5, lookback: 3 },
    buy: 'close > MA(4) AND close > ma(lookback) AND HIGH(1) > 0',
    sell: 'close < MA(2) OR close < MA(3) OR DRAWDOWN(6) > 0',
  });
  assert.deepEqual(result.maPeriods, [2, 3, 4]);
  assert.deepEqual(result.series.at(-1).averages, { 2: 35, 3: 30, 4: 25 });
  assert.equal(result.series.at(-1).ma, null);
  const withoutMA = runBacktest(data, hold);
  assert.deepEqual(withoutMA.maPeriods, []);
  assert.deepEqual(withoutMA.series.at(-1).averages, {});
});

test('净值最大回撤使用历史峰值和初始本金，区别于股价滚动回落', () => {
  const out = runBacktest(bars([100, 100, 125, 100, 75, 130, 104]), hold);
  near(out.metrics.maxDrawdown, -40);
  near(out.series[4].drawdown, -40);
  near(out.series[5].drawdown, 0);
  near(out.series.at(-1).drawdown, -20);
  near(out.series.at(-1).priceDrawdown, 20);
  near(out.benchmarkMetrics.maxDrawdown, -40);
  near(out.benchmarkMetrics.returnPct, 4);
  assert.equal(out.benchmarkMetrics.tradeCount, 1);
  const initialLoss = runBacktest(bars([10, 10]), { ...hold, minFee: 10 });
  near(initialLoss.benchmarkMetrics.maxDrawdown, -0.1);
  near(initialLoss.metrics.maxDrawdown, -0.1);
});

test('买卖双边滑点、最低佣金及仅卖出收取的印花税精确计入现金', () => {
  const out = runBacktest(bars([10, 10, 12]), {
    ...hold, sell: 'close == 10', capital: 11000, commission: 0.03,
    minFee: 5, stamp: 0.05, slip: 1,
  });
  const [buy, sell] = out.trades;
  assert.deepEqual([buy.quantity, buy.price, buy.amount, buy.fee, buy.stamp, buy.slippage],
    [1000, 10.1, 10100, 5, 0, 100]);
  assert.deepEqual([sell.quantity, sell.price, sell.amount, sell.commission, sell.stamp, sell.fee, sell.slippage],
    [1000, 11.88, 11880, 5, 5.94, 10.94, 120]);
  near(out.series.at(-1).cash, 12764.06);
  near(out.series.at(-1).nav, 12764.06 / 11000);
  near(out.series[0].benchmark, 10895 / 11000);
  assert.equal(runBacktest(bars([10, 10]), { ...hold, commission: 0.1 }).trades[0].fee, 9);
});

test('开盘滑点受已知涨跌停价约束，实际数量、费用、现金和滑点均按限价计算', () => {
  const data = bars([10, 10.99, 9.90]);
  data[0].limitUp = 10.01;
  data[1].limitUp = 11;
  data[2].limitDown = 9.89;
  const strategy = { ...hold, capital: 11020, sell: 'close > 0', slip: 1, commission: 0.1, stamp: 0.05 };
  const result = runBacktest(data, strategy);
  assert.deepEqual(result.trades.map(t => [t.price, t.quantity, t.amount, t.fee, t.slippage]), [
    [11, 1000, 11000, 11, 10],
    [9.89, 1000, 9890, 14.84, 10],
  ]);
  assert.equal(result.series.at(-1).cash, 9884.16);
  assert.equal(result.benchmarkTrades[0].price, 10.01);
  assert.deepEqual(result.events.filter(e => e.message.includes('滑点')).map(e => e.date),
    ['2025-03-03', '2025-03-04', '2025-03-05']);
  // 将当日最高最低价改到涨跌停位置，开盘时的撮合不应发生任何变化。
  data[1].high = 11;
  data[2].low = 9.89;
  assert.deepEqual(runBacktest(data, strategy).trades, result.trades);
});

test('策略名允许 60 字，超过 60 字拒绝校验与回测', () => {
  const edge = { ...hold, name: '测'.repeat(60) };
  assert.equal(validateStrategy(edge), edge);
  const tooLong = { ...edge, name: edge.name + '试' };
  assert.throws(() => validateStrategy(tooLong), /60/);
  assert.throws(() => runBacktest(bars([10, 11]), tooLong), /60/);
});

test('以分为单位四舍五入，10.075 元的卖出印花税不能被浮点误差舍为 10.07 元', () => {
  const result = runBacktest(bars([201.5, 201.5, 201.5]), {
    ...hold, capital: 20200, sell: 'close > 0', stamp: 0.05,
  });
  assert.equal(result.trades[1].stamp, 10.08);
  assert.equal(result.series.at(-1).cash, 20189.92);
});

test('现金不足支付费用时减少一手，目标仓位和最小交易单位限制可买数量', () => {
  const data = bars([10, 10]);
  assert.equal(runBacktest(data, { ...hold, minFee: 5 }).trades[0].quantity, 900);
  assert.equal(runBacktest(data, { ...hold, position: 55 }).trades[0].quantity, 500);
  const tooSmall = runBacktest(data, { ...hold, capital: 999 });
  assert.equal(tooSmall.metrics.tradeCount, 0);
  assert.equal(tooSmall.metrics.returnPct, 0);
  assert.ok(tooSmall.events.length);
});

test('停牌、缺失价格、零成交量跳过指标与成交，开盘触及方向限制时委托顺延', () => {
  const data = bars([10, 99, 88, 77, 11, 12, 11, 10]);
  data[1].suspended = true;
  data[2].volume = 0;
  data[3].open = null;
  data[4].limitUp = 11;
  data[6].limitDown = 11;
  const out = runBacktest(data, { ...hold, sell: 'close >= 12' });
  assert.deepEqual(out.trades.map(t => [t.signalDate, t.date]), [
    ['2025-03-03', '2025-03-08'], ['2025-03-08', '2025-03-10'],
  ]);
  near(out.series[3].benchmark, 1);
  assert.equal(out.series[4].ma, 10.5);
  assert.ok(out.events.length >= 5);
});

test('规则支持参数化均线、最高收盘价、布尔优先级和 OHLCV 算术', () => {
  const data = bars([20, 10, 15, 16]);
  data[1].high = 50;
  const rule = {
    ...hold,
    buy: 'close < 0 OR (HIGH(slow) == 20 AND MA(fast) * 2 == 25) AND volume / 100 > 1 AND high - low == 0',
  };
  assert.equal(validateStrategy(rule), rule);
  assert.equal(runBacktest(data, rule).trades[0].date, '2025-03-06');
  assert.equal(runBacktest(data, { ...hold, buy: 'close / 0 > 1' }).trades.length, 0);
  assert.equal(runBacktest(data, { ...hold, buy: 'close > MA(200) OR close > 0' }).trades[0].date, '2025-03-04');
});

test('拒绝未来索引、任意执行、类型错误、复杂表达式及无效参数', () => {
  for (const buy of [
    '', 'close', 'MA(-1) > close', 'MA(0) > 1', 'MA(501) > 0', 'MA(close) > 1',
    'MA(2.5) > 1', 'close[1] > 0', 'process.exit(0)', 'eval("1")', 'constructor > 0',
    'close > 0; true', 'CROSSUP(close)', 'CROSSDOWN(close, close > 0)',
    'close > 0 OR 1', 'close > 1 > 0', 'close >', '('.repeat(100) + 'close > 1' + ')'.repeat(100),
    'close > 1' + ' '.repeat(513),
  ]) assert.throws(() => validateStrategy({ ...template, buy }), Error, buy);
  for (const change of [
    { capital: 0 }, { position: 101 }, { minFee: -1 }, { slip: NaN }, { stamp: '0' },
    { params: { ...template.params, ma: 0 } }, { params: { ...template.params, threshold: -1 } },
    { params: { ...template.params, slow: 2.5 } }, { params: null }, { sell: '' },
  ]) assert.throws(() => validateStrategy({ ...template, ...change }), Error);
});

test('拒绝空数据、无有效价格、时间倒序和重复日期，防止错误时间序列', () => {
  const data = bars([100, 80]);
  for (const broken of [[], [{ ...data[0], suspended: true }], [...data].reverse(),
    [data[0], data[0]], [{ ...data[0], date: '2025-02-30' }]]) {
    assert.throws(() => runBacktest(broken, hold), Error);
  }
});
