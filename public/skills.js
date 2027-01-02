import {E,btn,link,icon,fmtTime,pct,tone,runName,loading,flag,empty} from './ui.js'
import {tr,translate} from './i18n.js'
import {modeNames} from './research.js'

const label=skill=>skill.name||({
  check:tr('回测体检','Backtest check'),audit:tr('成交审计','Fill audit'),
  cost:tr('成本压力测试','Cost stress test'),periods:tr('分段复测','Period comparison')
})[skill.id]
const stageName=key=>({
  replay:tr('快照复算','Replay'),audit:tr('成交审计','Fill audit'),
  cost:tr('成本压力测试','Stress costs'),periods:tr('分段复测','Split periods')
})[key]
const triggerName=key=>({manual:tr('手动','Manual'),chat:tr('对话','Chat'),auto:tr('回测后自动执行','After backtest')})[key]
const command=skill=>'/'+(skill.name||skill.id)
const option=(value,text,active)=>`<option value="${E(value)}" ${value===active?'selected':''}>${E(text)}</option>`
const action=(key,title,ic,cls='',more='')=>`<button type="button" data-skill="${key}" class="btn ${cls}" ${more}>${icon(ic,16)}${title}</button>`
const note=text=>`<p class="sk-note">${E(text)}</p>`
const amount=x=>x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const signed=x=>`<span class="${tone(x)}">${pct(x,true)}</span>`
const points=x=>(x>0?'+':'')+x.toFixed(2)+tr(' 个百分点',' pp')
function meaning(r){
  const {audit,cost,periods}=r.results,base=audit.baseline.metrics
  const lines=[]
  if(audit.issues)lines.push(tr(`发现 ${audit.issues} 笔成交时序异常，请检查原始交易。`,`Review ${audit.issues} fills with date issues.`))
  if(!base.tradeCount)lines.push(tr('原策略没有成交，无法根据收益判断稳定性。','No strategy fills. Returns cannot establish stability.'))
  if(cost?.result&&base.tradeCount){
    const delta=points(cost.result.metrics.returnPct-base.returnPct)
    lines.push(tr(`成本假设调至 ${r.skill.options.multiplier} 倍后，策略累计收益变化 ${delta}。`,`At ${r.skill.options.multiplier}× costs, the strategy return changed by ${delta}.`))
  }
  if(periods?.first&&periods.second){
    const a=periods.first.metrics,b=periods.second.metrics
    if(a.tradeCount&&b.tradeCount)lines.push(tr(`前段收益 ${pct(a.returnPct,true)}，后段收益 ${pct(b.returnPct,true)}。`,`The first period returned ${pct(a.returnPct,true)} and the second ${pct(b.returnPct,true)}.`))
    else lines.push(tr('至少一段没有成交，分段结果证据不足。','At least one period has no fills. Evidence is limited.'))
  }
  if(!lines.length)lines.push(tr(`已复算快照，核对了 ${base.tradeCount} 笔策略成交，未发现信号与成交日期倒置。`,`Snapshot replayed. No date-order issues in ${base.tradeCount} strategy fills.`))
  return lines.join(' ')
}

export function skillMessage(m){
  if(m.skillStage)return note(stageName(m.skillStage)+'…')
  if(m.skillPicker)return note(tr('请选择已完成的回测和技能。草稿不会被自动替换。','Choose a saved backtest and skill. Your draft will stay unchanged.'))+
    link('skill-picker',tr('选择回测与技能','Select backtest and skill'),'data-id="'+E(m.skillPicker.skillId)+'"')
  const r=m.skillReport
  if(!r)return ''
  return `<div class="sk-chat"><b>${icon('Blocks',16)}${E(label(r.skill))} · ${triggerName(r.trigger)}</b>
    ${note(meaning(r))}${link('skill-report',tr('查看技能报告','Open skill report'),'data-id="'+E(r.id)+'"')}</div>`
}

