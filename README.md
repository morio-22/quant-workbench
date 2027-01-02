# QuantLab

QuantLab is an open-source workbench for learning how an AI agent can investigate historical prices and test a trading hypothesis. It uses daily bars for mainland Chinese A-shares and supports English and Simplified Chinese.

Start with synthetic data and local analysis. Create an offline local account to get started. The demo needs no API key or paid service. The workbench runs on one machine and has no brokerage connection or live order routing.

![Research overview with a synthetic price series and the research prompt panel](docs/images/overview.png)

*All screenshots use synthetic daily bars. The ticker identifies a demo series. The prices and returns do not describe the actual stock.*

## Windows desktop

The Windows x64 installer includes its own runtime. Open QuantLab from the Start menu, choose **English** if needed and select **Create a local account**. After signing in, select **Not now**, then **Use demo data** for an offline demo. No background web server or separate Node.js installation is needed.

This is an unsigned community build. Windows may display an unknown-publisher warning. Verify the SHA-256 digest against the copy supplied with the installer before deciding whether to run it.

The desktop app keeps its own profile, separate from the browser edition.

| Item | Location and behavior |
| --- | --- |
| Studies and versions | Local JSON files under `%APPDATA%\QuantLab\workspace\profiles\<id>`. They may contain prompts and daily bars. |
| API credentials | Windows encrypts `connections.enc` for the current user through Electron safeStorage. Other programs running as the same user can still pose a risk. |
| Optional price archive | Add a compatible SQLite file after signing in. The installer contains no price archive. |

Use **API settings** inside the app to configure a provider. Desktop mode ignores web credentials and keeps the renderer separate from Node.js. The interface communicates with the research engine through an internal protocol without a listening TCP port. Research records and exports are not encrypted by the app. Uninstalling preserves your profile.

### Local sign-in and optional data

Both editions require an email address and a password of 8–128 characters. The email is a local identifier. No email is sent and there is no cloud sync, verification or password reset. Use a unique password and store it safely. Each edition keeps its own `accounts.sqlite` with random salts and scrypt password hashes. A session expires after 12 hours or when the backend stops. Open the account menu by selecting your avatar at the bottom of the sidebar. Choose **Sign out** to revoke the session. Press Escape or click outside to close the menu and stay signed in.

Each local account has a separate directory for studies, credentials and prices. This protects access through the application. Anyone with sufficient filesystem access can still read or change local files. For shared computers, use separate operating system accounts. Keep the web server on loopback.

After sign-in, an account without an archive sees **Download historical data?**. No link is contacted until you choose a source, check the consent box and submit. **Not now** takes you to the workspace. Use **Add archive** in the sidebar at any time while the archive is missing.

- **Import a file** copies a compatible `market.sqlite` to this profile. The original stays in place. The file stays on this computer.
- **Download from URL** requires an authorized direct HTTPS link and a trusted SHA-256 checksum. Obtain both from your provider. A reference checksum for the earlier 2024–2025 database is prefilled. Replace it for a different file. QuantLab does not persist the URL or bundle a download endpoint. Private network targets and redirects are blocked.
- Both paths limit files to 512 MiB and check SQLite integrity, schema and metadata before installation. A failed check leaves no active archive. An existing file is never overwritten. A successful check does not establish a license or validate market data quality.

**Upgrading from 1.4** leaves existing files in place. New accounts do not inherit earlier research, startup credentials or databases. Re-enter credentials in **API settings**. If you have permission, select your existing `market.sqlite` using **Import a file**. Never share a private database with the source or installer.

### Build from source on Windows

Install Node.js 24 and run these commands in the repository root in PowerShell.

```powershell
npm.cmd ci
npm.cmd run desktop
```

After closing the app, run the desktop checks and build the installer.

```powershell
npm.cmd run test:desktop
npm.cmd run dist:win
```

The installer is written to `dist/`. The build downloads Electron and Windows packaging tools. The desktop smoke test uses a disposable profile and a fake credential. Never package a personal workspace or share a copy of your profile.

## Run in a browser

Use Node.js 22.13 or newer. The application has no third-party runtime dependencies.

