import {reportEnglish} from './report-english.js'
import {feedbackEnglish} from './feedback-english.js'

const observers=new Set()
let current='zh'
try{if(globalThis.localStorage?.quantLanguage==='en')current='en'}catch{}
export const english=()=>current==='en'
export const tr=(zh,en)=>english()?en:zh
export function onLanguageChange(listener){
  observers.add(listener)
  return ()=>observers.delete(listener)
}
function updateDocument(){
  if(typeof document!=='undefined')document.documentElement.lang=english()?'en':'zh-CN'
}
updateDocument()
export function setLanguage(lang){
  if(!['zh','en'].includes(lang))return
  current=lang
  try{globalThis.localStorage?.setItem('quantLanguage',lang)}catch{}
  updateDocument()
  for(const listener of observers)listener()
}

const securities={
 '600519':['贵州茅台','Kweichow Moutai'],'000001':['平安银行','Ping An Bank'],
 '600036':['招商银行','China Merchants Bank'],'300750':['宁德时代','CATL'],
 '002594':['比亚迪','BYD'],'601318':['中国平安','Ping An Insurance'],
 '000858':['五粮液','Wuliangye'],'000333':['美的集团','Midea Group'],
 '000651':['格力电器','Gree Electric'],'601012':['隆基绿能','LONGi'],
 '688981':['中芯国际','SMIC'],'300059':['东方财富','East Money'],
 '601899':['紫金矿业','Zijin Mining'],'002463':['沪电股份','Wus Printed Circuit'],
 '002415':['海康威视','Hikvision'],'600900':['长江电力','China Yangtze Power'],
 '000905.SH':['中证500','CSI 500']
}
export const securityName=code=>securities[code]?.[english()?1:0]||tr('A 股','A-share')
export function symbolQuery(q){
  const name=q.trim().toLowerCase()
  return english()&&name.length>=2?Object.keys(securities).find(code=>securities[code][1].toLowerCase()===name)||q:q
}

