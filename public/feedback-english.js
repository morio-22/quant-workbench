// Match complete system messages only. Keep identifiers, values and unknown text intact.
const messages={
  '无法读取自选列表。':'The watchlist could not be loaded.',
  '当前模式下未找到该策略版本':'This strategy version is not available for this data source.',
  '请输入有效的六位沪深北 A 股代码。':'Enter a valid six-digit A-share stock code.',
  '自选列表最多支持 30 只股票':'A watchlist can hold up to 30 stocks.',
  '自选股票代码不能重复':'Each ticker must appear only once.',
  '请至少选择一只股票':'Choose at least one stock.',
  '区间内没有行情数据':'No daily bars in this date range.',
  '系统加密不可用，未保存桌面版接口设置。原配置未变。':'System encryption is unavailable. Your previous settings are unchanged.',
  '无法解密桌面版接口设置。请使用保存时的系统账户重试。原配置未变。':'Unable to decrypt settings. Retry with the original Windows account. Your settings are unchanged.',
  '仓位须大于 0':'Position size must be greater than 0.',
  '请填写策略名称（最多 60 字）':'Enter a strategy name of up to 60 characters.',
  '区间开始买入持有':'Buy and hold from the start of the period',
  '行情日期不合法':'Invalid market data date.',
  '行情必须按日期升序且不能重复':'Market data dates must be unique and in ascending order.',
  '区间内没有行情数据':'No market data in this date range.',
  '区间内没有可交易的有效日线':'No valid, tradable daily bars in this date range.',
  '示例行情仅支持 2018-01-01 至 2026-12-31。':'Demo data covers 2018-01-01 to 2026-12-31 only.',
  '所选区间没有示例交易日，请调整日期。':'No simulated trading days in this range. Adjust the dates.',
  'Tushare 行格式错误。':'Tushare returned a malformed row.',
  'Tushare 返回重复日期、错误标的或区间外数据。':'Tushare returned duplicate dates, a different ticker or data outside the requested range.',
  '请在「接口设置」填写 Tushare Token（TUSHARE_TOKEN）后使用在线行情。':'Enter a Tushare Token (TUSHARE_TOKEN) in API settings to use online data.',
  '真实行情单次最多查询 20 年。':'Requests for real market data are limited to 20 years at a time.',
  'Tushare 没有返回日线，请核对股票代码、上市时间和日期区间。':'Tushare returned no daily bars. Check the ticker, listing date and date range.',
  '请输入有效的起止日期，开始日不能晚于结束日。':'Enter valid dates with the start on or before the end date.',
  '请输入有效的六位沪深北 A 股代码。':'Enter a valid six-digit Shanghai, Shenzhen or Beijing A-share ticker.',
  '请明确选择示例行情或真实行情。':'Select demo or real market data.',
  '未找到历史行情存档。请在侧栏选择「添加历史行情库」。':'No local archive found. Select Add archive in the sidebar.',
  '历史行情存档结构不完整，请检查导入结果。':'The archive schema is incomplete. Check the import.',
  '历史行情存档元数据不完整或统计不一致，请重新检查导入结果。':'Archive metadata is incomplete or the counts disagree. Check the import.',
  '历史行情存档读取失败，请检查数据库文件和读取权限。':'Could not read the archive. Check the database file and read permissions.',
  '查询词过长或格式不正确。':'The search term is too long or malformed.',
  '分页参数不正确。':'Invalid pagination parameters.',
  '请输入六位证券代码，或附带 .SH、.SZ 交易所后缀。':'Enter a six-digit ticker, optionally followed by .SH or .SZ.',
  '历史存档中没有该证券，请核对证券代码及交易所。':'Security not found in the archive. Check the ticker and exchange.',
  '历史存档存在未识别的质量标志。':'The archive contains an unknown data quality flag.',
  '请明确选择历史存档模式。':'Select the local archive as the data source.',
  '请选择有效的起止日期。':'Select valid start and end dates.',
  '所选区间没有存档日线，请检查交易日或调整区间。':'No archived daily bars in this range. Check the trading dates or adjust the range.',
  '存档日线中存在异常日期，已停止读取。':'An archived daily bar has an invalid date. Reading stopped.',
  '请填写完整的模型接口地址。':'Enter the full model API URL.',
  '请使用 HTTPS 或本机 HTTP，地址中不要包含账号、密钥、查询参数或片段。':'Use HTTPS or local HTTP. Omit credentials, query parameters and URL fragments.',
  '模型服务连接失败或超时，请检查接口地址及网络。':'The model connection failed or timed out. Check the API URL and network.',
  '已收到响应，但没有得到预期的 JSON。请核对模型是否支持 Chat Completions 和 JSON 模式。':'The response did not contain the expected JSON. Check that the model supports Chat Completions and JSON mode.',
  '无法保存本机设置，请检查研究目录的写入权限。原配置未变。':'Could not save settings. Check write access to the research directory. Existing settings are unchanged.',
  '请检查接口设置。':'Check your API settings.',
  '请填写服务商提供的模型名称。':'Enter the model name supplied by your provider.',
  '接口地址已更改，请重新输入 API Key。':'The API URL changed. Re-enter your API key.',
  '请只在密钥栏填写密钥。':'Enter your key only in the credential field.',
  '模型和行情设置已保存。':'Model and market data settings saved.',
  '不支持的接口或设置操作。':'Unsupported API or settings action.',
  '已清除本机模型配置。':'Local model settings removed.',
  '已清除本机行情配置。':'Local market data settings removed.',
  '连接成功，模型已返回有效 JSON。':'Connected. The model returned valid JSON.',
  '连接成功，日线和涨跌停价均可用。':'Connected. Daily bars and price limits are available.',
  '模型配置已保存，立即生效。':'Model settings saved and applied.',
  '行情配置已保存，立即生效。':'Market data settings saved and applied.'
}

