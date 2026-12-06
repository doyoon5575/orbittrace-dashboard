// Real-time public market data feed (Binance REST + WebSocket, OKX/Bybit cross-venue BTC spot index)
// Runs directly in the browser (CORS-enabled public endpoints, no API keys required).

const ASSETS = ['BTC', 'ETH', 'SOL', 'SUI'];
const SYMBOLS = ASSETS.map((a) => `${a}USDT`);

const BINANCE_REST = 'https://api.binance.com/api/v3';
const BINANCE_WS =
  'wss://stream.binance.com:9443/stream?streams=' +
  [
    'btcusdt@aggTrade',
    'ethusdt@aggTrade',
    'solusdt@aggTrade',
    'suiusdt@aggTrade',
    'btcusdt@kline_5m',
    'btcusdt@depth10@100ms',
  ].join('/');

async function fetchJson(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function parseKlines(raw) {
  return raw.map((k) => ({
    t: Number(k[0]),
    o: Number(k[1]),
    h: Number(k[2]),
    l: Number(k[3]),
    c: Number(k[4]),
    v: Number(k[5]),
  }));
}

export class LiveMarketFeed {
  constructor(handlers = {}) {
    this.onBootstrap = handlers.onBootstrap || null;
    this.onTrade = handlers.onTrade || null;
    this.onKline = handlers.onKline || null;
    this.onDepth = handlers.onDepth || null;
    this.onCrossSpot = handlers.onCrossSpot || null;
    this.onStatusChange = handlers.onStatusChange || null;

    this.status = 'CONNECTING';
    this.ws = null;
    this.msgCount = 0;
    this.lastLiveAt = 0;
    this.reconnectDelayMs = 3000;
    this._reconnectTimer = null;
    this._crossTimer = null;
    this._pollTimer = null;
    this._destroyed = false;
    this._lastDepthEmit = 0;
    this._lastPrices = {};
  }

  _setStatus(next) {
    if (this.status === next) return;
    this.status = next;
    if (this.onStatusChange) this.onStatusChange(next);
  }

  async start() {
    await this.bootstrap();
    if (this._destroyed) return;
    this.connectWebSocket();
    this._startCrossVenuePolling();
  }

  async bootstrap() {
    try {
      const symbolsParam = encodeURIComponent(JSON.stringify(SYMBOLS));
      const [tickers, depth, ...klinesList] = await Promise.all([
        fetchJson(`${BINANCE_REST}/ticker/24hr?symbols=${symbolsParam}`),
        fetchJson(`${BINANCE_REST}/depth?symbol=BTCUSDT&limit=10`),
        ...SYMBOLS.map((sym) => fetchJson(`${BINANCE_REST}/klines?symbol=${sym}&interval=5m&limit=42`)),
      ]);

      const tickerMap = {};
      for (const t of tickers) {
        const asset = t.symbol.replace('USDT', '');
        const price = Number(t.lastPrice);
        tickerMap[asset] = {
          price,
          change24h: Number(t.priceChangePercent),
          high24h: Number(t.highPrice),
          low24h: Number(t.lowPrice),
          quoteVol: Number(t.quoteVolume),
        };
        this._lastPrices[asset] = price;
      }

      const klinesByAsset = {};
      SYMBOLS.forEach((sym, i) => {
        const asset = sym.replace('USDT', '');
        klinesByAsset[asset] = parseKlines(klinesList[i]);
      });

      this.lastLiveAt = Date.now();
      this._setStatus('LIVE REST');

      if (this.onBootstrap) {
        this.onBootstrap({
          tickers: tickerMap,
          klinesByAsset,
          depth,
        });
      }

      // Immediately fetch cross-venue spot index once on boot
      await this._fetchCrossSpot();
    } catch {
      this._setStatus('SIM FALLBACK');
      this._startRestFallbackPolling();
    }
  }

  connectWebSocket() {
    if (this._destroyed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      const ws = new WebSocket(BINANCE_WS);
      this.ws = ws;

      ws.onopen = () => {
        if (this._destroyed) {
          ws.close();
          return;
        }
        this.reconnectDelayMs = 3000;
        this.lastLiveAt = Date.now();
        this._setStatus('LIVE WS');
        this._stopRestFallbackPolling();
      };

      ws.onmessage = (evt) => {
        if (this._destroyed) return;
        try {
          const msg = JSON.parse(evt.data);
          const stream = msg.stream || '';
          const d = msg.data;
          if (!d) return;

          this.msgCount += 1;
          this.lastLiveAt = Date.now();

          if (stream.endsWith('@aggTrade')) {
            const asset = d.s.replace('USDT', '');
            const price = Number(d.p);
            const qty = Number(d.q);
            const prev = this._lastPrices[asset] ?? price;
            this._lastPrices[asset] = price;
            if (this.onTrade) {
              this.onTrade({
                asset,
                price,
                prevPrice: prev,
                qty,
                isBuyerMaker: Boolean(d.m),
                ts: Number(d.T),
              });
            }
          } else if (stream === 'btcusdt@kline_5m' && d.k) {
            const k = d.k;
            if (this.onKline) {
              this.onKline({
                t: Number(k.t),
                o: Number(k.o),
                h: Number(k.h),
                l: Number(k.l),
                c: Number(k.c),
                v: Number(k.v),
                closed: Boolean(k.x),
              });
            }
          } else if (stream === 'btcusdt@depth10@100ms') {
            const now = performance.now();
            if (now - this._lastDepthEmit >= 160) {
              this._lastDepthEmit = now;
              if (this.onDepth) this.onDepth(d);
            }
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onerror = () => {
        // Error triggers onclose
      };

      ws.onclose = () => {
        if (this._destroyed) return;
        this._setStatus(this.lastLiveAt > 0 ? 'LIVE REST' : 'SIM FALLBACK');
        this._startRestFallbackPolling();
        clearTimeout(this._reconnectTimer);
        this._reconnectTimer = setTimeout(() => {
          this.reconnectDelayMs = Math.min(20000, this.reconnectDelayMs * 1.6);
          this.connectWebSocket();
        }, this.reconnectDelayMs);
      };
    } catch {
      this._setStatus('SIM FALLBACK');
      this._startRestFallbackPolling();
    }
  }

  async _fetchCrossSpot() {
    // Query OKX first, fallback to Bybit for real cross-venue BTC spot reference
    try {
      const okx = await fetchJson('https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT', 4000);
      const px = Number(okx?.data?.[0]?.last);
      if (Number.isFinite(px) && px > 0) {
        if (this.onCrossSpot) this.onCrossSpot({ price: px, venue: 'OKX' });
        return;
      }
    } catch {
      // Fallback to Bybit
    }

    try {
      const bybit = await fetchJson('https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT', 4000);
      const px = Number(bybit?.result?.list?.[0]?.lastPrice);
      if (Number.isFinite(px) && px > 0) {
        if (this.onCrossSpot) this.onCrossSpot({ price: px, venue: 'BYBIT' });
      }
    } catch {
      // Keep last known cross-venue spot
    }
  }

  _startCrossVenuePolling() {
    clearInterval(this._crossTimer);
    this._crossTimer = setInterval(() => {
      if (!this._destroyed) this._fetchCrossSpot();
    }, 4500);
  }

  _startRestFallbackPolling() {
    if (this._pollTimer) return;
    this._pollTimer = setInterval(async () => {
      if (this._destroyed) return;
      try {
        const symbolsParam = encodeURIComponent(JSON.stringify(SYMBOLS));
        const [tickers, depth, btcKlines] = await Promise.all([
          fetchJson(`${BINANCE_REST}/ticker/24hr?symbols=${symbolsParam}`, 4500),
          fetchJson(`${BINANCE_REST}/depth?symbol=BTCUSDT&limit=10`, 4500),
          fetchJson(`${BINANCE_REST}/klines?symbol=BTCUSDT&interval=5m&limit=42`, 4500),
        ]);
        this.lastLiveAt = Date.now();
        this._setStatus('LIVE REST');
        for (const t of tickers) {
          const asset = t.symbol.replace('USDT', '');
          const price = Number(t.lastPrice);
          const prev = this._lastPrices[asset] ?? price;
          this._lastPrices[asset] = price;
          if (this.onTrade) {
            this.onTrade({
              asset,
              price,
              prevPrice: prev,
              qty: Number(t.lastQty || 0.01),
              isBuyerMaker: price < prev,
              ts: Date.now(),
              change24h: Number(t.priceChangePercent),
            });
          }
        }
        if (this.onDepth) this.onDepth(depth);
        if (this.onBootstrap) {
          this.onBootstrap({
            klinesByAsset: { BTC: parseKlines(btcKlines) },
            depth,
          });
        }
      } catch {
        if (Date.now() - this.lastLiveAt > 15000) {
          this._setStatus('SIM FALLBACK');
        }
      }
    }, 3000);
  }

  _stopRestFallbackPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  }

  destroy() {
    this._destroyed = true;
    clearTimeout(this._reconnectTimer);
    clearInterval(this._crossTimer);
    this._stopRestFallbackPolling();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}
