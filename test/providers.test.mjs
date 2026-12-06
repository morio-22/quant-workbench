import assert from 'node:assert/strict';
import test from 'node:test';
import { getBars } from '../server/market.mjs';
import { defaultStrategy as blank, plan } from '../server/agent.mjs';
// 仅供阈值修订与模型响应测试，由验收输入显式指定规则。
const defaultStrategy=()=>({...blank(),name:'回撤均线策略',buy:'DRAWDOWN(lookback) >= threshold AND CROSSUP(close, MA(ma))',sell:'CROSSDOWN(close, MA(ma))'});

const sample = {
  mode: 'demo', symbol: '600519', start: '2024-01-01', end: '2025-12-31'
};
const idea = '给这只股票设计一条策略：股价较近 60 个交易日最高收盘价回落至少 10%，且重新站上 20 日均线时买入；跌破均线时退出。与买入持有比较。';
const ask = (prompt, strategy = null, history = []) => plan({ prompt, mode: 'demo', strategy, history });

test('示例行情以标的和绝对日期为种子，切换区间不会修改重叠历史', async () => {
  const { bars, source } = await getBars(sample);
  const partial = await getBars({ ...sample, start: '2025-06-01', end: '2025-09-02' });
  assert.match(source, /示例|模拟|合成/);
  assert.ok(bars.length > 450);
  assert.deepEqual(partial.bars, bars.filter(b => b.date >= '2025-06-01' && b.date <= '2025-09-02'));
  assert.notDeepEqual((await getBars({ ...sample, symbol: '000001' })).bars, bars);
  for (const [i, b] of bars.entries()) {
    assert.ok(!i || bars[i - 1].date < b.date);
    assert.ok(b.high >= Math.max(b.open, b.close) && b.low <= Math.min(b.open, b.close));
    assert.ok(b.low > 0 && b.volume > 0 && b.high <= b.limitUp && b.low >= b.limitDown);
    assert.ok(![0, 6].includes(new Date(b.date).getUTCDay()));
  }
});

test('拒绝非法日期、空区间、超界示例区间、未知来源和非法代码', async () => {
  for (const change of [
    { start: '2025-02-29' }, { start: '2026-01-01' }, { start: '2017-01-01' },
    { mode: 'auto' }, { symbol: 'SH600519' }, { start: '2024-05-04', end: '2024-05-05' }
  ]) await assert.rejects(getBars({ ...sample, ...change }));
});

test('示例句生成受限规则，基准比较不会误判成版本比较', async () => {
  const result = await ask(idea);
  assert.equal(result.action, 'run');
  assert.equal(result.strategy.buy, 'DRAWDOWN(lookback) >= threshold AND CROSSUP(close, MA(ma))');
  assert.equal(result.strategy.sell, 'CROSSDOWN(close, MA(ma))');
  assert.deepEqual(result.strategy.params, { lookback: 60, ma: 20, threshold: 10, fast: 5, slow: 20 });
  assert.ok(result.tools.includes('buy_and_hold'));
  assert.equal((await ask('请对比前两个版本')).action, 'compare');
});

test('从中文解析单均线、双均线、标的和非默认参数', async () => {
  const single = await ask('平安银行收盘价上穿30日均线时买入，跌破30日均线时卖出。');
  assert.equal(single.symbol, '000001');
  assert.equal(single.strategy.buy, 'CROSSUP(close, MA(ma))');
  assert.equal(single.strategy.params.ma, 30);
  const dual = await ask('5日均线上穿20日均线时买入，下穿时卖出。');
  assert.equal(dual.strategy.buy, 'CROSSUP(MA(fast), MA(slow))');
  assert.equal(dual.strategy.sell, 'CROSSDOWN(MA(fast), MA(slow))');
  const other = await ask('300750 的 7 日均线上穿 35 日均线买入，死叉卖出，仓位 75%');
  assert.equal(other.symbol, '300750');
  assert.equal(other.strategy.position, 75);
  assert.equal(other.strategy.params.fast, 7);
  assert.equal(other.strategy.params.slow, 35);
  const nonDefault = await ask('茅台从近90日最高收盘价回撤至少12.5%，重新站上15日均线买入，跌破时卖出');
  assert.equal(nonDefault.symbol, '600519');
  assert.equal(nonDefault.strategy.params.lookback, 90);
  assert.equal(nonDefault.strategy.params.threshold, 12.5);
  assert.equal(nonDefault.strategy.params.ma, 15);
});