const messages={
  '研究任务限 600 字。':'Research questions are limited to 600 characters.',
  '当前仅支持日线和自选股复测，缺少行业、财报或全市场数据。':'This planner only has daily prices and a watchlist. Industry, financial statement and full-market data are unavailable.',
  '请使用选定回测的原标的、区间和规则。修改策略请回到研究实验室。':'Use the selected ticker, dates and rules. Edit strategies in the Research Lab.',
  '成本检查会同时调整佣金、最低佣金与滑点，印花税保持不变。':'Cost stress scales commission, minimum fees and slippage together, with stamp duty fixed.',
  '成本倍数支持 1.5、2、3 或 4，分段比例支持 50/50、60/40 或 70/30。':'Use a cost multiple of 1.5, 2, 3 or 4 and a split of 50/50, 60/40 or 70/30.',
  '请说明想核对交易成本、分段表现还是自选股。':'Specify cost stress, a period comparison or watchlist backtests.',
  '模型没有返回符合任务范围的技能组合，已停止，未请求其他行情。':'The model proposed an invalid plan. No additional prices were requested.',
  '请输入研究任务并选择分析方式。':'Enter a task and select a planning mode.',
  '请先在信号扫描中加入至少一只不同于原标的的自选股。':'Add a different stock to the watchlist under Signal scan first.',
  '计划已执行、过期或不属于当前来源，请重新规划。':'This plan was used, expired or belongs to a different source. Create a fresh plan.',
  '请先确认本次在线行情请求。':'Confirm this online price request first.',
  '原回测记录已变化，请重新规划。':'The original run changed. Create a fresh plan.',
  '自选股列表已变化，请重新规划。':'The watchlist changed. Create a fresh plan.',
  '无法核对原始回测的行情快照。':'Unable to verify the price snapshot of the original run.',
  '技能名称限 1–24 个文字、数字、空格、短横线或下划线。':'Use 1–24 letters, numbers, spaces, hyphens or underscores. Start with a letter or number.',
  '技能版本已变更，请刷新后重试。':'The skill has changed. Reload before editing it again.',
  '当前数据源最多保存 30 个自定义技能。':'This price source already has 30 custom skills.',
  '这个技能名称已被使用。':'This skill name is already in use.',
  '请选择支持的检查步骤。':'Choose supported review steps.',
  '不支持的技能参数。':'Unsupported skill parameters.',
  '请选择支持的成本倍数与分段比例。':'Choose a supported cost multiplier and split.',
  '找不到这个技能。':'Skill not found.',
  '找不到当前来源下的技能报告。':'No matching skill report for this price source.',
  '请选择已完成的回测。':'Choose a completed backtest.',
  '日线数据与快照中的 SHA-256 摘要不符':'Daily bars do not match the SHA-256 digest in the snapshot.',
 '已按编辑器中的规则运行。':'Ran the rules as entered in the editor.',
 '已载入建议，核对后可运行并另存版本。':'Changes loaded. Review them before running a new version.',
 '模型未返回可执行的策略':'The model did not return an executable strategy.',
 '请选择示例、历史存档或在线行情':'Select demo, archived or online data.',
 '指数仅供行情分析，不能用于股票回测。':'Indices can be analyzed but cannot be traded in stock backtests.',
 '中证 500 指数仅供行情分析，不能作为股票执行回测。':'The CSI 500 is available for analysis only.',
 '请输入 6 位 A 股代码':'Enter a six-digit A-share ticker.',
 '请选择有效区间，开始日须早于结束日':'The start date must precede the end date.',
 '单次回测最长支持 10 年':'A backtest can cover up to 10 years.',
 '策略名称需为 1 至 60 个字符':'Enter a strategy name of 1–60 characters.',
 '当前模式下未找到该研究':'Study unavailable for this data source.',
 '未找到当前模式的运行记录':'Run unavailable for this data source.',
 '该研究不属于当前模式':'This study uses a different data source.',
 '研究想法限 2000 字':'Use at most 2,000 characters.',
 '未知分析方式':'Unknown analysis mode.',
 '请先在「接口设置」填写模型密钥（MODEL_API_KEY）、接口地址和模型名称，或切换为本地分析。':'Configure your model in API settings or select local analysis.',
 '请求的数据源与当前选择不一致':'The requested data source differs from your selection.',
 '未获得足够证据，未生成报告。':'Insufficient evidence to produce a report.',
 '本地解析用户给出的规则':'Parsing the supplied rules locally',
 '请求模型规划研究任务':'Requesting a research plan from the model',
 '转到版本对比':'Opening the comparison',
 '等待补充交易条件':'Waiting for more details about the rules',
 '目标或资金假设发生变化，已列出差异，尚未取数。':'The instrument or account assumptions changed. Review the differences before loading data.',
 '请核对模型翻译出的交易条件及资金、费率、标的差异。载入编辑器后可修改和运行。':'Review the proposed rules, capital, fees and instrument before loading them into the editor.',
 '已生成修改建议，等待确认。尚未保存或取数。':'Review the proposed changes. Nothing has been saved or fetched.',
 '请核对模型提出的改动。载入编辑器后可继续修改，点击运行回测才会执行。':'Review the proposal. You can edit it before running the backtest.',
 '已生成受限规则，准备校验':'Rules generated. Ready to validate.',
 '检查表达式与参数范围':'Checking expressions and parameter ranges',
 '区间内有效日线不足，请扩大日期范围':'Too few valid daily bars. Select a longer interval.',
 '有效行情不足，无法进行回测。':'Too few valid observations to backtest.',
 '成交量按存档原始数值判断，单位未核实。':'Using raw archived volume. Units are unverified.',
 '区间内没有一个有效开盘价能以当前本金买入一手。保留此结果，不调整本金。':'Initial capital could not cover one lot at any valid open. Capital was left unchanged.',
 '逐日计算指标、撮合交易与基准':'Computing daily indicators, fills and the benchmark',
 '同一标的、区间、资金与费率计算买入持有基准':'Buy and hold uses the same symbol, dates, capital and fees.',
 '本地解析无法完整表达这些条件。请在研究设置中编辑受限表达式，或明确选择已配置的模型 Agent。尚未生成或改动任何规则。':'The local parser cannot express every condition. Edit the rules or select a configured AI agent. No rules changed.',
 '请先描述买入和退出条件，或选择一个版本再修改参数。':'Describe the entry and exit conditions or select an existing version first.',
 '当前买卖规则没有使用这个参数。请指定要修改的规则，或在右侧改写表达式。':'This parameter is unused. Specify a rule or edit the expression.',
 '短均线周期应小于长均线周期，请重新指定。':'The fast moving average must have a shorter period than the slow one.',
 '请确认股价回落和上穿均线是否需要同一天成立。本地解析支持同日同时满足两个条件。':'Must the pullback and crossover occur on the same day? The local parser requires both on the same day.',
 '请补充股价从近期高点回落的百分比，如“回落至少 10%”。':'What minimum percentage decline from the recent high should trigger the rule?',
 '请补充计算最高收盘价的窗口，如“近 60 个交易日”。':'How many trading days should the highest close cover?',
 '请补充买入条件，例如“收盘价上穿 20 日均线时买入”。':'What should trigger a buy?',
 '请补充退出条件，例如“跌破均线时退出”。':'What should trigger an exit?',
 '请补充均线周期，如“20 日均线”。':'How many trading days should the moving average cover?',
 '请确认买卖方向。本地解析支持上穿时买入、下穿时退出。反向交易条件请在规则编辑器中明确填写。':'Confirm the trade direction. Enter inverse crossover rules directly in the editor.',
 '请确认买卖是否使用同一均线。两个不同退出或入场周期可直接在右侧分别设置。':'Should entry and exit use the same moving average? Edit the expressions to use different periods.',
 '请确认退出信号。双均线示例以短均线下穿长均线退出，若按收盘价跌破某条均线退出，请在规则编辑器中填写。':'Please clarify the exit crossover or enter the exact expression in the editor.',
 '每次研究仅运行一只股票，请指定一个六位股票代码。':'Enter one six-digit stock code per study.',
 '请在「接口设置」填写 API Key（MODEL_API_KEY）、接口地址和模型名。':'Enter the API key, endpoint and model name in API settings.',
 'MODEL_BASE_URL 不是有效地址。':'Invalid model endpoint.',
 'MODEL_BASE_URL 请使用 HTTPS 或本机服务地址，不要包含密钥或查询参数。':'Use an HTTPS or localhost endpoint with no credentials or query string.',
 '模型服务连接失败或超时，请检查后端服务地址和网络。':'The model connection failed or timed out. Check the endpoint and network.',
 '模型未返回可解析的 JSON 规划。':'The model did not return a valid JSON plan.',
 '模型规划不符合受限策略结构，已停止执行。':'The model returned an unsupported rule structure. Execution stopped.',
 '模型返回的标的、规则或参数与指定的修改不一致，已保留原版本。请确认需要修改的字段，或在编辑器中直接调整。':'The proposed changes do not match your request. The original version was preserved.',
 '请补充具体的买入和退出触发条件。暂不代选交易规则，可以先分析这只股票的历史表现。':'Specify the entry and exit triggers or start with a historical analysis.',
 '请选择要比较的历史运行。':'Select runs to compare.',
 '请选择要比较的历史运行，核对回测区间和参数差异。':'Select runs to compare their dates and parameters.',
 '请选择示例或真实模式。':'Select a data source.',
 '服务暂时不可用':'Service temporarily unavailable.',
 '运行中断':'Run interrupted.',
 '正在保存运行结果…':'Saving results…',
 '连接中断，请在回测历史中核对运行状态。':'Disconnected. Check the run history for the latest status.',
 '规则与参数校验通过。':'Rules and parameters validated.',
 '找不到这份研究报告，请检查行情来源。':'Report not found. Check the selected data source.',
 '只能对比已完成的回测。':'Only completed backtests can be compared.'
}

