import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {research,verifyAnalysis} from '../server/research.mjs';

const dates=['2024-12-30','2024-12-31','2025-01-02','2025-01-03','2025-01-06','2025-01-07'];
const sample=[100,120,90,110,120,132].map((close,i)=>({
  date:dates[i],open:close,high:close+1,low:close-1,close,volume:1000,status:'ok'
}));
const full='分析年度走势、风险和一手资金，预算 10500 元';
async function snapshot(prompt=full,bars=sample){
  const logs=[],assumptions={capital:100000,commission:0.03,minFee:5,slip:0.05};
  const req={prompt,mode:'archive',symbol:'600519',planner:'local',start:dates[0],end:dates.at(-1)};
  const {report,message}=await research({...req,...assumptions,
    step:(stage,message,status='done')=>logs.push({stage,message,status}),
    load:async()=>({source:'测试存档',adjustment:'未核验',bars})
  });
  assumptions.capital=report.stats.affordability?.capital??assumptions.capital;
  const {hash,source,adjustment,symbol}=report;
  return JSON.parse(JSON.stringify({...req,kind:'analysis',status:'done',symbol,source,adjustment,
    hash,bars,assumptions,report,logs,message}));
}
test('研究快照离线复核全部六项计算，发现的展示顺序与执行顺序可以不同',async t=>{
  const snap=await snapshot();
  assert.equal(snap.report.findings.length,6);
  assert.notDeepEqual(snap.report.findings.map(f=>f.tool),snap.report.tools.slice(1));
  t.mock.method(globalThis,'fetch',()=>{throw Error('离线复算不应联网');});
  const copy=structuredClone(snap);
  assert.deepEqual(verifyAnalysis(snap),snap.report.stats);
  assert.deepEqual(snap,copy);
  const model=structuredClone(snap);
  model.planner=model.report.planner='model';
  assert.deepEqual(verifyAnalysis(model),snap.report.stats);
  assert.equal(globalThis.fetch.mock.callCount(),0);
});
test('行情、双摘要、区间、资金假设、每项指标及每条证据均独立核验',async()=>{
  const original=await snapshot();
  const reject=(edit,why)=>{
    const copy=structuredClone(original);
    edit(copy);
    assert.throws(()=>verifyAnalysis(copy),why);
  };
  reject(s=>s.status='failed',/完整|成功/);
  reject(s=>s.bars[0].high++,/SHA-256/);
  reject(s=>s.hash='x',/SHA-256/);
  reject(s=>s.report.hash='x',/SHA-256/);
  reject(s=>s.symbol='000001',/symbol/);
  reject(s=>s.start=s.report.start='2025-01-01',/日期/);
  reject(s=>s.assumptions.slip=1,/affordability|资金/);
  reject(s=>s.assumptions.capital=1,/affordability|资金/);
  reject(s=>s.report.tools.push('unknown'),/工具/);
  reject(s=>s.report.findings.pop(),/发现|证据/);
  reject(s=>s.report.findings[1]=s.report.findings[0],/发现|证据/);
  reject(s=>s.report.stats.extra={returnPct:500},/指标|工具/);
  reject(s=>s.message+='回报 999%',/解读|摘要/);
  reject(s=>{
    s.bars[1].status='invalid';
    s.hash=s.report.hash=createHash('sha256').update(JSON.stringify(s.bars)).digest('hex');
  },/quality|质量/);
  for(const [i,{tool}] of original.report.findings.entries()){
    reject(s=>delete s.report.stats[tool],/指标|工具/);
    reject(s=>s.report.stats[tool][tool==='annual'?0:Object.keys(s.report.stats[tool])[0]]=999,new RegExp(tool));
    for(const field of ['title','text','evidence'])reject(s=>s.report.findings[i][field]='篡改',/发现|证据/);
  }
});
test('仅复算实际调用项，保留空样本和跨缺口波动率的处理，指数不得核算一手',async()=>{
  const bars=structuredClone(sample);
  for(const [i,row] of bars.entries())if(i%2)row.status='invalid';
  const sparse=await snapshot('分析波动率',bars);
  assert.deepEqual(verifyAnalysis(sparse).volatility,{count:0,dailyPct:null,annualizedPct:null});
  const empty=await snapshot('分析风险',bars.filter(x=>x.status==='invalid'));
  assert.deepEqual(Object.keys(verifyAnalysis(empty)),['quality']);
  const index=await snapshot('检查中证500的数据质量及整手资金');
  assert.equal(verifyAnalysis(index).affordability,undefined);
  const forged=await snapshot();
  forged.symbol=forged.report.symbol='000905.SH';
  assert.throws(()=>verifyAnalysis(forged),/指数|工具/);
});
test('原复算命令自动识别分析快照，篡改后以非零退出',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'quant-verify-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'分析.json'),script=fileURLToPath(new URL('../scripts/replay.mjs',import.meta.url));
  const run=s=>{
    writeFileSync(path,JSON.stringify(s,null,2));
    return spawnSync(process.execPath,[script,path],{encoding:'utf8'});
  };
  const snap=await snapshot(),pass=run(snap);
  assert.equal(pass.status,0,pass.stderr);
  assert.match(pass.stdout,/研究.*复核一致/);
  assert.match(pass.stdout,/600519/);
  assert.doesNotMatch(pass.stdout,/成交.*笔/);
  snap.report.stats.drawdown.maxDrawdown=0;
  const fail=run(snap);
  assert.equal(fail.status,1);
  assert.match(fail.stderr,/drawdown/);
});
