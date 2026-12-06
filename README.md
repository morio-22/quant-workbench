# QuantLab

QuantLab is an open-source workbench for learning how an AI agent can investigate historical prices and test a trading hypothesis. It uses daily bars for mainland Chinese A-shares and supports English and Simplified Chinese.

Start with synthetic data and local analysis. No account, API key or paid service is required for the demo. The workbench runs on one machine and has no brokerage connection or live order routing.

![Research overview with a synthetic price series and the research prompt panel](docs/images/overview.png)

*All screenshots use synthetic daily bars. The ticker identifies a demo series. The prices and returns do not describe the actual stock.*

## Run locally

Use Node.js 22.13 or newer. The application has no third-party runtime dependencies.

```sh
git clone https://github.com/morio-22/quant-workbench.git
cd quant-workbench
npm start
```

On Windows, you can also run `npm.cmd start` or double-click `start.cmd`. Open the [English workspace](http://127.0.0.1:4317/?lang=en#home). The [default URL](http://127.0.0.1:4317/) starts in Chinese on first use. The language button in the top bar saves your preference in this browser.

On a fresh checkout, select **Use demo data** on the overview. The optional historical archive is deliberately excluded from Git. Demo data and local analysis work offline without credentials. A missing archive or provider error never triggers a silent switch to simulated prices.

## Try a research question

1. Select a ticker and ask *Analyze the price trend, volatility and maximum drawdown. Can I afford one lot?*
2. Open **Research report** to inspect the measurements, assumptions, tool calls and data digest. An analysis by itself creates no trades.
3. In **Research Lab**, describe a hypothesis with an explicit entry and exit. For a reproducible demo, try *Buy when the close crosses above the 20-day moving average and sell when it crosses below.*
4. Inspect the generated expressions and costs. In **Backtest Details**, select a fill in **Trades** to find it on the candle chart. Open **NAV & drawdown** to see the strategy alongside buy and hold.
5. Change the moving average window and run the study again. **Strategy Comparison** keeps both versions and flags different date ranges. Results from tuning on the same period are in-sample.

![Backtest showing the benchmark, performance metrics and the exact rules used](docs/images/backtest.png)

## Learn by tracing a run

How can you tell whether a backtest used information from the future? Open a trade and compare its signal date with its fill date. Then follow the same run through the code.

1. [Request handling](server/app.mjs) routes the question to [research tools](server/research.mjs) or the [strategy planner](server/agent.mjs). Trace a question about drawdown, then repeat with an explicit entry and exit. Only the second request needs a trading rule.
2. [Market data](server/market.mjs) supplies the bars for the selected source. Look at the dates and prices available to the engine on each step.
3. In [the backtest engine](server/engine.mjs), find `runBacktest`. A pending order can fill at the open before the engine evaluates a new closing signal. Follow the cash, share count and fees for the first fill.
4. Run `node --test test/engine.test.mjs`. The [engine tests](test/engine.test.mjs) include a check that changes future bars and verifies earlier indicators, trades and portfolio values stay the same.

For an experiment, change just the commission in the editor and rerun the same dates. Compare the fill quantities as well as the net returns. With a fixed budget, higher costs can change how many whole lots the account can afford.

## Choose the data and the agent separately

| Data source | What it supplies | Limitations |
| --- | --- | --- |
| Demo | Deterministic synthetic bars by ticker and date, covering 2018–2026 | Every weekday is a simulated session, including exchange holidays. |
| Archive | An optional local SQLite database opened read-only | The original vendor and adjustment basis are unverified. Daily price limits and suspension flags are unavailable. |
| Online | Tushare Pro `daily` and `stk_limit`, requested by the backend | Both permissions are required. The bars are unadjusted. Corporate actions are not modeled. |

**Local analysis** recognizes a limited set of English and Chinese requests. It can check data quality, trend, volatility, drawdown and recovery, calendar-year performance, and the cost of a trading lot. It also recognizes a small set of explicit rule descriptions. Ambiguous requests can require clarification.

**Model mode** uses a Chat Completions endpoint with JSON object support. The model can select research tools and propose rules. The backend validates a restricted expression language and computes indicators, fills and metrics. There is no execution path for model-generated Python. User prompts, selected statistics, and relevant strategy or conversation context may be sent to the chosen provider.

### Optional API setup

Open [API settings](http://127.0.0.1:4317/?lang=en#settings) and enter the model base URL, model ID and key, or a Tushare token. Either integration works independently. **Test connection** sends a probe and may consume provider quota. Saving applies the configuration immediately. A data source change clears the current draft.

The local server stores credentials in plaintext in `.local/connections.env` by default. Use this application in a trusted single-user environment. Keep that file, the study directory and any exported snapshots private. Saved keys are never returned to the form. To configure startup values instead, copy [.env.example](.env.example) to `.env` and restart. Settings saved in the interface take precedence over startup values.

The optional `ARCHIVE_DB` setting points to a compatible SQLite archive. The importer in `scripts/import_archive.py` expects a specific historical file layout and calendar. It does not download prices. See `test/archive.test.mjs` for the schema used in test fixtures.

## How to read a backtest

- Signals use data through the close. The earliest fill is at the next eligible open. A pending order is deferred if the relevant opening price limit blocks it and limit data is available.
- Suspensions, invalid bars and zero volume skip fills and signals. Positions retain their previous valuation. Missing dates are not filled with invented bars.
- Default assumptions are CNY 100,000 starting capital, 100% target exposure, 100-share lots, 0.03% commission per side with a CNY 5 minimum, 0.05% stamp duty on sales and 0.05% slippage per side.
- Buy and hold uses the same bars, capital and cost assumptions. Open positions are marked to the last valid close. Each filled buy or sell counts as one trade. Turnover is total traded value divided by average daily portfolio equity.
- **Price drawdown** measures the stock's decline from a previous high. A rule can use a rolling high over a specified window. **Strategy maximum drawdown** measures the worst decline from a running peak in portfolio NAV after costs, including cash.
- The comparison view aligns dates and leaves missing observations blank. Each run's headline metrics cover its own interval.

## Replay and test

Export a JSON snapshot from a report or **Data & logs**, then use the same software version to recompute it offline.

```sh
node scripts/replay.mjs path/to/snapshot.json
```

Replay checks the stored bars and calculations. A matching digest cannot establish the vendor's data quality or validate an investment hypothesis.

```sh
npm test
python -B -m unittest discover -s test_archive -v
```

Python 3.10 or newer is only needed for the optional archive importer and its tests. Two integration tests skip when the private archive is absent. The remaining tests include next-session execution, look-ahead prevention, drawdown, costs, provider error handling and snapshot verification.

Browser checks use Chrome and Playwright with temporary study directories.

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npm run test:browser
npm run test:settings
npm run test:language
```

The browser checks exercise the research flow, API settings, language switching and version comparison. Provider tests use local fixtures and simulated responses. Live model and Tushare credentials have not been verified.

## Contributing

Questions, reproducible bug reports and small pull requests are welcome. For issues involving a calculation, include a minimal synthetic example, the expected result and the actual result. Run the relevant tests before submitting a change.

Keep credentials, personal research, private market data and exported snapshots out of issues and pull requests. Use the demo source when sharing screenshots. This is a single-user application. Keep the server on the loopback interface and do not expose it to the public internet.

## License

QuantLab is released under the [MIT License](LICENSE). The bundled icons retain their [Lucide and Feather licenses](LICENSE-lucide.txt). The repository does not grant rights to third-party market data or access to any model provider.
