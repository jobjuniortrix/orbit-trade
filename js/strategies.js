(function () {
  class StrategyRunner {
    constructor(config = {}) {
      this.active = false;
      this.pendingContract = false;
      this.config = {
        strategy: 'even_odd',
        initialStake: 1.0,
        multiplier: 2.15,
        maxLosses: 3,
        maxStake: 10.0,
        takeProfit: 5.0,
        stopLoss: 10.0,
        streakLen: 4,
        absentTicks: 15,
        digitBarrier: 0,
        overUnderDir: 'DIGITOVER',
        differsPayoutRatio: 0.099,
        matchesPayoutRatio: 8.0,
        ...config,
      };
      this.resetState();
    }

    resetState() {
      this.currentStake = Number(this.config.initialStake);
      this.lossCount = 0;
      this.lossSum = 0;
      this.sessionProfit = 0;
      this.pendingContract = false;
    }

    updateConfig(partial) {
      this.config = { ...this.config, ...partial };
      if (!this.active) {
        this.currentStake = Number(this.config.initialStake);
      }
    }

    start() {
      this.resetState();
      this.active = true;
    }

    stop() {
      this.active = false;
      this.pendingContract = false;
    }

    /**
     * Evaluate latest digits array and return a trade signal or null.
     * Returns { contract_type, barrier?, duration: 1, duration_unit: 't', reason }
     */
    evaluate(digits) {
      if (!this.active || this.pendingContract) return null;
      const cfg = this.config;

      if (cfg.strategy === 'even_odd') {
        const n = Math.max(2, Math.min(8, Number(cfg.streakLen) || 4));
        if (digits.length < n) return null;
        const tail = digits.slice(-n);
        const allEven = tail.every((d) => d % 2 === 0);
        const allOdd = tail.every((d) => d % 2 !== 0);
        if (allEven) {
          return {
            contract_type: 'DIGITODD',
            duration: 1,
            duration_unit: 't',
            reason: `${n}× EVEN streak → Buy ODD`,
          };
        }
        if (allOdd) {
          return {
            contract_type: 'DIGITEVEN',
            duration: 1,
            duration_unit: 't',
            reason: `${n}× ODD streak → Buy EVEN`,
          };
        }
        return null;
      }

      if (cfg.strategy === 'differs_triple') {
        if (digits.length < 3) return null;
        const [a, b, c] = digits.slice(-3);
        if (a === b && b === c) {
          return {
            contract_type: 'DIGITDIFF',
            barrier: String(c),
            duration: 1,
            duration_unit: 't',
            reason: `Triple ${c}${c}${c} → Differs ${c}`,
          };
        }
        return null;
      }

      if (cfg.strategy === 'matches_absent') {
        const abs = Math.max(5, Math.min(40, Number(cfg.absentTicks) || 15));
        if (digits.length < abs) return null;
        const target = Number(cfg.digitBarrier) || 0;
        const tail = digits.slice(-abs);
        if (!tail.includes(target)) {
          return {
            contract_type: 'DIGITMATCH',
            barrier: String(target),
            duration: 1,
            duration_unit: 't',
            reason: `Digit ${target} absent ${abs} ticks → Matches ${target}`,
          };
        }
        return null;
      }

      if (cfg.strategy === 'over_under') {
        if (digits.length < 1) return null;
        const barrier = Number(cfg.digitBarrier);
        const dir = cfg.overUnderDir === 'DIGITUNDER' ? 'DIGITUNDER' : 'DIGITOVER';
        return {
          contract_type: dir,
          barrier: String(barrier),
          duration: 1,
          duration_unit: 't',
          reason: `${dir === 'DIGITOVER' ? 'Over' : 'Under'} ${barrier}`,
        };
      }

      return null;
    }

    /**
     * Check pre-trade risk limits before placing an order.
     * Returns { ok: true } or { ok: false, reason: string }
     */
    checkGuards(accountBalance) {
      const cfg = this.config;
      if (this.sessionProfit >= cfg.takeProfit) {
        return { ok: false, reason: `Take Profit reached (+$${this.sessionProfit.toFixed(2)})` };
      }
      if (this.sessionProfit - this.currentStake <= -cfg.stopLoss) {
        return { ok: false, reason: `Stop Loss guard: next stake $${this.currentStake.toFixed(2)} would breach -$${cfg.stopLoss.toFixed(2)}` };
      }
      if (accountBalance !== null && this.currentStake > accountBalance) {
        return { ok: false, reason: `Next stake $${this.currentStake.toFixed(2)} exceeds balance $${accountBalance.toFixed(2)}` };
      }
      return { ok: true };
    }

    /**
     * Update stake and loss counters after a contract settles.
     * Returns { stopped: boolean, reason?: string }
     */
    onResult(profit, accountBalance) {
      this.pendingContract = false;
      const cfg = this.config;
      const net = Number(profit);
      this.sessionProfit = Math.round((this.sessionProfit + net) * 100) / 100;

      if (net > 0) {
        this.currentStake = Number(cfg.initialStake);
        this.lossCount = 0;
        this.lossSum = 0;
      } else {
        this.lossCount += 1;
        this.lossSum = Math.round((this.lossSum + Math.abs(net)) * 100) / 100;

        if (cfg.strategy === 'differs_triple') {
          const next = Math.ceil((this.lossSum / (cfg.differsPayoutRatio || 0.099)) * 100) / 100;
          this.currentStake = Math.max(Number(cfg.initialStake), next);
        } else if (cfg.strategy === 'matches_absent') {
          const next = Math.ceil((this.lossSum / (cfg.matchesPayoutRatio || 8)) * 100) / 100;
          this.currentStake = Math.max(Number(cfg.initialStake), next);
        } else {
          this.currentStake = Math.round(this.currentStake * Number(cfg.multiplier) * 100) / 100;
        }

        if (this.lossCount >= Number(cfg.maxLosses) || this.currentStake > Number(cfg.maxStake)) {
          this.currentStake = Number(cfg.initialStake);
          this.lossCount = 0;
          this.lossSum = 0;
        }
      }

      const guard = this.checkGuards(accountBalance);
      if (!guard.ok) {
        this.stop();
        return { stopped: true, reason: guard.reason };
      }
      return { stopped: false };
    }
  }

  window.OrbitApp = window.OrbitApp || {};
  window.OrbitApp.StrategyRunner = StrategyRunner;
})();
