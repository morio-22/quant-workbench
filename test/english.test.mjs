import test from 'node:test';
import assert from 'node:assert/strict';
import { plan } from '../server/agent.mjs';
import { research, verifyAnalysis } from '../server/research.mjs';

const bars = ['2024-12-30', '2024-12-31', '2025-01-02', '2025-01-03'].map((date, i) => ({
  date, open: 10, high: 13, low: 8, close: [10, 12, 9, 11][i], volume: 1000, status: 'ok'
}));
const ask = (prompt, options = {}) => research({
  prompt, mode: 'demo', symbol: '600519', start: bars[0].date, end: bars.at(-1).date,
  load: async () => ({ bars, source: 'Fixture', adjustment: 'none', notes: [] }), ...options
});
const buy = 'Buy when the close crosses above the 20-day moving average';
const sell = 'Sell when it crosses below.';
const pullback = 'Buy when the price is down at least 10% from the highest close in 60 trading days and crosses above the 20-day moving average. ' + sell;
const local = (prompt, options = {}) => plan({ prompt, mode: 'demo', ...options });

test('English research suggestions select the matching historical tools', async () => {
  for (const [prompt, expected] of [
    ['Analyze the price trend, volatility and maximum drawdown. Can I afford one lot?', ['trend', 'volatility', 'drawdown', 'affordability']],
    ['Compare annual returns and volatility.', ['annual', 'volatility']],
    ['Check data quality. Is this suitable for backtesting?', ['quality', 'affordability']],
    ['What is the maximum drawdown?', ['drawdown']],
    ['Analyze this stock.', ['trend', 'volatility', 'drawdown']],
    ['Check quality.', ['quality']]
  ]) {
    const result = await ask(prompt);
    assert.equal(result?.type, 'analysis', prompt + ' ' + result?.message);
    for (const key of expected) assert.ok(result.report.stats[key], key);
  }
});

test('English account amounts are distinct from tickers and survive snapshot verification', async () => {
  const prompt = 'Can I afford one lot of 600036 with CNY 120000?';
  const result = await ask(prompt);
  assert.equal(result.report.symbol, '600036');
  assert.equal(result.report.stats.affordability.capital, 120000);
  const snapshot = { ...result.report, ...result, kind: 'analysis', status: 'done', mode: 'demo', prompt,
    assumptions: { capital: 120000, commission: 0.03, minFee: 5, slip: 0.05 } };
  assert.deepEqual(verifyAnalysis(snapshot), result.report.stats);
  assert.throws(() => verifyAnalysis({ ...snapshot, prompt: prompt.replace('120000', '110000') }));
});

test('English crossover and pullback conditions pass through the existing rule validator', async () => {
  const prompt = buy + ' and sell when it crosses below.';
  assert.equal(await ask(prompt), null);
  assert.equal((await local(prompt)).strategy.buy, 'CROSSUP(close, MA(ma))');
  const original = (await local(pullback + ' Compare with buy and hold.')).strategy;
  assert.equal(original.buy, 'DRAWDOWN(lookback) >= threshold AND CROSSUP(close, MA(ma))');
  assert.equal(original.sell, 'CROSSDOWN(close, MA(ma))');
  assert.equal(original.params.lookback, 60);
  assert.equal(original.params.threshold, 10);
  const revised = await local('Change the pullback threshold to 8% and rerun.', { strategy: original });
  assert.equal(revised.strategy.params.threshold, 8);
  assert.equal(original.params.threshold, 10);
  assert.equal((await local('Compare the last two versions.')).action, 'compare');
});

test('New local strategy names follow the request language and existing names survive edits', async () => {
  const prompt = buy + ' and sell when it crosses below.';
  const cross = (await local(prompt)).strategy;
  assert.equal(cross.name, 'Moving average crossover');
  assert.equal((await local(pullback)).strategy.name, 'Pullback and moving average crossover');
  const chinese = (await local('收盘价上穿20日均线时买入，下穿时卖出')).strategy;
  assert.equal(chinese.name, '均线突破策略');
  assert.equal((await local('Set the moving average to 30 days.', { strategy: chinese })).strategy.name, chinese.name);
  const custom = { ...cross, name: '我的研究 · A' };
  assert.equal((await local(pullback, { strategy: custom })).strategy.name, custom.name);
  const incomplete = prompt.replace('20-day ', '');
  const first = await local(incomplete);
  const history = [{ role: 'user', content: incomplete }, { role: 'assistant', content: first.message }];
  assert.equal((await local('20', { history })).strategy.name, cross.name);
});

test('An English follow-up can supply the missing exit without guessing extra rules', async () => {
  const first = await local(buy);
  assert.equal(first.action, 'clarify');
  const history = [{ role: 'user', content: buy }, { role: 'assistant', content: first.message }];
  assert.equal((await local(sell, { history })).action, 'run');
  for (const prompt of [pullback + ' Also require RSI below 30.', pullback.replace(' and crosses', ' or crosses'),
    buy + '. Sell when it crosses below the 10-day moving average.', 'Please create a strategy.']) {
    assert.equal((await local(prompt)).action, 'clarify');
  }
  for (const prompt of ['Analyze ExampleCorp.', 'Analyze 600519 and 600036.', 'Predict next week’s return.', 'Can I afford one lot with 120000?']) {
    assert.equal((await ask(prompt, { load: () => assert.fail('unexpected data access') }))?.type, 'clarify');
  }
});

test('The model receives the original English text and cannot change unrelated parameters', async t => {
  const env = { MODEL_API_KEY: 'fixture', MODEL_NAME: 'fixture', MODEL_BASE_URL: 'https://fixture.invalid/v1' };
  const requests = [];
  const strategy = (await local(pullback)).strategy;
  const answers = [
    { action: 'inspect', tools: ['drawdown'] }, { action: 'finish', focus: ['drawdown'] },
    { action: 'run', strategy }, { action: 'run', strategy: { ...strategy, position: 42 } }
  ];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    requests.push(JSON.parse(JSON.parse(options.body).messages.at(-1).content).prompt);
    return Response.json({ choices: [{ message: { content: JSON.stringify(answers.shift()) } }] });
  });
  const prompt = 'What is the maximum drawdown?';
  assert.equal((await ask(prompt, { planner: 'model', env })).type, 'analysis');
  assert.equal((await plan({ prompt: pullback.replace('20-day ', ''), mode: 'real', env })).action, 'clarify');
  assert.equal((await plan({ prompt: pullback, mode: 'real', env })).action, 'run');
  const revision = 'Set the threshold to 8%.';
  assert.equal((await plan({ prompt: revision, mode: 'real', strategy, env })).action, 'clarify');
  assert.deepEqual(requests, [prompt, prompt, pullback, revision]);
});
