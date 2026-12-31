// 仅解释允许的数值与布尔表达式。表达式没有属性访问、索引、代码调用或赋值语义。
const WINDOWS = ['lookback', 'ma', 'fast', 'slow'];
const FIELDS = ['open', 'high', 'low', 'close', 'volume'];
const PRIORITY = new Map([
  ['or', 1], ['and', 2], ['==', 3], ['!=', 3], ['<', 3], ['<=', 3], ['>', 3], ['>=', 3],
  ['+', 4], ['-', 4], ['*', 5], ['/', 5],
]);
const EPS = 1e-10;
const fail = message => { throw new Error(message); };

function parse(text, params, label, maPeriods) {
  const invalid = reason => fail(label + '条件：' + reason);
  if (typeof text !== 'string' || !text.trim() || text.length > 512)
    invalid('须为 1–512 个字符');
  const tokens = text.toLowerCase().match(/[a-z_][a-z_0-9]*|\d+(?:\.\d+)?|\.\d+|>=|<=|==|!=|\S/g);
  if (tokens.length > 160) invalid('表达式过于复杂');
  let index = 0;
  const peek = () => tokens[index];
  const next = () => tokens[index++];
  function expect(token) {
    if (next() !== token) invalid('需要 ' + token);
  }
  function requireType(node, type) {
    if (node.type !== type) invalid(type === 'number' ? '此处需要数值' : '此处需要比较或交叉条件');
    return node;
  }
  const numeric = (read, bars = 1) => ({ type: 'number', read, bars });
  const bool = (read, bars) => ({ type: 'boolean', read, bars });
  const isNumber = token => /^\d+(?:\.\d+)?$|^\.\d+$/.test(token);
  function primary(depth) {
    const t = next();
    if (!t) invalid('表达式不完整');
    if (t === '(') {
      const node = expression(1, depth + 1);
      expect(')');
      return node;
    }
    if (t === '-' || t === '+') {
      const arg = requireType(expression(6, depth + 1), 'number');
      return numeric((c, i) => (t === '-' ? -1 : 1) * arg.read(c, i), arg.bars);
    }
    if (isNumber(t)) {
      const value = Number(t);
      if (!Number.isFinite(value)) invalid('数字超出范围');
      return numeric(() => value);
    }
    if (peek() === '(') {
      next();
      if (['ma', 'high', 'drawdown'].includes(t)) {
        const token = next();
        const n = WINDOWS.includes(token) ? params[token] : isNumber(token) ? Number(token) : NaN;
        if (!Number.isInteger(n) || n < 1 || n > 500) invalid('窗口须为 1–500 的整数或周期参数');
        expect(')');
        if (t === 'ma') maPeriods.add(n);
        return numeric((c, i) => c.indicator(t, n, i), n);
      }
      if (t === 'crossup' || t === 'crossdown') {
        const a = requireType(expression(1, depth + 1), 'number');
        expect(',');
        const b = requireType(expression(1, depth + 1), 'number');
        expect(')');
        return bool((c, i) => {
          if (i < 1) return false;
          const before = a.read(c, i - 1) - b.read(c, i - 1);
          const now = a.read(c, i) - b.read(c, i);
          return t === 'crossup' ? before <= EPS && now > EPS : before >= -EPS && now < -EPS;
        }, Math.max(a.bars, b.bars) + 1);
      }
      invalid('未知函数 ' + t);
    }
    if (FIELDS.includes(t)) return numeric((c, i) => c.bars[i][t]);
    if (WINDOWS.includes(t) || t === 'threshold') return numeric(() => params[t]);
    invalid('不支持的符号 ' + t);
  }

  function combine(op, left, right) {
    const bars = Math.max(left.bars, right.bars);
    if (op === 'or' || op === 'and') {
      requireType(left, 'boolean');
      requireType(right, 'boolean');
      return bool((c, i) => op === 'and'
        ? left.read(c, i) && right.read(c, i)
        : left.read(c, i) || right.read(c, i), bars);
    }
    requireType(left, 'number');
    requireType(right, 'number');
    if (PRIORITY.get(op) === 3) {
      return bool((c, i) => {
        const d = left.read(c, i) - right.read(c, i);
        if (!Number.isFinite(d)) return false; // 预热中或除以零，包括 != 在内均不触发。
        switch (op) {
          case '>':  return d > EPS;
          case '<':  return d < -EPS;
          case '>=': return d >= -EPS;
          case '<=': return d <= EPS;
          case '==': return Math.abs(d) <= EPS;
          case '!=': return Math.abs(d) > EPS;
        }
      }, bars);
    }
    return numeric((c, i) => {
      const a = left.read(c, i), b = right.read(c, i);
      const value = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b;
      return Number.isFinite(value) ? value : NaN;
    }, bars);
  }

  function expression(minPriority, depth) {
    if (depth > 24) invalid('嵌套过深');
    let left = primary(depth);
    while (PRIORITY.get(peek()) >= minPriority) {
      const op = next();
      left = combine(op, left, expression(PRIORITY.get(op) + 1, depth + 1));
    }
    return left;
  }
  const result = requireType(expression(1, 0), 'boolean');
  if (peek() !== undefined) invalid('多余的符号 ' + peek());
  return result;
}