test('修改参数保留原策略及未点名的参数和费用，不能让修改污染旧版本', async () => {
  const base = defaultStrategy();
  base.commission = 0.015;
  base.params.lookback = 90;
  const updated = (await ask('把回撤阈值改为8%', base)).strategy;
  assert.equal(updated.params.threshold, 8);
  assert.equal(base.params.threshold, 10);
  const next = (await ask('把均线改为15日', updated)).strategy;
  assert.equal(next.params.ma, 15);
  assert.equal(next.params.lookback, 90);
  assert.equal(next.commission, 0.015);
  assert.equal(next.buy, base.buy);
  assert.equal((await ask('把20日均线改为30日均线，仓位设为50%，再次回测', base)).strategy.params.ma, 30);
  assert.equal((await ask('把回撤阈值改为8%', (await ask('上穿20日均线买入，下穿卖出')).strategy)).action, 'clarify');
});

test('不确定条件先追问，使用上一轮的买入意图接续退出条件', async () => {
  const first = '上穿20日均线时买入';
  const missing = await ask(first);
  assert.equal(missing.action, 'clarify');
  assert.equal(missing.strategy, undefined);
  const ready = await ask('跌破均线时退出', null, [
    { role: 'user', content: first }, { role: 'assistant', content: missing.message }
  ]);
  assert.equal(ready.action, 'run');
  assert.equal(ready.strategy.params.ma, 20);
  assert.equal(ready.strategy.buy, 'CROSSUP(close, MA(ma))');
});

test('均线简称、名称加代码和带原值的修改不会导致误识别', async () => {
  const p = await ask('贵州茅台（600519）5日线上穿20日线买入，下穿卖出');
  assert.equal(p.action, 'run');
  assert.equal(p.symbol, '600519');
  assert.equal(p.strategy.buy, 'CROSSUP(MA(fast), MA(slow))');
  const edited = await ask('将回撤阈值从10%调整到8%', defaultStrategy());
  assert.equal(edited.strategy.params.threshold, 8);
  assert.equal((await ask('将回撤阈值从20%改为8%', defaultStrategy())).action, 'clarify');
});

test('六位数本金不会被当作标的代码', async () => {
  const p = await ask('把初始资金改为200000元', defaultStrategy());
  assert.equal(p.action, 'run');
  assert.equal(p.strategy.capital, 200000);
  assert.equal(p.symbol, undefined);
});

test('修改费率、仓位和阈值时保留小数点，不能把标点两侧数字拼成新数', async () => {
  const base = defaultStrategy();
  base.slip = 0.1;
  base.commission = 0.2;
  for (const [prompt, key, value] of [
    ['滑点改为0.05%', 'slip', 0.05], ['佣金改为0.03%', 'commission', 0.03],
    ['把印花税改为０．０２５％。', 'stamp', 0.025], ['仓位改为72.5%.', 'position', 72.5],
    ['初始资金改为120000.55元', 'capital', 120000.55]
  ]) {
    const p = await ask(prompt, base);
    assert.equal(p.action, 'run', prompt);
    assert.equal(p.strategy[key], value, prompt);
  }
  assert.equal((await ask('回撤改为1.5%', base)).strategy.params.threshold, 1.5);
  const next = await ask('只把回撤阈值改为8%，其余不变。', base);
  assert.deepEqual(next.strategy, { ...base, params: { ...base.params, threshold: 8 } });
  for (const prompt of ['只改回撤阈值为8%，其他参数保持不变', '调整回撤阈值到8%', '回撤阈值设成8%']) {
    assert.deepEqual((await ask(prompt, base)).strategy, next.strategy, prompt);
  }
  assert.equal((await ask('把均线从20日改为15日', base)).strategy.params.ma, 15);
  assert.equal((await ask('把30日均线改为15日', base)).action, 'clarify');
  const chained = await ask('把阈值改为8.5%，调整滑点为0.03%', base);
  assert.equal(chained.strategy.params.threshold, 8.5);
  assert.equal(chained.strategy.slip, 0.03);
  for (const prompt of ['回撤改为1,5%', '滑点改为0..05%', '佣金改为-0.02%']) {
    assert.equal((await ask(prompt, base)).action, 'clarify', prompt);
  }
});

