(function () {
  const SCAN_MARKETS = [
    { symbol: '1HZ10V', name: 'Vol 10 (1s)' },
    { symbol: '1HZ25V', name: 'Vol 25 (1s)' },
    { symbol: '1HZ50V', name: 'Vol 50 (1s)' },
    { symbol: '1HZ75V', name: 'Vol 75 (1s)' },
    { symbol: '1HZ100V', name: 'Vol 100 (1s)' },
    { symbol: 'R_10', name: 'Vol 10' },
    { symbol: 'R_25', name: 'Vol 25' },
    { symbol: 'R_50', name: 'Vol 50' },
    { symbol: 'R_75', name: 'Vol 75' },
    { symbol: 'R_100', name: 'Vol 100' },
  ];

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function extractDigits(prices, pipSize) {
    const dec = Number.isFinite(pipSize) ? pipSize : 2;
    return prices.map((p) => {
      const s = Number(p).toFixed(dec);
      return Number(s[s.length - 1]);
    });
  }

  function analyzeMarket(symbol, name, digits) {
    const n = digits.length;
    if (n < 20) return [];

    const setups = [];

    // 1. Even / Odd analysis
    const evenCount = digits.filter((d) => d % 2 === 0).length;
    const evenPct = (evenCount / n) * 100;
    const oddPct = 100 - evenPct;

    const lastEven = digits[n - 1] % 2 === 0;
    let parityStreak = 0;
    for (let i = n - 1; i >= 0; i--) {
      if ((digits[i] % 2 === 0) === lastEven) parityStreak++;
      else break;
    }

    if (parityStreak >= 3) {
      const targetType = lastEven ? 'DIGITODD' : 'DIGITEVEN';
      const rate = lastEven ? oddPct : evenPct;
      const edge = rate - 50;
      const score = clamp(Math.round(55 + edge * 1.6 + Math.min(parityStreak, 6) * 2), 20, 96);
      setups.push({
        symbol,
        name,
        tab: 'evenodd',
        strategy: 'even_odd',
        contract_type: targetType,
        barrier: null,
        label: targetType === 'DIGITODD' ? 'ODD (Reversal)' : 'EVEN (Reversal)',
        rate,
        baseRate: 50,
        edge,
        sample: n,
        detail: `${parityStreak}× ${lastEven ? 'EVEN' : 'ODD'} streak · ${rate.toFixed(1)}% rate`,
        score,
        param: Math.min(6, parityStreak),
        riskTier: 'MED',
        preset: { stake: 0.5, mult: 2.15, maxLoss: 3, maxStake: 5.0 },
      });
    }

    // 2. Over / Under best barrier (Over 1,2,3 / Under 6,7,8)
    const overUnderCandidates = [
      { type: 'DIGITOVER', barrier: 2, base: 70, label: 'OVER 2' },
      { type: 'DIGITOVER', barrier: 3, base: 60, label: 'OVER 3' },
      { type: 'DIGITUNDER', barrier: 7, base: 70, label: 'UNDER 7' },
      { type: 'DIGITUNDER', barrier: 6, base: 60, label: 'UNDER 6' },
    ];

    let bestOU = null;
    overUnderCandidates.forEach((c) => {
      const hits = digits.filter((d) => (c.type === 'DIGITOVER' ? d > c.barrier : d < c.barrier)).length;
      const pct = (hits / n) * 100;
      const edge = pct - c.base;
      if (!bestOU || edge > bestOU.edge) {
        bestOU = { ...c, pct, edge };
      }
    });

    if (bestOU && bestOU.edge >= 2) {
      const score = clamp(Math.round(50 + bestOU.edge * 2.6), 20, 96);
      setups.push({
        symbol,
        name,
        tab: 'overunder',
        strategy: 'over_under',
        contract_type: bestOU.type,
        barrier: bestOU.barrier,
        label: bestOU.label,
        rate: bestOU.pct,
        baseRate: bestOU.base,
        edge: bestOU.edge,
        sample: n,
        detail: `${bestOU.pct.toFixed(1)}% vs ${bestOU.base}% base`,
        score,
        param: bestOU.barrier,
        riskTier: 'LOW',
        preset: { stake: 0.5, mult: bestOU.base >= 70 ? 3.2 : 2.6, maxLoss: 2, maxStake: 5.0 },
      });
    }

    // 3. Differs / Matches (coldest & absent digits, or triple repeat)
    if (digits[n - 1] === digits[n - 2] && digits[n - 2] === digits[n - 3]) {
      const d = digits[n - 1];
      setups.push({
        symbol,
        name,
        tab: 'matchesdiffers',
        strategy: 'differs_triple',
        contract_type: 'DIGITDIFF',
        barrier: d,
        label: `DIFFERS ${d}`,
        rate: 90,
        baseRate: 90,
        edge: 0,
        sample: n,
        detail: `Triple ${d}${d}${d} detected · conflicts next tick`,
        score: 92,
        param: d,
        riskTier: 'LOW',
        preset: { stake: 1.0, mult: 11.0, maxLoss: 1, maxStake: 11.0 },
      });
    } else {
      let maxAbsent = -1;
      let absentDigit = 0;
      for (let d = 0; d <= 9; d++) {
        const idx = digits.lastIndexOf(d);
        const abs = idx === -1 ? n : n - 1 - idx;
        if (abs > maxAbsent) {
          maxAbsent = abs;
          absentDigit = d;
        }
      }
      if (maxAbsent >= 15) {
        const score = Math.min(94, 52 + Math.round((maxAbsent - 12) * 1.8));
        setups.push({
          symbol,
          name,
          tab: 'matchesdiffers',
          strategy: 'matches_absent',
          contract_type: 'DIGITMATCH',
          barrier: absentDigit,
          label: `MATCHES ${absentDigit}`,
          rate: 10,
          baseRate: 10,
          edge: 0,
          sample: n,
          detail: `Absent ${maxAbsent} ticks · 10% base`,
          score,
          param: maxAbsent,
          riskTier: 'HIGH',
          preset: { stake: 0.35, mult: 1.15, maxLoss: 10, maxStake: 2.0 },
        });
      }
    }

    return setups;
  }

  class MarketScanner {
    constructor(client) {
      this.client = client;
      this.scanning = false;
      this.autoTimer = null;
      this.results = [];
      this.lastScan = null;
    }

    async scanAll(onProgress) {
      if (this.scanning) return this.results;
      if (!this.client.ws || this.client.ws.readyState !== 1) {
        throw new Error('WebSocket is not connected yet.');
      }

      this.scanning = true;
      const allSetups = [];
      const failed = [];

      try {
        for (let i = 0; i < SCAN_MARKETS.length; i++) {
          const m = SCAN_MARKETS[i];
          if (onProgress) onProgress(i, SCAN_MARKETS.length, m.symbol);

          const reply = await new Promise((resolve) => {
            let done = false;
            const timer = setTimeout(() => {
              if (!done) {
                done = true;
                resolve(null);
              }
            }, 3500);

            this.client.send(
              {
                ticks_history: m.symbol,
                adjust_start_time: 1,
                count: 100,
                end: 'latest',
                style: 'ticks',
              },
              (msg) => {
                if (!done) {
                  done = true;
                  clearTimeout(timer);
                  resolve(msg);
                }
              }
            );
          });

          if (reply && reply.history && Array.isArray(reply.history.prices)) {
            const d = extractDigits(reply.history.prices, reply.pip_size ?? 2);
            const setups = analyzeMarket(m.symbol, m.name, d);
            allSetups.push(...setups);
          } else {
            failed.push(m.symbol);
          }
          if (onProgress) onProgress(i + 1, SCAN_MARKETS.length, m.symbol);
        }

        allSetups.sort((a, b) => b.score - a.score);
        this.results = allSetups;
        this.lastScan = {
          at: new Date(),
          total: SCAN_MARKETS.length,
          scanned: SCAN_MARKETS.length - failed.length,
          failed,
        };
        return allSetups;
      } finally {
        this.scanning = false;
      }
    }
  }

  window.OrbitApp = window.OrbitApp || {};
  window.OrbitApp.MarketScanner = MarketScanner;
})();