function stages(skill){
  const {multiplier,split}=skill.options
  return ['replay','audit',...skill.checks].map((key,i)=>{
    const suffix=key==='cost'?' · '+multiplier+'×':key==='periods'?' · '+split+' / '+(100-split):''
    return `<span><i>${i+1}</i>${stageName(key)}${suffix}</span>`
  }).join('')
}
function library(s,runs,run,skill,book){
  const {catalog,auto,recent}=book
  const text={
    check:tr('检查交易、成本和不同时段的表现','Review fills, costs and performance over time'),
    cost:tr('调高佣金、最低佣金与滑点后重跑','Raise commissions, minimum fees and slippage'),
    periods:tr('把行情分为两段，分别从空仓开始','Restart with cash in each of two windows'),
    audit:tr('复算快照，逐笔核对信号和成交日期','Recompute the snapshot and verify fill dates')
  }
  const descriptions=[]
  if(skill.checks.includes('cost'))descriptions.push(tr('佣金、最低佣金与滑点同时放大，印花税不变。','Commission, minimum fee and slippage increase together. Stamp duty stays fixed.'))
  if(skill.checks.includes('periods'))descriptions.push(tr('按日线条数切分，资金、持仓和指标各自重置。','Split by bar count. Reset capital, holdings and indicators for each period.'))
  if(!descriptions.length)descriptions.push(tr('对照原始快照复算，并检查每笔成交是否晚于信号日。','Replay the saved snapshot and check each fill against its signal date.'))
  return `<div class="heading"><div><h1>${tr('Agent 技能','Agent Skills')}</h1>
    ${note(tr('把常用的研究检查保存下来，随时在对话里调用。','Save repeatable checks and run them from chat.'))}</div>
    ${action('create',tr('新建技能','New skill'),'Plus','primary')}</div>
    <div class="sk-grid"><section class="card sk-stack"><h2>${tr('技能库','Skill library')} <span class="count">${catalog.length}</span></h2>
    <div class="sk-list">${catalog.map(x=>`<button type="button" data-recipe="${E(x.id)}" aria-pressed="${x.id===skill.id}">
      <i>${icon(({check:'ShieldCheck',cost:'Scale',periods:'Split',audit:'FileClock'})[x.id]||'Workflow',19)}</i>
      <span><b>${E(label(x))}${x.id===auto?' '+icon('Zap',13):''}</b><small>${E(text[x.id]||tr('我的技能','My skill')+' · v'+x.version)}</small></span>${icon('ChevronRight',16)}</button>`).join('')}</div>
    </section><section class="card sk-config"><div class="sk-row"><h2>${E(label(skill))} <small>v${skill.version}</small></h2>
    ${skill.name?action('edit',tr('编辑','Edit'),'Pencil'):''}</div>
    <div class="sk-command">${icon('MessagesSquare',16)} ${tr('对话指令','Chat command')} <code>${E(command(skill))}</code></div>
    <div class="sk-stages">${stages(skill)}</div>${note(descriptions.join(' '))}
    ${run?`<label class="sk-field">${tr('选择已完成的回测','Choose a completed backtest')}
    <select id="sk-run">${runs.map(x=>option(x.id,runName(x)+' · '+x.start+' — '+x.end+' · '+fmtTime(x.createdAt,true)+' · '+x.id.slice(4,8),run.id)).join('')}</select></label>
    <div class="sk-row">${note(modeNames[s.mode]+' · '+tr('仅使用本机快照，不修改原策略','Local snapshot only. Original strategy preserved.'))}
    ${action('execute',tr('运行技能','Run skill'),'Play','primary')}</div>`:
    `<div class="sk-blank">${note(tr('当前来源还没有成功的回测。先在实验室描述你的买卖规则。','No completed backtests for this source. Start with your rules in the lab.'))}${btn('new',tr('新建研究','New study'),'Plus','primary')}</div>`}
    <div id="sk-feedback" role="status"></div>
    </section></div>
    <section class="card sk-auto"><div class="sk-row"><div><h2>${icon('Zap',17)} ${tr('回测后自动执行','Run after each backtest')}</h2>
    ${note(tr('仅对当前账户与行情来源生效。关闭后仍可手动运行。','Applies to this profile and price source. Manual checks remain available.'))}</div>
    <select id="sk-auto" data-saved="${E(auto)}" aria-label="${tr('自动执行技能','Automatic skill')}">${option('',tr('关闭','Off'),auto)}${catalog.map(x=>option(x.id,label(x)+' · v'+x.version,auto)).join('')}</select></div></section>
    <section class="card sk-history"><h2>${tr('技能报告','Skill reports')} <span class="count">${recent.length}</span></h2>
    ${recent.length?`<div class="sk-recent">${recent.map(r=>`<button data-act="skill-report" data-id="${E(r.id)}"><b>${E(label(r.skill))} · v${r.skill.version}</b>
    <span>${E(r.symbol)} · ${tr('策略','Strategy')} v${r.version}</span><span>${triggerName(r.trigger)}</span><time>${fmtTime(r.createdAt)}</time>${icon('ChevronRight',16)}</button>`).join('')}</div>`:
    note(tr('完成一次检查后，报告会保存在这里。','Your first completed check will appear here.'))}</section>`
}
function editor(skill){
  const {name='',checks=['cost','periods'],options:{multiplier=2,split=50}={}}=skill||{}
  const optionList=(values,active,format)=>values.map(x=>option(x,format(x),active)).join('')
  return `<div class="heading"><h1>${skill?tr('编辑技能','Edit skill'):tr('新建技能','New skill')}</h1></div>
    <section class="card sk-editor"><h2>${tr('我的复核流程','My review workflow')}</h2>
    ${note(tr('每次都会复算快照并检查成交时序。选择要追加的实验，保存后可用 /技能名称 调用。','Every workflow replays the snapshot and checks fill dates. Add experiments and call the saved workflow with /name.'))}
    <label class="sk-field">${tr('技能名称','Skill name')}<input id="sk-name" maxlength="24" value="${E(name)}" placeholder="${tr('例如 周末复盘','e.g. Weekly review')}"></label>
    <div class="sk-row"><label><input type="checkbox" id="sk-cost" ${checks.includes('cost')?'checked':''}> ${tr('佣金、最低佣金和滑点倍数','Commission, minimum fee and slippage')}</label>
    <select id="sk-factor" aria-label="${tr('成本倍数','Cost multiplier')}">${optionList([1.5,2,3,4],multiplier,x=>x+'×')}</select></div>
    <div class="sk-row"><label><input type="checkbox" id="sk-periods" ${checks.includes('periods')?'checked':''}> ${tr('分段复测 · 前段与后段比例','Period comparison · split ratio')}</label>
    <select id="sk-split" aria-label="${tr('切分比例','Split ratio')}">${optionList([50,60,70],split,x=>x+'% / '+(100-x)+'%')}</select></div>
    ${skill?note(tr('保存会生成新版本，原报告仍保留当时的参数。已启用的自动执行会使用新版本。','Saving creates a new version. Prior reports retain their parameters. Active automation uses the updated version.')):''}
    <div id="sk-feedback" role="alert"></div>
    <div class="sk-buttons">${action('cancel',tr('取消','Cancel'),'X')}${action('save',tr('保存技能','Save skill'),'Save','primary')}</div></section>`
}