export function validateAssumptions(s) {
  for (const param of WINDOWS) {
    const value = s.params?.[param];
    if (!Number.isInteger(value) || value < 1 || value > 500)
      fail(param + ' 周期必须是 1–500 的整数');
  }
  for (const [label, value, min, max] of [
    ['回落阈值', s.params.threshold, 0, 100], ['仓位', s.position, 0, 100],
    ['本金', s.capital, 0.01, 1e12], ['佣金', s.commission, 0, 10],
    ['最低佣金', s.minFee, 0, 1e6], ['印花税', s.stamp, 0, 10], ['滑点', s.slip, 0, 10],
  ]) {
    if (!Number.isFinite(value) || value < min || value > max)
      fail(`${label}须在 ${min} 到 ${max} 之间`);
  }
  if (s.position === 0) fail('仓位须大于 0');
}

function compile(s) {
  if (!s || typeof s.name !== 'string' || !s.name.trim() || s.name.length > 60)
    fail('请填写策略名称（最多 60 字）');
  validateAssumptions(s);
  const periods = new Set();
  const buy = parse(s.buy, s.params, '买入', periods);
  const sell = parse(s.sell, s.params, '卖出', periods);
  return { buy: buy.read, sell: sell.read, requiredBars: Math.max(buy.bars, sell.bars),
    maPeriods: [...periods].sort((a, b) => a - b) };
}

export function validateStrategy(strategy) {
  compile(strategy);
  return strategy;
}

// 只将已经收盘的有效日线加入历史。当前日没有入列之前，撮合器看不到其收盘价。
function history() {
  const bars = [], sums = [0], peaks = new Map();
  return {
    bars,
    append(bar) {
      bars.push(bar);
      sums.push(sums.at(-1) + bar.close);
    },
    indicator(type, n, i) {
      if (i + 1 < n) return NaN;
      if (type === 'ma') return (sums[i + 1] - sums[i + 1 - n]) / n;
      if (!peaks.has(n)) peaks.set(n, []);
      const cached = peaks.get(n);
      if (cached[i] == null) {
        let peak = bars[i].close;
        for (let j = i - n + 1; j < i; j++) peak = Math.max(peak, bars[j].close);
        cached[i] = peak;
      }
      const peak = cached[i];
      return type === 'high' ? peak : (peak - bars[i].close) / peak * 100;
    },
  };
}

// 收费各项分别按分四舍五入。补偿随金额缩放的二进制表示误差，例如 10.075 × 100。
function money(n) {
  const cents = n * 100;
  return Math.round(cents + 2 * Number.EPSILON * Math.abs(cents)) / 100;
}
const finiteOrNull = n => Number.isFinite(n) ? n : null;