test('方向与动作需成对匹配，混用股价和双均线退出时先澄清', async () => {
  for (const prompt of [
    '收盘价上穿20日均线卖，跌破20日均线买', '站上20日线时清仓，跌回均线时进场',
    '卖出：上穿20日均线，买入：下穿20日均线', '5日均线上穿20日均线买入，收盘价跌破5日均线卖出',
    '5日均线上穿20日均线买入，股价下穿20日均线退出', '5日均线上穿20日均线买入，下穿5日线卖出',
    '5日均线上穿20日线卖，死叉买', '上穿20日线买入，跌破卖出，上穿时也清仓'
  ]) assert.equal((await ask(prompt)).action, 'clarify', prompt);
  for (const prompt of [
    '收盘价上穿20日均线买，跌破20日均线卖', '上穿MA20买入跌破卖出',
    '收盘价跌破30日线卖，上穿30日线买', '5日线上穿20日线买，下穿卖', '5日均线上穿20日均线买，5日均线下穿20日均线卖'
  ]) assert.equal((await ask(prompt)).action, 'run', prompt);
  const byCode = await ask('用600519 5日线上穿20日均线买入，下穿卖出');
  assert.equal(byCode.symbol, '600519');
  assert.equal(byCode.strategy.params.fast, 5);
});

test('连续两次澄清依次补齐小数回撤和窗口，保留最初的条件与标的', async () => {
  const history = [];
  for (const prompt of ['贵州茅台从高点回撤且上穿20日均线买入，跌破均线退出', '1.5%']) {
    const p = await ask(prompt, null, history);
    assert.equal(p.action, 'clarify');
    history.push({ role: 'user', content: prompt }, { role: 'assistant', content: p.message });
  }
  const result = await ask('近90个交易日', null, history);
  assert.equal(result.action, 'run');
  assert.equal(result.symbol, '600519');
  assert.equal(result.strategy.params.lookback, 90);
  assert.equal(result.strategy.params.threshold, 1.5);
  assert.equal(result.strategy.params.ma, 20);
});

test('反向双均线退出以及非同日信号需要澄清', async () => {
  assert.equal((await ask('5日均线上穿20日均线时买入，20日均线下穿5日均线卖出')).action, 'clarify');
  assert.equal((await ask('5日均线上穿20日均线时买入，5日均线下穿20日均线卖出')).action, 'run');
  assert.equal((await ask('近60日回撤10%后再站上20日均线买入，跌破均线卖出')).action, 'clarify');
});

test('澄清后直接报周期、回撤比例，可以复用前一轮条件', async () => {
  for (const [first, reply, field, expected] of [
    ['股价上穿均线时买入，跌破均线时卖出', '30日', 'ma', 30],
    ['近60日回落且站上20日均线买入，下穿时退出', '12%', 'threshold', 12],
    ['从高点回撤10%且站上20日均线买入，下穿退出', '近90个交易日', 'lookback', 90]
  ]) {
    const incomplete = await ask(first);
    assert.equal(incomplete.action, 'clarify');
    const p = await ask(reply, null, [{ role: 'user', content: first }, { role: 'assistant', content: incomplete.message }]);
    assert.equal(p.action, 'run', reply);
    assert.equal(p.strategy.params[field], expected);
  }
});

test('不支持的指标、不同的退出均线、价量和持有期限制不能悄悄丢弃', async () => {
  for (const prompt of [
    '帮我赚钱', '上穿20日均线买入，跌破10日均线卖出', '上穿20日均线买入，止损5%卖出',
    '收盘价上穿20日均线且RSI小于30买入，跌破均线卖出',
    '放量站上20日均线买入，跌破卖出', '上穿20日均线买入，持有5天后卖出',
    '近60日回撤后上穿20日均线买入，下穿卖出', '上穿20日均线买入，跌破卖出，且仅周五交易',
    '上穿20日均线或回撤至少10%买入，跌破均线卖出'
  ]) assert.equal((await ask(prompt)).action, 'clarify', prompt);
});

function configure(t, values) {
  const before = { ...process.env };
  t.after(() => {
    for (const key of Object.keys(values)) {
      if (key in before) process.env[key] = before[key];
      else delete process.env[key];
    }
  });
  for (const [k, v] of Object.entries(values)) {
    if (v === null) delete process.env[k];
    else process.env[k] = v;
  }
}

test('真实模式缺少密钥时立即失败，不回退到示例', async t => {
  configure(t, { MODEL_API_KEY: null, TUSHARE_TOKEN: null });
  await assert.rejects(getBars({ ...sample, mode: 'real' }), /TUSHARE_TOKEN/);
  await assert.rejects(plan({ prompt: idea, mode: 'real' }), /MODEL_API_KEY/);
  await assert.rejects(plan({ prompt: idea, mode: 'auto' }));
});

