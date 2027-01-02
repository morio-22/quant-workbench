import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runBacktest } from '../server/engine.mjs';
import { defaultStrategy } from '../server/agent.mjs';
import { inspectRun } from '../server/skill-tools.mjs';

function snapshot(prices, overrides = {}) {
  const bars = prices.map((p, i) => {
    const close = typeof p === 'number' ? p : p.close;
    return {
      date: '2025-04-' + String(i + 1).padStart(2, '0'),
      open: close, high: close, low: close, close, volume: 1000, ...p,
    };
  });
  const strategy = {
    ...defaultStrategy(), name: 'Fixture', buy: 'close > 0', sell: 'close < 0',
    capital: 10000, minFee: 0, commission: 0, slip: 0, stamp: 0, ...overrides,
  };
  const hash = createHash('sha256').update(JSON.stringify(bars)).digest('hex');
  return JSON.parse(JSON.stringify({ bars, hash, strategy, status: 'done', result: runBacktest(bars, strategy) }));
}
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' vs ' + y);

test('audit distinguishes the scheduled benchmark entry and counts blocked orders without counting suspensions', () => {
  const run = snapshot([{ close: 10, limitUp: 10 }, { close: 11, limitUp: 11 },
    { close: 12, suspended: true }, { close: 10, volume: 0 }, 10, 12]);
  const steps = [];
  const report = inspectRun(run, [], stage => steps.push(stage));
  assert.deepEqual(steps, ['replay', 'audit']);
  assert.deepEqual(Object.keys(report), ['audit']);
  const { baseline, issues, deferred, benchmarkEntries } = report.audit;
  assert.equal(issues, 0);
  assert.equal(benchmarkEntries, 1);
  assert.equal(deferred, 3);
  assert.equal(baseline.validBars, 4);
  assert.equal(baseline.metrics.tradeCount, 1);
  assert.equal(baseline.benchmarkMetrics.tradeCount, 1);
  near(baseline.metrics.returnPct, 20);
  assert.deepEqual(report, JSON.parse(JSON.stringify(report)));
  assert.equal('series' in baseline, false);
});

test('data, strategy and benchmark tampering block all experiments before audit', () => {
  for (const change of [
    run => { run.bars[0].close = 9; },
    run => { run.strategy.commission = 0.1; },
    run => { run.result.trades[0].signalDate = run.result.trades[0].date; },
    run => { run.result.benchmarkTrades[0].date = '2025-05-01'; },
  ]) {
    const run = snapshot([10, 10, 11, 12]);
    change(run);
    const steps = [];
    assert.throws(() => inspectRun(run, ['cost', 'periods'], stage => steps.push(stage)), /摘要不符|复算不一致/);
    assert.deepEqual(steps, ['replay']);
  }
});

test('cost stress reruns both books with actual fills, stamps only sales and keeps the original snapshot unchanged', () => {
  const run = snapshot([10, 10, 12], { sell: 'close == 10', capital: 11000, commission: 0.03,
    minFee: 5, stamp: 0.05, slip: 1 });
  const copy = structuredClone(run);
  const { audit: { baseline }, cost } = inspectRun(run, ['cost']);
  assert.deepEqual(run, copy);
  assert.deepEqual(cost.assumptions, { commission: 0.06, minFee: 10, stamp: 0.05, slip: 2 });
  assert.equal(cost.status, 'ok');
  assert.equal(baseline.fees, 15.94);
  assert.equal(baseline.slippage, 220);
  assert.equal(baseline.benchmarkFees, 5);
  assert.equal(baseline.benchmarkSlippage, 100);
  assert.equal(cost.result.fees, 25.88);
  assert.equal(cost.result.slippage, 440);
  assert.equal(cost.result.benchmarkFees, 10);
  assert.equal(cost.result.benchmarkSlippage, 200);
  near(cost.result.metrics.returnPct, 1534.12 / 11000 * 100);
  near(cost.result.benchmarkMetrics.returnPct, 1790 / 11000 * 100);
});

