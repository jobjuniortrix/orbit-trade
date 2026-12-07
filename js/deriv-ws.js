(function () {
  class DerivClient {
    constructor() {
      const DEFAULT_APP_ID = '35akjVnfuYnnZ5IRurb1F';
      this.ws = null;
      try {
        const savedId = localStorage.getItem('orbit_app_id');
        this.appId = savedId && savedId !== '1089' && savedId !== '35ak5iB1VFangzxiQ9isz' ? savedId : DEFAULT_APP_ID;
        this.apiMode = localStorage.getItem('orbit_api_mode') || 'options_v1';
      } catch {
        this.appId = DEFAULT_APP_ID;
        this.apiMode = 'options_v1';
      }
      this.token = '';
      this.accountId = '';
      this.authWsUrl = '';
      this.authorized = false;
      this.account = null;
      this.pingTimer = null;
      this.pingSentAt = 0;
      this.reqId = 1;
      this.listeners = new Map();
      this.reconnectTimer = null;
      this.tickSubId = null;
      this.proposalSubIds = new Set();
      this.pendingCallbacks = new Map();
    }

    on(event, fn) {
      if (!this.listeners.has(event)) this.listeners.set(event, []);
      this.listeners.get(event).push(fn);
    }

    emit(event, payload) {
      const list = this.listeners.get(event) || [];
      list.forEach((fn) => fn(payload));
    }

    setAppId(appId) {
      const clean = String(appId || '').trim() || '35akjVnfuYnnZ5IRurb1F';
      this.appId = clean;
      try { localStorage.setItem('orbit_app_id', clean); } catch {}
    }

    setApiMode(mode) {
      this.apiMode = mode === 'legacy_v3' ? 'legacy_v3' : 'options_v1';
      try { localStorage.setItem('orbit_api_mode', this.apiMode); } catch {}
    }

    getOAuthUrl() {
      return `https://oauth.deriv.com/oauth2/authorize?app_id=${encodeURIComponent(this.appId)}&l=EN`;
    }

    parseOAuthCallback() {
      const params = new URLSearchParams(window.location.search);
      const accounts = [];
      let i = 1;
      while (params.has(`acct${i}`) && params.has(`token${i}`)) {
        accounts.push({
          loginid: params.get(`acct${i}`),
          token: params.get(`token${i}`),
          currency: params.get(`cur${i}`) || 'USD',
        });
        i++;
      }
      if (accounts.length > 0) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      return accounts;
    }

    getSocketUrl() {
      if (this.authWsUrl) return this.authWsUrl;
      if (this.apiMode === 'legacy_v3') {
        return `wss://ws.derivws.com/websockets/v3?app_id=${encodeURIComponent(this.appId)}`;
      }
      return 'wss://api.derivws.com/trading/v1/options/ws/public';
    }

    connect(overrideUrl = '') {
      if (overrideUrl) {
        this.authWsUrl = overrideUrl;
        if (this.ws) {
          this.ws.onclose = null;
          this.ws.close();
          this.ws = null;
        }
      }
      if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
      clearTimeout(this.reconnectTimer);

      this.tickSubId = null;
      this.proposalSubIds.clear();
      this.pendingCallbacks.clear();

      const url = this.getSocketUrl();
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        this.emit('open', { url, mode: this.apiMode });
        this.startPing();
        if (this.apiMode === 'legacy_v3' && this.token) {
          this.send({ authorize: this.token });
        } else if (this.authWsUrl) {
          this.authorized = true;
          const isVirtual = this.authWsUrl.includes('/ws/demo') || String(this.accountId).startsWith('VRTC');
          this.account = {
            loginid: this.accountId || 'OTP-Session',
            is_virtual: isVirtual,
            currency: 'USD',
            balance: null,
          };
          this.emit('authorize', this.account);
          this.send({ balance: 1, subscribe: 1 });
        }
      };

      this.ws.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }

        if (msg.req_id && this.pendingCallbacks.has(msg.req_id)) {
          const cb = this.pendingCallbacks.get(msg.req_id);
          this.pendingCallbacks.delete(msg.req_id);
          cb(msg);
        }

        if (msg.error) {
          this.emit('api_error', msg);
          return;
        }
        if (msg.msg_type === 'ping') {
          const rtt = this.pingSentAt ? Math.round(performance.now() - this.pingSentAt) : 0;
          this.emit('ping', rtt);
          return;
        }
        if (msg.authorize) {
          this.authorized = true;
          this.account = msg.authorize;
          this.emit('authorize', msg.authorize);
          this.send({ balance: 1, subscribe: 1 });
          return;
        }
        if (msg.balance) this.emit('balance', msg.balance);
        if (msg.history) {
          if (msg.subscription?.id) this.tickSubId = msg.subscription.id;
          this.emit('history', msg);
        }
        if (msg.tick) {
          if (msg.subscription?.id) this.tickSubId = msg.subscription.id;
          this.emit('tick', msg.tick);
        }
        if (msg.proposal) {
          if (msg.subscription?.id) this.proposalSubIds.add(msg.subscription.id);
          this.emit('proposal', msg);
        }
        if (msg.buy) this.emit('buy', msg);
        if (msg.proposal_open_contract) this.emit('contract', msg.proposal_open_contract);
        if (msg.profit_table) this.emit('profit_table', msg.profit_table);
      };

      this.ws.onclose = () => {
        clearInterval(this.pingTimer);
        this.authorized = false;
        this.authWsUrl = '';
        this.tickSubId = null;
        this.proposalSubIds.clear();
        this.emit('close');
        this.reconnectTimer = setTimeout(() => this.connect(), 3000);
      };

      this.ws.onerror = () => this.emit('ws_error');
    }

    startPing() {
      clearInterval(this.pingTimer);
      const sendPing = () => {
        if (this.ws && this.ws.readyState === 1) {
          this.pingSentAt = performance.now();
          this.send({ ping: 1 });
        }
      };
      sendPing();
      this.pingTimer = setInterval(sendPing, 10000);
    }

    send(payload, onReply = null) {
      if (!this.ws || this.ws.readyState !== 1) return null;
      const id = this.reqId++;
      if (onReply) this.pendingCallbacks.set(id, onReply);
      this.ws.send(JSON.stringify({ ...payload, req_id: id }));
      return id;
    }

    async fetchOptionsAccounts(token) {
      const res = await fetch('https://api.derivws.com/trading/v1/options/accounts', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Deriv-App-ID': this.appId,
        },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, status: res.status, json };
      const list = Array.isArray(json?.data) ? json.data : [];
      return { ok: true, accounts: list };
    }

    async requestOtp(token, accountId) {
      const res = await fetch(
        `https://api.derivws.com/trading/v1/options/accounts/${encodeURIComponent(accountId)}/otp`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Deriv-App-ID': this.appId,
          },
        }
      );
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, json };
    }

    async authorize(token, accountId = '') {
      this.token = String(token || '').trim();
      this.accountId = String(accountId || '').trim();
      if (!this.token) return;

      if (this.apiMode === 'legacy_v3') {
        if (this.ws && this.ws.readyState === 1) {
          this.send({ authorize: this.token });
        } else {
          this.connect();
        }
        return;
      }

      // Options API v1: try OTP directly if accountId is given; otherwise auto-discover via GET /accounts
      if (this.accountId) {
        const otpRes = await this.requestOtp(this.token, this.accountId);
        if (otpRes.ok && otpRes.json?.data?.url) {
          this.connect(otpRes.json.data.url);
          return;
        }
        // If Account not found, try discovering accounts to give a helpful list or fallback
        const acctRes = await this.fetchOptionsAccounts(this.token);
        if (acctRes.ok && acctRes.accounts.length > 0) {
          this.emit('accounts_discovered', acctRes.accounts);
          const firstId = acctRes.accounts[0].account_id || acctRes.accounts[0].id || acctRes.accounts[0].loginid;
          if (firstId) {
            this.accountId = firstId;
            const retry = await this.requestOtp(this.token, firstId);
            if (retry.ok && retry.json?.data?.url) {
              this.connect(retry.json.data.url);
              return;
            }
          }
        }
        const errMsg = otpRes.json?.errors?.[0]?.message || otpRes.json?.message || `OTP failed (${otpRes.status}). If using a legacy app.deriv.com token, switch API Endpoint to Legacy WS v3 in Connect / Authorize.`;
        throw new Error(errMsg);
      }

      const acctRes = await this.fetchOptionsAccounts(this.token);
      if (acctRes.ok && acctRes.accounts.length > 0) {
        this.emit('accounts_discovered', acctRes.accounts);
        const firstId = acctRes.accounts[0].account_id || acctRes.accounts[0].id || acctRes.accounts[0].loginid;
        this.accountId = firstId;
        const otpRes = await this.requestOtp(this.token, firstId);
        if (otpRes.ok && otpRes.json?.data?.url) {
          this.connect(otpRes.json.data.url);
          return;
        }
        const errMsg = otpRes.json?.errors?.[0]?.message || otpRes.json?.message || `OTP failed (${otpRes.status})`;
        throw new Error(errMsg);
      }

      const discErr = acctRes.json?.errors?.[0]?.message || acctRes.json?.message || 'Account not found';
      throw new Error(`${discErr}. Ensure your token has Trade scope & correct App ID, or switch to Legacy WS v3 in Connect / Authorize.`);
    }

    disconnectAuth() {
      this.token = '';
      this.accountId = '';
      this.authWsUrl = '';
      this.authorized = false;
      this.account = null;
      if (this.ws) {
        this.ws.onclose = null;
        this.ws.close();
        this.ws = null;
      }
      this.connect();
    }

    subscribeTicks(symbol, count = 60) {
      const sendHistory = () => {
        this.send({
          ticks_history: symbol,
          adjust_start_time: 1,
          count,
          end: 'latest',
          style: 'ticks',
          subscribe: 1,
        });
      };

      if (this.tickSubId) {
        const oldId = this.tickSubId;
        this.tickSubId = null;
        this.send({ forget: oldId }, () => sendHistory());
      } else {
        sendHistory();
      }
    }

    subscribeProposal(params, passthrough = {}) {
      const symbolKey = this.apiMode === 'options_v1' ? 'underlying_symbol' : 'symbol';
      this.send({
        proposal: 1,
        amount: Number(params.amount),
        basis: 'stake',
        contract_type: params.contract_type,
        currency: params.currency || 'USD',
        duration: Number(params.duration),
        duration_unit: params.duration_unit || 't',
        [symbolKey]: params.symbol,
        ...(params.barrier !== undefined && params.barrier !== null ? { barrier: String(params.barrier) } : {}),
        passthrough,
      });
    }

    forgetProposals() {
      this.proposalSubIds.forEach((id) => this.send({ forget: id }));
      this.proposalSubIds.clear();
    }

    buyContract(params, passthrough = {}) {
      const stake = Number(params.amount);
      const symbolKey = this.apiMode === 'options_v1' ? 'underlying_symbol' : 'symbol';
      const parameters = {
        amount: stake,
        basis: 'stake',
        contract_type: params.contract_type,
        currency: params.currency || 'USD',
        duration: Number(params.duration),
        duration_unit: params.duration_unit || 't',
        [symbolKey]: params.symbol,
      };
      if (params.barrier !== undefined && params.barrier !== null) {
        parameters.barrier = String(params.barrier);
      }
      return this.send({
        buy: 1,
        price: stake,
        parameters,
        passthrough,
      });
    }

    subscribeContract(contractId) {
      this.send({
        proposal_open_contract: 1,
        contract_id: contractId,
        subscribe: 1,
      });
    }
  }

  window.OrbitApp = window.OrbitApp || {};
  window.OrbitApp.DerivClient = DerivClient;
})();
