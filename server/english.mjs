// Adapt English input to the same deterministic parser used for Chinese.
// The original prompt stays in the conversation, the model request and the snapshot.
const isEnglish = text => /[a-z]{3}/i.test(text) && !/\p{Script=Han}/u.test(text);
const clean = text => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
const aliases = [
  [/\b(?:kweichow )?moutai\b/g, '600519'], [/\bping an bank\b/g, '000001'],
  [/\bchina merchants bank\b/g, '600036'], [/\bcatl\b/g, '300750'],
  [/\bbyd\b/g, '002594'], [/\bcsi ?500\b/g, '000905.SH']
];

export function englishResearch(prompt) {
  if (!isEnglish(prompt)) return null;
  let text = clean(prompt)
    .replace(/\b(?:buy|afford) (?:one lot|a lot|1 lot|100 shares)\b/g, '一手')
    .replace(/\b(?:suitable|ready|usable|good) for backtesting\b/g, '适合回测');
  if (/\b(?:buy|sell|exit|enter|entry|strategy|strategies|cross(?:es)?|backtest(?:ing)?|versions?|stop[ -]loss|take[ -]profit|threshold|moving average|sma|rerun|change|set|position|lookback)\b/.test(text)) {
    return { strategy: true };
  }
  if (/^\d+ (?:trading )?days?$/.test(text)) return { strategy: true };
  for (const [pattern, code] of aliases) text = text.replace(pattern, code);
  const terms = [];
  const take = (pattern, label) => {
    text = text.replace(pattern, (...args) => {
      terms.push(typeof label === 'function' ? label(...args) : label);
      return ' ';
    });
  };
  take(/^(?:what about|how about|also|and|then)\b/, '再');
  take(/\b(?:budget(?: of| is)?|capital(?: of| is)?|cny|rmb)\s*(?:cny|rmb)?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:yuan|cny|rmb)?\b/g, (_, amount) => '本金' + amount + '元');
  take(/\b(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:yuan|cny|rmb)\b/g, (_, amount) => '本金' + amount + '元');
  if (/一手/.test(text) && /\bwith \d/.test(text)) {
    return { clarify: 'Please label your budget in CNY so it cannot be mistaken for a ticker.' };
  }
  take(/\b(?:past|last|recent) (\d+) (trading days?|days?|months?|years?)\b/g, (_, n, unit) =>
    '近' + n + ({ trading: '交易日', day: '天', month: '月', year: '年' })[unit.split(' ')[0].replace(/s$/, '')]);
  take(/\b(?:sh|sz|bj)?\d{6}(?:\.(?:sh|sz|bj))?\b/gi, value => value.toUpperCase());
  take(/\b20\d\d(?:[-/.]\d{1,2}[-/.]\d{1,2})?\b/g, value => value);
  take(/一手|适合回测/g, value => value);
  take(/\b(?:data quality|quality|missing data|coverage|gaps|suspensions?)\b/g, '数据质量');
  take(/\b(?:yearly|annual|by year|each year|year by year)\b/g, '年度');
  take(/\b(?:trends?|returns?|performance|price changes?|price movements?)\b/g, '走势');
  take(/\b(?:drawdowns?|recovery|recovery time)\b/g, '回撤');
  take(/\b(?:volatility|fluctuations?)\b/g, '波动');
  take(/\brisks?\b/g, '风险');
  take(/\b(?:analy[sz]e|analysis|research|review|assess|evaluate)\b/g, '分析');
  take(/\bonly\b/g, '只');
  // Reject unknown subjects and qualifiers instead of silently using the selected ticker.
  const rest = text.replace(/\b(?:please|can|could|you|me|i|what|how|is|was|are|were|it|this|the|a|an|my|its|selected|current|stock|share|symbol|ticker|price|closing|historical|daily|annualized|maximum|max|and|of|with|for|on|in|over|from|to|between|during|show|check|compare|calculate|give|tell|data)\b/g, '')
    .replace(/[\s,.?!:;]/g, '');
  if (rest || !terms.length || terms.every(x => x === '只')) {
    return { clarify: 'Please specify a six-digit ticker or use the selected stock. I can check historical data quality, trends, volatility, drawdown, annual returns and the cost of one lot.' };
  }
  return { text: terms.join(' ') };
}