function renderReport(r){
  const {skill,results:{audit,cost,periods},strategy}=r,base=audit.baseline
  const rows=[[tr('原回测','Original'),base]]
  const warnings=[]
  if(cost){
    if(cost.result)rows.push([tr('成本','Costs')+' ×'+skill.options.multiplier,cost.result])
    else warnings.push(cost.status==='unchanged'?tr('三项成本均为零，倍数测试没有变化，已跳过。','All three costs are zero. Multiplying them changes nothing, so the test was skipped.'):tr('调高后的费用或滑点超出引擎范围，已跳过成本测试。','Higher costs exceed the engine limits. Stress test skipped.'))
  }
  if(periods){
    if(periods.first)rows.push([tr('前段','First period'),periods.first])
    if(periods.second)rows.push([tr('后段','Second period'),periods.second])
    if(periods.status==='insufficient')warnings.push(tr('部分区间不足两根有效日线，已省略，不能比较。','A period has fewer than two valid bars and was omitted. Comparison is unavailable.'))
  }
  const weak=rows.filter(([,x])=>!x.metrics.tradeCount||x.validBars<=x.requiredBars).map(([k])=>k)
  if(weak.length)warnings.push(weak.join(' / ')+tr(' 未成交或完整预热后的样本不足。请先核对可用日线和交易记录。',' had no fills or too little history after warm-up. Check the valid bars and trades.'))
  const headers=tr(['实验与实际区间','有效日线','策略收益','买入持有','最大回撤','成交','换手率','交易费用（元）','滑点（元）'],
    ['Experiment & dates','Valid bars','Return','Buy & hold','Max DD','Fills','Turnover','Fees (CNY)','Slippage (CNY)'])
  const feeNames=tr(['佣金','最低佣金','滑点','印花税'],['Commission','Minimum fee','Slippage','Stamp duty'])
  const costDetails=['commission','minFee','slip','stamp'].map((key,i)=>{
    const unit=i===1?tr(' 元',' CNY'):'%'
    const format=n=>Number(n.toFixed(6))+unit
    return `<div><small>${feeNames[i]}</small><b>${format(strategy[key])}${cost&&cost.assumptions[key]!==strategy[key]?' → '+format(cost.assumptions[key]):''}</b></div>`
  }).join('')
  const metrics=tr(['策略成交','基准预定买入','涨跌停顺延','日期异常'],['Strategy fills','Scheduled entries','Limit deferrals','Date issues'])
  return `<div class="heading"><div><h1>${E(label(skill))} <small>v${skill.version}</small></h1>
    ${note(runName(r)+' · '+modeNames[r.mode]+' · '+triggerName(r.trigger)+' · '+fmtTime(r.createdAt))}</div>
    <div class="sk-buttons">${action('back',tr('技能库','Library'),'Blocks')}${action('export',tr('导出报告','Export JSON'),'Download')}</div></div>
    <section class="card sk-summary"><div class="sk-row"><h2>${icon('ShieldCheck',19)} ${tr('复核结果','Review findings')}</h2>
    ${link('detail',tr('查看原回测','Open backtest'),'data-id="'+E(r.runId)+'"')}</div>
    <p>${E(meaning(r))}</p>
    <div class="sk-metrics">${[base.metrics.tradeCount,audit.benchmarkEntries,audit.deferred,audit.issues].map((v,i)=>`<div><small>${metrics[i]}</small><b>${v}</b></div>`).join('')}</div>
    ${note(tr('策略成交须晚于信号日。基准按区间起点预定买入，顺延与日期异常统计包含基准。','Strategy fills must follow signal dates. Buy and hold starts with a scheduled entry. Deferrals and date issues include the benchmark.'))}
    </section>
    <section class="card sk-evidence"><h2>${tr('实验对照','Experiment results')}</h2>
    <div class="tablewrap"><table><thead><tr>${headers.map(x=>'<th>'+x+'</th>').join('')}</tr></thead>
    <tbody>${rows.map(([name,x])=>`<tr><td><b>${name}</b><small>${x.start} — ${x.end}</small></td><td>${x.validBars} / ${x.bars}</td>
    <td>${signed(x.metrics.returnPct)}</td><td>${signed(x.benchmarkMetrics.returnPct)}</td><td class="drawdown-value">${pct(x.metrics.maxDrawdown)}</td>
    <td>${x.metrics.tradeCount}</td><td>${pct(x.metrics.turnover)}</td><td>${amount(x.fees)}</td><td>${amount(x.slippage)}</td></tr>`).join('')}</tbody></table></div>
    ${warnings.map(x=>flag(x)).join('')}
    ${periods?note(tr(`按日线条数 ${skill.options.split}% / ${100-skill.options.split}% 分段，各自从空仓、原本金开始并重新预热指标。仅供样本内诊断，不代表样本外表现。`,`Split by bar count (${skill.options.split}% / ${100-skill.options.split}%). Both windows restart with cash, original capital and fresh indicators. In-sample diagnostic only.`)):''}
    ${note(tr('买入持有使用各行相同区间和成本。其余指标为策略口径，费用含佣金和印花税，滑点已反映在成交价中。','Buy and hold uses matching dates and costs in each row. Other metrics describe the strategy. Fees include commission and stamp duty. Fill prices include slippage.'))}
    </section>
    <section class="card sk-proof"><h2>${tr('复核依据','Review evidence')}</h2>
    <div class="sk-metrics">${costDetails}</div>
    <div class="sk-stages">${stages(skill)}</div>
    ${note(translate(r.source)+' · '+translate(r.adjustment)+' · '+tr('原始快照复算一致','Snapshot replay matched'))}
    <details><summary>${tr('查看规则、数据摘要与执行记录','Rules, data digest and execution log')}</summary>
    <p>${tr('买入','Buy')}　<code>${E(strategy.buy)}</code></p><p>${tr('卖出','Sell')}　<code>${E(strategy.sell)}</code></p>
    <p>${tr('完整预热所需有效日线','Valid bars for full warm-up')}　${base.requiredBars}</p>
    <p>SHA-256　<code>${E(r.hash)}</code></p>${r.logs.map(x=>note(x.time+' · '+stageName(x.stage))).join('')}
    ${(r.notes||[]).map(x=>note(translate(x))).join('')}</details></section>`
}

