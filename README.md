# Orbit Trade — Third-Party Deriv Trading Terminal

A zero-build, static web terminal for **Deriv Synthetic Indices** powered by the Deriv WebSocket API (`api.derivws.com` Options API v1 & `ws.derivws.com` Legacy WS v3).

---

## Features

* **Live Market Stream & Digit Analytics:** 60-tick live SVG price chart, recent-digit tape, 0–9 last-digit frequency bars, Even/Odd parity meter, and live streak counter.
* **1-Click Trade Ticket:** Trade **Even/Odd**, **Match/Differ**, **Over/Under**, and **Rise/Fall** with live payout & net-return previews.
* **Multi-Market Scanner:** Ranks setups across all 10 Volatility Indices (`1HZ10V`–`1HZ100V`, `R_10`–`R_100`) from the last 100 ticks. Each row shows the setup's hit **rate** against its **base rate**, the measured **edge** in percentage points, a `LOW` / `MED` / `HIGH` risk tier, and a score meter. Filter by minimum score or safe-only, follow the scan progress rail and coverage summary, optionally re-scan every 20 seconds, then **1× Buy** or **Load** the setup into the Auto-Bot.
* **Automated Strategy Runner:** Built-in **Even/Odd Reversal**, **Differs (Triple-Repeat)**, **Matches (Absent Digit)**, and **Over/Under** strategies with 2-decimal recovery sizing, `Max Losses`, `Max Stake`, `Take Profit`, `Stop Loss` guard, `Balance` guard, and **Auto-Rotate**.
* **Execution Ledger & Export:** Live open/settled contract tracking, session P/L stats, and **CSV export**.
* **Responsive Mobile Layout:** Sticky market/price bar, compact header and chart, swipeable vitals, stacked table rows instead of horizontal scroll, and a four-tab bottom navigation (Trade / Scanner / Auto-Bot / Account) with safe-area padding.

---

## Mobile Layout

On screens up to **768px** the dashboard switches to a tabbed layout:

| Tab | Sections |
| --- | --- |
| **Trade** | Live chart, session stats, 1-Click Trade Ticket |
| **Scanner** | Digit analytics, Multi-Market Scanner |
| **Auto-Bot** | Strategy runner and risk guards |
| **Account** | Execution ledger, session & API panel |

A sticky bar at the top keeps the selected market, live price, and connection dot visible on every tab; changing it there also switches the main chart. Wide tables render as stacked label/value cards on small screens. A further pass at **≤400px** trims spacing for very narrow phones.

---

## Project Structure

```text
Dashboard/
├── index.html          # Main terminal UI
├── styles.css          # Classified Operator Terminal theme + mobile layout
├── README.md           # Setup & free hosting guide
└── js/
    ├── deriv-ws.js     # Deriv WebSocket & OTP/OAuth client
    ├── strategies.js   # Automated strategy & risk-guard engine
    ├── scanner.js      # 10-market 100-tick opportunity scanner & scoring
    └── app.js          # UI controller & trade ledger
```

---

## Run Locally

Because the app uses plain HTML, CSS, and classic `<script defer>` files (no build step):

* **Direct:** Double-click `index.html` to open it in your browser.
* **Local server (recommended):**
  ```bash
  cd Dashboard
  python -m http.server 8080
  ```
  Then open `http://localhost:8080`.

---

## Host for Free (with Free HTTPS)

All options below are **100% free** and give you an `https://` URL (required if you want to enable Deriv OAuth).

### Option 1: Netlify Drop (Fastest — No Git Required)
1. Go to [https://app.netlify.com/drop](https://app.netlify.com/drop) and sign in (free account).
2. Drag and drop the **`Dashboard`** folder onto the page.
3. Netlify publishes it immediately at a free `https://<random-name>.netlify.app` URL (you can rename the subdomain in **Site settings**).

### Option 2: Cloudflare Pages (Direct Upload — Unlimited Bandwidth)
1. Log in to [https://dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Pages** → **Upload assets**.
2. Name your project (e.g., `orbit-trade`), upload the **`Dashboard`** folder, and deploy.
3. Your site goes live at `https://orbit-trade.pages.dev`.

### Option 3: GitHub Pages
1. Create a GitHub repository and push the contents of **`Dashboard/`** to the `main` branch root.
2. Go to **Settings → Pages → Build and deployment**, select **Deploy from a branch** (`main` / `/ (root)`), and save.
3. Your site goes live at `https://<your-username>.github.io/<repo-name>/`.

---

## Scanner Scoring

Scores are heuristic rankings (0–100), not win probabilities:

* **Even/Odd reversal** — `55 + edge × 1.6 + min(streak, 6) × 2`, where `edge` is the observed parity rate minus 50%.
* **Over/Under** — `50 + edge × 2.6` against the contract's base rate (`OVER 2` / `UNDER 7` = 70%, `OVER 3` / `UNDER 6` = 60%).
* **Differs (triple repeat)** and **Matches (absent digit)** — fixed weights based on the pattern; matched against a 90% / 10% base.

All scores are clamped to 20–96 and sorted descending. The **Min score** filter hides weaker rows, and **Safe only** hides `HIGH` risk setups. Scanning uses a 3.5s timeout per market, flags markets that returned no data in the coverage strip, and keeps the last results rather than aborting the run.

---

## Connecting Your Deriv Account

### Method A: API Token (Instant)
1. Create a token at `app.deriv.com/account/api-token` with **Read** and **Trade** scopes.
2. Paste the token into the **Paste Deriv API token** box in **Session & Journal** and click **Authorize**.
   * *Note:* Leave **Account ID** blank to auto-discover Options API v1 accounts, or switch **API Endpoint** to **Legacy WebSocket v3** in **Connect / Authorize** if using a legacy token.

### Method B: Deriv OAuth (For Public Users on Your Hosted Site)
1. Register an app at [https://developers.deriv.com/](https://developers.deriv.com/) and set the **OAuth Redirect URL** to your hosted `https://...` URL.
2. Copy your **App ID**, open **Connect / Authorize** on your dashboard, paste the **App ID**, click **Save**, and use **Sign in with Deriv OAuth**.

---

## Security & Risk Notice

* API tokens stay in browser memory for the active tab only and are never saved to disk.
* Never share screenshots or logs containing your API token; revoke compromised tokens immediately.
* Synthetic indices carry a high risk of loss. Always test strategies on a **Demo** account first.
