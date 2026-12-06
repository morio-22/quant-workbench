const DAY = 86_400_000;
const first = '2018-01-01', last = '2026-12-31';
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const validDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s)
  && Number.isFinite(Date.parse(s)) && iso(Date.parse(s)) === s;
const money = x => Math.round(100 * x) / 100;

// 以同一时点初始化每只标的，逐日向前演化。切换回测起止日不会重采样。
function synthetic({ symbol, start, end }) {
  if (start < first || end > last) throw new Error('示例行情仅支持 2018-01-01 至 2026-12-31。');
  let seed = (Number(symbol) + 1) ^ 0x9e3779b9;
  function uniform() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  const shock = () => (uniform() + uniform() + uniform() + uniform() - 2) * Math.sqrt(3);
  let anchor = 24 + 120 * uniform(), close = money(anchor);
  let trend = 0, days = 0, volatility = 0;
  const bars = [];
  for (let ms = Date.parse(first), stop = Date.parse(end); ms <= stop; ms += DAY) {
    if ([0, 6].includes(new Date(ms).getUTCDay())) continue;
    // 每个模拟市场阶段有自己的漂移与波动率。合成行情不读取策略或其表现。
    if (days-- <= 0) {
      days = 12 + Math.floor(uniform() * 40);
      trend = (uniform() - 0.5) * 0.013;
      volatility = 0.010 + uniform() * 0.016;
    }
    anchor *= 1.00012;
    const limitUp = money(close * 1.1), limitDown = money(close * 0.9);
    const bounded = v => Math.max(limitDown, Math.min(limitUp, money(v)));
    const open = bounded(close * (1 + shock() * 0.006));
    const change = trend + 0.009 * Math.log(anchor / close) + shock() * volatility;
    close = bounded(open * Math.exp(change));
    const high = bounded(Math.max(open, close) * (1 + uniform() * volatility));
    const low = bounded(Math.min(open, close) * (1 - uniform() * volatility));
    const volume = Math.round(55000 * (0.3 + uniform() + Math.abs(change) * 30)) * 100;
    const date = iso(ms);
    if (date >= start) bars.push({ date, open, high, low, close, volume, limitUp, limitDown });
  }
  if (!bars.length) throw new Error('所选区间没有示例交易日，请调整日期。');
  return {
    bars, source: '本地模拟日线 · 示例 v1', adjustment: '模拟原价（不复权）',
    notes: [
      '价格与成交量按代码和日期确定性生成，仅供演示，和同名证券的真实行情无关。',
      '周一至周五均视为交易日，不扣除法定节假日。统一模拟 ±10% 涨跌停，成交量单位为股。'
    ]
  };
}

// Tushare 返回列名和二维行数组。按名称读取，避免供应商调换列序导致错价。
async function tushare(api, fields, params, token) {
  let response;
  try {
    response = await fetch('https://api.tushare.pro', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_name: api, token, params, fields })
    });
  } catch {
    throw new Error('Tushare ' + api + ' 连接失败或超时，请检查网络。');
  }
  if (!response.ok) throw new Error('Tushare ' + api + ' 请求失败，HTTP ' + response.status);
  const result = await response.json().catch(() => null);
  if (result?.code !== 0) {
    const code = Number.isInteger(result?.code) ? result.code : '响应无效';
    throw new Error('Tushare ' + api + ' 调用失败（' + code + '），请检查密钥、接口积分权限和频率限制。');
  }
  const { fields: columns, items } = result.data ?? {};
  if (!Array.isArray(columns) || !Array.isArray(items) || !fields.split(',').every(f => columns.includes(f))) {
    throw new Error('Tushare ' + api + ' 返回字段不完整。');
  }
  const dates = new Map();
  for (const row of items) {
    if (!Array.isArray(row) || row.length !== columns.length) throw new Error('Tushare 行格式错误。');
    const data = Object.fromEntries(columns.map((column, i) => [column, row[i]]));
    const date = String(data.trade_date).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    if (!validDate(date) || dates.has(date) || data.ts_code !== params.ts_code
        || data.trade_date < params.start_date || data.trade_date > params.end_date) {
      throw new Error('Tushare 返回重复日期、错误标的或区间外数据。');
    }
    dates.set(date, data);
  }
  return dates;
}

async function market({ symbol, start, end }, env) {
  const token = env.TUSHARE_TOKEN?.trim();
  if (!token) throw new Error('请在「接口设置」填写 Tushare Token（TUSHARE_TOKEN）后使用在线行情。');
  if (Date.parse(end) - Date.parse(start) > 20 * 366 * DAY) throw new Error('真实行情单次最多查询 20 年。');
  const exchange = /^6/.test(symbol) ? 'SH' : /^[03]/.test(symbol) ? 'SZ' : 'BJ';
  const params = {
    ts_code: symbol + '.' + exchange,
    start_date: start.replaceAll('-', ''), end_date: end.replaceAll('-', '')
  };
  const daily = await tushare('daily', 'ts_code,trade_date,open,high,low,close,vol', params, token);
  if (!daily.size) throw new Error('Tushare 没有返回日线，请核对股票代码、上市时间和日期区间。');
  const limits = await tushare('stk_limit', 'ts_code,trade_date,up_limit,down_limit', params, token);
  const bars = [...daily.keys()].sort().map(date => {
    const { open, high, low, close, vol } = daily.get(date);
    if (![open, high, low, close].every(n => Number.isFinite(n) && n > 0) ||
        !Number.isFinite(vol) || vol < 0 || high < Math.max(open, close) || low > Math.min(open, close)) {
      throw new Error(date + ' 日线价格或成交量异常，已停止回测。');
    }
    const { up_limit: limitUp, down_limit: limitDown } = limits.get(date) ?? {};
    if (!Number.isFinite(limitUp) || !Number.isFinite(limitDown) || limitDown < 0 || limitUp <= limitDown) {
      throw new Error(date + ' 缺少有效涨跌停价格，请检查 stk_limit 访问权限或调整区间。');
    }
    return { date, open, high, low, close, volume: Math.round(vol * 100), limitUp, limitDown, suspended: vol === 0 };
  });
  return {
    bars, source: 'Tushare Pro · daily + stk_limit', adjustment: '不复权',
    notes: [
      '按原始价计算，未模拟分红、送转或配股，除权除息可能导致净值跳变。成交量由手转为股。',
      '未返回的交易日不补价，不区分停牌、节假日和供应商缺行。涨跌停价格按日匹配，缺失即停止。'
    ]
  };
}

export async function getBars({ mode, symbol, start, end }, env = process.env) {
  if (!validDate(start) || !validDate(end) || start > end) throw new Error('请输入有效的起止日期，开始日不能晚于结束日。');
  if (typeof symbol !== 'string' || !/^(?:[03468]\d{5}|92\d{4})$/.test(symbol)) throw new Error('请输入有效的六位沪深北 A 股代码。');
  if (mode === 'demo') return synthetic({ symbol, start, end });
  if (mode === 'real') return market({ symbol, start, end }, env);
  throw new Error('请明确选择示例行情或真实行情。');
}