```sh
git clone https://github.com/morio-22/quant-workbench.git
cd quant-workbench
npm start
```

On Windows, you can also run `npm.cmd start` or double-click `start.cmd`. Open the [English workspace](http://127.0.0.1:4317/?lang=en#home). The [default URL](http://127.0.0.1:4317/) starts in Chinese on first use. The language button in the top bar saves your preference in this browser.

On a fresh checkout, create a local account, choose **Not now** and select **Use demo data** on the overview. The optional historical archive is deliberately excluded from Git. Demo data and local analysis work offline without provider credentials. A missing archive or provider error never triggers a silent switch to simulated prices.

## Try a research question

1. Select a ticker and ask *Analyze the price trend, volatility and maximum drawdown. Can I afford one lot?*
2. Open **Research report** to inspect the measurements, assumptions, tool calls and data digest. An analysis by itself creates no trades.
3. In **Research Lab**, describe a hypothesis with an explicit entry and exit. For a reproducible demo, try *Buy when the close crosses above the 20-day moving average and sell when it crosses below.*
4. Inspect the generated expressions and costs. In **Backtest Details**, select a fill in **Trades** to find it on the candle chart. Open **NAV & drawdown** to see the strategy alongside buy and hold.
5. Change the moving average window and run the study again. **Strategy Comparison** keeps both versions and flags different date ranges. Results from tuning on the same period are in-sample.

Select **Quick find** in the sidebar or press **Ctrl+K** (**⌘K** on macOS) to search the current account and data source. Combine a symbol with a version, for example `600519 v2`. Use the arrow keys and Enter to open a record or Escape to dismiss the search.

Candles and volume bars use red when the close is above the open, green when it is below, and gray when the two are equal. Positive returns are red and negative returns are green. The red B and blue S markers indicate trade direction independently of price movement. The indigo curve tracks the strategy and the dashed amber curve tracks buy and hold. Purple marks strategy drawdown and magenta marks the price decline from a recent high.

![Backtest showing the benchmark, performance metrics and the exact rules used](docs/images/backtest.png)

## Agent Skills

### Plan research across stocks

Open **Agent Skills → Research planner**, choose a completed backtest and enter *Stress costs at 3×, compare periods with a 60/40 split and test my watchlist.* Preview the steps and reasons, then run the plan. Add up to 30 stocks under **Signal scan**. In the lab after a backtest, use `/agent` with a task, for example `/agent Compare periods and test my watchlist`. Chat can start offline calculations immediately. Online prices require confirmation for the exact list of additional stocks. Plans are single-use and expire after 15 minutes or when the process exits.

Local planning requires no key. An open review considers costs when there are fills and nonzero costs, compares time windows when both can warm up, and tests a watchlist when it contains another ticker. The report explains skipped checks. In model mode, the configured model receives your question and aggregate counts and statistics. It can select only eligible checks. The service rejects unknown fields, missing required checks and duplicate choices before requesting more prices. No model output can replace the original rules, choose new symbols or set returns.

Cost and period experiments apply to the original ticker. Watchlist tests use the unchanged original parameters, capital and costs for each stock, with an independent buy-and-hold benchmark. Matching requires the same price source, adjustment basis and daily dates. A suspended or invalid bar excludes that stock from the comparison. The report separates no-fill results from excluded rows and counts benchmark wins only among stocks with fills. Expand a stock to see its price digest and recent signal matches. Watchlist selection can introduce bias. The results are historical diagnostics, not portfolio performance or out-of-sample validation. Industry and financial statement feeds are unavailable.

### Run a saved review

Use **Agent Skills** to turn repeated backtest reviews into named workflows. The fixed review commands below run locally on one completed backtest. They read the saved daily bars, check their SHA-256 digest, replay the strategy and benchmark, and compare the results with the original snapshot. A mismatch stops the review. No model key, new data download or change to the original strategy is needed.

| Lab command | Checks |
|---|---|
| `/audit` | Verify the snapshot and check that each signal precedes its fill. The initial buy-and-hold entry is scheduled separately. |
| `/cost` | Include the audit and rerun with twice the commission rate, minimum fee and slippage. Stamp duty stays fixed. |
| `/periods` | Include the audit and run the first and second halves separately. Each window starts with the original cash, no holdings and fresh indicators. |
| `/check` | Run all of the above against the same snapshot. |

After a successful backtest, ask *Is this strategy robust?* in the Research Lab or enter `/check`. Commands and supported review phrases are routed locally before any model call. If the run is unclear, select a completed backtest in the skill library. You can also start there or select **Run checks** from a backtest.

Choose **New skill** to combine the audit with optional cost and period checks. Set a cost multiplier (1.5×, 2×, 3× or 4×), a chronological split (50/50, 60/40 or 70/30 by bar count) and a name. For example, call a skill named *Weekly review* with `/Weekly review`. The workflow uses a fixed set of tools. It cannot run user code or submit orders.

**Run after each backtest** is off by default. Select one skill to run automatically after future successful backtests for this profile and price source. Editing that skill updates future checks. Existing reports keep their original skill version and parameters. Open a report to compare results, return to the original backtest or export the evidence as JSON. The report omits raw bars. For a separate offline replay, keep the original backtest snapshot as well.

Period comparisons are in-sample diagnostics. The windows can differ in length and lose trading days to indicator warm-up. A successful replay only establishes consistency with the saved calculation. It does not validate the data provider, prove the absence of look-ahead bias or establish future performance.

## Scan a watchlist

1. Save or backtest a strategy in the Research Lab. Select **Scan watchlist** on a completed backtest, open **Signal scan** in the sidebar, or type *Scan my watchlist*. The text command opens the setup page without fetching prices.
2. Check the saved version, expressions, parameters and date range. Paste up to 30 six-digit stock codes separated by commas or spaces. Select **Add**. Each local account keeps a separate list per data source. A stock can also be added from the archive browser.
3. Select **Run scan**. Online mode requires confirmation for each scan. It uses Tushare daily and price-limit requests for up to two stocks concurrently. No model key is needed for this calculation.
4. Select a stock to inspect the previous and latest valid closes, moving averages, recent rule matches and the price-data digest. **Export JSON** saves the scan results and rules, excluding the raw daily bars. **Review** opens an unsaved copy for one stock and leaves the original study unchanged.

The scan uses the latest returned bar date in the requested interval. If that date precedes the requested end date, a warning shows both dates. Stale, suspended, invalid or missing bars are marked separately. A rule that has enough history may match even while another rule is warming up. The scanner checks both expressions without holdings or pending orders. A match is a historical observation, not a fill or a live alert. The list is saved locally, while the latest scan is kept in memory until the inputs change or the app reloads.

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

In the browser edition, the local server stores credentials in plaintext in `.local/profiles/<id>/connections.env` by default. Use this application in a trusted single-user environment. Keep that file, the study directory and any exported snapshots private. Saved keys are never returned to the form. To select a web data directory or port, copy [.env.example](.env.example) to `.env` and restart. Signed-in profiles do not inherit provider keys from the server environment.

The importer in `scripts/import_archive.py` expects a specific historical file layout and calendar. It does not download prices. See `test/archive.test.mjs` for the schema used in test fixtures.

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
npm ci
npm run test:access
npm run test:browser
npm run test:settings
npm run test:language
npm run test:scan
npm run test:skills
```

The browser checks exercise registration, sign-in, consent, isolation, failed checksums, local import, the research flow, API settings, language switching and version comparison. The download test uses a synthetic SQLite stream. No live private archive URL was tested. Provider tests use local fixtures and simulated responses. Live model and Tushare credentials have not been verified.

## Contributing

Questions, reproducible bug reports and small pull requests are welcome. For issues involving a calculation, include a minimal synthetic example, the expected result and the actual result. Run the relevant tests before submitting a change.

Keep credentials, personal research, private market data and exported snapshots out of issues and pull requests. Use the demo source when sharing screenshots. This application is designed for trusted local use. Keep the server on the loopback interface and do not expose it to the public internet.

## License

QuantLab is released under the [MIT License](LICENSE). The bundled icons retain their [Lucide and Feather licenses](LICENSE-lucide.txt). The repository does not grant rights to third-party market data or access to any model provider.
