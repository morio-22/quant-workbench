import { runBacktest, signalEvaluator, validateAssumptions } from './engine.mjs';
import { replay } from './replay.mjs';

function coverage(bars, strategy) {
  const { validCount, requiredBars } = signalEvaluator(strategy)(bars);
  return {
    start: bars[0].date, end: bars.at(-1).date, bars: bars.length,
    validBars: validCount, requiredBars,
  };
}

// Fills already include slippage in their price. Never subtract it again from NAV.
function total(trades, field) {
  return trades.reduce((sum, trade) => sum + Math.round(trade[field] * 100), 0) / 100;
}

function summarize(window, { metrics, benchmarkMetrics, trades, benchmarkTrades }) {
  return {
    ...window, metrics: { ...metrics }, benchmarkMetrics: { ...benchmarkMetrics },
    fees: total(trades, 'fee'), slippage: total(trades, 'slippage'),
    benchmarkFees: total(benchmarkTrades, 'fee'), benchmarkSlippage: total(benchmarkTrades, 'slippage'),
  };
}

function auditRun({ bars, result }, window) {
  const dates = new Set(bars.map(b => b.date));
  let issues = 0, benchmarkEntries = 0;
  for (const trades of [result.trades, result.benchmarkTrades]) {
    for (const [i, trade] of trades.entries()) {
      // Buy-and-hold starts with a pre-scheduled order, with no close-based signal.
      const scheduled = trades === result.benchmarkTrades && i === 0 &&
        trade.side === 'buy' && trade.signalDate === null;
      if (scheduled) benchmarkEntries++;
      const validSignal = dates.has(trade.signalDate) && trade.signalDate < trade.date;
      if (!dates.has(trade.date) || (!scheduled && !validSignal)) issues++;
    }
  }
  const deferred = result.events.filter(e => e.message.endsWith('顺延')).length;
  return { baseline: summarize(window, result), issues, benchmarkEntries, deferred };
}

function stressCosts({ bars, strategy }, window, multiplier) {
  const { commission, minFee, slip, stamp } = strategy;
  const assumptions = { commission: commission * multiplier, minFee: minFee * multiplier,
    slip: slip * multiplier, stamp };
  if (!commission && !minFee && !slip) return { status: 'unchanged', assumptions, result: null };
  const stressed = { ...strategy, ...assumptions };
  try {
    validateAssumptions(stressed);
  } catch {
    // The successful replay already validated every unchanged setting.
    return { status: 'out_of_range', assumptions, result: null };
  }
  return { status: 'ok', assumptions, result: summarize(window, runBacktest(bars, stressed)) };
}

function comparePeriods({ bars, strategy }, split) {
  const boundary = Math.floor(bars.length * split / 100);
  function run(part) {
    if (part.length < 2) return null;
    const window = coverage(part, strategy);
    if (window.validBars < 2) return null;
    return summarize(window, runBacktest(part, strategy));
  }
  const first = run(bars.slice(0, boundary));
  const second = run(bars.slice(boundary));
  return { status: first && second ? 'ok' : 'insufficient', first, second };
}

export function inspectRun(run, checks, step = () => {}, options = {}) {
  if (!Array.isArray(checks) || checks.length > 2 || new Set(checks).size !== checks.length ||
      ![...checks].every(name => name === 'cost' || name === 'periods'))
    throw Error('无效或重复的复核项目');
  if (!options || Object.getPrototypeOf(options) !== Object.prototype ||
      Object.keys(options).some(k => k !== 'multiplier' && k !== 'split') ||
      ('multiplier' in options && ![1.5, 2, 3, 4].includes(options.multiplier)) ||
      ('split' in options && ![50, 60, 70].includes(options.split)))
    throw Error('无效的复核参数');

  step('replay');
  replay(run);
  step('audit');
  const window = coverage(run.bars, run.strategy);
  const report = { audit: auditRun(run, window) };
  for (const check of checks) {
    step(check);
    if (check === 'cost') report.cost = stressCosts(run, window, options.multiplier ?? 2);
    else report.periods = comparePeriods(run, options.split ?? 50);
  }
  return report;
}