test('higher commission changes lot sizing and can make the first lot unaffordable', () => {
  const run = snapshot([10, 10, 12], { capital: 10050, commission: 0.5 });
  const { audit: { baseline }, cost } = inspectRun(run, ['cost'], undefined, { multiplier: 3 });
  assert.equal(baseline.fees, 50);
  assert.equal(cost.result.fees, 135);
  assert.equal(cost.result.benchmarkFees, 135);
  const tiny = snapshot([10, 10, 12], { capital: 1005, commission: 0.5 });
  const changed = inspectRun(tiny, ['cost'], undefined, { multiplier: 1.5 });
  assert.equal(changed.audit.baseline.metrics.tradeCount, 1);
  assert.equal(changed.cost.result.metrics.tradeCount, 0);
  assert.equal(changed.cost.result.benchmarkMetrics.tradeCount, 0);
});

test('a zero or invalid cost change is reported explicitly and does not cancel other checks', () => {
  for (const [overrides, status] of [
    [{ stamp: 0.1 }, 'unchanged'], [{ minFee: 300000 }, 'out_of_range'],
    [{ slip: 3 }, 'out_of_range'], [{ commission: 3 }, 'out_of_range'],
  ]) {
    const run = snapshot([10, 10, 12, 13], overrides);
    const { cost, periods } = inspectRun(run, ['cost', 'periods'], undefined, { multiplier: 4 });
    assert.equal(cost.status, status);
    assert.equal(cost.result, null);
    assert.equal(periods.status, 'ok');
  }
});

test('two independent periods reset holdings, cash, indicator history and benchmark at the exact split', () => {
  const run = snapshot([10, 12, 15, 18, 25, 20, 22, 24, 26], { buy: 'close > ma(2)' });
  const steps = [];
  const { periods } = inspectRun(run, ['periods', 'cost'], stage => steps.push(stage));
  assert.deepEqual(steps, ['replay', 'audit', 'periods', 'cost']);
  assert.equal(periods.status, 'ok');
  const { first, second } = periods;
  assert.deepEqual([first.start, first.end, first.bars], ['2025-04-01', '2025-04-04', 4]);
  assert.deepEqual([second.start, second.end, second.bars], ['2025-04-05', '2025-04-09', 5]);
  near(first.metrics.returnPct, 18);
  near(first.benchmarkMetrics.returnPct, 80);
  near(second.metrics.returnPct, 8);
  near(second.benchmarkMetrics.returnPct, 4);
  for (const [split, end] of [[60, '2025-04-05'], [70, '2025-04-06']]) {
    const report = inspectRun(run, ['periods'], undefined, { split });
    assert.equal(report.periods.first.end, end);
  }
});

test('too few valid bars leave a gap, warmup and no trades are visible', () => {
  const run = snapshot([{ close: 10, volume: 0 }, 12, 10, 11, 12], { buy: 'crossup(close, ma(3))' });
  const { periods } = inspectRun(run, ['periods']);
  assert.equal(periods.status, 'insufficient');
  assert.equal(periods.first, null);
  assert.equal(periods.second.validBars, 3);
  assert.equal(periods.second.requiredBars, 4);
  assert.equal(periods.second.metrics.tradeCount, 0);
  assert.deepEqual(inspectRun(snapshot([10, 12]), ['periods']).periods,
    { status: 'insufficient', first: null, second: null });
});

test('agent inputs cannot inject additional tools, choose arbitrary options or run a check twice', () => {
  const run = snapshot([10, 10, 11, 12]);
  for (const checks of [null, 'cost', ['constructor'], ['cost', 'cost'], ['cost', 'periods', 'cost']])
    assert.throws(() => inspectRun(run, checks));
  for (const options of [null, [], { multiplier: '3' }, { multiplier: 0 }, { multiplier: 5 },
    { split: '70' }, { split: 90 }, { split: 0 }, { stamp: 1 }])
    assert.throws(() => inspectRun(run, ['cost', 'periods'], undefined, options));
});
