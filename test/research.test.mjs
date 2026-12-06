import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {research} from '../server/research.mjs';

const prices=[100,120,90,110,120,132];
const dates=['2024-12-30','2024-12-31','2025-01-02','2025-01-03','2025-01-06','2025-01-07'];
const sample=prices.map((close,i)=>({date:dates[i],open:close,high:close+1,low:close-1,close,volume:1000,status:'ok'}));
function configure(t){
  for(const [name,value] of Object.entries({MODEL_API_KEY:'fixture',MODEL_NAME:'model',MODEL_BASE_URL:'https://agent.invalid/v1'})){
    const old=process.env[name];
    process.env[name]=value;
    t.after(()=>{if(old===undefined)delete process.env[name];else process.env[name]=old;});
  }
}
function client({bars=sample,...input}={}){
  const calls=[],logs=[];
  const ask=(prompt,overrides)=>research({
    prompt,mode:'archive',symbol:'600519',start:dates[0],end:dates.at(-1),capital:100000,planner:'local',
    load:async scope=>{calls.push(scope);return {source:'本机归档',adjustment:'unknown',notes:['原始单位未知'],
      bars:bars.filter(b=>b.date>=scope.start&&b.date<=scope.end)};},
    step:(stage,message,status='done')=>logs.push({stage,message,status}),...input,...overrides
  });
  return {ask,calls,logs};
}
test('非交易研究由问题决定取数与工具，风险、趋势和价格回撤可逐项复算',async()=>{
  const {ask,calls,logs}=client();
  const out=await ask('分析平安银行的走势和风险');
  assert.equal(out.type,'analysis');
  assert.deepEqual(calls,[{mode:'archive',symbol:'000001',start:dates[0],end:dates.at(-1)}]);
  const r=out.report;
  assert.equal(r.stats.quality.valid,6);
  assert.equal(r.stats.trend.returnPct.toFixed(2),'32.00');
  assert.equal(r.stats.drawdown.maxDrawdown,-25);
  assert.equal(r.stats.drawdown.peakDate,'2024-12-31');
  assert.equal(r.stats.drawdown.troughDate,'2025-01-02');
  assert.equal(r.stats.drawdown.recoveryDate,'2025-01-06');
  assert.equal(r.stats.drawdown.recoveryDays,2);
  assert.ok(r.stats.volatility.annualizedPct>0);
  assert.ok(r.findings.every(x=>x.title&&x.text&&x.evidence&&x.tool));
  assert.ok(!r.tools.includes('annual'));
  assert.equal(r.hash,createHash('sha256').update(JSON.stringify(out.bars)).digest('hex'));
  assert.ok(r.notes.some(n=>/复权/.test(n)));
  assert.ok(logs.findIndex(x=>x.stage==='quality')<logs.findIndex(x=>x.stage==='drawdown'));
  assert.equal((await ask('分析最大回撤及修复时间')).report.stats.trend,undefined);
});
test('质量检测排除无效行情，缺失数据和无量日不得制造跌幅或波动率',async()=>{
  const bars=structuredClone(sample);
  bars[2].status='invalid';bars[3].volume=0;bars[4].suspended=true;
  const {ask}=client({bars});
  const result=await ask('这段数据适合回测吗？');
  assert.equal(result.report.stats.quality.valid,3);
  assert.equal(result.report.stats.quality.invalid,1);
  assert.equal(result.report.stats.quality.zero,2);
  assert.ok(!result.report.tools.includes('trend'));
  const out=await ask('分析走势和风险');
  assert.equal(out.report.stats.drawdown.maxDrawdown,0);
  assert.equal(out.report.stats.volatility.annualizedPct,null);
  assert.doesNotMatch(JSON.stringify(out),/NaN|Infinity/);
  const empty=await client({bars:bars.slice(2,5)}).ask('分析风险');
  assert.equal(empty.report.stats.quality.valid,0);
  assert.equal(empty.report.stats.drawdown,undefined);
  assert.match(empty.message,/有效/);
});
test('年度表现第一段无前收基准，跨年使用上年最后有效日收盘，未修复回撤不推测恢复日',async()=>{
  const {ask}=client({bars:sample.slice(0,4)});
  const r=(await ask('分年度分析波动与收益')).report;
  assert.equal(r.stats.annual.length,2);
  assert.equal(r.stats.annual[0].returnPct.toFixed(2),'20.00');
  assert.equal(r.stats.annual[1].returnPct.toFixed(2),'-8.33');
  assert.equal(r.stats.annual[1].baseDate,'2024-12-31');
  assert.equal((await ask('最大回撤多久修复')).report.stats.drawdown.recoveryDate,null);
});
test('资金诊断计入整手、滑点与最低佣金，不能把本金识别为标的代码',async()=>{
  const {ask,calls}=client();
  const r=(await ask('检查资金10000元够不够买一手')).report;
  assert.equal(r.stats.affordability.capital,10000);
  assert.equal(r.stats.affordability.minimumCost,9009.5); // 90 元 × 100 股 + 4.50 滑点 + 5 佣金
  assert.equal(r.stats.affordability.affordableDays,1);
  assert.equal(r.stats.affordability.latestCost,13211.6);
  assert.equal((await ask('本金100000够买一手吗')).report.stats.affordability.capital,100000);
  assert.ok(calls.every(x=>x.symbol==='600519'));
});
test('提及未知名称时不套用当前、上一轮或对比中的已知股票',async()=>{
  const {ask,calls}=client({start:'2024-01-02',end:'2025-12-31'});
  const history=[{role:'user',content:'分析招商银行的走势'}];
  for(const prompt of ['分析工商银行过去一年的波动率','请分析万科A近一年的最大回撤','我想知道中信证券2025年的收益',
    '那工商银行呢？','再看看工商银行的走势','长江电力和工商银行的收益对比','对比600519和工商银行的走势',
    '对比工商银行与600519的涨跌','中国石油近1年走势','2025年工商银行走势','股票工商银行的表现']){
    const result=await ask(prompt,{history});
    assert.equal(result?.type,'clarify',prompt);
    assert.match(result.message,/代码/,prompt);
  }
  assert.equal((await ask('那工商银行呢？',{history:[{role:'user',content:'分析这只股票的走势'}]}))?.type,'clarify');
  assert.equal(calls.length,0);
  assert.equal((await ask('再看一下它的风险呢？',{history})).report.symbol,'600036');
  assert.equal((await ask('那平安银行呢？',{history})).report.symbol,'000001');
  assert.equal((await ask('再看看这只股票过去一年的走势',{history})).report.symbol,'600036');
});
test('常见指标、年度比较和数据检查不会被当成未知股票名称',async()=>{
  const {ask}=client();
  for(const prompt of ['比较每年的收益','对比各年表现','分析缺行','日线完整吗？','收盘波动率',
    '检查数据质量，能不能回测','以前的回撤有没有修复','分析600036，涨了多少？']){
    assert.equal((await ask(prompt))?.type,'analysis',prompt);
  }
});
test('证券代码不充当本金，金额优先按货币单位及明确的资金提示解析',async()=>{
  const {ask}=client({capital:13579});
  for(const [prompt,symbol,capital] of [
    ['用600036分析走势，用10万元够买一手吗？','600036',100000],
    ['用000001研究走势，检查一手资金','000001',13579],
    ['用600036.SH的数据检查资金是否够买一手','600036',13579],
    ['我有120000，能买一手吗？','600519',120000],
    ['本金为 120,000 元，分析000001的一手资金','000001',120000],
    ['用 1.25 万元能买一手平安银行吗','000001',12500],
    ['用2025年的数据检查一手资金','600519',13579]
  ]){
    const r=(await ask(prompt)).report;
    assert.equal(r?.symbol,symbol,prompt);
    assert.equal(r.stats.affordability.capital,capital,prompt);
  }
});
test('六位数字用途含糊或多笔预算冲突时先追问，不取行情',async()=>{
  const {ask,calls}=client();
  for(const prompt of ['用600036够买一手吗？','用100000够买一手吗？','本金10万元，预算5万元，够买一手吗？']){
    assert.equal((await ask(prompt))?.type,'clarify',prompt);
  }
  assert.equal(calls.length,0);
});
test('不拦截策略设计和修改，模糊、多标的或非行情问题先澄清，不发请求',async()=>{
  const {ask,calls}=client();
  for(const text of ['股价较近60个交易日最高收盘价回落至少10%，且重新站上20日均线时买入，跌破均线时退出。与买入持有比较。','回撤改为 8%','只把均线改为10日','比较两个版本','帮我设计策略','上穿20日均线时买入','跌破均线时退出','运行回测','分析这个策略的风险']){
    assert.equal(await ask(text),null,text);
  }
  assert.equal((await ask('比较茅台和五粮液的走势')).type,'clarify');
  assert.equal((await ask('分析股票财报和舆情')).type,'clarify');
  assert.equal((await ask('分析贵州茅台下周涨多少')).type,'clarify');
  assert.equal(calls.length,0);
});
test('档案跨年选择、别名、代码和追问范围均可追踪，绝不静默使用错误年份',async()=>{
  const {ask,calls}=client();
  await ask('只分析2025年 600036 的风险');
  assert.equal(calls[0].symbol,'600036');
  assert.equal(calls[0].start,'2025-01-01');
  assert.equal(calls[0].end,dates.at(-1));
  const out=await ask('再看回撤呢？',{history:[{role:'user',content:'分析600036的走势'}]});
  assert.equal(out.report.symbol,'600036');
  assert.equal((await ask('分析 2021 年行情')).type,'clarify');
  assert.equal((await ask('分析浙江医药的走势')).type,'clarify');
});
test('重复或倒序时间戳不产生研究结果',async()=>{
  await assert.rejects(client({bars:[sample[1],sample[0]]}).ask('分析风险'),/日期/);
  await assert.rejects(client({bars:[sample[0],sample[0]]}).ask('行情分析'),/日期/);
});
test('存档中同号指数与股票分开分析，停牌占位不覆盖价格错误分类',async()=>{
  const bars=structuredClone(sample);
  Object.assign(bars[0],{status:'invalid',suspended:true,open:0,volume:0});
  Object.assign(bars[1],{status:'no_volume',suspended:true,volume:0});
  const {ask}=client({bars});
  const index=await ask('检查中证500的数据质量');
  assert.equal(index.report.symbol,'000905.SH');
  assert.equal(index.report.stats.quality.invalid,1);
  assert.equal(index.report.stats.quality.zero,1);
  assert.equal((await ask('分析000905.SH的风险')).report.symbol,'000905.SH');
  assert.equal((await ask('分析000905.SZ的风险')).report.symbol,'000905');
  assert.equal((await ask('分析000905的走势，检查资金是否够买一手')).report.stats.affordability.capital,100000);
  assert.equal((await ask('分析000905.SH的风险',{mode:'real'})).type,'clarify');
  assert.equal((await ask('分析600519.SZ的风险')).type,'clarify');
});
test('用户入口三条问题选择不同工具，资金检查与交易规则不混淆',async()=>{
  const {ask}=client();
  const all=(await ask('分析这只股票的走势、波动和最大回撤，检查资金是否够买一手')).report;
  for(const key of ['trend','volatility','drawdown','affordability'])assert.ok(all.stats[key]);
  const byYear=(await ask('按年度比较收益和波动率')).report;
  assert.ok(byYear.stats.annual.length===2);
  assert.equal(byYear.stats.drawdown,undefined);
  const quality=(await ask('检查数据质量，这段行情适合回测吗？')).report;
  assert.ok(quality.stats.quality&&quality.stats.affordability);
  assert.equal(quality.stats.trend,undefined);
});
test('本地规划随观测结果变化，有回落时补充路径风险，用户限定只看收益时不追加',async()=>{
  const rising=[sample[0],sample[1],sample.at(-1)];
  const unchanged=await client({bars:rising}).ask('分析区间走势');
  assert.equal(unchanged.report.stats.drawdown,undefined);
  const {ask,logs}=client();
  const diagnostic=await ask('分析区间走势');
  assert.equal(diagnostic.report.stats.drawdown.maxDrawdown,-25);
  assert.ok(logs.some(x=>x.stage==='plan'&&x.message.includes('补充')));
  assert.equal((await ask('只看区间收益')).report.stats.drawdown,undefined);
});
test('预算和未识别名称、工具边界或日期不明确时先确认，不能换成当前股票或默认金额',async()=>{
  const {ask,calls}=client();
  for(const prompt of ['分析浙江医药','分析浙江医药走势','检查资金十万够不够买一手','分析成交量','分析这只股票最近3个季度的走势'])
    assert.equal((await ask(prompt)).type,'clarify',prompt);
  assert.equal(calls.length,0);
  assert.equal((await ask('分析2024年的股价走势')).report.stats.quality.valid,2);
  assert.equal((await ask('分析过去3个交易日的走势')).report.stats.quality.valid,3);
});
test('模型先选工具，再依据已算汇总追加检查，最终只引用可核验的代码结论',async t=>{
  configure(t);
  const requests=[];
  const answers=[
    {action:'inspect',tools:['trend']},
    {action:'inspect',tools:['drawdown']},
    {action:'finish',focus:['drawdown','trend'],interpretation:'虚构结果9999%',insights:['recovered']}
  ];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    requests.push(JSON.parse(options.body));
    return Response.json({choices:[{message:{content:JSON.stringify(answers.shift())}}]});
  });
  const {ask}=client({planner:'model'});
  const r=await ask('分析走势');
  assert.equal(requests.length,3);
  assert.doesNotMatch(JSON.stringify(requests),/"open"|开盘价明细|2025-01-03|fixture/);
  const last=JSON.parse(requests.at(-1).messages.at(-1).content);
  assert.equal(last.stats.drawdown.maxDrawdown,-25);
  assert.equal(r.report.findings[0].tool,'drawdown');
  assert.equal(r.report.stats.drawdown.maxDrawdown,-25);
  assert.doesNotMatch(JSON.stringify(r),/9999|虚构/);
});
test('模型禁用未知工具和循环；缺配置不回退本地，网络错误不泄漏凭据',async t=>{
  configure(t);
  const {ask}=client({planner:'model'});
  let output={action:'inspect',tools:['eval']};
  t.mock.method(globalThis,'fetch',async()=>output?Response.json({choices:[{message:{content:JSON.stringify(output)}}]}):new Response('fixture',{status:403}));
  await assert.rejects(ask('分析趋势'),/工具/);
  output={action:'inspect',tools:['trend']};
  await assert.rejects(ask('分析趋势'),/工具|重复/);
  output=null;
  await assert.rejects(ask('分析趋势'),e=>e.message.includes('403')&&!e.message.includes('fixture'));
  delete process.env.MODEL_API_KEY;
  await assert.rejects(ask('分析趋势'),/MODEL_API_KEY/);
});