const ruleReasons={
  '须为 1–512 个字符':'enter 1–512 characters',
  '表达式过于复杂':'the expression is too complex',
  '此处需要数值':'a number is required here',
  '此处需要比较或交叉条件':'a comparison or crossover is required here',
  '表达式不完整':'the expression is incomplete',
  '数字超出范围':'the number is out of range',
  '窗口须为 1–500 的整数或周期参数':'use an integer from 1 to 500 or a period parameter for the window',
  '嵌套过深':'the expression is nested too deeply'
}
const tokenErrors={'需要':'expected','未知函数':'unknown function','不支持的符号':'unsupported token','多余的符号':'unexpected token'}
function ruleError(original,side,reason){
  const token=reason.match(/^(需要|未知函数|不支持的符号|多余的符号) (\S+)$/)
  const detail=token?`${tokenErrors[token[1]]} “${token[2]}”`:Object.hasOwn(ruleReasons,reason)&&ruleReasons[reason]
  return detail?`${side==='买入'?'Buy':'Sell'} condition — ${detail}.`:original
}
const parameters={'回落阈值':'Price drawdown threshold','仓位':'Position size','本金':'Initial capital','佣金':'Commission','最低佣金':'Minimum commission','印花税':'Stamp duty','滑点':'Slippage'}
const skipped={'存档价格无效':'Invalid archived price','存档无成交量，原因不明':'Zero volume in the archive for an unknown reason','停牌':'Trading suspended','无成交量':'Zero volume','行情缺失或无效':'Missing or invalid market data'}
const portfolios={'基准':'Benchmark','策略':'Strategy'}
const fields={'接口地址':'API URL','模型名称':'Model name','API Key':'API key','Token':'Token'}
const suggestions={
  '密钥无效或已过期':'The key is invalid or expired.',
  '密钥或模型访问权限不足':'The API key lacks permission or the model is unavailable to this account.',
  '检查接口地址与模型名':'Check the API URL and model name.',
  '检查调用额度及频率限制':'Check the quota and rate limits.',
  '请检查模型、余额和 JSON 输出支持':'Check the model, account balance and JSON output support.'
}
const patterns=[
  [/^(买入|卖出)条件：(.+)$/,ruleError],
  [/^(lookback|ma|fast|slow) 周期必须是 1–500 的整数$/, 'The $1 period must be an integer from 1 to 500.'],
  [/^(回落阈值|仓位|本金|佣金|最低佣金|印花税|滑点)须在 ([\d.]+) 到 ([\d.]+) 之间$/,(_,field,min,max)=>`${parameters[field]} must be between ${min} and ${max}.`],
  [/^(基准|策略)开盘涨停，买入顺延$/,(_,who)=>`${portfolios[who]} buy deferred. The stock opened at its upper price limit.`],
  [/^(基准|策略)开盘跌停，卖出顺延$/,(_,who)=>`${portfolios[who]} sell deferred. The stock opened at its lower price limit.`],
  [/^(基准|策略)资金或目标仓位不足一手，取消本次买入$/,(_,who)=>`${portfolios[who]} buy canceled. Available cash or target size is below one lot.`],
  [/^(基准|策略)(买入|卖出)滑点后价格 (\S+) 元超限，按(涨|跌)停价 (\S+) 元成交$/,(_,who,side,quote,limit,fill)=>`${portfolios[who]} ${side==='买入'?'buy':'sell'} price after slippage (CNY ${quote}) breached the ${limit==='涨'?'upper':'lower'} limit. Filled at CNY ${fill}.`],
  [/^(存档价格无效|存档无成交量，原因不明|停牌|无成交量|行情缺失或无效)，不撮合、不计算信号，沿用上次估值$/,(_,reason)=>`${skipped[reason]}. Fills and signals skipped. Previous valuation carried forward.`],
  [/^Tushare (\w+) 连接失败或超时，请检查网络。$/,'Tushare $1 failed to connect or timed out. Check your network.'],
  [/^Tushare (\w+) 请求失败，HTTP (\d+)$/,'Tushare $1 request failed (HTTP $2).'],
  [/^Tushare (\w+) 调用失败（(-?\d+|响应无效)），请检查密钥、接口积分权限和频率限制。$/,(_,api,code)=>`Tushare ${api} failed (${code==='响应无效'?'invalid response':code}). Check the token, API access level and rate limits.`],
  [/^Tushare (\w+) 返回字段不完整。$/,'Tushare $1 returned incomplete fields.'],
  [/^(\S+) 日线价格或成交量异常，已停止回测。$/,'Invalid daily price or volume on $1. Backtest stopped.'],
  [/^(\S+) 缺少有效涨跌停价格，请检查 stk_limit 访问权限或调整区间。$/,'Missing valid price limits on $1. Check stk_limit access or adjust the date range.'],
  [/^历史存档仅覆盖 (\S+) 至 (\S+)，请调整区间。$/,'The archive covers $1 to $2 only. Adjust the date range.'],
  [/^所选区间没有有效日线，无效价格 (\d+) 行，无量 (\d+) 行。请调整区间。$/,'No valid daily bars. Rows with invalid prices ($1) or zero volume ($2) were excluded. Adjust the date range.'],
  [/^(接口地址|模型名称|API Key|Token) 含无效字符或过长。$/,(_,field)=>`${fields[field]} contains invalid characters or is too long.`],
  [/^请填写有效的 (API Key|Tushare Token)，不要包含空格或引号。$/,(_,kind)=>`Enter a valid ${kind==='API Key'?'API key':kind} without spaces or quotes.`],
  [/^模型接口 HTTP (\d+)，(.+)。$/,(original,status,reason)=>Object.hasOwn(suggestions,reason)?`Model API HTTP ${status}. ${suggestions[reason]}`:original]
]
export function feedbackEnglish(text){
  if(typeof text!=='string'||!text)return text
  if(Object.hasOwn(messages,text))return messages[text]
  for(const [pattern,translation] of patterns){
    if(pattern.test(text))return text.replace(pattern,translation)
  }
  return text
}