function strategyText(text){
  const match=text.match(/^(.+)。目标仓位 ([\d.]+)%，收盘确认信号，最早下一交易日开盘成交。同步计算买入持有基准。$/)
  if(!match)return text
  const [,rule,pos]=match
  const simple=rule.match(/收盘价上穿 (\d+) 日均线时买入/)
  const dip=rule.match(/距近 (\d+) 日最高收盘价回落至少 ([\d.]+)%/)
  const pair=rule.match(/^(\d+) 日均线上穿 (\d+) 日均线时买入/)
  const description=pair?`Buy when the ${pair[1]}-day average crosses above the ${pair[2]}-day average. Exit on the reverse crossover.`:
    simple?`Buy when the close crosses above its ${simple[1]}-day moving average${dip?` and is at least ${dip[2]}% below the highest close over ${dip[1]} trading days`:''}. Exit when it crosses below.`:
    'Using the rules shown in the editor.'
  return `${description} Target position: ${pos}%. Signals use closing data. Fills start at the next session’s open. Buy and hold uses the same assumptions.`
}

// Translate only recognized system text. Never rewrite raw run snapshots or user messages.
export function translate(text){
  if(!english()||typeof text!=='string'||!/[一-龥]/.test(text))return text
  if(Object.hasOwn(messages,text))return messages[text]
  if(text.startsWith('复算不一致，检查 '))return 'Replay mismatch. Check the saved result, strategy parameters and engine version.'
  const report=reportEnglish(text)
  if(report!==text)return report
  const msg=feedbackEnglish(text)
  if(msg!==text)return msg
  const strat=strategyText(text)
  if(strat!==text)return strat
  const bars=text.match(/^(.+) · (\d+) 根日线 · (\S+) 至 (\S+)$/)
  if(bars)return `${translate(bars[1])} · ${bars[2]} daily bars · ${bars[3]} to ${bars[4]}`
  return text.replace(/^规则校验通过 · v(\d+)$/,'Rules validated · v$1')
    .replace(/^获取 (.+) 的日线行情$/,'Loading daily bars for $1')
    .replace(/^有效 (\d+) 日，异常 (\d+) 日，无量 (\d+) 日。复权与成交量单位待核验，无历史涨跌停价格。$/,'$1 valid days, $2 invalid, $3 with no volume. Adjustments and volume units unverified. No historical price limits.')
    .replace(/^已按历史窗口计算 (\d+) 个交易日的指标$/,'Computed indicators for $1 trading days using historical windows.')
    .replace(/^完成 (\d+) 笔成交，记录 (\d+) 条事件$/,'$1 fills and $2 events logged.')
    .replace(/^当前回撤阈值为 ([\d.]+)%.+$/,'The current pullback threshold is $1%. What should the new value be?')
    .replace(/^当前均线周期为 (\d+) 日.+$/,'The current moving average covers $1 days. Enter the new period.')
    .replace(/^模型接口请求失败，HTTP (\d+).+$/,'Model request failed (HTTP $1). Check the key, model and JSON output support.')
    .replace(/^请补充(买入与退出|买入|退出)条件。也可以只问.+$/,(_,part)=>'Please specify '+({'买入与退出':'entry and exit','买入':'entry','退出':'exit'})[part]+' conditions. You can also ask about historical prices.')
}