// 比较基准和策略复用同一个只做多、全仓卖出的撮合与估值实现。
function account(s, isBenchmark, events) {
  const trades = [];
  let cash = s.capital, shares = 0, peak = 1, nav = 1, drawdown = 0, maxDrawdown = 0;
  let gross = 0, equitySum = 0, days = 0;
  let pending = isBenchmark ? { side: 'buy', reason: '区间开始买入持有', signalDate: null } : null;

  function quote(quantity, price, buy) {
    const amount = money(quantity * price);
    const commission = money(Math.max(s.minFee, amount * s.commission / 100));
    const stamp = buy ? 0 : money(amount * s.stamp / 100);
    return { amount, commission, stamp, fee: money(commission + stamp) };
  }
  return {
    trades,
    execute(bar) {
      if (!pending) return;
      const { date, open, limitUp, limitDown } = bar;
      const buy = pending.side === 'buy';
      const log = message => events.push({ date, message: (isBenchmark ? '基准' : '策略') + message });
      if (buy ? limitUp > 0 && open >= limitUp : limitDown > 0 && open <= limitDown) {
        log(buy ? '开盘涨停，买入顺延' : '开盘跌停，卖出顺延');
        return;
      }
      // 开盘时只知道当日价格限制，不能用事后才形成的最高价或最低价修正滑点。
      const slipped = Number((open * (1 + (buy ? 1 : -1) * s.slip / 100)).toFixed(8));
      const limit = buy ? limitUp : limitDown;
      const price = limit > 0 ? (buy ? Math.min(slipped, limit) : Math.max(slipped, limit)) : slipped;
      let quantity = shares;
      if (buy) {
        const target = cash * (isBenchmark ? 1 : s.position / 100);
        // 按成交金额限制仓位，另留足双边佣金中的买方费用。避免大额账户逐手试减。
        const budget = Math.min(target, cash - s.minFee, cash / (1 + s.commission / 100));
        quantity = Math.max(0, Math.floor((budget + EPS) / (100 * price)) * 100);
        if (quantity) {
          const q = quote(quantity, price, true);
          if (money(q.amount + q.fee) > cash) quantity -= 100;
        }
      }
      if (quantity === 0) {
        log('资金或目标仓位不足一手，取消本次买入');
        pending = null;
        return;
      }
      if (price !== slipped) {
        log(`${buy ? '买入' : '卖出'}滑点后价格 ${slipped} 元超限，按${buy ? '涨' : '跌'}停价 ${price} 元成交`);
      }
      const cost = quote(quantity, price, buy);
      cash = money(cash + (buy ? -cost.amount : cost.amount) - cost.fee);
      shares = buy ? quantity : 0;
      gross += cost.amount;
      trades.push({
        ...pending, date, price, quantity, ...cost,
        slippage: money(Math.abs(open - price) * quantity),
      });
      pending = null;
    },
    mark(close) {
      const equity = cash + shares * close;
      equitySum += equity;
      days++;
      nav = equity / s.capital;
      peak = Math.max(peak, nav);
      drawdown = (nav / peak - 1) * 100;
      maxDrawdown = Math.min(maxDrawdown, drawdown);
      return { nav, drawdown, shares, cash };
    },
    signal(date, rule, context) {
      if (pending) return;
      const side = shares ? 'sell' : 'buy';
      if (rule[side](context, context.bars.length - 1)) {
        pending = { signalDate: date, side, reason: s[side] };
      }
    },
    metrics() {
      return { returnPct: (nav - 1) * 100, maxDrawdown, tradeCount: trades.length,
        turnover: equitySum > 0 ? gross / (equitySum / days) * 100 : 0 };
    },
  };
}

function checkDate(date, previous) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)
    fail('行情日期不合法');
  if (date <= previous) fail('行情必须按日期升序且不能重复');
}

const invalidBar = bar => FIELDS.some(k => !Number.isFinite(bar[k]) || bar[k] <= 0);

