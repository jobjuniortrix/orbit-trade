(function () {
  const { DerivClient, StrategyRunner, MarketScanner } = window.OrbitApp;
  const $ = (id) => document.getElementById(id);

  const MARKET_NAMES = {
    '1HZ10V': 'Volatility 10 (1s) Index',
    '1HZ25V': 'Volatility 25 (1s) Index',
    '1HZ50V': 'Volatility 50 (1s) Index',
    '1HZ75V': 'Volatility 75 (1s) Index',
    '1HZ100V': 'Volatility 100 (1s) Index',
    R_10: 'Volatility 10 Index',
    R_25: 'Volatility 25 Index',
    R_50: 'Volatility 50 Index',
    R_75: 'Volatility 75 Index',
    R_100: 'Volatility 100 Index',
  };

  const CONTRACT_TABS = {
    evenodd: {
      a: { type: 'DIGITEVEN', label: 'Buy EVEN' },
      b: { type: 'DIGITODD', label: 'Buy ODD' },
      hasBarrier: false,
      defaultDur: 1,
      defaultUnit: 't',
    },
    matchesdiffers: {
      a: { type: 'DIGITMATCH', label: 'Buy MATCHES' },
      b: { type: 'DIGITDIFF', label: 'Buy DIFFERS' },
      hasBarrier: true,
      defaultDur: 1,
      defaultUnit: 't',
    },
    overunder: {
      a: { type: 'DIGITOVER', label: 'Buy OVER' },
      b: { type: 'DIGITUNDER', label: 'Buy UNDER' },
      hasBarrier: true,
      defaultDur: 1,
      defaultUnit: 't',
    },
    risefall: {
      a: { type: 'CALL', label: 'Buy RISE' },
      b: { type: 'PUT', label: 'Buy FALL' },
      hasBarrier: false,
      defaultDur: 5,
      defaultUnit: 't',
    },
  };

  const client = new DerivClient();
  const runner = new StrategyRunner();
  const scanner = new MarketScanner(client);
  let autoScanTimer = null;

  let prices = [];
  let digits = [];
  let pipSize = 2;
  let accountBalance = null;
  let accountCurrency = 'USD';
  let isRealAccount = false;
  let activeTab = 'evenodd';
  let oauthAccounts = [];
  let tradeHistory = [];
  const openContracts = new Map();
  let sessionStats = { pnl: 0, won: 0, lost: 0, trades: 0 };
  let ticksReceived = 0;

  function log(msg, cls = 'good') {
    const j = $('journal');
    const time = new Date().toLocaleTimeString();
    const row = document.createElement('div');
    row.innerHTML = `<span class="${cls}">[${time}]</span> ${msg}`;
    j.prepend(row);
    while (j.children.length > 50) j.removeChild(j.lastChild);
  }

  function lastDigitOf(price, decimals) {
    const s = Number(price).toFixed(decimals);
    return Number(s[s.length - 1]);
  }

  function renderChart() {
    if (prices.length < 2) return;
    const w = 900, h = 255, padX = 12, padTop = 42, padBot = 16;
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const span = max - min || 0.01;
    $('rangeLabel').textContent = `Range: ${min.toFixed(pipSize)} – ${max.toFixed(pipSize)}`;

    const pts = prices.map((p, i) => [
      padX + (i / (prices.length - 1)) * (w - padX * 2),
      padTop + (1 - (p - min) / span) * (h - padTop - padBot),
    ]);

    const linePath = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`).join(' ');
    const last = pts[pts.length - 1];
    const first = pts[0];
    $('chartLine').setAttribute('d', linePath);
    $('chartArea').setAttribute('d', `${linePath} L${last[0].toFixed(1)} ${h} L${first[0].toFixed(1)} ${h} Z`);
    $('chartHead').setAttribute('cx', last[0].toFixed(1));
    $('chartHead').setAttribute('cy', last[1].toFixed(1));
  }

  // Pre-allocated DOM pools for zero-allocation per-tick rendering
  const TAPE_LEN = 15;
  let tapeNodes = [];
  let distNodes = [];

  function ensureDigitPools() {
    if (!tapeNodes.length) {
      const tape = $('digitTape');
      const frag = document.createDocumentFragment();
      for (let i = 0; i < TAPE_LEN; i++) {
        const el = document.createElement('span');
        el.className = 'digit-pill';
        el.hidden = true;
        frag.appendChild(el);
        tapeNodes.push(el);
      }
      tape.appendChild(frag);
    }
    if (!distNodes.length) {
      const grid = $('distGrid');
      const frag = document.createDocumentFragment();
      for (let d = 0; d < 10; d++) {
        const col = document.createElement('div');
        col.className = 'dist-col';
        const barBg = document.createElement('div');
        barBg.className = 'dist-bar-bg';
        const fill = document.createElement('div');
        fill.className = 'dist-bar-fill';
        fill.style.height = '8%';
        barBg.appendChild(fill);
        const dig = document.createElement('div');
        dig.className = 'dist-digit';
        dig.textContent = String(d);
        const pct = document.createElement('div');
        pct.className = 'dist-pct';
        pct.textContent = '0%';
        col.append(barBg, dig, pct);
        frag.appendChild(col);
        distNodes.push({ col, fill, pct });
      }
      grid.appendChild(frag);
    }
  }

  function computeDigitStats() {
    const counts = Array(10).fill(0);
    let evenCount = 0;
    for (let i = 0; i < digits.length; i++) {
      const d = digits[i];
      counts[d]++;
      if ((d & 1) === 0) evenCount++;
    }
    return { counts, evenCount };
  }

  function renderDigits(stats = computeDigitStats()) {
    ensureDigitPools();
    const recent = digits.slice(-TAPE_LEN);
    const offset = TAPE_LEN - recent.length;
    for (let i = 0; i < TAPE_LEN; i++) {
      const el = tapeNodes[i];
      if (i < offset) {
        el.hidden = true;
      } else {
        const d = recent[i - offset];
        el.hidden = false;
        el.className = `digit-pill ${(d & 1) === 0 ? 'even' : 'odd'}${i === TAPE_LEN - 1 ? ' latest' : ''}`;
        el.textContent = String(d);
      }
    }

    const { counts, evenCount } = stats;
    const total = digits.length || 1;
    const maxC = Math.max(...counts);
    const minC = Math.min(...counts);

    for (let d = 0; d < 10; d++) {
      const c = counts[d];
      const node = distNodes[d];
      node.col.className = `dist-col${c === maxC && total >= 10 ? ' hot' : c === minC && total >= 10 ? ' cold' : ''}`;
      node.fill.style.height = `${Math.max(8, (c / (maxC || 1)) * 100)}%`;
      node.pct.textContent = `${((c / total) * 100).toFixed(0)}%`;
    }

    const evenPct = Math.round((evenCount / total) * 100);
    $('evenPct').textContent = `EVEN ${evenPct}%`;
    $('oddPct').textContent = `ODD ${100 - evenPct}%`;
    $('parityFill').style.width = `${evenPct}%`;

    if (digits.length) {
      const lastEven = (digits[digits.length - 1] & 1) === 0;
      let streak = 0;
      for (let i = digits.length - 1; i >= 0; i--) {
        if (((digits[i] & 1) === 0) === lastEven) streak++;
        else break;
      }
      $('streakChip').textContent = `Streak: ${streak}× ${lastEven ? 'EVEN' : 'ODD'}`;
    }
  }

  function renderStats() {
    const p = sessionStats.pnl;
    $('pnl').textContent = `${p >= 0 ? '+' : '-'}$${Math.abs(p).toFixed(2)}`;
    $('pnl').className = p >= 0 ? 'good' : 'bad';
    $('won').textContent = sessionStats.won;
    $('lost').textContent = sessionStats.lost;
    $('trades').textContent = sessionStats.trades;
    const wr = sessionStats.trades ? Math.round((sessionStats.won / sessionStats.trades) * 100) : 0;
    $('winRate').textContent = `${wr}%`;
  }

  function syncMobileQuote() {
    const sel = $('mobileMarket');
    if (sel && sel.value !== $('market').value) sel.value = $('market').value;
    $('mQuoteDot').className = prices.length ? 'dot' : 'dot warn';
    if (!prices.length) {
      $('mQuotePrice').textContent = '—';
      $('mQuoteDelta').textContent = 'waiting for tick…';
      $('mQuoteDelta').className = 'm-quote__delta muted';
      return;
    }
    const last = prices[prices.length - 1];
    const diff = last - prices[0];
    $('mQuotePrice').textContent = last.toFixed(pipSize);
    $('mQuoteDelta').textContent = `${diff >= 0 ? '▲ +' : '▼ '}${diff.toFixed(pipSize)} · ${ticksReceived} ticks`;
    $('mQuoteDelta').className = `m-quote__delta ${diff >= 0 ? 'good' : 'bad'}`;
  }

  function syncMobileBadges() {
    const botBadge = $('mBotBadge');
    if (botBadge) botBadge.hidden = !runner.active;
    const openBadge = $('mOpenBadge');
    if (openBadge) {
      openBadge.textContent = String(openContracts.size);
      openBadge.hidden = openContracts.size === 0;
    }
  }

  function renderVitals(stats = computeDigitStats()) {
    syncMobileQuote();
    syncMobileBadges();
    $('vMarket').textContent = $('market').value;
    $('vTicks').textContent = ticksReceived.toLocaleString();
    $('vOpen').textContent = String(openContracts.size);

    if (!prices.length) {
      $('vLast').textContent = '—';
      $('vHigh').textContent = '—';
      $('vLow').textContent = '—';
      $('vMove').textContent = '—';
      $('vMove').className = '';
    } else {
      const last = prices[prices.length - 1];
      const first = prices[0];
      const diff = last - first;
      const pct = first ? (diff / first) * 100 : 0;
      $('vLast').textContent = last.toFixed(pipSize);
      $('vHigh').textContent = Math.max(...prices).toFixed(pipSize);
      $('vLow').textContent = Math.min(...prices).toFixed(pipSize);
      $('vMove').textContent = `${diff >= 0 ? '+' : '−'}${Math.abs(diff).toFixed(pipSize)} · ${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(2)}%`;
      $('vMove').className = diff > 0 ? 'good' : diff < 0 ? 'bad' : 'muted';
    }

    if (!digits.length) {
      $('vHot').textContent = '—';
      $('vEdge').textContent = '—';
      $('vEdge').className = '';
      return;
    }

    const { counts, evenCount } = stats;
    const hotDigit = counts.indexOf(Math.max(...counts));
    $('vHot').textContent = `${hotDigit} · ${Math.round((counts[hotDigit] / digits.length) * 100)}%`;

    const edge = Math.round((evenCount / digits.length) * 100) - 50;
    $('vEdge').textContent = Math.abs(edge) < 3 ? 'Balanced' : edge > 0 ? `Even +${edge}` : `Odd +${Math.abs(edge)}`;
    $('vEdge').className = Math.abs(edge) < 3 ? 'muted' : edge > 0 ? 'good' : 'warn';
  }

  function renderTradeTable() {
    $('vOpen').textContent = String(openContracts.size);
    const tbody = $('tradeBody');
    tbody.innerHTML = '';
    if (!tradeHistory.length && openContracts.size === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted" style="text-align:center;padding:18px">No trades placed in this session yet.</td></tr>';
      return;
    }

    openContracts.forEach((c) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td data-label="Market">${c.symbol}</td>
        <td data-label="Contract"><span class="chip">${c.contract_type}</span></td>
        <td data-label="Stake">$${Number(c.buy_price).toFixed(2)}</td>
        <td data-label="Exit Spot" class="muted">${c.entry_spot || '…'}</td>
        <td data-label="P/L" class="warn">OPEN</td>
        <td data-label="Time" class="muted">${c.source === 'bot' ? 'Auto' : 'Manual'}</td>
      `;
      tbody.appendChild(tr);
    });

    tradeHistory.slice(0, 40).forEach((t) => {
      const tr = document.createElement('tr');
      const cls = t.profit >= 0 ? 'good' : 'bad';
      tr.innerHTML = `
        <td data-label="Market">${t.symbol}</td>
        <td data-label="Contract"><span class="chip">${t.contract_type}${t.barrier ? ' ' + t.barrier : ''}</span></td>
        <td data-label="Stake">$${t.buy_price.toFixed(2)}</td>
        <td data-label="Exit Spot">${t.exit_spot ?? '—'}</td>
        <td data-label="P/L" class="${cls}">${t.profit >= 0 ? '+' : ''}${t.profit.toFixed(2)}</td>
        <td data-label="Time" class="muted">${t.time}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  let toastTimer = null;
  function showToast(msg, cls = '') {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = `toast ${cls}`.trim();
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3400);
  }

  function canTradeNow(stake = null) {
    if (!client.authorized) {
      const m = 'Authorize a Deriv account token before trading.';
      log(m, 'warn');
      showToast(m, 'warn');
      return false;
    }
    if (isRealAccount && !$('confirmReal').checked) {
      const m = 'Real account: tick "Confirm Real-Account Trading" first.';
      log(m, 'warn');
      showToast(m, 'warn');
      return false;
    }
    if (stake !== null && accountBalance !== null && stake > accountBalance) {
      const m = `Insufficient balance: stake $${stake.toFixed(2)} exceeds balance $${accountBalance.toFixed(2)}.`;
      log(m, 'bad');
      showToast(m, 'bad');
      return false;
    }
    return true;
  }

  function getManualParams(side) {
    const tab = CONTRACT_TABS[activeTab];
    const sideCfg = side === 'a' ? tab.a : tab.b;
    const stake = Math.max(0.35, Number($('manStake').value) || 1);
    const dur = Math.max(1, Number($('manDur').value) || tab.defaultDur);
    const unit = $('manUnit').value || tab.defaultUnit;
    const params = {
      amount: stake,
      contract_type: sideCfg.type,
      currency: accountCurrency,
      duration: dur,
      duration_unit: unit,
      symbol: $('market').value,
    };
    if (tab.hasBarrier) {
      params.barrier = String(Math.max(0, Math.min(9, Number($('manBarrier').value) || 0)));
    }
    return params;
  }

  function refreshProposals() {
    if (!client.ws || client.ws.readyState !== 1) return;
    client.forgetProposals();
    $('propA').textContent = '…';
    $('propB').textContent = '…';
    client.subscribeProposal(getManualParams('a'), { side: 'a' });
    client.subscribeProposal(getManualParams('b'), { side: 'b' });
  }

  function setActiveTab(tabKey) {
    activeTab = tabKey;
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabKey);
    });
    const cfg = CONTRACT_TABS[tabKey];
    $('buyBtnA').textContent = cfg.a.label;
    $('buyBtnB').textContent = cfg.b.label;
    $('barrierField').style.display = cfg.hasBarrier ? 'block' : 'none';
    $('manDur').value = cfg.defaultDur;
    $('manUnit').value = cfg.defaultUnit;
    refreshProposals();
  }

  function subscribeMarket(symbol) {
    prices = [];
    digits = [];
    ticksReceived = 0;
    renderVitals();
    $('marketChip').textContent = symbol;
    $('mobileMarket').value = symbol;
    $('quote').textContent = '—';
    $('quoteDelta').textContent = 'Loading ticks…';
    $('tickStatus').textContent = 'subscribing';
    $('tickDot').className = 'dot warn';
    client.subscribeTicks(symbol, 60);
    refreshProposals();
  }

  function syncRunnerConfig() {
    runner.updateConfig({
      strategy: $('botStrategy').value,
      initialStake: Math.max(0.35, Number($('botStake').value) || 1),
      multiplier: Math.max(1.05, Number($('botMult').value) || 2.15),
      maxLosses: Math.max(1, Number($('botMaxLoss').value) || 3),
      maxStake: Math.max(0.35, Number($('botMaxStake').value) || 10),
      takeProfit: Math.max(0.1, Number($('botTP').value) || 5),
      stopLoss: Math.max(0.5, Number($('botSL').value) || 10),
      streakLen: Number($('botParam').value) || 4,
      absentTicks: Number($('botParam').value) || 15,
      digitBarrier: Number($('botBarrier').value) || 0,
    });
    $('botNextStake').textContent = `$${runner.currentStake.toFixed(2)}`;
  }

  function updateBotStrategyUI() {
    const s = $('botStrategy').value;
    if (s === 'even_odd') {
      $('botParamLabel').textContent = 'Consecutive streak';
      $('botParam').value = 4;
      $('botParamField').style.display = 'block';
      $('botBarrierField').style.display = 'none';
    } else if (s === 'differs_triple') {
      $('botParamField').style.display = 'none';
      $('botBarrierField').style.display = 'none';
    } else if (s === 'matches_absent') {
      $('botParamLabel').textContent = 'Absent ticks';
      $('botParam').value = 15;
      $('botParamField').style.display = 'block';
      $('botBarrierField').style.display = 'block';
    } else {
      $('botParamField').style.display = 'none';
      $('botBarrierField').style.display = 'block';
    }
    syncRunnerConfig();
  }

  function exportCsv() {
    if (!tradeHistory.length) {
      log('No settled trades to export yet.', 'warn');
      return;
    }
    const header = 'Market,Ref ID,Contract,Barrier,Entry Spot,Exit Spot,Buy Price,Profit/Loss,Time\n';
    const rows = tradeHistory.map((t) =>
      [
        MARKET_NAMES[t.symbol] || t.symbol,
        t.contract_id,
        t.contract_type,
        t.barrier ?? '',
        t.entry_spot ?? '',
        t.exit_spot ?? '',
        t.buy_price.toFixed(2),
        t.profit.toFixed(2),
        t.isoTime,
      ].join(',')
    );
    const blob = new Blob([header + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orbit-trades-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    log(`Exported ${tradeHistory.length} trades to CSV.`);
  }

  // ---- WebSocket Events ----
  client.on('open', ({ mode }) => {
    $('connLabel').textContent = mode === 'options_v1' ? 'Connected (API v1)' : 'Connected (WS v3)';
    $('dot').className = 'dot';
    log(`Connected to Deriv (${mode === 'options_v1' ? 'api.derivws.com' : 'ws.derivws.com'}).`);
    subscribeMarket($('market').value);
  });

  client.on('ws_error', () => {
    log('WebSocket connection failed. Try switching API Endpoint in Connect / Authorize.', 'bad');
  });

  client.on('close', () => {
    $('connLabel').textContent = 'Reconnecting…';
    $('dot').className = 'dot off';
    $('tickStatus').textContent = 'off';
    $('tickDot').className = 'dot off';
    if (runner.active) {
      runner.stop();
      $('botStatus').textContent = 'Stopped';
      $('botStatus').style.color = 'var(--bad)';
      log('Connection lost — Auto-Bot stopped for safety.', 'bad');
    }
  });

  client.on('ping', (ms) => {
    $('pingVal').textContent = `${ms}ms`;
  });

  client.on('api_error', (m) => {
    log(`API Error: ${m.error.message}`, 'bad');
    if (runner.pendingContract && (m.msg_type === 'buy' || m.echo_req?.buy)) {
      runner.pendingContract = false;
    }
  });

  client.on('history', (m) => {
    pipSize = m.pip_size ?? 2;
    prices = m.history.prices.map(Number);
    digits = prices.map((p) => lastDigitOf(p, pipSize));
    const latest = prices[prices.length - 1];
    $('quote').textContent = latest.toFixed(pipSize);
    $('quoteDelta').textContent = `Loaded ${prices.length} ticks`;
    $('tickStatus').textContent = 'live';
    $('tickDot').className = 'dot';
    ticksReceived = prices.length;
    renderChart();
    const dStats = computeDigitStats();
    renderDigits(dStats);
    renderVitals(dStats);
  });

  client.on('tick', (t) => {
    pipSize = t.pip_size ?? pipSize;
    const q = Number(t.quote);
    const prev = prices.length ? prices[prices.length - 1] : q;
    const diff = q - prev;
    prices.push(q);
    if (prices.length > 60) prices.shift();
    digits.push(lastDigitOf(q, pipSize));
    if (digits.length > 60) digits.shift();

    $('quote').textContent = q.toFixed(pipSize);
    $('quoteDelta').textContent = `${diff >= 0 ? '▲ +' : '▼ '}${diff.toFixed(pipSize)}`;
    $('quoteDelta').className = `quote-delta ${diff >= 0 ? 'good' : 'bad'}`;
    $('tickStatus').textContent = 'live';
    $('tickDot').className = 'dot';
    ticksReceived += 1;
    renderChart();
    const dStats = computeDigitStats();
    renderDigits(dStats);
    renderVitals(dStats);

    if (runner.active && !runner.pendingContract) {
      const guard = runner.checkGuards(accountBalance);
      if (!guard.ok) {
        runner.stop();
        $('botStatus').textContent = 'Stopped';
        $('botStatus').style.color = 'var(--warn)';
        log(`Auto-Bot stopped: ${guard.reason}`, 'warn');
        return;
      }
      const sig = runner.evaluate(digits);
      if (sig) {
        runner.pendingContract = true;
        log(`Signal: ${sig.reason} ($${runner.currentStake.toFixed(2)})`, 'good');
        client.buyContract(
          {
            amount: runner.currentStake,
            contract_type: sig.contract_type,
            currency: accountCurrency,
            duration: sig.duration,
            duration_unit: sig.duration_unit,
            symbol: $('market').value,
            barrier: sig.barrier,
          },
          { source: 'bot', contract_type: sig.contract_type, barrier: sig.barrier, symbol: $('market').value }
        );
      }
    }
  });

  client.on('accounts_discovered', (accounts) => {
    const sel = $('acctSwitcher');
    sel.innerHTML = '';
    accounts.forEach((a) => {
      const id = a.account_id || a.id || a.loginid;
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = `${id} (${a.account_type || a.currency || 'Options'})`;
      sel.appendChild(opt);
    });
    $('acctSwitcherWrap').style.display = 'flex';
  });

  client.on('authorize', (auth) => {
    isRealAccount = !auth.is_virtual;
    accountBalance = auth.balance !== null && auth.balance !== undefined ? Number(auth.balance) : accountBalance;
    accountCurrency = auth.currency || 'USD';

    $('balance').textContent = accountBalance !== null ? `${accountCurrency} ${accountBalance.toFixed(2)}` : 'Loading…';
    $('acctType').textContent = isRealAccount ? 'REAL' : 'DEMO';
    $('acctType').style.color = isRealAccount ? 'var(--warn)' : 'var(--good)';
    $('envBadge').textContent = isRealAccount ? 'REAL' : 'DEMO';
    $('envBadge').className = isRealAccount ? 'warn' : 'good';
    $('loginId').textContent = auth.loginid;
    $('connLabel').textContent = isRealAccount ? 'Real Authorized' : 'Demo Authorized';
    $('connectBtn').textContent = 'Disconnect';
    $('realGuardBox').style.display = isRealAccount ? 'flex' : 'none';
    $('realGuardTicket').style.display = isRealAccount ? 'flex' : 'none';
    if (!isRealAccount) {
      $('confirmReal').checked = false;
      $('confirmRealTicket').checked = false;
    }

    const balStr = accountBalance !== null ? ` · ${accountCurrency} ${accountBalance.toFixed(2)}` : '';
    log(`Authorized <b>${auth.loginid}</b> (${isRealAccount ? 'REAL' : 'DEMO'})${balStr}.`);
    refreshProposals();
  });

  client.on('balance', (b) => {
    accountBalance = Number(b.balance);
    accountCurrency = b.currency || accountCurrency;
    $('balance').textContent = `${accountCurrency} ${accountBalance.toFixed(2)}`;
  });

  client.on('proposal', (m) => {
    const side = m.echo_req?.passthrough?.side;
    const p = m.proposal;
    if (!p || !side) return;
    const ask = Number(p.ask_price);
    const pay = Number(p.payout);
    const netPct = ask > 0 ? (((pay - ask) / ask) * 100).toFixed(1) : '0';
    const text = `$${pay.toFixed(2)} (+${netPct}%)`;
    if (side === 'a') $('propA').textContent = text;
    if (side === 'b') $('propB').textContent = text;
  });

  client.on('buy', (m) => {
    const buy = m.buy;
    const pass = m.echo_req?.passthrough || {};
    openContracts.set(buy.contract_id, {
      contract_id: buy.contract_id,
      symbol: pass.symbol || $('market').value,
      contract_type: pass.contract_type || 'CONTRACT',
      barrier: pass.barrier,
      buy_price: Number(buy.buy_price),
      entry_spot: '',
      source: pass.source || 'manual',
    });
    renderTradeTable();
    client.subscribeContract(buy.contract_id);
  });

  client.on('contract', (c) => {
    const tracked = openContracts.get(c.contract_id);
    if (tracked && c.entry_spot) tracked.entry_spot = c.entry_spot;

    if (c.is_sold) {
      const profit = Number(c.profit);
      const buyPrice = Number(c.buy_price);
      const source = tracked?.source || 'manual';
      openContracts.delete(c.contract_id);

      sessionStats.pnl = Math.round((sessionStats.pnl + profit) * 100) / 100;
      sessionStats.trades += 1;
      if (profit >= 0) sessionStats.won += 1;
      else sessionStats.lost += 1;

      tradeHistory.unshift({
        contract_id: c.contract_id,
        symbol: c.underlying || tracked?.symbol || $('market').value,
        contract_type: c.contract_type || tracked?.contract_type || 'CONTRACT',
        barrier: c.barrier ?? tracked?.barrier ?? '',
        entry_spot: c.entry_spot,
        exit_spot: c.exit_spot,
        buy_price: buyPrice,
        profit,
        time: new Date().toLocaleTimeString(),
        isoTime: new Date().toISOString(),
      });

      renderStats();
      renderTradeTable();
      log(`Settled ${c.contract_type}: ${profit >= 0 ? '+' : ''}$${profit.toFixed(2)}`, profit >= 0 ? 'good' : 'bad');

      if (source === 'bot' && runner.active) {
        const res = runner.onResult(profit, accountBalance);
        $('botNextStake').textContent = `$${runner.currentStake.toFixed(2)}`;
        $('botLossCount').textContent = `${runner.lossCount}/${runner.config.maxLosses}`;
        if (res.stopped) {
          $('botStatus').textContent = 'Stopped';
          $('botStatus').style.color = 'var(--warn)';
          log(`Auto-Bot stopped: ${res.reason}`, 'warn');
        } else if ($('autoRotateChk').checked && runner.lossCount === 0 && !runner.pendingContract && !scanner.scanning) {
          // Cycle finished cleanly -> rotate to freshest high-score safe setup
          scanner.scanAll().then((setups) => {
            renderScanResults(setups);
            // Re-check state after async scan so we never interrupt an active trade or recovery
            if (!runner.active || runner.lossCount > 0 || runner.pendingContract) return;
            const best = setups.find((s) => s.riskTier !== 'HIGH');
            if (best && best.symbol !== $('market').value) {
              applyScannedSetup(best, true);
            }
          }).catch(() => {});
        }
      }
    } else {
      renderTradeTable();
    }
  });

  // ---- UI Bindings ----
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => setActiveTab(btn.dataset.tab);
  });

  ['manStake', 'manDur', 'manUnit', 'manBarrier'].forEach((id) => {
    $(id).onchange = refreshProposals;
  });

  $('buyBtnA').onclick = () => {
    const p = getManualParams('a');
    if (!canTradeNow(p.amount)) return;
    navigator.vibrate?.(12);
    client.buyContract(p, { source: 'manual', contract_type: p.contract_type, barrier: p.barrier, symbol: p.symbol });
  };

  $('buyBtnB').onclick = () => {
    const p = getManualParams('b');
    if (!canTradeNow(p.amount)) return;
    navigator.vibrate?.(12);
    client.buyContract(p, { source: 'manual', contract_type: p.contract_type, barrier: p.barrier, symbol: p.symbol });
  };

  // Quick-stake chips for 1-tap mobile sizing
  const stakeChips = Array.from(document.querySelectorAll('.stake-chip'));
  function syncStakeChips() {
    const cur = Number($('manStake').value).toFixed(2);
    stakeChips.forEach((c) => c.classList.toggle('is-active', Number(c.dataset.stake).toFixed(2) === cur));
  }
  stakeChips.forEach((chip) => {
    chip.onclick = () => {
      $('manStake').value = chip.dataset.stake;
      syncStakeChips();
      refreshProposals();
      navigator.vibrate?.(8);
    };
  });
  $('manStake').addEventListener('input', syncStakeChips);

  $('market').onchange = (e) => subscribeMarket(e.target.value);

  // Mobile sticky bar: compact market picker kept in sync with the main select
  const mobileMarket = $('mobileMarket');
  Array.from($('market').options).forEach((o) => {
    const opt = document.createElement('option');
    opt.value = o.value;
    opt.textContent = o.textContent.replace(/Volatility\s+(\d+)(?:\s*\((1s)\))?\s*Index/i, (m, num, fast) => `VOL ${num}${fast ? ' · 1s' : ''}`);
    mobileMarket.appendChild(opt);
  });
  mobileMarket.onchange = () => {
    $('market').value = mobileMarket.value;
    subscribeMarket(mobileMarket.value);
  };

  $('botStrategy').onchange = updateBotStrategyUI;
  ['botStake', 'botMult', 'botMaxLoss', 'botMaxStake', 'botTP', 'botSL', 'botParam', 'botBarrier'].forEach((id) => {
    $(id).onchange = syncRunnerConfig;
  });

  $('runBtn').onclick = () => {
    if (!canTradeNow()) return;
    if (runner.active) return;
    syncRunnerConfig();
    runner.start();
    syncMobileBadges();
    navigator.vibrate?.(15);
    $('botStatus').textContent = 'Running';
    $('botStatus').style.color = 'var(--good)';
    $('botNextStake').textContent = `$${runner.currentStake.toFixed(2)}`;
    $('botLossCount').textContent = `0/${runner.config.maxLosses}`;
    log(`Auto-Bot started (${runner.config.strategy}, base $${runner.currentStake.toFixed(2)}).`);
  };

  $('stopBtn').onclick = () => {
    runner.stop();
    syncMobileBadges();
    $('botStatus').textContent = 'Idle';
    $('botStatus').style.color = '';
    log('Auto-Bot stopped.', 'warn');
  };

  $('connectBtn').onclick = () => {
    if (client.authorized) {
      runner.stop();
      client.disconnectAuth();
      $('envBadge').textContent = 'PUBLIC';
      $('envBadge').className = 'good';
      $('loginId').textContent = '—';
      $('balance').textContent = '—';
      $('acctType').textContent = 'Public Feed';
      $('connectBtn').textContent = 'Connect / Authorize';
      $('realGuardBox').style.display = 'none';
      $('realGuardTicket').style.display = 'none';
      log('Disconnected account.', 'warn');
      return;
    }
    $('appIdInput').value = client.appId;
    $('apiModeSelect').value = client.apiMode;
    $('modal').style.display = 'grid';
  };

  $('confirmReal').onchange = () => {
    $('confirmRealTicket').checked = $('confirmReal').checked;
    if ($('confirmReal').checked) showToast('Real-account trading enabled.', 'warn');
  };
  $('confirmRealTicket').onchange = () => {
    $('confirmReal').checked = $('confirmRealTicket').checked;
    if ($('confirmRealTicket').checked) showToast('Real-account trading enabled.', 'warn');
  };

  $('authBtn').onclick = async () => {
    const token = $('token').value.trim();
    const acctId = $('accountIdInput').value.trim();
    if (!token) {
      log('Paste a Deriv API token first.', 'warn');
      return;
    }
    try {
      await client.authorize(token, acctId);
      $('token').value = '';
    } catch (err) {
      log(`Auth error: ${err.message}`, 'bad');
    }
  };

  $('saveAppIdBtn').onclick = () => {
    client.setAppId($('appIdInput').value);
    client.setApiMode($('apiModeSelect').value);
    $('acctIdRow').style.display = client.apiMode === 'options_v1' ? 'block' : 'none';
    client.disconnectAuth();
    log(`Saved App ID ${client.appId} (${client.apiMode}). Reconnecting…`);
  };

  $('oauthBtn').onclick = () => {
    client.setAppId($('appIdInput').value);
    window.location.href = client.getOAuthUrl();
  };

  $('acctSwitcher').onchange = async (e) => {
    const val = e.target.value;
    if (!val) return;
    try {
      if (oauthAccounts.length > 0) {
        await client.authorize(val);
      } else if (client.token) {
        $('accountIdInput').value = val;
        await client.authorize(client.token, val);
      }
    } catch (err) {
      log(`Switch error: ${err.message}`, 'bad');
    }
  };

  $('exportCsvBtn').onclick = exportCsv;

  $('resetSessionBtn').onclick = () => {
    tradeHistory = [];
    sessionStats = { pnl: 0, won: 0, lost: 0, trades: 0 };
    renderStats();
    renderTradeTable();
    log('Session stats cleared.');
  };

  function setMobileView(view) {
    document.querySelectorAll('.card[data-mview]').forEach((card) => {
      card.classList.toggle('m-visible', card.dataset.mview === view);
    });
    document.querySelectorAll('.mobile-nav__btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mview === view);
    });
    if (typeof updateScrollProgress === 'function') requestAnimationFrame(updateScrollProgress);
  }

  document.querySelectorAll('.mobile-nav__btn').forEach((btn) => {
    btn.onclick = () => {
      setMobileView(btn.dataset.mview);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  });

  function applyScannedSetup(setup, silent = false) {
    $('market').value = setup.symbol;
    subscribeMarket(setup.symbol);
    setActiveTab(setup.tab);
    if (setup.barrier !== null && setup.barrier !== undefined) {
      $('manBarrier').value = setup.barrier;
      refreshProposals();
    }

    $('botStrategy').value = setup.strategy;
    updateBotStrategyUI();
    if (setup.preset) {
      $('botStake').value = setup.preset.stake.toFixed(2);
      $('botMult').value = setup.preset.mult;
      $('botMaxLoss').value = setup.preset.maxLoss;
      $('botMaxStake').value = setup.preset.maxStake.toFixed(2);
    }
    if (setup.strategy === 'over_under') {
      runner.updateConfig({ overUnderDir: setup.contract_type, digitBarrier: setup.barrier });
      $('botBarrier').value = setup.barrier;
    } else if (setup.strategy === 'matches_absent') {
      $('botBarrier').value = setup.barrier;
      $('botParam').value = Math.max(10, setup.param || 15);
    } else if (setup.strategy === 'even_odd') {
      $('botParam').value = Math.max(3, setup.param || 4);
    }
    syncRunnerConfig();
    if (!silent) {
      log(`Loaded <b>${setup.symbol}</b> · ${setup.label} (${setup.riskTier} risk, base $${$('botStake').value}).`);
      if (window.innerWidth <= 768) {
        setMobileView('bot');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else {
      log(`Auto-Rotated to <b>${setup.symbol}</b> · ${setup.label} (Score ${setup.score}).`);
    }
  }

  function tradeSignalOnce(setup) {
    const stake = Math.max(0.35, Number($('manStake').value) || setup.preset?.stake || 0.5);
    if (!canTradeNow(stake)) return;
    client.buyContract(
      {
        amount: stake,
        contract_type: setup.contract_type,
        currency: accountCurrency,
        duration: 1,
        duration_unit: 't',
        symbol: setup.symbol,
        barrier: setup.barrier,
      },
      { source: 'manual', contract_type: setup.contract_type, barrier: setup.barrier, symbol: setup.symbol }
    );
    log(`1-Shot trade: <b>${setup.symbol}</b> ${setup.label} ($${stake.toFixed(2)}).`);
  }

  function edgeCell(edge) {
    const v = Number(edge) || 0;
    if (Math.abs(v) < 0.05) return '<span class="muted mono">0.0 pp</span>';
    return `<span class="mono ${v > 0 ? 'good' : 'bad'}">${v > 0 ? '+' : ''}${v.toFixed(1)} pp</span>`;
  }

  function updateScanSummary(all, shown) {
    const meta = scanner.lastScan;
    const marketsEl = $('scanMarkets');
    marketsEl.textContent = meta ? `${meta.scanned}/${meta.total}` : '0/10';
    marketsEl.className = meta ? (meta.failed.length ? 'bad' : 'good') : '';
    marketsEl.title = meta && meta.failed.length ? `No data: ${meta.failed.join(', ')}` : '';
    $('scanSetups').textContent = all.length ? `${shown}/${all.length}` : '—';
    const best = all.reduce((m, s) => Math.max(m, s.score), 0);
    $('scanBest').textContent = all.length ? `${best}` : '—';
    $('scanBest').className = best >= 80 ? 'good' : best >= 60 ? 'warn' : '';
    $('scanLow').textContent = all.length ? `${all.filter((s) => s.riskTier === 'LOW').length}` : '—';
    $('scanTime').textContent = meta
      ? meta.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : '—';
  }

  function renderScanResults(setups) {
    const tbody = $('scanBody');
    const all = Array.isArray(setups) ? setups : [];
    const hideHigh = $('hideHighRiskChk').checked;
    const minScore = Number($('scanMinScore').value) || 0;
    const filtered = all
      .filter((s) => !hideHigh || s.riskTier !== 'HIGH')
      .filter((s) => s.score >= minScore)
      .sort((a, b) => b.score - a.score);

    updateScanSummary(all, filtered.length);
    tbody.innerHTML = '';

    if (!filtered.length) {
      const title = all.length ? 'No setups match the filters' : 'No scan data';
      const hint = all.length
        ? 'Lower the minimum score or allow higher-risk setups, then rescan.'
        : 'Run <b>Scan All Markets</b> to rank live setups across 10 Volatility Indices.';
      tbody.innerHTML = `<tr><td colspan="7" class="scan-empty"><span class="scan-empty__title">${title}</span>${hint}</td></tr>`;
      return;
    }

    filtered.slice(0, 12).forEach((s, i) => {
      const tr = document.createElement('tr');
      const tier = s.riskTier === 'LOW' ? 'low' : s.riskTier === 'MED' ? 'med' : 'high';
      tr.innerHTML = `
        <td data-label="Market" class="scan-mkt">
          <span class="scan-rank">${String(i + 1).padStart(2, '0')}</span>
          <span class="scan-mkt__name">
            <b>${s.name}</b>
            <span class="scan-sym">${s.symbol}</span>
          </span>
        </td>
        <td data-label="Setup">
          <span class="chip">${s.label}</span>
          <span class="tier tier--${tier}">${s.riskTier}</span>
        </td>
        <td data-label="Rate / Base" class="mono">${(Number(s.rate) || 0).toFixed(1)}% <span class="muted">/ ${s.baseRate}%</span></td>
        <td data-label="Edge">${edgeCell(s.edge)}</td>
        <td data-label="Signal" class="scan-signal">${s.detail}</td>
        <td data-label="Score" class="scan-score">
          <span class="score-meter"><i style="width:${Math.max(2, Math.min(100, s.score))}%"></i></span>
          <b class="score-val">${s.score}</b>
        </td>
        <td class="cell-actions">
          <button type="button" class="btn-xs load-btn">Load</button>
          <button type="button" class="btn-xs btnrun trade-btn">1× Buy</button>
        </td>
      `;
      tr.querySelector('.load-btn').onclick = () => applyScannedSetup(s);
      tr.querySelector('.trade-btn').onclick = () => tradeSignalOnce(s);
      tbody.appendChild(tr);
    });
  }

  $('hideHighRiskChk').onchange = () => renderScanResults(scanner.results);
  $('scanMinScore').onchange = () => renderScanResults(scanner.results);

  async function runMarketScan() {
    if (scanner.scanning) return;
    $('scanBtn').disabled = true;
    $('scanStatus').textContent = 'Scanning…';
    $('scanSummary').classList.add('is-scanning');
    $('scanProgress').style.width = '0%';
    try {
      const setups = await scanner.scanAll((done, total, sym) => {
        $('scanStatus').textContent = `${done}/${total} ${sym}`;
        $('scanProgress').style.width = `${Math.round((done / total) * 100)}%`;
      });
      renderScanResults(setups);
      $('scanStatus').textContent = `${setups.length} setups`;
    } catch (err) {
      renderScanResults(scanner.results);
      $('scanStatus').textContent = 'Error';
      log(`Scanner error: ${err.message}`, 'bad');
    } finally {
      $('scanSummary').classList.remove('is-scanning');
      $('scanBtn').disabled = false;
    }
  }

  $('scanBtn').onclick = runMarketScan;
  $('autoScanChk').onchange = (e) => {
    clearInterval(autoScanTimer);
    if (e.target.checked) {
      runMarketScan();
      autoScanTimer = setInterval(runMarketScan, 20000);
    }
  };

  // Scroll experience: GPU progress rail (desktop only so mobile touch-fling stays 100% native)
  const progressEl = $('scrollProgress');
  let scrollTicking = false;
  function updateScrollProgress() {
    scrollTicking = false;
    if (!progressEl || window.innerWidth <= 768) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
  }
  if (window.innerWidth > 768) {
    window.addEventListener('scroll', () => {
      if (!scrollTicking) {
        scrollTicking = true;
        requestAnimationFrame(updateScrollProgress);
      }
    }, { passive: true });
    updateScrollProgress();
  }

  // Section nav: highlight the section currently in view
  const navLinks = Array.from(document.querySelectorAll('.subnav__link'));
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        navLinks.forEach((a) => {
          const active = a.getAttribute('href') === `#${entry.target.id}`;
          a.classList.toggle('is-active', active);
          if (active && window.innerWidth > 768) {
            a.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
          }
        });
      });
    }, { rootMargin: '-58px 0px -65% 0px', threshold: 0 });
    navLinks.forEach((a) => {
      const el = document.querySelector(a.getAttribute('href'));
      if (el) observer.observe(el);
    });

    // Desktop scroll-triggered card reveals (mobile uses instant tab transitions)
    if (window.innerWidth > 768 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const cards = Array.from(document.querySelectorAll('.card'));
      cards.forEach((c) => {
        if (c.getBoundingClientRect().top > window.innerHeight * 0.95) {
          c.classList.add('is-reveal-pending');
        }
      });
      const revealObs = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.remove('is-reveal-pending');
          entry.target.classList.add('is-revealed');
          revealObs.unobserve(entry.target);
        });
      }, { threshold: 0.06 });
      cards.forEach((c) => {
        if (c.classList.contains('is-reveal-pending')) revealObs.observe(c);
      });
    }
  }

  // Boot: check OAuth callback tokens first
  oauthAccounts = client.parseOAuthCallback();
  if (oauthAccounts.length > 0) {
    const sel = $('acctSwitcher');
    sel.innerHTML = '';
    oauthAccounts.forEach((a) => {
      const opt = document.createElement('option');
      opt.value = a.token;
      opt.textContent = `${a.loginid} (${a.currency})`;
      sel.appendChild(opt);
    });
    $('acctSwitcherWrap').style.display = 'flex';
    client.authorize(oauthAccounts[0].token);
  }

  // PWA: Service Worker registration & Add-to-Home-Screen prompt
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  let deferredInstallPrompt = null;
  const installBtn = $('installBtn');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });
  if (installBtn) {
    installBtn.onclick = async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installBtn.hidden = true;
    };
  }
  window.addEventListener('appinstalled', () => {
    if (installBtn) installBtn.hidden = true;
    log('Orbit Trade installed as a mobile/desktop app.');
  });

  $('acctIdRow').style.display = client.apiMode === 'options_v1' ? 'block' : 'none';
  setMobileView('trade');
  setActiveTab('evenodd');
  syncStakeChips();
  updateBotStrategyUI();
  renderStats();
  renderVitals();
  renderTradeTable();
  client.connect();
})();