test('Tushare 协议夹具验证字段映射、日期升序、手转股与涨跌停对齐', async t => {
  configure(t, { TUSHARE_TOKEN: 'fixture-secret' });
  let incomplete = false;
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    const request = JSON.parse(body);
    if (request.params.ts_code !== '600519.SH' || request.params.start_date !== '20240101') {
      return Response.json({ code: -1 });
    }
    const rows = request.api_name === 'daily' ? {
      fields: ['ts_code', 'trade_date', 'open', 'high', 'low', 'close', 'vol'],
      items: [
        ['600519.SH', '20240103', 12, 12.1, 11, 11, 20.13],
        ['600519.SH', '20240102', 11, 11.5, 11, 11, 14]
      ]
    } : {
      fields: ['trade_date', 'ts_code', 'down_limit', 'up_limit'],
      items: [
        ['20240102', '600519.SH', 9.9, 12.1],
        ...incomplete ? [] : [['20240103', '600519.SH', 9.9, 12.1]]
      ]
    };
    return Response.json({ code: 0, msg: null, data: rows });
  });
  const result = await getBars({ ...sample, mode: 'real' });
  assert.equal(result.bars[0].date, '2024-01-02');
  assert.equal(result.bars[1].volume, 2013);
  assert.equal(result.bars[1].limitUp, 12.1);
  assert.equal(result.bars[1].limitDown, 9.9);
  assert.match(result.adjustment, /不复权|未复权/);
  incomplete = true;
  await assert.rejects(getBars({ ...sample, mode: 'real' }), /涨跌停/);
});

test('模型接口夹具验证 JSON 规划，拒绝未知动作，服务端错误不泄漏密钥', async t => {
  configure(t, { MODEL_API_KEY: 'fixture-secret', MODEL_BASE_URL: 'https://model.test/v1/', MODEL_NAME: 'fixture' });
  let answer = { action: 'run', message: '回撤均线', strategy: defaultStrategy(), tools: ['get_bars', 'run_backtest'] };
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    if (String(url) !== 'https://model.test/v1/chat/completions' || JSON.parse(body).model !== 'fixture') {
      return new Response('wrong request', { status: 400 });
    }
    if (!answer) return new Response('ERROR fixture-secret', { status: 401 });
    return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
  });
  const request = () => plan({ prompt: idea, mode: 'real' });
  assert.equal((await request()).strategy.params.ma, 20);
  answer = { action: 'shell', command: 'arbitrary' };
  await assert.rejects(request());
  answer = null;
  await assert.rejects(request(), e => e.message.includes('401') && !e.message.includes('fixture-secret'));
});

test('真实模型的确定性修订必须严格符合用户点名的参数，不能改动其他假设', async t => {
  configure(t, { MODEL_API_KEY: 'fixture-secret', MODEL_BASE_URL: 'https://model.test/v1', MODEL_NAME: 'fixture' });
  const base = defaultStrategy();
  const expected = { ...base, params: { ...base.params, threshold: 8 } };
  const request = (prompt = '只把回撤阈值改为8%，其余不变') => plan({ prompt, mode: 'real', strategy: base });
  let answer;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
  for (const change of [
    { strategy: { ...expected, commission: 0 } }, { strategy: { ...expected, name: '改名' } },
    { strategy: { ...expected, sell: 'close < MA(5)' } },
    { strategy: { ...expected, params: { ...expected.params, ma: 35 } } },
    { strategy: base }, { symbol: '000001' }
  ]) {
    answer = { action: 'run', strategy: expected, ...change };
    const result = await request();
    assert.equal(result.action, 'clarify');
    assert.equal(result.strategy, undefined);
    assert.notEqual(result.verifiedRevision, true);
  }
  answer = { action: 'run', strategy: expected };
  const verified = await request();
  assert.deepEqual(verified.strategy, expected);
  assert.equal(verified.verifiedRevision, true);
  answer = { action: 'run', strategy: expected, verifiedRevision: true };
  assert.notEqual((await request('根据现有策略探索另一套买入逻辑')).verifiedRevision, true);
  assert.notEqual((await ask('回撤改为8%', base)).verifiedRevision, true);
  answer = { action: 'run', strategy: { ...base, slip: 2 } };
  assert.equal((await request('把滑点改为0.02%')).action, 'clarify');
  delete process.env.MODEL_API_KEY;
  await assert.rejects(request(), /MODEL_API_KEY/);
});