export async function mountSkills(panel,s,id,selected,{api,go,refresh,download,toast}){
  const {mode}=s,book=s.data.skills,runs=s.data.runs.filter(r=>r.status==='done')
  const active=()=>panel.isConnected&&s.mode===mode
  const $=sel=>panel.querySelector(sel)
  let run=runs.find(r=>r.id===id)||runs[0],skill=book.catalog.find(x=>x.id===selected)||book.catalog[0]
  let report,editing,busy=false
  const show=()=>{panel.innerHTML=library(s,runs,run,skill,book)}
  if(id?.startsWith('skill-report-')){
    panel.innerHTML=loading()
    const data=await api('skills/report/'+encodeURIComponent(id)+'?mode='+mode)
    if(!active())return
    report=data
    panel.innerHTML=renderReport(report)
  }else if(id&&run?.id!==id){
    panel.innerHTML=empty(tr('找不到这次回测','Backtest unavailable'),tr('请检查当前行情来源。','Check the selected price source.'),btn('goto',tr('返回技能库','Back to skills'),'Blocks','','data-page="skills"'))
    return
  }else show()
  const fields=()=>{for(const [key,which] of [['cost','factor'],['periods','split']])$('#sk-'+which).disabled=!$('#sk-'+key).checked}
  async function request(task){
    if(busy)return
    busy=true
    panel.inert=true
    $('#sk-feedback').innerHTML=loading()
    try{
      const route=await task()
      if(!active())return
      await refresh()
      if(!active())return
      go(route)
    }catch(e){
      if(active())$('#sk-feedback').innerHTML=flag(e.message,'error')
    }finally{busy=false;panel.inert=false}
  }
  panel.onchange=event=>{
    const input=event.target
    if(input.id==='sk-run')run=runs.find(r=>r.id===input.value)
    if(['sk-cost','sk-periods'].includes(input.id))fields()
    if(input.id==='sk-auto'){
      const skillId=input.value
      request(async()=>{
        try{
          await api('skills/auto',{mode,skillId})
          if(active())toast(skillId?tr('已启用自动复核','Automatic review enabled'):tr('已关闭自动复核','Automatic review disabled'))
          return 'skills/'+(run?.id||'')+'/'+skill.id
        }catch(e){input.value=book.auto;throw e}
      })
    }
  }
  panel.onclick=event=>{
    const el=event.target.closest('[data-recipe],[data-skill]')
    if(!el||busy)return
    const {recipe,skill:key}=el.dataset
    if(recipe){skill=book.catalog.find(x=>x.id===recipe);show();return}
    if(key==='create'||key==='edit'){
      editing=key==='edit'?skill:null
      panel.innerHTML=editor(editing);fields();$('#sk-name').focus()
    }
    if(key==='cancel')show()
    if(key==='save'){
      const name=$('#sk-name').value.trim()
      if(!name){$('#sk-feedback').innerHTML=flag(tr('请输入技能名称。','Enter a skill name.'),'error');$('#sk-name').focus();return}
      const checks=['cost','periods'].filter(x=>$('#sk-'+x).checked)
      const options={multiplier:Number($('#sk-factor').value),split:Number($('#sk-split').value)}
      request(async()=>{
        const next=await api('skills/save',{mode,name,checks,options,id:editing?.id,version:editing?.version})
        return 'skills/'+(run?.id||'')+'/'+next.id
      })
    }
    if(key==='execute'&&run)request(async()=>{
      const result=await api('skills/run',{mode,runId:run.id,skillId:skill.id})
      return 'skills/'+result.id
    })
    if(key==='export')download(JSON.stringify(report,null,2),'application/json','QuantLab-'+report.id+'.json')
    if(key==='back')go('skills/'+report.runId+'/'+report.skill.id)
  }
}
