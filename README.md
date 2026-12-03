# Orbit Trade — Third-Party Deriv Trading Terminal

A zero-build, static web terminal for **Deriv Synthetic Indices** powered by the Deriv WebSocket API (`api.derivws.com` Options API v1 & `ws.derivws.com` Legacy WS v3).

---

## Features

* **Live Market Stream & Digit Analytics:** 60-tick live SVG price chart, recent-digit tape, 0–9 last-digit frequency bars, Even/Odd parity meter, and live streak counter.
* **1-Click Trade Ticket:** Trade **Even/Odd**, **Match/Differ**, **Over/Under**, and **Rise/Fall** with live payout & net-return previews.
* **Multi-Market Scanner:** Scans all 10 Volatility Indices (`1HZ10V`–`1HZ100V`, `R_10`–`R_100`) over the last 100 ticks, scores setups (`LOW` / `MED` / `HIGH` risk), and supports **1× Buy** or **Load** into the Auto-Bot.
* **Automated Strategy Runner:** Built-in **Even/Odd Reversal**, **Differs (Triple-Repeat)**, **Matches (Absent Digit)**, and **Over/Under** strategies with 2-decimal recovery sizing, `Max Losses`, `Max Stake`, `Take Profit`, `Stop Loss` guard, `Balance` guard, and **Auto-Rotate**.
* **Execution Ledger & Export:** Live open/settled contract tracking, session P/L stats, and **CSV export**.

---

## Project Structure

```text
Dashboard/
├── index.html          # Main terminal UI
├── styles.css          # Classified Operator Terminal theme
├── README.md           # Setup & free hosting guide
└── js/
    ├── deriv-ws.js     # Deriv WebSocket & OTP/OAuth client
    ├── strategies.js   # Automated strategy & risk-guard engine
    ├── scanner.js      # 10-market 100-tick opportunity scanner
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
