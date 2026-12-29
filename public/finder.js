import {tr} from './i18n.js'
import {E,icon,stock,titleOf,fmtTime} from './ui.js'

const normalize=value=>value.normalize('NFKC').trim().toLowerCase()

// Search only the active workspace snapshot. Never open a second data source.
export function recordMatches(data,query){
 const words=normalize(query).split(/\s+/)
 const records=[]
 function add(item,report){
  const title=item.strategy?.name||item.prompt||titleOf(item)
  const kind=report?tr('研究报告','Report'):tr('回测','Backtest')
  const version=report?'':'v'+item.version
  const symbol=item.symbol?[stock(item.symbol),item.symbol].join(' '):''
  const text=normalize([title,item.prompt,symbol,kind,version].join(' '))
  if(words.every(word=>/^v\d+$/.test(word)?word===version:text.includes(word)))
   records.push({item,title,kind,symbol,version,report,path:(report?'report/':'detail/')+item.id})
 }
 for(const run of data.runs)add(run,false)
 for(const report of data.analyses)add(report,true)
 return records.sort((a,b)=>Date.parse(b.item.createdAt)-Date.parse(a.item.createdAt))
}

export function openFinder(data,go){
 const panel=document.createElement('dialog')
 panel.className='finder'
 const title=tr('快速查找','Quick find')
 panel.setAttribute('aria-label',title)
 panel.innerHTML=`<div class="find-field">${icon('Search',20)}<input id="find-query" autofocus autocomplete="off" role="combobox" aria-label="${title}" aria-controls="find-list" aria-expanded="true" aria-autocomplete="list" placeholder="${tr('搜索研究、股票代码或版本','Search studies, symbols or versions')}"><button type="button" class="ib" aria-label="${tr('关闭','Close')}">${icon('X',18)}</button></div>
  <div class="find-caption"><span>${tr('当前数据源 · 报告与回测','Current data source · Reports and backtests')}</span><span role="status"></span></div>
  <div id="find-list" role="listbox" aria-label="${tr('查找结果','Search results')}"></div>
  <div class="find-hint"><kbd>↑ ↓</kbd> ${tr('选择','Navigate')} <kbd>Enter</kbd> ${tr('打开','Open')} <kbd>Esc</kbd> ${tr('关闭','Close')}</div>`
 const input=panel.querySelector('input'),list=panel.querySelector('#find-list')
 let matches=[],active=-1
 function select(i){
  if(!matches.length)return
  list.children[active]?.setAttribute('aria-selected','false')
  active=(i+matches.length)%matches.length
  const row=list.children[active]
  row.setAttribute('aria-selected','true')
  input.setAttribute('aria-activedescendant',row.id)
  row.scrollIntoView({block:'nearest'})
 }
 function refresh(){
  matches=recordMatches(data,input.value)
  active=-1
  input.removeAttribute('aria-activedescendant')
  panel.querySelector('[role=status]').textContent=String(matches.length)
  const none=input.value.trim()?tr('没有匹配的记录，请试试其他名称或代码。','No matches. Try another name or code.'):tr('这里会显示当前数据源的研究报告和回测。','Reports and backtests for this source will appear here.')
  list.innerHTML=matches.map(({title,kind,version,symbol,item,report},i)=>`<div id="find-${i}" role="option" aria-selected="false" data-row="${i}">
   <span class="sq ${report?'t2':'t0'}">${icon(report?'ChartSpline':'ChartCandlestick',18)}</span>
   <span class="find-info"><b>${E(title)}</b><small>${E([kind,version,symbol,item.status==='failed'?tr('失败','Failed'):''].filter(Boolean).join(' · '))}</small></span>
   <time>${E(fmtTime(item.createdAt))}</time>${icon('ChevronRight',15)}</div>`).join('')||`<p>${none}</p>`
  select(0)
 }
 function open(i){
  if(!matches[i])return
  panel.close()
  go(matches[i].path)
 }
 input.oninput=refresh
 input.onkeydown=e=>{
  if(e.isComposing||!['ArrowDown','ArrowUp','Enter'].includes(e.key))return
  e.preventDefault()
  if(e.key==='Enter')open(active)
  else select(active+(e.key==='ArrowDown'?1:-1))
 }
 list.onclick=e=>{
  const row=e.target.closest('[data-row]')
  if(row)open(Number(row.dataset.row))
 }
 panel.querySelector('button').onclick=()=>panel.close()
 panel.onclick=e=>{if(e.target===panel)panel.close()}
 panel.onclose=()=>panel.remove()
 document.body.append(panel)
 panel.showModal()
 refresh()
}