// Reuse exactly the same rule interpreter and valid-session sequence as the
// backtest. A scan deliberately has no portfolio or pending-order state.
export function signalEvaluator(strategy) {
  const rule = compile(strategy);
  return bars => {
    const context = history(), valid = context.bars;
    let previous = '';
    let latestValid = false;
    for (const bar of bars) {
      checkDate(bar?.date, previous);
      previous = bar.date;
      latestValid = !bar.suspended && !invalidBar(bar);
      if (latestValid) context.append(bar);
    }
    const result = { validCount: valid.length, requiredBars: rule.requiredBars,
      previous: null, spark: valid.slice(-24).map(b => b.close), recent: [], averages: {},
      close: null, changePct: null, priceDrawdown: null, buy: false, sell: false };
    if (!latestValid) return { ...result, status: 'unavailable', reason: '基准日停牌、无成交量或行情无效' };
    const last = valid.length - 1;
    for (let i = Math.max(0, last - 4); i <= last; i++) {
      const buy = rule.buy(context, i), sell = rule.sell(context, i);
      if (buy || sell) result.recent.push({ date: valid[i].date, buy, sell });
      if (i === last) Object.assign(result, { buy, sell });
    }
    result.close = valid[last].close;
    const averagesAt = i => Object.fromEntries(rule.maPeriods.map(n => [n, finiteOrNull(context.indicator('ma', n, i))]));
    result.averages = averagesAt(last);
    if (last > 0) {
      const { date, close } = valid[last - 1];
      result.previous = { date, close, averages: averagesAt(last - 1) };
      result.changePct = (result.close / close - 1) * 100;
    }
    result.priceDrawdown = finiteOrNull(context.indicator('drawdown', strategy.params.lookback, last));
    // An independent rule or an OR branch can be true before all windows mature.
    if (!result.buy && !result.sell && valid.length < rule.requiredBars)
      return { ...result, status: 'warmup', reason: '有效日线不足，指标仍在预热' };
    return { ...result, status: 'ok', reason: '' };
  };
}

export function runBacktest(bars, strategy) {
  const rule = compile(strategy);
  if (!Array.isArray(bars) || !bars.length) fail('区间内没有行情数据');
  const events = [], series = [], context = history();
  const strategyBook = account(strategy, false, events);
  const baseline = account(strategy, true, events);
  let previous = '', lastClose = 0;
  for (const bar of bars) {
    checkDate(bar?.date, previous);
    previous = bar.date;
    const missing = invalidBar(bar);
    const unavailable = bar.suspended || missing;
    let ma = null, priceDrawdown = null;
    if (unavailable) {
      const reason = bar.status === 'invalid' ? '存档价格无效' : bar.status === 'no_volume' ? '存档无成交量，原因不明' : bar.suspended ? '停牌' : bar.volume === 0 ? '无成交量' : '行情缺失或无效';
      events.push({ date: bar.date, message: reason + '，不撮合、不计算信号，沿用上次估值' });
    } else {
      strategyBook.execute(bar);
      baseline.execute(bar);
      context.append(bar);
      lastClose = bar.close;
      const i = context.bars.length - 1;
      ma = finiteOrNull(context.indicator('ma', strategy.params.ma, i));
      priceDrawdown = finiteOrNull(context.indicator('drawdown', strategy.params.lookback, i));
      strategyBook.signal(bar.date, rule, context);
    }
    // 直接复用规则解释器的历史窗口，图表不另行推断均线周期或补算停牌日。
    const averages = {};
    for (const n of rule.maPeriods) {
      averages[n] = unavailable ? null : finiteOrNull(context.indicator('ma', n, context.bars.length - 1));
    }
    const benchmark = baseline.mark(lastClose);
    series.push({
      ...bar, ma, averages, priceDrawdown, ...strategyBook.mark(lastClose),
      benchmark: benchmark.nav, benchmarkDrawdown: benchmark.drawdown,
    });
  }
  if (!context.bars.length) fail('区间内没有可交易的有效日线');
  return {
    series, maPeriods: rule.maPeriods, trades: strategyBook.trades, metrics: strategyBook.metrics(),
    benchmarkMetrics: baseline.metrics(), benchmarkTrades: baseline.trades, events,
  };
}
