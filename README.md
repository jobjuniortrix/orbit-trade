# Mista Trix Trading Terminal (`MT Terminal`)

> **Trade With Precision.**
> Smart tools. Disciplined execution. Data-driven decisions.

A zero-build, mobile-first Progressive Web App (PWA) trading terminal for **Deriv Synthetic Indices**, built and owned by **Job Junior Kimanthi (Mista Trix)**.

---

## Features

* **Live Market Stream & Digit Analytics:** 60-tick live SVG price chart, recent-digit tape, 0–9 last-digit frequency bars, Even/Odd parity meter, and live streak counter.
* **1-Click Trade Ticket:** Trade **Even/Odd**, **Match/Differ**, **Over/Under**, and **Rise/Fall** with quick-stake chips (`$0.35`–`$5.00`) and live payout previews.
* **Multi-Market Scanner:** Scans all 10 Volatility Indices (`1HZ10V`–`1HZ100V`, `R_10`–`R_100`) over the last 100 ticks, scores setups (`LOW` / `MED` / `HIGH` risk), and supports **1× Buy** or **Load** into the Auto-Bot.
* **Automated Strategy Runner:** Built-in **Even/Odd Reversal**, **Differs (Triple-Repeat)**, **Matches (Absent Digit)**, and **Over/Under** strategies with 2-decimal recovery sizing, `Max Losses`, `Max Stake`, `Take Profit`, `Stop Loss` guard, `Balance` guard, and **Auto-Rotate**.
* **Mobile PWA & Execution Ledger:** Installable on Android/iOS, 4-tab thumb navigation, Real-account confirmation guard, live contract tracking, and **CSV export**.

---

## Project Structure

```text
Dashboard/
├── index.html          # Mista Trix Trading Terminal UI
├── styles.css          # Black (#000000), Olive (#556B2F), Cream (#F8F5E4) theme
├── manifest.json       # PWA manifest (MT Terminal)
├── sw.js               # Service Worker (offline shell + fast startup)
├── offline.html        # Branded offline fallback page
├── LICENSE             # Proprietary — All Rights Reserved
├── README.md           # Documentation & deployment guide
├── icons/
│   ├── icon-192.png    # 192×192 MT app icon
│   └── icon-512.png    # 512×512 MT app icon
└── js/
    ├── deriv-ws.js     # Deriv WebSocket & OTP/OAuth client
    ├── strategies.js   # Automated strategy & risk-guard engine
    ├── scanner.js      # 10-market 100-tick opportunity scanner
    └── app.js          # UI controller & trade ledger
```

---

## Connecting Your Deriv Account

* **New to Deriv?** [Open a Free Deriv Account](https://t.deriv.link?t=RLXNMFC37VED) to get started with Demo or Real synthetic indices trading.

### Method A: API Token (Instant)
1. Create a token at `app.deriv.com/account/api-token` with **Read** and **Trade** scopes.
2. Open **04 Account → Session & Journal**, paste your token, and tap **Authorize** (leave **Account ID** blank to auto-discover, or switch **API Endpoint** to **Legacy WebSocket v3** in **Connect / Authorize** if using a legacy token).
3. On a **Real** (`CR...`) account, tick **Confirm live trading with real funds** before placing orders.

### Method B: Deriv OAuth (Custom App ID)
1. Register your app at [https://developers.deriv.com/](https://developers.deriv.com/) and set your hosted HTTPS URL as the **OAuth Redirect URL**.
2. Open **Connect / Authorize**, enter your **Deriv App ID**, tap **Save**, and use **Sign in with Deriv OAuth**.

---

## Ownership & Disclaimer

* **Brand:** Mista Trix Trading Terminal (`MT Terminal`)
* **Owner:** Job Junior Kimanthi (Mista Trix)
* **WhatsApp Support:** [+254 714 929 896](https://wa.me/254714929896) (`0714929896`)
* **License:** Proprietary — All Rights Reserved ([LICENSE](LICENSE))
* **Risk Notice:** Trading synthetic indices carries risk of loss. Always verify strategies on a **Demo** account first.