// Only translate complete clauses. Unmatched qualifiers must never drop out of a trade.
export function englishRule(prompt) {
  if (!isEnglish(prompt)) return prompt;
  let text = clean(prompt).replace(/^please /, '').replace(/[.!?]+$/, '');
  if (/^compare (?:the )?(?:(?:last|previous|latest) )?(?:two )?(?:versions|runs|backtests)$/.test(text)) return '对比最近两个版本';
  if (/^compare v\d+ (?:with|and|to|vs\.?) v\d+$/.test(text)) return '对比版本';
  if (/^(?:rerun|run again|rerun the backtest)$/.test(text)) return '重跑';
  const days = text.match(/^(\d+)[ -](?:trading )?days?$/);
  if (days) return days[1] + '日';
  const revision = text.match(/^(?:change|set|adjust) (?:the )?((?:(?:drawdown|pullback) )?threshold|position|commission|slippage) to (\d+(?:\.\d+)?)%(?: and (?:rerun|run again))?$/);
  if (revision) return ({ position: '仓位', commission: '佣金', slippage: '滑点' }[revision[1]] ?? '回撤阈值') + '改为' + revision[2] + '%';
  const window = text.match(/^(?:change|set|adjust) (?:the )?(moving average|ma|lookback)(?: period| window)? to (\d+)(?:[ -](?:trading )?days?)?(?: and (?:rerun|run again))?$/);
  if (window) return (window[1] === 'lookback' ? '回看窗口' : '均线') + '改为' + window[2] + '日';
  text = text.replace(/(?:[.,;] | and )compare (?:it )?(?:with|against|to) (?:a )?buy[ -]and[ -]hold(?: benchmark)?$/, '');
  const symbol = text.match(/^(?:for )?(\d{6})[,:]? /);
  if (symbol) text = text.slice(symbol[0].length);
  const clauses = text.split(/(?:[.;,] +(?:and )?| and )(?=(?:sell|exit) )/);
  const output = [];
  if (/^(?:buy|enter) /.test(clauses[0])) {
    let condition = clauses.shift().replace(/^(?:buy|enter) (?:when|if) /, '');
    const dip = condition.match(/^(?:the )?(?:close|price|closing price) (?:is down|has fallen|has dropped) (?:by )?at least (\d+(?:\.\d+)?)% from (?:the )?highest (?:close|closing price) (?:in|over) (?:the )?(?:(?:last|past) )?(\d+) (?:trading )?days,? and /);
    if (dip) {
      output.push('近' + dip[2] + '个交易日最高收盘价回落至少' + dip[1] + '%且');
      condition = condition.slice(dip[0].length);
    }
    const cross = condition.match(/^(?:(?:the )?(?:close|price|closing price|it) )?cross(?:es)? (?:back )?above (?:the )?(?:(\d+)[ -]day )?(?:simple )?(?:moving average|sma|ma)$/);
    if (!cross) return null;
    output.push('收盘价上穿' + (cross[1] ? cross[1] + '日' : '') + '均线时买入');
  }
  if (clauses.length === 1) {
    const exit = clauses.shift().match(/^(?:sell|exit) (?:when|if) (?:the )?(?:close|price|closing price|it) (?:cross(?:es)?|falls|drops) below(?: (?:it|(?:the )?(?:same )?(?:(\d+)[ -]day )?(?:simple )?(?:moving average|average|sma|ma)))?$/);
    if (!exit) return null;
    output.push('下穿' + (exit[1] ? exit[1] + '日均线' : '') + '时卖出');
  }
  if (!output.length || clauses.length) return null;
  return (symbol ? symbol[1] + ',' : '') + output.join('，');
}
