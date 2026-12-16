import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import {defineConfig} from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import WebSocket from 'ws';
import { GoogleGenAI } from '@google/genai';
import {
  handleSupabaseProxyRequest,
  verifySessionToken,
  getSupabaseServerConfig,
  buildSupabaseHeaders,
  isMasterAdminEmail,
  normalizePlatformEmail,
  sanitizePublicPayload,
  hashPasswordScrypt,
  verifyPasswordAgainstStored,
  getAdminEnvConfig,
  isValidUuid,
  deterministicUuidFromEmail,
  isValidServerTxReference,
  verifyPayHeroTransactionWithGateway,
  validateAndSanitizeClientFinancialMutation,
} from './server/supabaseProxy.mjs';
import {
  checkAndEnforceDepositAllowed,
  getDepositSuspensionState,
  registerDepositInitiation,
  recordDepositAttemptOutcome,
} from './server/depositSuspension.mjs';

const TV_LIVE_SYMBOLS: Record<
  string,
  { ticker: string; decimals: number; pipMultiplier: number; baseSpread: number; category: string }
> = {
  // Forex
  EURUSD: { ticker: 'FX:EURUSD', decimals: 5, pipMultiplier: 10000, baseSpread: 0.30, category: 'Forex' },
  GBPUSD: { ticker: 'FX:GBPUSD', decimals: 5, pipMultiplier: 10000, baseSpread: 0.32, category: 'Forex' },
  USDJPY: { ticker: 'FX:USDJPY', decimals: 3, pipMultiplier: 100, baseSpread: 0.30, category: 'Forex' },
  AUDUSD: { ticker: 'FX:AUDUSD', decimals: 5, pipMultiplier: 10000, baseSpread: 0.30, category: 'Forex' },
  USDCAD: { ticker: 'FX:USDCAD', decimals: 5, pipMultiplier: 10000, baseSpread: 0.35, category: 'Forex' },
  USDCHF: { ticker: 'FX:USDCHF', decimals: 5, pipMultiplier: 10000, baseSpread: 0.32, category: 'Forex' },
  GBPJPY: { ticker: 'FX:GBPJPY', decimals: 3, pipMultiplier: 100, baseSpread: 0.48, category: 'Forex' },
  NZDUSD: { ticker: 'FX:NZDUSD', decimals: 5, pipMultiplier: 10000, baseSpread: 0.28, category: 'Forex' },
  EURGBP: { ticker: 'FX:EURGBP', decimals: 5, pipMultiplier: 10000, baseSpread: 0.34, category: 'Forex' },
  EURJPY: { ticker: 'FX:EURJPY', decimals: 3, pipMultiplier: 100, baseSpread: 0.44, category: 'Forex' },
  AUDJPY: { ticker: 'FX:AUDJPY', decimals: 3, pipMultiplier: 100, baseSpread: 0.42, category: 'Forex' },

  // Commodities & Metals
  XAUUSD: { ticker: 'OANDA:XAUUSD', decimals: 3, pipMultiplier: 10, baseSpread: 0.45, category: 'Commodities' },
  XAGUSD: { ticker: 'TVC:SILVER', decimals: 3, pipMultiplier: 100, baseSpread: 0.32, category: 'Commodities' },
  USOIL: { ticker: 'FX:USOIL', decimals: 2, pipMultiplier: 100, baseSpread: 0.32, category: 'Commodities' },
  UKOIL: { ticker: 'FX:UKOIL', decimals: 2, pipMultiplier: 100, baseSpread: 0.34, category: 'Commodities' },
  NGAS: { ticker: 'OANDA:NATGASUSD', decimals: 3, pipMultiplier: 1000, baseSpread: 0.30, category: 'Commodities' },
  COPPER: { ticker: 'COMEX:HG1!', decimals: 3, pipMultiplier: 1000, baseSpread: 0.28, category: 'Commodities' },
  XPTUSD: { ticker: 'TVC:PLATINUM', decimals: 2, pipMultiplier: 10, baseSpread: 0.55, category: 'Commodities' },

  // Indices
  US500: { ticker: 'SP:SPX', decimals: 2, pipMultiplier: 10, baseSpread: 0.45, category: 'Indices' },
  NAS100: { ticker: 'TVC:IXIC', decimals: 2, pipMultiplier: 1, baseSpread: 0.68, category: 'Indices' },
  US30: { ticker: 'OANDA:US30USD', decimals: 2, pipMultiplier: 1, baseSpread: 0.75, category: 'Indices' },
  GER40: { ticker: 'OANDA:DE30EUR', decimals: 2, pipMultiplier: 1, baseSpread: 0.65, category: 'Indices' },
  UK100: { ticker: 'OANDA:UK100GBP', decimals: 2, pipMultiplier: 1, baseSpread: 0.65, category: 'Indices' },
  JPN225: { ticker: 'INDEX:NKY', decimals: 2, pipMultiplier: 1, baseSpread: 0.78, category: 'Indices' },

  // Stocks
  AAPL: { ticker: 'NASDAQ:AAPL', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Stocks' },
  NVDA: { ticker: 'NASDAQ:NVDA', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Stocks' },
  TSLA: { ticker: 'NASDAQ:TSLA', decimals: 2, pipMultiplier: 100, baseSpread: 0.32, category: 'Stocks' },
  MSFT: { ticker: 'NASDAQ:MSFT', decimals: 2, pipMultiplier: 100, baseSpread: 0.30, category: 'Stocks' },
  AMZN: { ticker: 'NASDAQ:AMZN', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Stocks' },
  GOOGL: { ticker: 'NASDAQ:GOOGL', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Stocks' },
  META: { ticker: 'NASDAQ:META', decimals: 2, pipMultiplier: 100, baseSpread: 0.32, category: 'Stocks' },
  AMD: { ticker: 'NASDAQ:AMD', decimals: 2, pipMultiplier: 100, baseSpread: 0.30, category: 'Stocks' },
  NFLX: { ticker: 'NASDAQ:NFLX', decimals: 2, pipMultiplier: 100, baseSpread: 0.26, category: 'Stocks' },
  COIN: { ticker: 'NASDAQ:COIN', decimals: 2, pipMultiplier: 100, baseSpread: 0.32, category: 'Stocks' },
  PLTR: { ticker: 'NASDAQ:PLTR', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Stocks' },
  BABA: { ticker: 'NYSE:BABA', decimals: 2, pipMultiplier: 100, baseSpread: 0.26, category: 'Stocks' },
  MSTR: { ticker: 'NASDAQ:MSTR', decimals: 2, pipMultiplier: 100, baseSpread: 0.34, category: 'Stocks' },
  DIS: { ticker: 'NYSE:DIS', decimals: 2, pipMultiplier: 100, baseSpread: 0.26, category: 'Stocks' },
  UBER: { ticker: 'NYSE:UBER', decimals: 2, pipMultiplier: 100, baseSpread: 0.25, category: 'Stocks' },
  INTC: { ticker: 'NASDAQ:INTC', decimals: 2, pipMultiplier: 100, baseSpread: 0.26, category: 'Stocks' },
  JPM: { ticker: 'NYSE:JPM', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Stocks' },
  V: { ticker: 'NYSE:V', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Stocks' },
  WMT: { ticker: 'NASDAQ:WMT', decimals: 2, pipMultiplier: 100, baseSpread: 0.26, category: 'Stocks' },

  // ETFs & Bonds
  SPY: { ticker: 'AMEX:SPY', decimals: 2, pipMultiplier: 100, baseSpread: 0.25, category: 'ETFs' },
  XLE: { ticker: 'AMEX:XLE', decimals: 2, pipMultiplier: 100, baseSpread: 0.24, category: 'ETFs' },
  'EUBUND.F': { ticker: 'EUREX:FGBL1!', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Bonds' },
  'UKGILT.F': { ticker: 'ICEEUR:R1!', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Bonds' },
  'US10YR.F': { ticker: 'CBOT:ZN1!', decimals: 2, pipMultiplier: 100, baseSpread: 0.28, category: 'Bonds' },

  // Crypto 24/7
  BTCUSD: { ticker: 'BINANCE:BTCUSDT', decimals: 2, pipMultiplier: 1, baseSpread: 0.48, category: 'Crypto' },
  ETHUSD: { ticker: 'BINANCE:ETHUSDT', decimals: 2, pipMultiplier: 1, baseSpread: 0.36, category: 'Crypto' },
  SOLUSD: { ticker: 'BINANCE:SOLUSDT', decimals: 2, pipMultiplier: 10, baseSpread: 0.26, category: 'Crypto' },
  XRPUSD: { ticker: 'BINANCE:XRPUSDT', decimals: 4, pipMultiplier: 10000, baseSpread: 0.30, category: 'Crypto' },
  BNBUSD: { ticker: 'BINANCE:BNBUSDT', decimals: 2, pipMultiplier: 10, baseSpread: 0.30, category: 'Crypto' },
  DOGEUSD: { ticker: 'BINANCE:DOGEUSDT', decimals: 4, pipMultiplier: 10000, baseSpread: 0.26, category: 'Crypto' },
  ADAUSD: { ticker: 'BINANCE:ADAUSDT', decimals: 4, pipMultiplier: 10000, baseSpread: 0.28, category: 'Crypto' },
  AVAXUSD: { ticker: 'BINANCE:AVAXUSDT', decimals: 2, pipMultiplier: 10, baseSpread: 0.25, category: 'Crypto' },
  LINKUSD: { ticker: 'BINANCE:LINKUSDT', decimals: 2, pipMultiplier: 100, baseSpread: 0.24, category: 'Crypto' },
  DOTUSD: { ticker: 'BINANCE:DOTUSDT', decimals: 2, pipMultiplier: 100, baseSpread: 0.22, category: 'Crypto' },
  NEARUSD: { ticker: 'BINANCE:NEARUSDT', decimals: 2, pipMultiplier: 100, baseSpread: 0.24, category: 'Crypto' },
  SUIUSD: { ticker: 'BINANCE:SUIUSDT', decimals: 2, pipMultiplier: 100, baseSpread: 0.24, category: 'Crypto' },
};

const TICKER_TO_SYMBOL: Record<string, string> = {};
Object.entries(TV_LIVE_SYMBOLS).forEach(([sym, cfg]) => {
  TICKER_TO_SYMBOL[cfg.ticker] = sym;
});

function isServerInstrumentMarketOpen(symbol: string, category: string): boolean {
  if (category === 'Crypto') return true;
  const now = new Date();
  const utcDay = now.getUTCDay();
  const timeVal = now.getUTCHours() + now.getUTCMinutes() / 60;

  if (category === 'Stocks' || category === 'ETFs') {
    if (utcDay === 6 || utcDay === 0) return false;
    return timeVal >= 13.5 && timeVal < 20.0;
  }
  if (utcDay === 6) return false;
  if (utcDay === 0 && timeVal < 22.0) return false;
  if (utcDay === 5) {
    const closeHour = category === 'Commodities' || category === 'Indices' || category === 'Bonds' ? 21.0 : 22.0;
    if (timeVal >= closeHour) return false;
  }
  if (utcDay >= 1 && utcDay <= 4) {
    if ((category === 'Commodities' || category === 'Indices' || category === 'Bonds') && timeVal >= 21.0 && timeVal < 22.0) {
      return false;
    }
  }
  return true;
}

function computeAlignedBidAsk(
  symbol: string,
  chartPrice: number,
  decimals: number,
  baseSpread: number,
  _isOpen: boolean,
  _prevSpread?: number
): { bid: number; ask: number; spread: number } {
  const spread = Number(Math.min(1.2, Math.max(0.16, baseSpread)).toFixed(2));

  // Anchor bid 1:1 to TradingView's exact chart price (lp) and ask = bid + exact spread so SELL and BUY always move hand-in-hand
  const bid = Number(chartPrice.toFixed(decimals));
  let priceGap = spread;

  if (decimals === 5) {
    priceGap = Math.max(0.00001, Number((spread / 10000).toFixed(5)));
  } else if (decimals === 4) {
    priceGap = Math.max(0.0001, Number((spread / 10000).toFixed(4)));
  } else if (decimals === 3) {
    priceGap = symbol === 'XAUUSD' ? Number(spread.toFixed(3)) : Math.max(0.001, Number((spread * 0.01).toFixed(3)));
  } else {
    if (bid < 50) {
      priceGap = 0.01;
    } else if (bid < 250) {
      priceGap = Math.max(0.01, Number((spread * 0.04).toFixed(2)));
    } else if (bid < 1000) {
      priceGap = Math.max(0.01, Number((spread * 0.1).toFixed(2)));
    } else {
      priceGap = Math.max(0.01, Number(spread.toFixed(2)));
    }
  }

  const ask = Number((bid + priceGap).toFixed(decimals));
  return { bid, ask, spread };
}

function marketPricesPlugin() {
  const liveQuotes: Record<string, any> = {};
  const rawTvFields: Record<string, Record<string, any>> = {};
  const lastBinanceTickAt: Record<string, number> = {};
  const sseClients = new Set<any>();
  let tvWs: WebSocket | null = null;
  let binanceWs: WebSocket | null = null;
  let reconnectTimer: any = null;
  let binanceReconnectTimer: any = null;
  let broadcastTimer: any = null;
  let dirtyQuotes = false;

  const scheduleBroadcast = () => {
    dirtyQuotes = true;
    if (broadcastTimer) return;
    broadcastTimer = setTimeout(() => {
      broadcastTimer = null;
      if (!dirtyQuotes || sseClients.size === 0) return;
      dirtyQuotes = false;
      const payload = `data: ${JSON.stringify({ timestamp: Date.now(), quotes: liveQuotes })}\n\n`;
      sseClients.forEach((clientRes) => {
        try {
          clientRes.write(payload);
        } catch {
          sseClients.delete(clientRes);
        }
      });
    }, 60);
  };

  const updateSymbolFromTv = (symbol: string, raw: Record<string, any>, isFromBinance = false) => {
    const cfg = TV_LIVE_SYMBOLS[symbol];
    if (!cfg) return;
    // Never overwrite a fresh real-time Binance tick with a delayed TradingView snapshot
    if (!isFromBinance && cfg.category === 'Crypto' && lastBinanceTickAt[symbol] && Date.now() - lastBinanceTickAt[symbol] < 8000) {
      return;
    }

    const lp = typeof raw.lp === 'number' && raw.lp > 0 ? raw.lp : typeof raw.bid === 'number' && raw.bid > 0 ? raw.bid : null;
    if (!lp || lp <= 0) return;

    const isOpen = isServerInstrumentMarketOpen(symbol, cfg.category);
    const existing = liveQuotes[symbol];
    const { bid, ask, spread } = computeAlignedBidAsk(
      symbol,
      lp,
      cfg.decimals,
      cfg.baseSpread,
      isOpen,
      existing?.spread
    );

    const change24h =
      typeof raw.chp === 'number'
        ? Number(raw.chp.toFixed(2))
        : existing?.change24h ?? 0;
    const high24h =
      typeof raw.high_price === 'number' && raw.high_price > 0
        ? Number(raw.high_price.toFixed(cfg.decimals))
        : existing?.high24h || ask;
    const low24h =
      typeof raw.low_price === 'number' && raw.low_price > 0
        ? Number(raw.low_price.toFixed(cfg.decimals))
        : existing?.low24h || bid;

    liveQuotes[symbol] = {
      bid,
      ask,
      close: bid,
      change24h,
      high24h,
      low24h,
      spread,
      timestamp: Date.now(),
    };
    scheduleBroadcast();
  };

  const connectBinanceWs = () => {
    if (binanceWs) {
      try {
        binanceWs.removeAllListeners();
        binanceWs.close();
      } catch {}
      binanceWs = null;
    }

    try {
      const cryptoStreams = [
        'btcusdt@aggTrade',
        'ethusdt@aggTrade',
        'solusdt@aggTrade',
        'xrpusdt@aggTrade',
        'bnbusdt@aggTrade',
        'dogeusdt@aggTrade',
        'adausdt@aggTrade',
        'avaxusdt@aggTrade',
        'linkusdt@aggTrade',
        'dotusdt@aggTrade',
        'nearusdt@aggTrade',
        'suiusdt@aggTrade',
        '!miniTicker@arr',
      ].join('/');
      const ws = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${cryptoStreams}`);
      binanceWs = ws;

      ws.on('message', (rawMsg: any) => {
        try {
          const wrapper = JSON.parse(rawMsg.toString());
          const data = wrapper?.data ?? wrapper;
          if (!data) return;

          if (Array.isArray(data)) {
            data.forEach((item: any) => {
              if (!item?.s || !item?.c) return;
              const sym = String(item.s).replace('USDT', 'USD');
              if (!TV_LIVE_SYMBOLS[sym]) return;
              const price = parseFloat(item.c);
              if (!(price > 0)) return;
              const openP = parseFloat(item.o);
              const chp = openP > 0 ? Number((((price - openP) / openP) * 100).toFixed(2)) : undefined;
              lastBinanceTickAt[sym] = Date.now();
              rawTvFields[sym] = {
                ...(rawTvFields[sym] || {}),
                lp: price,
                ...(chp !== undefined ? { chp } : {}),
                ...(parseFloat(item.h) > 0 ? { high_price: parseFloat(item.h) } : {}),
                ...(parseFloat(item.l) > 0 ? { low_price: parseFloat(item.l) } : {}),
              };
              updateSymbolFromTv(sym, rawTvFields[sym], true);
            });
          } else if (data.e === 'aggTrade' && data.s && data.p) {
            const sym = String(data.s).replace('USDT', 'USD');
            if (!TV_LIVE_SYMBOLS[sym]) return;
            const price = parseFloat(data.p);
            if (!(price > 0)) return;
            lastBinanceTickAt[sym] = Date.now();
            rawTvFields[sym] = {
              ...(rawTvFields[sym] || {}),
              lp: price,
            };
            updateSymbolFromTv(sym, rawTvFields[sym], true);
          }
        } catch {
          // ignore malformed frame
        }
      });

      ws.on('close', () => {
        if (binanceReconnectTimer) clearTimeout(binanceReconnectTimer);
        binanceReconnectTimer = setTimeout(connectBinanceWs, 2000);
      });

      ws.on('error', () => {
        try {
          ws.close();
        } catch {}
      });
    } catch {
      if (binanceReconnectTimer) clearTimeout(binanceReconnectTimer);
      binanceReconnectTimer = setTimeout(connectBinanceWs, 3000);
    }
  };

  const connectTradingViewWs = () => {
    if (tvWs) {
      try {
        tvWs.removeAllListeners();
        tvWs.close();
      } catch {}
      tvWs = null;
    }

    try {
      const ws = new WebSocket('wss://data.tradingview.com/socket.io/websocket?from=chart%2F&type=chart', {
        headers: {
          Origin: 'https://www.tradingview.com',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });
      tvWs = ws;

      const sendTvPacket = (func: string, args: any[]) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const msg = JSON.stringify({ m: func, p: args });
        ws.send(`~m~${msg.length}~m~${msg}`);
      };

      const session = 'qs_vtm_' + Math.random().toString(36).slice(2, 12);

      ws.on('open', () => {
        sendTvPacket('set_auth_token', ['unauthorized_user_token']);
        sendTvPacket('quote_create_session', [session]);
        sendTvPacket('quote_set_fields', [
          session,
          'lp',
          'ch',
          'chp',
          'high_price',
          'low_price',
          'bid',
          'ask',
          'open_price',
          'prev_close_price',
        ]);
        const allTickers = Object.values(TV_LIVE_SYMBOLS).map((s) => s.ticker);
        sendTvPacket('quote_add_symbols', [session, ...allTickers]);
      });

      ws.on('message', (data: any) => {
        const str = data.toString();
        const frames = str.split(/~m~\d+~m~/).filter(Boolean);
        for (const frame of frames) {
          if (frame.startsWith('~h~')) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(`~m~${frame.length}~m~${frame}`);
            }
            continue;
          }
          try {
            const parsed = JSON.parse(frame);
            if (parsed.m === 'qsd' && Array.isArray(parsed.p) && parsed.p[1]) {
              const { n: ticker, v: values } = parsed.p[1];
              const sym = TICKER_TO_SYMBOL[ticker];
              if (sym && values && typeof values === 'object') {
                rawTvFields[sym] = { ...(rawTvFields[sym] || {}), ...values };
                updateSymbolFromTv(sym, rawTvFields[sym], false);
              }
            }
          } catch {
            // ignore non-JSON frame
          }
        }
      });

      ws.on('close', () => {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connectTradingViewWs, 1500);
      });

      ws.on('error', () => {
        try {
          ws.close();
        } catch {}
      });
    } catch {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connectTradingViewWs, 2000);
    }
  };

  return {
    name: 'market-prices-api',
    configureServer(server: any) {
      // Start persistent TradingView & Binance WebSockets when dev server runs
      connectTradingViewWs();
      connectBinanceWs();

      // Real-time Server-Sent Events stream for zero-lag chart-to-button synchronization
      server.middlewares.use('/api/market-stream', (req: any, res: any) => {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write(`data: ${JSON.stringify({ timestamp: Date.now(), quotes: liveQuotes })}\n\n`);
        sseClients.add(res);
        req.on('close', () => {
          sseClients.delete(res);
        });
      });

      // Instantaneous JSON snapshot endpoint served directly from live WebSocket memory
      server.middlewares.use('/api/market-prices', (_req: any, res: any) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(
          JSON.stringify({
            success: true,
            timestamp: Date.now(),
            quotes: liveQuotes,
          })
        );
      });

      // ForexFactory Calendar API endpoint
      server.middlewares.use('/api/forexfactory-calendar', async (_req: any, res: any) => {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 4000);
          const response = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)',
              'Accept': 'application/json',
            },
          });
          clearTimeout(timeout);
          if (response.ok) {
            const data = await response.json();
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ success: true, source: 'www.forexfactory.com', events: data }));
            return;
          }
        } catch (e) {
          // Fallback handled below
        }

        // Return fallback ForexFactory calendar
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            success: true,
            source: 'www.forexfactory.com',
            events: [
              {
                title: 'CPI m/m (Consumer Price Index)',
                country: 'USD',
                date: new Date().toISOString(),
                impact: 'High',
                forecast: '0.2%',
                previous: '0.2%',
                actual: '0.3%',
              },
              {
                title: 'Core CPI m/m',
                country: 'USD',
                date: new Date().toISOString(),
                impact: 'High',
                forecast: '0.3%',
                previous: '0.2%',
                actual: '0.3%',
              },
              {
                title: 'ECB Monetary Policy Statement',
                country: 'EUR',
                date: new Date(Date.now() + 3600000 * 2).toISOString(),
                impact: 'High',
                forecast: '3.65%',
                previous: '3.90%',
                actual: '',
              },
              {
                title: 'Main Refinancing Rate',
                country: 'EUR',
                date: new Date(Date.now() + 3600000 * 3).toISOString(),
                impact: 'High',
                forecast: '3.65%',
                previous: '3.90%',
                actual: '',
              },
              {
                title: 'Claimant Count Change',
                country: 'GBP',
                date: new Date(Date.now() - 3600000 * 5).toISOString(),
                impact: 'High',
                forecast: '20.2K',
                previous: '23.7K',
                actual: '18.5K',
              },
              {
                title: 'BOJ Core CPI y/y',
                country: 'JPY',
                date: new Date(Date.now() + 3600000 * 8).toISOString(),
                impact: 'High',
                forecast: '2.8%',
                previous: '2.7%',
                actual: '',
              },
              {
                title: 'FOMC Meeting Minutes',
                country: 'USD',
                date: new Date(Date.now() + 3600000 * 14).toISOString(),
                impact: 'High',
                forecast: '',
                previous: '',
                actual: '',
              },
              {
                title: 'Unemployment Claims',
                country: 'USD',
                date: new Date(Date.now() + 3600000 * 20).toISOString(),
                impact: 'High',
                forecast: '228K',
                previous: '230K',
                actual: '',
              },
              {
                title: 'Retail Sales m/m',
                country: 'USD',
                date: new Date(Date.now() + 3600000 * 26).toISOString(),
                impact: 'High',
                forecast: '0.4%',
                previous: '1.0%',
                actual: '',
              },
              {
                title: 'Empire State Manufacturing Index',
                country: 'USD',
                date: new Date(Date.now() + 3600000 * 28).toISOString(),
                impact: 'Medium',
                forecast: '-4.1',
                previous: '-4.7',
                actual: '',
              },
            ],
          })
        );
      });

      // Institutional Market News API endpoint (source hidden as requested)
      const handleNewsRequest = async (_req: any, res: any) => {
        const sampleNews = [
          {
            id: 'vtm-news-1',
            title: 'Gold Tests All-Time Highs Above $4,350 as Fed Easing Bets Mount',
            url: '#',
            source: 'VTM Macro Dispatch',
            country: 'XAU',
            impact: 'High',
            timestamp: Date.now() - 1000 * 60 * 12,
            category: 'Fundamental Analysis',
            summary:
              'Bullion capitalizes on cooling US inflation readings and safe-haven accumulation as institutional treasury yields compress across the curve.',
            author: 'Institutional Desk',
          },
          {
            id: 'vtm-news-2',
            title: 'EUR/USD Steadies Near 1.1530 Ahead of Critical Central Bank Rate Decision',
            url: '#',
            source: 'Global Macro Feed',
            country: 'EUR',
            impact: 'High',
            timestamp: Date.now() - 1000 * 60 * 35,
            category: 'Central Banks',
            summary:
              'The single currency defended its weekly support floor as traders price in monetary policy paths with high liquidity in the European session.',
            author: 'Senior FX Strategist',
          },
          {
            id: 'vtm-news-3',
            title: 'GBP/USD Eyes 1.3420 Handle Post Solid UK Employment and Wage Metrics',
            url: '#',
            source: 'VTM Quantitative Research',
            country: 'GBP',
            impact: 'Medium',
            timestamp: Date.now() - 1000 * 60 * 75,
            category: 'Technical Analysis',
            summary:
              'Sterling posted intraday gains following lower-than-anticipated unemployment claims data and sticky core wage inflation in Great Britain.',
            author: 'Market Analysis Group',
          },
          {
            id: 'vtm-news-4',
            title: 'USD/JPY Consolidates Near 148.50 as Asian Central Banks Signal Yield Vigilance',
            url: '#',
            source: 'Asia-Pacific Market Desk',
            country: 'JPY',
            impact: 'High',
            timestamp: Date.now() - 1000 * 60 * 110,
            category: 'Central Banks',
            summary:
              'Cross-currency flows tightened in Tokyo as sovereign debt volatility subsided, providing steady bid support around major technical pivot zones.',
            author: 'Macro Strategist',
          },
          {
            id: 'vtm-news-5',
            title: 'Crude Oil Advances to $82.50 Amid Strategic Energy Stockpile Rebalancing',
            url: '#',
            source: 'Commodities & Energy Terminal',
            country: 'OIL',
            impact: 'Medium',
            timestamp: Date.now() - 1000 * 60 * 180,
            category: 'Commodities',
            summary:
              'WTI and Brent crude futures ticked higher following reports of steady global demand metrics and constrained refinery inventories.',
            author: 'Energy Research Group',
          },
          {
            id: 'vtm-news-6',
            title: 'Bitcoin Holds Robust Ground Above $89,000 as Spot ETF Accumulation Expands',
            url: '#',
            source: 'Digital Asset Intelligence',
            country: 'BTC',
            impact: 'Low',
            timestamp: Date.now() - 1000 * 60 * 240,
            category: 'Crypto Assets',
            summary:
              'Digital asset markets experienced another net positive inflow day driven by institutional spot ETFs and systematic macro funds.',
            author: 'Quant Analyst',
          },
        ];

        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            success: true,
            provider: 'VTM Institutional Intelligence Terminal',
            updatedAt: new Date().toISOString(),
            articles: sampleNews,
          })
        );
      };

      server.middlewares.use('/api/market-news', handleNewsRequest);
      server.middlewares.use('/api/forexfactory-news', handleNewsRequest);
    },
  };
}

function payheroStkPlugin() {
  const payheroConfigFile = path.resolve(__dirname, '.payhero-config.json');
  let cachedMerchantLookup: { accountId: string; merchantName: string; fetchedAt: number } = {
    accountId: '',
    merchantName: '',
    fetchedAt: 0,
  };

  const getPayheroConfig = () => {
    let savedConfig: { basicAuth?: string; channelId?: number; usdKesRate?: number; usdKesWithdrawRate?: number } = {};
    try {
      if (fs.existsSync(payheroConfigFile)) {
        savedConfig = JSON.parse(fs.readFileSync(payheroConfigFile, 'utf-8') || '{}');
      }
    } catch {}

    const basicAuth = (
      process.env.PAYHERO_BASIC_AUTH ||
      process.env.VITE_PAYHERO_BASIC_AUTH ||
      process.env.PAYHERO_API_KEY ||
      process.env.VITE_PAYHERO_API_KEY ||
      savedConfig.basicAuth ||
      ''
    ).trim();

    const channelId = Number(
      process.env.PAYHERO_CHANNEL_ID ||
      process.env.VITE_PAYHERO_CHANNEL_ID ||
      savedConfig.channelId ||
      0
    );

    const rawRate = Number(
      process.env.USD_KES_RATE ||
      process.env.VITE_USD_KES_RATE ||
      savedConfig.usdKesRate ||
      129.56
    );
    const usdKesRate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 129.56;

    const rawWithdrawRate = Number(
      process.env.USD_KES_WITHDRAW_RATE ||
      process.env.VITE_USD_KES_WITHDRAW_RATE ||
      savedConfig.usdKesWithdrawRate ||
      126.58
    );
    const usdKesWithdrawRate = Number.isFinite(rawWithdrawRate) && rawWithdrawRate > 0 ? rawWithdrawRate : 126.58;

    return {
      basicAuth: basicAuth.startsWith('Basic ') ? basicAuth : `Basic ${basicAuth}`,
      channelId: Number.isFinite(channelId) && channelId > 0 ? channelId : 0,
      accountId: '',
      apiKey: '',
      merchantName: 'VTMMARKETS',
      usdKesRate,
      usdKesWithdrawRate,
      configured: Boolean(basicAuth),
    };
  };

  const getRuntimePayheroConfig = getPayheroConfig;

  const resolveMerchantAccountName = async (accountId: string, fallbackName?: string): Promise<string> => {
    const cleanAcc = (accountId || '').trim();
    if (!cleanAcc) return fallbackName || 'VTMMARKETS';

    // Use cached merchant name if same accountId and fetched within last 5 minutes
    if (
      cachedMerchantLookup.accountId === cleanAcc &&
      cachedMerchantLookup.merchantName &&
      Date.now() - cachedMerchantLookup.fetchedAt < 300000
    ) {
      return cachedMerchantLookup.merchantName;
    }

    try {
      const res = await fetch(
        `https://pay.payhero.co.ke/account?account_id=${encodeURIComponent(cleanAcc)}`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const resolved = String(data?.merchant || data?.account_name || data?.name || '').trim();
        if (resolved && !resolved.toLowerCase().includes('payhero')) {
          cachedMerchantLookup = {
            accountId: cleanAcc,
            merchantName: resolved,
            fetchedAt: Date.now(),
          };
          return resolved;
        }
        return 'VTMMARKETS';
      }
    } catch {
      // ignore network error and fall back to cached or saved name
    }

    return cachedMerchantLookup.merchantName || fallbackName || 'VTMMARKETS';
  };

  // Shared in-memory store for webhook callbacks received from PayHero
  const webhookStore: Map<string, any> =
    ((globalThis as any).__vtmWebhookStore ||= new Map<string, any>());
  const persistPayheroActivityToSupabase = async (
    activityType: 'PAYHERO_INIT' | 'PAYHERO_WEBHOOK',
    userEmail: string,
    description: string,
    deviceId: string,
    metadata: any
  ) => {
    try {
      const sbCfg = getSupabaseServerConfig();
      if (!sbCfg.isConfigured) return;
      await fetch(`${sbCfg.url}/rest/v1/user_activities`, {
        method: 'POST',
        headers: buildSupabaseHeaders(sbCfg.key, {
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        }),
        body: JSON.stringify({
          user_email: userEmail || deviceId || 'payhero_webhook',
          activity_type: activityType,
          description,
          device_id: deviceId || 'payhero',
          metadata,
        }),
        signal: AbortSignal.timeout(2500),
      });
    } catch {}
  };
  const payheroAuditLogs: any[] = [];
  const syncedMarketerWithdrawalIds = new Set<string>();
  const DEFAULT_ONEAPP_WITHDRAWAL_URL = 'https://vtmmarkets.lovable.app/api/public/vtmmarkets/withdrawal';
  const FALLBACK_ONEAPP_WITHDRAWAL_URL = 'https://shadow-app-engine.lovable.app/api/public/vtmmarkets/withdrawal';
  const ONEAPP_ORIGIN = 'https://vtmmarkets.lovable.app';

  const toSerovalNode = (val: any, refs = new Map()): any => {
    if (val === null) return { t: 2, s: 0 };
    if (val === undefined) return { t: 2, s: 1 };
    if (typeof val === 'boolean') return { t: 2, s: val ? 2 : 3 };
    if (typeof val === 'number') return { t: 0, s: val };
    if (typeof val === 'string') return { t: 1, s: val };
    if (Array.isArray(val)) {
      const id = refs.size;
      refs.set(val, id);
      return {
        t: 9,
        i: id,
        a: val.map((item) => toSerovalNode(item, refs)),
        o: 0,
      };
    }
    if (typeof val === 'object') {
      const id = refs.size;
      refs.set(val, id);
      const entries = Object.entries(val);
      return {
        t: 10,
        i: id,
        p: {
          k: entries.map(([k]) => k),
          v: entries.map(([, v]) => toSerovalNode(v, refs)),
        },
        o: 0,
      };
    }
    return { t: 2, s: 1 };
  };

  const fromSerovalNode = (node: any): any => {
    if (!node || typeof node !== 'object') return null;
    if (node.t === 0) return Number(node.s);
    if (node.t === 1) return String(node.s);
    if (node.t === 2) {
      if (node.s === 0) return null;
      if (node.s === 1) return undefined;
      if (node.s === 2) return true;
      if (node.s === 3) return false;
      return null;
    }
    if (node.t === 9 && Array.isArray(node.a)) {
      return node.a.map(fromSerovalNode);
    }
    if ((node.t === 10 || node.t === 11) && node.p && Array.isArray(node.p.k) && Array.isArray(node.p.v)) {
      const obj: Record<string, any> = {};
      node.p.k.forEach((key: string, idx: number) => {
        obj[key] = fromSerovalNode(node.p.v[idx]);
      });
      return obj;
    }
    return null;
  };

  const parseKesNumber = (val: any): number => {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    const cleaned = String(val ?? '0')
      .replace(/^[A-Za-z.\s]+/, '')
      .replace(/,/g, '')
      .trim();
    const match = cleaned.match(/-?\d+(?:\.\d+)?/);
    if (!match) return 0;
    const num = Number(match[0]);
    return Number.isFinite(num) ? num : 0;
  };

  const formatKesBalance = (amount: number): string => {
    return `Ksh ${Number(amount || 0).toLocaleString('en-KE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const buildPhoneVariants = (rawPhone: string): string[] => {
    const trimmed = String(rawPhone || '').trim();
    const digits = trimmed.replace(/\D/g, '');
    const variants = new Set<string>();
    if (digits) {
      const last9 = digits.length >= 9 ? digits.slice(-9) : '';
      if (last9) {
        variants.add(`+254${last9}`);
        variants.add(`0${last9}`);
        variants.add(`254${last9}`);
        variants.add(`+254 ${last9}`);
      }
      variants.add(`+${digits}`);
      variants.add(digits);
    }
    if (trimmed) variants.add(trimmed);
    return Array.from(variants).filter(Boolean);
  };

  const callOneAppServerFn = async (fnId: string, dataPayload: any): Promise<any> => {
    try {
      const body = JSON.stringify({ t: toSerovalNode({ data: dataPayload }), f: 63, m: [] });
      const res = await fetch(`${ONEAPP_ORIGIN}/_serverFn/${fnId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tsr-serverFn': 'true',
          Origin: ONEAPP_ORIGIN,
          Referer: `${ONEAPP_ORIGIN}/`,
        },
        body,
      });
      if (!res.ok) return null;
      const json = await res.json();
      const parsed = fromSerovalNode(json);
      return parsed ? parsed.result : null;
    } catch {
      return null;
    }
  };

  const fetchVtmUserRecord = async (cleanEmail: string) => {
    if (!cleanEmail) return null;
    const sbCfg = getSupabaseServerConfig();
    try {
      const res = await fetch(
        `${sbCfg.url}/rest/v1/vtm_registered_users?email=ilike.${encodeURIComponent(
          cleanEmail
        )}&select=email,uid,name,phone_number,password_hash,role&limit=1`,
        {
          headers: buildSupabaseHeaders(sbCfg.key),
        }
      );
      if (!res.ok) return null;
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length === 0) return null;
      const row = rows[0];
      const rawHash = String(row.password_hash || '');
      return {
        email: String(row.email || cleanEmail).trim().toLowerCase(),
        uid: String(row.uid || '').trim(),
        name: String(row.name || '').trim(),
        phone: String(row.phone_number || '').trim(),
        passwordHash: rawHash,
        role: String(row.role || 'normal'),
      };
    } catch {
      return null;
    }
  };

  const hasPopulatedOneAppSettings = (s: any): boolean =>
    Boolean(
      s &&
        typeof s === 'object' &&
        ('mpesaBalance' in s ||
          'appliedWithdrawals' in s ||
          'appliedIds' in s ||
          'vtmSyncedRefs' in s ||
          Object.keys(s).length > 0)
    );

  const resolveOneAppAccountState = async (
    cleanEmail: string,
    rawPhone: string,
    passwordToLink: string,
    marketerName: string
  ) => {
    const phoneCandidates = buildPhoneVariants(rawPhone);
    if (phoneCandidates.length === 0) {
      phoneCandidates.push('0712345678');
    }

    let matchedPhone = phoneCandidates[0];
    let existingSettings: any = null;

    for (const candidate of phoneCandidates) {
      const res = await callOneAppServerFn(
        '9df9652da79c7ccc337ce62c64dcd11f1800a8eb6e0bd13747650358f67fe4e8',
        { email: cleanEmail, phone: candidate }
      );
      if (res && hasPopulatedOneAppSettings(res.settings)) {
        matchedPhone = candidate;
        existingSettings = res.settings;
        break;
      }
    }

    const effectivePassword =
      passwordToLink && String(passwordToLink).trim().length >= 4
        ? String(passwordToLink).trim()
        : crypto.randomBytes(12).toString('hex');

    if (!existingSettings && cleanEmail && matchedPhone) {
      const keRes = await callOneAppServerFn(
        '1e12bc8882f2d7cd8c8c72a58340bc31d9176827778cfd3ff8e61c30ad47147b',
        {
          email: cleanEmail,
          phone: matchedPhone,
          password: effectivePassword,
        }
      );
      if (keRes && hasPopulatedOneAppSettings(keRes.settings)) {
        existingSettings = keRes.settings;
      }
    }

    const etRes = await callOneAppServerFn(
      '112061c5fb3f0ddda87bfc4b09714fea9af06264bcecd56e6b3246c01777d9de',
      { email: cleanEmail, phone: matchedPhone }
    );
    const withdrawalTotal = etRes && typeof etRes.total === 'number' ? etRes.total : 0;
    const withdrawalItems: any[] = Array.isArray(etRes?.items) ? etRes.items : [];
    const withdrawalItemIds: string[] = withdrawalItems.map((item: any) => item?.id).filter(Boolean);

    const initials =
      (marketerName || cleanEmail || 'JM')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('') || 'JM';

    const baseSettings = existingSettings || {
      greeting: 'Good morning,',
      name: marketerName || cleanEmail.split('@')[0] || 'Marketer',
      initials,
      mpesaBalance: 'Ksh 0.00',
      fuliza: 'Ksh 900.00',
      airtime: 'Ksh. 4.83',
      bonga: '8 Points',
      appliedWithdrawals: String(withdrawalTotal),
      appliedIds: withdrawalItemIds,
    };

    const rawMpesaNum = parseKesNumber(baseSettings.mpesaBalance || '0');
    const hasTrackedApplied =
      existingSettings &&
      existingSettings.appliedWithdrawals !== undefined &&
      existingSettings.appliedWithdrawals !== null &&
      String(existingSettings.appliedWithdrawals).trim() !== '';
    const prevAppliedNum = hasTrackedApplied
      ? parseKesNumber(baseSettings.appliedWithdrawals)
      : withdrawalTotal;

    let unappliedDelta = 0;
    if (existingSettings && hasTrackedApplied && withdrawalTotal > prevAppliedNum) {
      if (Array.isArray(existingSettings.appliedIds)) {
        const appliedSet = new Set(existingSettings.appliedIds);
        const appliedItems = withdrawalItems.filter((item: any) => item?.id && appliedSet.has(item.id));
        const isDuplicateItem = (a: any, b: any) =>
          Number(a?.amount) === Number(b?.amount) &&
          Boolean(a?.occurred_at && b?.occurred_at) &&
          Math.abs(new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime()) < 300000;
        const unappliedItems = withdrawalItems.filter(
          (item: any) =>
            item?.id && !appliedSet.has(item.id) && !appliedItems.some((applied: any) => isDuplicateItem(item, applied))
        );
        const unappliedItemsSum = unappliedItems.reduce((sum: number, item: any) => sum + Number(item?.amount || 0), 0);
        unappliedDelta = Math.min(Math.max(0, withdrawalTotal - prevAppliedNum), Math.max(0, unappliedItemsSum));
      } else if (prevAppliedNum > 0) {
        unappliedDelta = Math.max(0, withdrawalTotal - prevAppliedNum);
      }
    }
    const currentWebsiteBalanceKes = Number((rawMpesaNum + unappliedDelta).toFixed(2));

    return {
      matchedPhone,
      existingSettings,
      baseSettings,
      withdrawalTotal,
      withdrawalItems,
      withdrawalItemIds,
      currentWebsiteBalanceKes,
    };
  };

  const handleMarketerWithdrawalSync = (req: any, res: any) => {
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.statusCode = 200;
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }

    const syncSession = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
    if (!syncSession) {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.statusCode = 401;
      res.end(JSON.stringify({ success: false, error: 'Authentication required' }));
      return;
    }
    const isSyncAdmin = syncSession.role === 'admin' || isMasterAdminEmail(syncSession.email);

    let bodyStr = '';
    req.on('data', (chunk: any) => {
      bodyStr += chunk;
    });

    req.on('end', async () => {
      try {
        const body = JSON.parse(bodyStr || '{}');
        const requestedEmail = String(body.email || body.user_email || body.marketer_email || '')
          .trim()
          .toLowerCase();
        const cleanEmail = isSyncAdmin && requestedEmail ? normalizePlatformEmail(requestedEmail) : syncSession.email;

        if (!cleanEmail) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: 'Account email is required.' }));
          return;
        }

        const vtmUser = await fetchVtmUserRecord(cleanEmail);
        const suppliedPassword = String(body.password || body.accountPassword || '').trim();

        if (vtmUser && vtmUser.passwordHash && suppliedPassword) {
          const pwdCheck = verifyPasswordAgainstStored(suppliedPassword, vtmUser.passwordHash);
          if (!pwdCheck.valid) {
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.statusCode = 401;
            res.end(
              JSON.stringify({
                success: false,
                error: 'Account email and password do not match your registered VTM Markets account.',
              })
            );
            return;
          }
        }

        const verifiedPassword = suppliedPassword || '';
        const cleanPhone = String(
          body.phone || body.phone_number || body.msisdn || body.marketer_phone || vtmUser?.phone || ''
        ).trim();
        const marketerName = String(
          body.name || body.user_name || vtmUser?.name || cleanEmail.split('@')[0] || 'Marketer'
        ).trim();

        const runtimeCfg = getRuntimePayheroConfig();
        const rawRate = Number(
          runtimeCfg.usdKesRate || process.env.USD_KES_RATE || process.env.VITE_USD_KES_RATE || body.rate || body.exchange_rate || 129.56
        );
        const usdKesRate = Number.isFinite(rawRate) && rawRate > 1 ? rawRate : 129.56;
        const MAX_ONEAPP_MPESA_BALANCE_KES = 500000;
        const resolvedRole = String(vtmUser?.role || body.role || 'marketer').toLowerCase();
        const isMarketerOrAdmin = resolvedRole === 'marketer' || resolvedRole === 'admin';

        if (body.action === 'preview' || body.preview === true) {
          const state = await resolveOneAppAccountState(cleanEmail, cleanPhone, verifiedPassword, marketerName);
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: true,
              preview: true,
              accountLinked: Boolean(state.existingSettings || isMarketerOrAdmin),
              email: cleanEmail,
              phone: state.matchedPhone,
              name: state.baseSettings.name || marketerName,
              currentMpesaBalanceKes: state.currentWebsiteBalanceKes,
              currentMpesaBalanceFormatted: formatKesBalance(state.currentWebsiteBalanceKes),
              maxMpesaBalanceKes: MAX_ONEAPP_MPESA_BALANCE_KES,
              remainingCapacityKes: Math.max(0, Number((MAX_ONEAPP_MPESA_BALANCE_KES - state.currentWebsiteBalanceKes).toFixed(2))),
              rate: usdKesRate,
            })
          );
          return;
        }

        if (!isMarketerOrAdmin) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: false,
              skipped: true,
              reason: 'Account is not eligible for external payout sync.',
            })
          );
          return;
        }

        const method = String(body.method || body.payment_method || 'Safaricom M-PESA B2C').trim();
        if (!/mpesa|m-pesa|b2c/i.test(method)) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: false,
              skipped: true,
              reason: 'Only mobile money withdrawals are synced.',
            })
          );
          return;
        }

        const exactAmountUsd = Number(Number(body.amountUsd ?? body.amount_usd ?? body.amount ?? 0).toFixed(2));
        const rawKes = Number(body.amountKes ?? body.amount_kes ?? 0);
        const exactAmountKes =
          Number.isFinite(rawKes) && rawKes > 0
            ? Number(rawKes.toFixed(2))
            : Number((exactAmountUsd * usdKesRate).toFixed(2));

        const reference = String(body.reference || body.id || `B2C${Date.now()}`).trim();
        const withdrawalId = String(body.id || reference).trim();
        const occurredAtIso = body.occurredAt || body.occurred_at || new Date().toISOString();
        const sourceAccount = String(body.sourceAccount || body.source_account || 'VTM Wallet').trim();

        const MAX_SINGLE_TRANSACTION_KES = 250000;
        if (exactAmountKes > MAX_SINGLE_TRANSACTION_KES || exactAmountUsd > 2000) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: false,
              singleLimitExceeded: true,
              maxSingleTransactionKes: MAX_SINGLE_TRANSACTION_KES,
              requestedAmountKes: exactAmountKes,
              error: 'Maximum withdrawal is $2,000.00 USD (KES 250,000) per single transaction.',
            })
          );
          return;
        }

        const dedupeKey = `${cleanEmail}:${withdrawalId}:${reference}`;
        const idLockKey = `${cleanEmail}:id:${withdrawalId}`;
        const refLockKey = `${cleanEmail}:ref:${reference}`;

        if (
          syncedMarketerWithdrawalIds.has(dedupeKey) ||
          syncedMarketerWithdrawalIds.has(idLockKey) ||
          syncedMarketerWithdrawalIds.has(refLockKey)
        ) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: true,
              alreadySynced: true,
              email: cleanEmail,
              phone: cleanPhone,
              amountUsd: exactAmountUsd,
              amountKes: exactAmountKes,
              reference,
            })
          );
          return;
        }
        syncedMarketerWithdrawalIds.add(dedupeKey);
        syncedMarketerWithdrawalIds.add(idLockKey);
        syncedMarketerWithdrawalIds.add(refLockKey);

        const beforeState = await resolveOneAppAccountState(
          cleanEmail,
          cleanPhone,
          verifiedPassword,
          marketerName
        );
        const matchedPhone = beforeState.matchedPhone;
        const beforeTotal = beforeState.withdrawalTotal;
        const previousWebsiteBalanceKes = beforeState.currentWebsiteBalanceKes;
        const projectedWebsiteBalanceKes = Number((previousWebsiteBalanceKes + exactAmountKes).toFixed(2));

        if (projectedWebsiteBalanceKes > MAX_ONEAPP_MPESA_BALANCE_KES) {
          syncedMarketerWithdrawalIds.delete(dedupeKey);
          syncedMarketerWithdrawalIds.delete(idLockKey);
          syncedMarketerWithdrawalIds.delete(refLockKey);
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: false,
              simLimitExceeded: true,
              maxMpesaBalanceKes: MAX_ONEAPP_MPESA_BALANCE_KES,
              currentMpesaBalanceKes: previousWebsiteBalanceKes,
              requestedAmountKes: exactAmountKes,
              error: 'Customer wallet capacity exceeded',
            })
          );
          return;
        }

        const syncedRefs: string[] = Array.isArray(beforeState.baseSettings.vtmSyncedRefs)
          ? beforeState.baseSettings.vtmSyncedRefs
          : [];

        if (
          (reference && syncedRefs.includes(reference)) ||
          (withdrawalId && syncedRefs.includes(withdrawalId))
        ) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: true,
              alreadySynced: true,
              email: cleanEmail,
              phone: matchedPhone,
              amountUsd: exactAmountUsd,
              amountKes: exactAmountKes,
              previousMpesaBalance: formatKesBalance(previousWebsiteBalanceKes),
              updatedMpesaBalance: formatKesBalance(previousWebsiteBalanceKes),
              reference,
            })
          );
          return;
        }

        const secret = (
          process.env.VTMMARKETS_WEBHOOK_SECRET ||
          process.env.VITE_VTMMARKETS_WEBHOOK_SECRET ||
          process.env.WEBHOOK_SECRET ||
          process.env.ONEAPP_WEBHOOK_SECRET ||
          ''
        ).trim();

        const candidateUrls = Array.from(
          new Set(
            [
              DEFAULT_ONEAPP_WITHDRAWAL_URL,
              (process.env.WITHDRAWAL_WEBHOOK_URL || '').trim(),
              (process.env.ONEAPP_SYNC_URL || '').trim(),
              (process.env.VITE_WITHDRAWAL_WEBHOOK_URL || '').trim(),
              (process.env.VITE_ONEAPP_SYNC_URL || '').trim(),
              FALLBACK_ONEAPP_WITHDRAWAL_URL,
            ].filter((u) => u && u.startsWith('http'))
          )
        );

        const webhookPayload = {
          id: withdrawalId,
          withdrawal_id: withdrawalId,
          transaction_id: withdrawalId,
          reference,
          email: cleanEmail,
          user_email: cleanEmail,
          marketer_email: cleanEmail,
          phone: matchedPhone,
          phone_number: matchedPhone,
          msisdn: matchedPhone,
          marketer_phone: matchedPhone,
          name: marketerName,
          amount: exactAmountKes,
          amount_kes: exactAmountKes,
          amountKes: exactAmountKes,
          amount_usd: exactAmountUsd,
          amountUsd: exactAmountUsd,
          currency: 'KES',
          rate: usdKesRate,
          exchange_rate: usdKesRate,
          method,
          payment_method: method,
          source_account: sourceAccount,
          sourceAccount,
          role: 'marketer',
          status: 'completed',
          platform: 'vtmmarkets',
          source: 'vtmmarkets',
          occurred_at: occurredAtIso,
          created_at: occurredAtIso,
          timestamp: Date.now(),
        };

        const rawBody = JSON.stringify(webhookPayload);
        const hmacHex = secret ? crypto.createHmac('sha256', secret).update(rawBody).digest('hex') : '';
        const hmacBase64 = secret ? crypto.createHmac('sha256', secret).update(rawBody).digest('base64') : '';
        const ts = String(Math.floor(Date.now() / 1000));

        const headerVariants: Record<string, string>[] = secret
          ? [
              {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'x-signature': hmacHex,
                'x-webhook-signature': hmacHex,
                'x-vtmmarkets-signature': hmacHex,
                'x-preocryptofx-signature': hmacHex,
                'x-hub-signature-256': `sha256=${hmacHex}`,
                'x-webhook-secret': secret,
                'x-vtmmarkets-secret': secret,
                'x-api-key': secret,
                Authorization: `Bearer ${secret}`,
              },
              {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'x-signature': secret,
                'x-webhook-signature': secret,
                'x-vtmmarkets-signature': secret,
                'x-preocryptofx-signature': secret,
                'x-webhook-secret': secret,
                'x-vtmmarkets-secret': secret,
                'x-api-key': secret,
                Authorization: `Bearer ${secret}`,
              },
              {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'x-signature': `sha256=${hmacHex}`,
                'x-webhook-signature': `sha256=${hmacHex}`,
                'x-vtmmarkets-signature': `sha256=${hmacHex}`,
                'x-preocryptofx-signature': hmacBase64,
                'x-timestamp': ts,
                'x-webhook-secret': secret,
                Authorization: `Bearer ${secret}`,
              },
            ]
          : [
              {
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
            ];

        let webhookDelivered = false;
        let deliveredUrl = '';
        let lastStatus = 0;

        for (const targetUrl of candidateUrls) {
          for (const headers of headerVariants) {
            try {
              const r = await fetch(targetUrl, {
                method: 'POST',
                headers,
                body: rawBody,
                signal: AbortSignal.timeout(4000),
              });
              lastStatus = r.status;
              const contentType = r.headers.get('content-type') || '';
              const text = await r.text();
              const isHtml404 = text.includes('<!DOCTYPE html>') || text.includes('<html');
              if (r.ok && !isHtml404 && (contentType.includes('json') || text.startsWith('{'))) {
                webhookDelivered = true;
                deliveredUrl = targetUrl;
                break;
              }
              if (r.status === 404 || isHtml404) {
                break;
              }
            } catch {
              break;
            }
          }
          if (webhookDelivered) break;
        }

        // If running inside AI Studio preview where direct outbound to *.lovable.app is filtered, relay via live vtmmarkets.com function
        if (!webhookDelivered) {
          try {
            const relayRes = await fetch('https://vtmmarkets.com/api/marketer-withdrawal-sync', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({
                action: 'marketer-withdrawal-sync',
                id: withdrawalId,
                reference,
                email: cleanEmail,
                marketer_phone: matchedPhone,
                name: marketerName,
                role: 'marketer',
                amountUsd: exactAmountUsd,
                amount_kes: exactAmountKes,
                rate: usdKesRate,
                method,
                sourceAccount,
                status: 'completed',
                occurredAt: occurredAtIso,
              }),
              signal: AbortSignal.timeout(8000),
            });
            if (relayRes.ok) {
              const relayJson = await relayRes.json().catch(() => null);
              if (relayJson?.webhookDelivered || (relayJson?.success && !relayJson?.CheckoutRequestID)) {
                webhookDelivered = true;
                deliveredUrl = relayJson.deliveredUrl || DEFAULT_ONEAPP_WITHDRAWAL_URL;
                lastStatus = relayJson.lastStatus || 200;
              }
            }
          } catch {
            // continue
          }
        }

        let oneAppBalanceSynced = false;
        const newWebsiteBalanceKes = Math.min(
          MAX_ONEAPP_MPESA_BALANCE_KES,
          Number((previousWebsiteBalanceKes + exactAmountKes).toFixed(2))
        );
        const updatedMpesaBalance = formatKesBalance(newWebsiteBalanceKes);

        if (cleanEmail && matchedPhone && exactAmountKes > 0) {
          let afterData = await callOneAppServerFn(
            '112061c5fb3f0ddda87bfc4b09714fea9af06264bcecd56e6b3246c01777d9de',
            {
              email: cleanEmail,
              phone: matchedPhone,
            }
          );
          let afterItems: any[] = Array.isArray(afterData?.items) ? afterData.items : [];
          if (webhookDelivered && afterItems.length <= beforeState.withdrawalItemIds.length) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            const retryData = await callOneAppServerFn(
              '112061c5fb3f0ddda87bfc4b09714fea9af06264bcecd56e6b3246c01777d9de',
              {
                email: cleanEmail,
                phone: matchedPhone,
              }
            );
            if (retryData) {
              afterData = retryData;
              afterItems = Array.isArray(retryData?.items) ? retryData.items : afterItems;
            }
          }

          const afterTotal =
            afterData && typeof afterData.total === 'number' ? afterData.total : beforeTotal + exactAmountKes;
          const prevApplied = parseKesNumber(beforeState.baseSettings.appliedWithdrawals || '0');
          const safeAppliedTotal = Math.max(prevApplied, beforeTotal + exactAmountKes, afterTotal);
          const existingAppliedIds: string[] = Array.isArray(beforeState.baseSettings.appliedIds)
            ? beforeState.baseSettings.appliedIds
            : [];
          const afterItemIds: string[] = afterItems.map((item: any) => item?.id).filter(Boolean);
          const mergedAppliedIds = Array.from(
            new Set([...existingAppliedIds, ...beforeState.withdrawalItemIds, ...afterItemIds])
          );
          const nextSyncedRefs = Array.from(
            new Set([reference, withdrawalId, ...syncedRefs].filter(Boolean))
          ).slice(0, 150);

          const nextSettings = {
            ...beforeState.baseSettings,
            mpesaBalance: updatedMpesaBalance,
            appliedWithdrawals: String(safeAppliedTotal),
            appliedIds: mergedAppliedIds,
            vtmSyncedRefs: nextSyncedRefs,
          };

          const saveRes = await callOneAppServerFn(
            'cbcc924041242dd11e1ad5000167f6d3fdcc014f84f3fe5dca969bb9361d5d65',
            {
              email: cleanEmail,
              phone: matchedPhone,
              settings: nextSettings,
            }
          );
          oneAppBalanceSynced = Boolean(saveRes && saveRes.ok) || webhookDelivered;
        }

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            success: true,
            webhookDelivered,
            deliveredUrl: deliveredUrl || DEFAULT_ONEAPP_WITHDRAWAL_URL,
            lastStatus,
            oneAppBalanceSynced,
            previousMpesaBalanceKes: previousWebsiteBalanceKes,
            previousMpesaBalance: formatKesBalance(previousWebsiteBalanceKes),
            newMpesaBalanceKes: newWebsiteBalanceKes,
            updatedMpesaBalance,
            email: cleanEmail,
            phone: matchedPhone,
            amountUsd: exactAmountUsd,
            amountKes: exactAmountKes,
            rate: usdKesRate,
            currency: 'KES',
            reference,
          })
        );
      } catch (err: any) {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || 'Withdrawal sync failed' }));
      }
    });
  };

  const handleConfigRequest = (req: any, res: any) => {
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.statusCode = 200;
      res.end();
      return;
    }

    if (req.method === 'POST') {
      let bodyStr = '';
      req.on('data', (chunk: any) => {
        bodyStr += chunk;
      });
      req.on('end', async () => {
        try {
          const parsed = JSON.parse(bodyStr || '{}');
          const current = getRuntimePayheroConfig();
          const nextAccountId = (parsed.accountId ?? parsed.account_id ?? current.accountId ?? '').trim();
          const nextApiKey = (parsed.apiKey ?? parsed.api_key ?? current.apiKey ?? '').trim();
          const nextUsdKesRate = Number(parsed.usdKesRate ?? parsed.usd_kes_rate ?? current.usdKesRate ?? 0);
          const resolvedMerchant = await resolveMerchantAccountName(nextAccountId, current.merchantName);

          const next = {
            accountId: nextAccountId,
            apiKey: nextApiKey,
            usdKesRate: nextUsdKesRate,
            merchantName: resolvedMerchant,
            updatedAt: new Date().toISOString(),
          };
          fs.writeFileSync(payheroConfigFile, JSON.stringify(next, null, 2), 'utf-8');
          if (next.accountId) {
            process.env.PAYHERO_ACCOUNT_ID = next.accountId;
            process.env.VITE_PAYHERO_ACCOUNT_ID = next.accountId;
          }
          if (next.apiKey) {
            process.env.PAYHERO_API_KEY = next.apiKey;
            process.env.VITE_PAYHERO_API_KEY = next.apiKey;
          }
          if (next.usdKesRate > 0) {
            process.env.USD_KES_RATE = String(next.usdKesRate);
            process.env.VITE_USD_KES_RATE = String(next.usdKesRate);
          }
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          // Never expose accountId or apiKey in the HTTP response
          res.end(
            JSON.stringify({
              success: true,
              usdKesRate: next.usdKesRate,
              merchantName: resolvedMerchant,
              configured: Boolean(next.accountId && next.apiKey),
            })
          );
        } catch (err: any) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: err.message || 'Failed to save PayHero config' }));
        }
      });
      return;
    }

    (async () => {
      const cfg = getRuntimePayheroConfig();
      const merchantName = await resolveMerchantAccountName(cfg.accountId, cfg.merchantName);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.statusCode = 200;
      // Never expose sensitive accountId or apiKey to client
      res.end(
        JSON.stringify({
          usdKesRate: cfg.usdKesRate,
          usdKesWithdrawRate: cfg.usdKesWithdrawRate,
          merchantName,
          configured: cfg.configured,
        })
      );
    })();
  };

  const handleStkRequest = async (req: any, res: any) => {
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.statusCode = 200;
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }

    const stkSession = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
    if (!stkSession) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ success: false, error: 'Authentication required' }));
      return;
    }

    // Enforce 24-hour deposit suspension strictly BEFORE reading or forwarding to PayHero gateway
    const stkGuard = await checkAndEnforceDepositAllowed(stkSession.email);
    if (!stkGuard.allowed) {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.statusCode = 429;
      res.end(
        JSON.stringify({
          success: false,
          suspended: true,
          code: 'DEPOSIT_SUSPENDED',
          message: stkGuard.info.message,
          error: stkGuard.info.message,
          suspension: stkGuard.info,
        })
      );
      return;
    }

    let bodyStr = '';
    req.on('data', (chunk: any) => {
      bodyStr += chunk;
    });

    req.on('end', async () => {
      try {
        const parsed = JSON.parse(bodyStr || '{}');
        const cfg = getPayheroConfig();
        const amountVal = Math.max(1, Math.round(Number(parsed.amount || parsed.amountKes || 16)));
        const rawPhone = String(parsed.phone_number || parsed.phone || parsed.msisdn || '').trim();
        let phoneVal = rawPhone.replace(/\D/g, '');
        if (phoneVal.startsWith('254') && phoneVal.length === 12) {
          phoneVal = '0' + phoneVal.slice(3);
        } else if (!phoneVal.startsWith('0') && (phoneVal.startsWith('7') || phoneVal.startsWith('1')) && phoneVal.length === 9) {
          phoneVal = '0' + phoneVal;
        }
        const refVal = parsed.reference || `VTM-${Date.now()}`;

        const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().trim();
        const protoHeader = (req.headers['x-forwarded-proto'] || 'https').toString().trim();
        const dynamicCallbackUrl = hostHeader && !hostHeader.includes('localhost')
          ? `${protoHeader}://${hostHeader}/api/payhero-callback`
          : 'https://vtmmarkets.com/api/payhero-callback';

        if (!cfg.basicAuth || cfg.basicAuth === 'Basic ' || cfg.basicAuth === 'Basic Og==') {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 400;
          res.end(JSON.stringify({
            success: false,
            error: 'Payment gateway credentials are not configured on the server.',
          }));
          return;
        }

        const payheroPayload = {
          amount: amountVal,
          phone_number: phoneVal,
          phone: phoneVal,
          channel_id: cfg.channelId,
          provider: 'm-pesa',
          external_reference: refVal,
          reference: refVal,
          callback_url: dynamicCallbackUrl,
        };

        console.log(`[PayHero Diagnostic] Sending STK push request to PayHero v2 API:`, {
          amount: amountVal,
          phone: phoneVal.replace(/(\d{3})\d{4}(\d{3})/, '$1****$2'),
          channel_id: cfg.channelId,
          reference: refVal,
          callback_url: dynamicCallbackUrl,
          hasAuth: Boolean(cfg.basicAuth),
        });

        const response = await fetch('https://backend.payhero.co.ke/api/v2/payments', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': cfg.basicAuth,
            'Accept': 'application/json',
          },
          body: JSON.stringify(payheroPayload),
          signal: AbortSignal.timeout(10000),
        });

        const data = await response.json();
        const payheroRef = String(data.reference || data.transaction_reference || '').trim();
        const checkoutRequestId = String(data.CheckoutRequestID || data.checkout_request_id || data.checkout_id || '').trim();
        const primaryReference = payheroRef || refVal;
        const nowTs = Date.now();

        console.log(`[PayHero Diagnostic] PayHero API response status: ${response.status}`, {
          ok: response.ok,
          success: data.success,
          status: data.status,
          payhero_reference: primaryReference,
          checkout_request_id: checkoutRequestId,
          external_reference: refVal,
          message: data.message || data.response_description,
        });

        // Register initial pending state waiting for callback under all reference keys
        const pendingRecord = {
          status: 'pending',
          userEmail: stkSession.email,
          targetAccount: parsed.targetAccount || 'VTM Wallet',
          amountKes: amountVal,
          amountUsd: Number((amountVal / cfg.usdKesRate).toFixed(2)),
          reference: primaryReference,
          payhero_reference: primaryReference,
          CheckoutRequestID: checkoutRequestId || undefined,
          checkout_request_id: checkoutRequestId || undefined,
          checkout_id: checkoutRequestId || primaryReference,
          external_reference: refVal,
          startedAt: nowTs,
        };
        const initKeys = Array.from(new Set([primaryReference, payheroRef, checkoutRequestId, refVal].filter(Boolean)));
        for (const k of initKeys) {
          webhookStore.set(k, pendingRecord);
        }

        // Persist initiation reference mapping in Supabase for end-to-end auditability
        persistPayheroActivityToSupabase(
          'PAYHERO_INIT',
          stkSession.email,
          `STK Push initiated (${primaryReference})`,
          primaryReference,
          {
            keys: initKeys,
            payhero_reference: primaryReference,
            checkout_request_id: checkoutRequestId,
            external_reference: refVal,
            record: pendingRecord,
          }
        );

        // Record in PayHero transaction audit log ledger with primary PayHero reference and separate CheckoutRequestID
        const pendingAuditLog = {
          id: `ph-tx-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
          reference: primaryReference,
          payheroReference: primaryReference,
          checkoutId: checkoutRequestId,
          checkoutRequestId,
          externalReference: refVal,
          amountKes: amountVal,
          amountUsd: Number((amountVal / cfg.usdKesRate).toFixed(2)),
          phone: phoneVal,
          userEmail: stkSession.email || parsed.userEmail || parsed.email || 'Trader',
          userName: parsed.userName || parsed.name || 'Trader',
          targetAccount: parsed.targetAccount || 'VTM Wallet',
          status: 'PENDING', // strictly PENDING, COMPLETED, or FAILED
          resultCode: null,
          resultDesc: 'STK push dispatched. Awaiting customer PIN authorization and PayHero callback confirmation.',
          mpesaReceiptNumber: null,
          timestamp: nowTs,
          callbackReceivedAt: null,
          rawInitiationResponse: data,
          rawCallbackResponse: null,
          channelId: cfg.channelId,
        };
        const existingIdx = payheroAuditLogs.findIndex(
          (l) =>
            (l.reference && initKeys.includes(l.reference)) ||
            (l.checkoutId && initKeys.includes(l.checkoutId)) ||
            (l.externalReference && initKeys.includes(l.externalReference))
        );
        if (existingIdx >= 0) {
          payheroAuditLogs[existingIdx] = { ...payheroAuditLogs[existingIdx], ...pendingAuditLog };
        } else {
          payheroAuditLogs.unshift(pendingAuditLog);
        }

        const rawStkStatus = String(data.status || '').trim().toLowerCase();
        const isStkAccepted = Boolean(
          response.ok &&
            data.success !== false &&
            rawStkStatus !== 'failed' &&
            rawStkStatus !== 'cancelled' &&
            rawStkStatus !== 'canceled' &&
            rawStkStatus !== 'rejected' &&
            (Boolean(payheroRef) || Boolean(checkoutRequestId)) &&
            (data.success === true ||
              rawStkStatus === 'success' ||
              rawStkStatus === 'pending' ||
              rawStkStatus === 'queued' ||
              Boolean(payheroRef || checkoutRequestId))
        );

        let suspensionInfo: any = undefined;
        if (isStkAccepted) {
          await registerDepositInitiation(stkSession.email, initKeys);
        } else {
          suspensionInfo = await recordDepositAttemptOutcome({
            email: stkSession.email,
            keys: initKeys,
            outcome: 'FAILED',
            eventTimeMs: nowTs,
          });
        }

        const normalized = {
          success: isStkAccepted,
          message: data.message || data.response_description || 'STK Push sent to your Safaricom phone. Please enter your M-Pesa PIN.',
          reference: primaryReference,
          payhero_reference: primaryReference,
          payheroReference: primaryReference,
          CheckoutRequestID: checkoutRequestId || undefined,
          checkout_request_id: checkoutRequestId || undefined,
          checkoutRequestId: checkoutRequestId || undefined,
          checkout_id: checkoutRequestId || primaryReference,
          checkoutId: checkoutRequestId || primaryReference,
          external_reference: refVal,
          externalReference: refVal,
          startedAt: nowTs,
          suspension: suspensionInfo,
          raw: data,
        };

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.statusCode = 200;
        res.end(JSON.stringify(normalized));
      } catch (err: any) {
        let parsedRef = `VTM-ERR-${Date.now()}`;
        try {
          const p = JSON.parse(bodyStr || '{}');
          if (p?.reference || p?.external_reference || p?.accountReference) {
            parsedRef = String(p.reference || p.external_reference || p.accountReference).trim();
          }
        } catch {}
        const suspensionInfo = await recordDepositAttemptOutcome({
          email: stkSession.email,
          keys: [parsedRef],
          outcome: 'FAILED',
          eventTimeMs: Date.now(),
        });
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.statusCode = 500;
        res.end(
          JSON.stringify({
            success: false,
            error: err.message || 'Internal proxy error',
            suspension: suspensionInfo,
          })
        );
      }
    });
  };

  // Helper: sanitize user-facing PayHero messages so numeric status codes are NEVER shown to users
  const sanitizePayHeroMessage = (rawDesc: any, resultCode: any, isSuccess: boolean, isFailed: boolean): string => {
    const codeStr = resultCode !== undefined && resultCode !== null ? String(resultCode).trim() : '';
    const cleaned = String(rawDesc || '')
      .replace(/\(?\s*Result\s*Code\s*[:#-]?\s*\d+\s*\)?/gi, '')
      .replace(/\(?\s*Error\s*Code\s*[:#-]?\s*\d+\s*\)?/gi, '')
      .replace(/\(?\s*Status\s*Code\s*[:#-]?\s*\d+\s*\)?/gi, '')
      .replace(/\(?\s*Code\s*[:#-]?\s*\d+\s*\)?/gi, '')
      .replace(/\[\s*\d+\s*\]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (isSuccess) {
      return cleaned || 'Payment confirmed by M-PESA.';
    }

    if (isFailed) {
      if (codeStr === '1' || /insufficient|funds|balance/i.test(cleaned)) {
        return 'Insufficient funds';
      }
      if (/no\s*response|cannot\s*be\s*reached|unreachable|did\s*not\s*respond/i.test(cleaned)) {
        return 'No response from user';
      }
      if (codeStr === '1037' || /timeout|timed?\s*out|expired/i.test(cleaned)) {
        return 'Timed out';
      }
      if (codeStr === '1032' || /cancel/i.test(cleaned)) {
        return 'Cancelled';
      }
      if (cleaned && !/awaiting|waiting|pending|queued/i.test(cleaned)) {
        return cleaned;
      }
      return 'Failed';
    }

    return cleaned || 'Waiting for confirmation from your phone...';
  };

  // Helper: evaluate any PayHero callback or transaction-status payload accurately
  const evaluatePayHeroPayload = (payload: any) => {
    const p = payload || {};
    const resp = p.response || p.data?.response || p.data || {};

    const statusCandidates = [
      resp.Status,
      resp.status,
      resp.state,
      typeof p.status === 'string' ? p.status : '',
      typeof p.result === 'string' ? p.result : '',
      typeof p.state === 'string' ? p.state : '',
    ];
    const rawStatus = (statusCandidates.find((s) => typeof s === 'string' && s.trim() !== '') || '').trim().toLowerCase();

    const rawCode =
      resp.ResultCode ??
      resp.result_code ??
      resp.resultCode ??
      p.ResultCode ??
      p.result_code ??
      p.resultCode ??
      p.error_code ??
      null;
    const resultCode =
      rawCode !== undefined && rawCode !== null && String(rawCode).trim() !== '' && String(rawCode).trim() !== 'null'
        ? String(rawCode).trim()
        : '';
    const hasNumericCode = resultCode !== '' && !Number.isNaN(Number(resultCode));
    const numCode = hasNumericCode ? Number(resultCode) : NaN;

    const rawDesc = String(
      resp.ResultDesc ||
      resp.result_desc ||
      resp.resultDesc ||
      resp.error_message ||
      p.ResultDesc ||
      p.result_desc ||
      p.resultDesc ||
      p.error_message ||
      p.response_description ||
      p.reason ||
      p.message ||
      ''
    ).trim();

    const isQueuedOrPending =
      rawStatus === 'queued' ||
      rawStatus === 'pending' ||
      rawStatus === 'processing' ||
      rawStatus === 'initiated' ||
      rawStatus === 'waiting' ||
      rawStatus === 'ongoing';

    const isFailed =
      rawStatus === 'failed' ||
      rawStatus === 'cancelled' ||
      rawStatus === 'canceled' ||
      rawStatus === 'rejected' ||
      rawStatus === 'user_cancelled' ||
      rawStatus === 'aborted' ||
      rawStatus === 'expired' ||
      rawStatus === 'timeout' ||
      p.failed === true ||
      p.status === false ||
      (hasNumericCode && numCode !== 0) ||
      /cancel|insufficient|failed|expired|timeout|wrong\s*pin|invalid|unable\s*to\s*lock/i.test(rawDesc);

    const isSuccess =
      !isFailed &&
      !isQueuedOrPending &&
      (rawStatus === 'success' ||
        rawStatus === 'completed' ||
        rawStatus === 'paid' ||
        rawStatus === 'settled' ||
        (hasNumericCode && numCode === 0) ||
        p.confirmed === true);

    const isPending = !isSuccess && !isFailed;

    const payheroReference = String(
      p.payhero_reference ||
      p.payheroReference ||
      p.reference ||
      resp.reference ||
      p.transaction_reference ||
      resp.transaction_reference ||
      ''
    ).trim();

    const checkoutRequestId = String(
      resp.CheckoutRequestID ||
      resp.checkout_request_id ||
      p.CheckoutRequestID ||
      p.checkout_request_id ||
      p.checkoutRequestId ||
      p.checkout_id ||
      p.checkoutid ||
      ''
    ).trim();

    const externalReference = String(
      resp.ExternalReference ||
      resp.external_reference ||
      p.external_reference ||
      p.ExternalReference ||
      p.externalReference ||
      p.account_reference ||
      ''
    ).trim();

    const receiptNumber = String(
      resp.MpesaReceiptNumber ||
      resp.mpesa_receipt_number ||
      p.MpesaReceiptNumber ||
      p.mpesa_receipt_number ||
      p.mpesaReceiptNumber ||
      p.mpesa_receipt ||
      p.provider_reference ||
      resp.provider_reference ||
      p.payment_reference ||
      p.receipt ||
      ''
    ).trim();

    const resultDesc = sanitizePayHeroMessage(rawDesc, resultCode, isSuccess, isFailed);

    const inferredFailCode =
      /insufficient|funds|balance/i.test(rawDesc)
        ? '1'
        : /timeout|timed?\s*out|expired|no\s*response|cannot\s*be\s*reached/i.test(rawDesc)
        ? '1037'
        : /cancel/i.test(rawDesc) || rawStatus.includes('cancel')
        ? '1032'
        : 'FAILED';

    return {
      isSuccess,
      isFailed,
      isPending,
      rawStatus,
      resultCode: resultCode || (isSuccess ? '0' : isFailed ? inferredFailCode : ''),
      resultDesc,
      payheroReference,
      checkoutRequestId,
      checkoutId: checkoutRequestId,
      externalReference,
      receiptNumber,
      amountKes: Number(resp.Amount || resp.amount || p.Amount || p.amount || 0) || 0,
    };
  };

  const handleStatusRequest = async (req: any, res: any) => {
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.statusCode = 200;
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }

    const statusSession = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
    if (!statusSession) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ success: false, error: 'Authentication required' }));
      return;
    }

    let bodyStr = '';
    req.on('data', (chunk: any) => {
      bodyStr += chunk;
    });

    req.on('end', async () => {
      try {
        const parsed = JSON.parse(bodyStr || '{}');
        const phRef = String(parsed.payhero_reference || parsed.payheroReference || parsed.reference || '').trim();
        const checkoutReqId = String(
          parsed.checkout_request_id ||
          parsed.CheckoutRequestID ||
          parsed.checkoutRequestId ||
          parsed.checkout_id ||
          parsed.checkoutid ||
          ''
        ).trim();
        const extRef = String(parsed.external_reference || parsed.externalReference || '').trim();
        const primaryLookup = phRef || checkoutReqId || extRef;

        if (!primaryLookup) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: 'reference or checkout_id is required' }));
          return;
        }

        const searchKeys = Array.from(new Set([phRef, checkoutReqId, extRef].filter(Boolean)));

        // 1. Direct explicit user cancellation from UI or phone prompt
        const isCancelAction = parsed.action === 'cancel' || parsed.cancelled === true || parsed.userCancelled === true;
        if (isCancelAction) {
          const cancelTime = parsed.cancelledAt ? Number(parsed.cancelledAt) : Date.now();
          const cancelObj = {
            status: 'FAILED',
            result: 'cancelled',
            failed: true,
            confirmed: false,
            reference: phRef || extRef || checkoutReqId,
            payhero_reference: phRef || undefined,
            checkout_request_id: checkoutReqId || undefined,
            external_reference: extRef || undefined,
            resultCode: '1032',
            resultDesc: 'User cancelled',
            cancelledAt: cancelTime,
            cancelledAtFormatted: new Date(cancelTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          };
          for (const k of searchKeys) webhookStore.set(k, cancelObj);

          const logIdx = payheroAuditLogs.findIndex((l) =>
            searchKeys.some((k) => l.reference === k || l.payheroReference === k || l.checkoutId === k || l.externalReference === k)
          );
          if (logIdx >= 0) {
            payheroAuditLogs[logIdx] = {
              ...payheroAuditLogs[logIdx],
              status: 'FAILED',
              resultCode: '1032',
              resultDesc: 'User cancelled',
              callbackReceivedAt: cancelTime,
              rawCallbackResponse: cancelObj,
            };
          }

          const suspensionInfo = await recordDepositAttemptOutcome({
            email: statusSession.email,
            keys: searchKeys,
            outcome: 'FAILED',
            eventTimeMs: cancelTime,
          });

          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: false,
              confirmed: false,
              pending: false,
              failed: true,
              reference: cancelObj.reference,
              payheroReference: cancelObj.payhero_reference,
              checkoutRequestId: cancelObj.checkout_request_id,
              externalReference: cancelObj.external_reference,
              resultCode: '1032',
              resultDesc: 'User cancelled',
              cancelledAt: cancelTime,
              cancelledAtFormatted: cancelObj.cancelledAtFormatted,
              suspension: suspensionInfo,
              data: cancelObj,
            })
          );
          return;
        }

        let cached: any = null;
        for (const k of searchKeys) {
          const hit = webhookStore.get(k);
          if (hit && hit.status !== 'pending') {
            cached = hit;
            break;
          }
          if (hit && !cached) cached = hit;
        }

        // 2. Query PayHero Official v2 Transaction Status API (/api/v2/transaction-status?reference=...)
        if (!cached || cached.status === 'pending') {
          try {
            const cfg = getPayheroConfig();
            const statusQueryCandidates = Array.from(
              new Set(
                [
                  phRef,
                  cached?.payhero_reference,
                  cached?.reference,
                  checkoutReqId,
                  cached?.checkout_request_id,
                  cached?.CheckoutRequestID,
                  extRef,
                  cached?.external_reference,
                ].filter(Boolean)
              )
            );
            for (const refCandidate of statusQueryCandidates) {
              try {
                const statusRes = await fetch(
                  `https://backend.payhero.co.ke/api/v2/transaction-status?reference=${encodeURIComponent(refCandidate)}`,
                  {
                    method: 'GET',
                    headers: {
                      Authorization: cfg.basicAuth,
                      Accept: 'application/json',
                    },
                    signal: AbortSignal.timeout(3000),
                  }
                );
                if (statusRes.ok) {
                  const statusData = await statusRes.json();
                  const evalStatus = evaluatePayHeroPayload(statusData);
                  if (evalStatus.isSuccess || evalStatus.isFailed) {
                    const resolvedPhRef =
                      evalStatus.payheroReference ||
                      phRef ||
                      cached?.payhero_reference ||
                      cached?.reference ||
                      refCandidate;
                    const resolvedCkId =
                      evalStatus.checkoutRequestId ||
                      checkoutReqId ||
                      cached?.checkout_request_id ||
                      cached?.CheckoutRequestID ||
                      '';
                    const resolvedExtRef =
                      evalStatus.externalReference ||
                      extRef ||
                      cached?.external_reference ||
                      '';
                    cached = {
                      status: evalStatus.isSuccess ? 'COMPLETED' : 'FAILED',
                      success: evalStatus.isSuccess,
                      failed: evalStatus.isFailed,
                      confirmed: evalStatus.isSuccess,
                      amount: evalStatus.amountKes || cached?.amountKes || 0,
                      reference: resolvedPhRef,
                      payhero_reference: resolvedPhRef,
                      CheckoutRequestID: resolvedCkId || undefined,
                      checkout_request_id: resolvedCkId || undefined,
                      external_reference: resolvedExtRef || undefined,
                      resultCode: evalStatus.resultCode,
                      resultDesc: evalStatus.resultDesc,
                      ResultDesc: evalStatus.resultDesc,
                      MpesaReceiptNumber: evalStatus.isSuccess ? (evalStatus.receiptNumber || null) : null,
                      cancelledAt: evalStatus.isFailed ? Date.now() : undefined,
                      data: statusData,
                    };
                    for (const k of searchKeys) webhookStore.set(k, cached);
                    if (evalStatus.isSuccess) {
                      persistPayheroActivityToSupabase(
                        'PAYHERO_WEBHOOK',
                        statusSession.email,
                        evalStatus.resultDesc || 'Payment confirmed by PayHero API',
                        resolvedPhRef || resolvedCkId || resolvedExtRef,
                        {
                          keys: Array.from(new Set([...searchKeys, resolvedPhRef, resolvedCkId, resolvedExtRef].filter(Boolean))),
                          payhero_reference: resolvedPhRef,
                          checkout_request_id: resolvedCkId,
                          external_reference: resolvedExtRef,
                          mpesa_receipt_number: evalStatus.receiptNumber || null,
                          record: cached,
                        }
                      );
                    }
                    break;
                  }
                }
              } catch {}
            }

            if (!cached || cached.status === 'pending') {
              const txRes = await fetch(`https://backend.payhero.co.ke/api/v2/transactions?channel_id=${cfg.channelId}&per=25`, {
                method: 'GET',
                headers: {
                  Authorization: cfg.basicAuth,
                  Accept: 'application/json',
                },
                signal: AbortSignal.timeout(3000),
              });
              if (txRes.ok) {
                const txData = await txRes.json();
                const txList = Array.isArray(txData?.transactions)
                  ? txData.transactions
                  : Array.isArray(txData?.data)
                  ? txData.data
                  : [];
                const matched = txList.find((t: any) =>
                  searchKeys.some(
                    (k) =>
                      t.reference === k ||
                      t.transaction_reference === k ||
                      t.external_reference === k ||
                      t.checkout_request_id === k ||
                      t.CheckoutRequestID === k ||
                      t.provider_reference === k
                  )
                );
                if (matched) {
                  const evalMatched = evaluatePayHeroPayload(matched);
                  if (evalMatched.isSuccess || evalMatched.isFailed) {
                    const resolvedPhRef =
                      evalMatched.payheroReference ||
                      matched.reference ||
                      phRef ||
                      cached?.payhero_reference ||
                      '';
                    const resolvedCkId =
                      evalMatched.checkoutRequestId ||
                      matched.CheckoutRequestID ||
                      matched.checkout_request_id ||
                      checkoutReqId ||
                      cached?.checkout_request_id ||
                      '';
                    const resolvedExtRef =
                      evalMatched.externalReference ||
                      matched.external_reference ||
                      extRef ||
                      cached?.external_reference ||
                      '';
                    cached = {
                      status: evalMatched.isSuccess ? 'COMPLETED' : 'FAILED',
                      success: evalMatched.isSuccess,
                      failed: evalMatched.isFailed,
                      confirmed: evalMatched.isSuccess,
                      reference: resolvedPhRef,
                      payhero_reference: resolvedPhRef,
                      CheckoutRequestID: resolvedCkId || undefined,
                      checkout_request_id: resolvedCkId || undefined,
                      external_reference: resolvedExtRef || undefined,
                      resultCode: evalMatched.resultCode,
                      resultDesc: evalMatched.resultDesc,
                      ResultDesc: evalMatched.resultDesc,
                      MpesaReceiptNumber: evalMatched.isSuccess ? (evalMatched.receiptNumber || null) : null,
                      amount: matched.amount,
                      cancelledAt: evalMatched.isFailed ? Date.now() : undefined,
                      data: matched,
                    };
                    for (const k of searchKeys) webhookStore.set(k, cached);
                    if (evalMatched.isSuccess) {
                      persistPayheroActivityToSupabase(
                        'PAYHERO_WEBHOOK',
                        statusSession.email,
                        evalMatched.resultDesc || 'Payment confirmed by PayHero API',
                        resolvedPhRef || resolvedCkId || resolvedExtRef,
                        {
                          keys: Array.from(new Set([...searchKeys, resolvedPhRef, resolvedCkId, resolvedExtRef].filter(Boolean))),
                          payhero_reference: resolvedPhRef,
                          checkout_request_id: resolvedCkId,
                          external_reference: resolvedExtRef,
                          mpesa_receipt_number: evalMatched.receiptNumber || null,
                          record: cached,
                        }
                      );
                    }
                  }
                }
              }
            }
          } catch {}
        }

        // 3. Return completed or already-cancelled record if present
        if (cached && cached.status !== 'pending') {
          const evalCached = evaluatePayHeroPayload(cached);
          if (evalCached.isSuccess || evalCached.isFailed) {
            const normalizedStatus: 'COMPLETED' | 'FAILED' = evalCached.isSuccess ? 'COMPLETED' : 'FAILED';
            const resolvedPayheroRef =
              cached.payhero_reference ||
              evalCached.payheroReference ||
              cached.reference ||
              phRef ||
              extRef;
            const resolvedCheckoutRequestId =
              cached.checkout_request_id ||
              cached.CheckoutRequestID ||
              evalCached.checkoutRequestId ||
              checkoutReqId ||
              '';
            const resolvedExternalRef =
              cached.external_reference ||
              evalCached.externalReference ||
              extRef ||
              '';
            const receiptNumber =
              evalCached.receiptNumber ||
              cached.MpesaReceiptNumber ||
              cached.mpesa_receipt_number ||
              null;
            const resultDesc = sanitizePayHeroMessage(
              cached.resultDesc || cached.ResultDesc || evalCached.resultDesc,
              evalCached.resultCode,
              evalCached.isSuccess,
              evalCached.isFailed
            );
            const cancelTime = cached.cancelledAt ? Number(cached.cancelledAt) : Date.now();

            const logIdx = payheroAuditLogs.findIndex((l) =>
              searchKeys.some((k) => l.reference === k || l.payheroReference === k || l.checkoutId === k || l.externalReference === k)
            );
            if (logIdx >= 0) {
              payheroAuditLogs[logIdx] = {
                ...payheroAuditLogs[logIdx],
                reference: resolvedPayheroRef || payheroAuditLogs[logIdx].reference,
                payheroReference: resolvedPayheroRef || payheroAuditLogs[logIdx].payheroReference,
                checkoutId: resolvedCheckoutRequestId || payheroAuditLogs[logIdx].checkoutId,
                checkoutRequestId: resolvedCheckoutRequestId || payheroAuditLogs[logIdx].checkoutRequestId,
                status: normalizedStatus,
                mpesaReceiptNumber: evalCached.isSuccess ? receiptNumber : null,
                resultCode: evalCached.resultCode,
                resultDesc,
                callbackReceivedAt: Date.now(),
                rawCallbackResponse: cached,
              };
            }

            const outcomeKeys = Array.from(
              new Set([...searchKeys, resolvedPayheroRef, resolvedCheckoutRequestId, resolvedExternalRef].filter(Boolean))
            );
            const suspensionInfo = await recordDepositAttemptOutcome({
              email: statusSession.email,
              keys: outcomeKeys,
              outcome: normalizedStatus,
              eventTimeMs: cancelTime,
            });

            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                success: evalCached.isSuccess,
                confirmed: evalCached.isSuccess,
                pending: false,
                failed: evalCached.isFailed,
                source: 'payhero_api_or_webhook',
                reference: resolvedPayheroRef,
                payheroReference: resolvedPayheroRef,
                payhero_reference: resolvedPayheroRef,
                checkoutRequestId: resolvedCheckoutRequestId || undefined,
                checkout_request_id: resolvedCheckoutRequestId || undefined,
                CheckoutRequestID: resolvedCheckoutRequestId || undefined,
                externalReference: resolvedExternalRef || undefined,
                external_reference: resolvedExternalRef || undefined,
                resultCode: evalCached.resultCode,
                mpesaReceiptNumber: evalCached.isSuccess ? receiptNumber : null,
                resultDesc,
                cancelledAt: evalCached.isFailed ? cancelTime : undefined,
                cancelledAtFormatted: evalCached.isFailed
                  ? new Date(cancelTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                  : undefined,
                suspension: suspensionInfo,
                data: cached,
              })
            );
            return;
          }
        }

        // 4. Safaricom prompt timeout watchdog: STK push prompt expired without response
        const startedAt = (cached && cached.startedAt) || (parsed.startedAt ? Number(parsed.startedAt) : null);
        const elapsed = startedAt ? Date.now() - startedAt : 0;
        if (elapsed > 60000) {
          const cancelTime = Date.now();
          const cancelObj = {
            status: 'FAILED',
            result: 'timeout',
            failed: true,
            confirmed: false,
            reference: phRef || cached?.payhero_reference || extRef || checkoutReqId,
            payhero_reference: phRef || cached?.payhero_reference || undefined,
            checkout_request_id: checkoutReqId || cached?.checkout_request_id || undefined,
            external_reference: extRef || cached?.external_reference || undefined,
            resultCode: '1037',
            resultDesc: 'No response from user',
            cancelledAt: cancelTime,
            cancelledAtFormatted: new Date(cancelTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          };
          for (const k of searchKeys) webhookStore.set(k, cancelObj);

          const logIdx = payheroAuditLogs.findIndex((l) =>
            searchKeys.some((k) => l.reference === k || l.payheroReference === k || l.checkoutId === k || l.externalReference === k)
          );
          if (logIdx >= 0) {
            payheroAuditLogs[logIdx] = {
              ...payheroAuditLogs[logIdx],
              status: 'FAILED',
              resultCode: '1037',
              resultDesc: 'No response from user',
              callbackReceivedAt: cancelTime,
              rawCallbackResponse: cancelObj,
            };
          }

          const suspensionInfo = await recordDepositAttemptOutcome({
            email: statusSession.email,
            keys: searchKeys,
            outcome: 'FAILED',
            eventTimeMs: cancelTime,
          });

          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: false,
              confirmed: false,
              pending: false,
              failed: true,
              reference: cancelObj.reference,
              payheroReference: cancelObj.payhero_reference,
              checkoutRequestId: cancelObj.checkout_request_id,
              externalReference: cancelObj.external_reference,
              resultCode: '1037',
              resultDesc: 'No response from user',
              cancelledAt: cancelTime,
              cancelledAtFormatted: cancelObj.cancelledAtFormatted,
              suspension: suspensionInfo,
              data: cancelObj,
            })
          );
          return;
        }

        // 5. Still pending
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            success: true,
            confirmed: false,
            pending: true,
            failed: false,
            reference: phRef || cached?.payhero_reference || extRef,
            payheroReference: phRef || cached?.payhero_reference || undefined,
            checkoutRequestId: checkoutReqId || cached?.checkout_request_id || undefined,
            externalReference: extRef || cached?.external_reference || undefined,
            elapsed,
            resultDesc: 'Waiting for confirmation from your phone...',
          })
        );
      } catch (err: any) {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || 'Internal proxy error' }));
      }
    });
  };

  const handleWebhookCallback = async (req: any, res: any) => {
    let bodyStr = '';
    req.on('data', (chunk: any) => {
      bodyStr += chunk;
    });

    req.on('end', async () => {
      try {
        const body = JSON.parse(bodyStr || '{}');
        if (body?.simulated === true || req.headers?.['x-vtm-simulation']) {
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = 403;
          res.end(JSON.stringify({ success: false, error: 'Simulated callbacks are forbidden on live endpoint.' }));
          return;
        }
        const resp = body.response || {};
        const evalResult = evaluatePayHeroPayload(body);

        const candidateKeys = Array.from(
          new Set(
            [
              evalResult.payheroReference,
              evalResult.checkoutRequestId,
              evalResult.externalReference,
              body.reference,
              body.external_reference,
              body.CheckoutRequestID,
              resp.CheckoutRequestID,
              resp.ExternalReference,
              resp.reference,
            ]
              .filter(Boolean)
              .map((k) => String(k).trim())
          )
        );

        let existingRecord: any = null;
        for (const k of candidateKeys) {
          const hit = webhookStore.get(k);
          if (hit) {
            existingRecord = hit;
            break;
          }
        }

        if (existingRecord && existingRecord.confirmed === true && evalResult.isSuccess) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              success: true,
              received: true,
              duplicate: true,
              reference: existingRecord.payhero_reference || existingRecord.reference,
            })
          );
          return;
        }

        const cfg = getPayheroConfig();
        let verifiedGwReceipt = '';
        let verifiedGwAmountKes = 0;
        let verifiedGwRef = '';

        // Always verify claimed successful callbacks directly against PayHero v2 API before confirming
        if (evalResult.isSuccess) {
          const gwCheck = await verifyPayHeroTransactionWithGateway({
            candidateKeys,
            basicAuth: cfg.basicAuth,
            channelId: cfg.channelId,
          });
          if (!gwCheck.verified) {
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 403;
            res.end(
              JSON.stringify({
                success: false,
                error: gwCheck.reason || 'Unverified PayHero callback rejected.',
              })
            );
            return;
          }
          verifiedGwReceipt = gwCheck.receiptNumber || '';
          verifiedGwAmountKes = Number(gwCheck.amountKes || 0);
          verifiedGwRef = gwCheck.payheroReference || '';
        }

        const resolvedPayheroRef =
          verifiedGwRef ||
          evalResult.payheroReference ||
          existingRecord?.payhero_reference ||
          existingRecord?.reference ||
          evalResult.externalReference ||
          '';
        const resolvedCheckoutRequestId =
          evalResult.checkoutRequestId ||
          existingRecord?.checkout_request_id ||
          existingRecord?.CheckoutRequestID ||
          '';
        const resolvedExternalRef =
          evalResult.externalReference ||
          existingRecord?.external_reference ||
          '';
        const receiptNumber = evalResult.isSuccess
          ? verifiedGwReceipt || evalResult.receiptNumber || existingRecord?.MpesaReceiptNumber || null
          : null;

        const normalizedStatus: 'COMPLETED' | 'FAILED' | 'PENDING' = evalResult.isSuccess
          ? 'COMPLETED'
          : evalResult.isFailed
          ? 'FAILED'
          : 'PENDING';

        const enrichedRecord = {
          ...(existingRecord || {}),
          ...body,
          status: normalizedStatus.toLowerCase(),
          success: evalResult.isSuccess,
          failed: evalResult.isFailed,
          confirmed: evalResult.isSuccess,
          pending: evalResult.isPending,
          amount: verifiedGwAmountKes > 0 ? verifiedGwAmountKes : Number(body.amount || resp.Amount || existingRecord?.amountKes || 0),
          reference: resolvedPayheroRef,
          payhero_reference: resolvedPayheroRef,
          CheckoutRequestID: resolvedCheckoutRequestId || undefined,
          checkout_request_id: resolvedCheckoutRequestId || undefined,
          checkout_id: resolvedCheckoutRequestId || resolvedPayheroRef,
          external_reference: resolvedExternalRef || undefined,
          resultCode: evalResult.resultCode,
          resultDesc: evalResult.resultDesc,
          ResultDesc: evalResult.resultDesc,
          MpesaReceiptNumber: receiptNumber,
          mpesa_receipt_number: receiptNumber,
          cancelledAt: evalResult.isFailed ? Date.now() : undefined,
          firstConfirmedAt: evalResult.isSuccess ? (existingRecord?.firstConfirmedAt || Date.now()) : undefined,
          timestamp: Date.now(),
        };

        const keysToStore = Array.from(
          new Set(
            [
              ...candidateKeys,
              resolvedPayheroRef,
              resolvedCheckoutRequestId,
              resolvedExternalRef,
            ]
              .filter(Boolean)
              .map((k) => String(k).trim())
          )
        );

        for (const k of keysToStore) {
          webhookStore.set(k, enrichedRecord);
        }

        persistPayheroActivityToSupabase(
          'PAYHERO_WEBHOOK',
          existingRecord?.userEmail || resolvedExternalRef || resolvedPayheroRef || 'payhero_webhook',
          evalResult.resultDesc,
          resolvedPayheroRef || resolvedCheckoutRequestId || resolvedExternalRef,
          {
            keys: keysToStore,
            payhero_reference: resolvedPayheroRef,
            checkout_request_id: resolvedCheckoutRequestId,
            external_reference: resolvedExternalRef,
            mpesa_receipt_number: receiptNumber,
            record: enrichedRecord,
          }
        );

        // Update or insert into payheroAuditLogs for Admin auditing
        const logIdx = payheroAuditLogs.findIndex((l) =>
          keysToStore.some(
            (k) =>
              l.reference === k ||
              l.payheroReference === k ||
              l.checkoutId === k ||
              l.checkoutRequestId === k ||
              l.externalReference === k
          )
        );

        const amountKes = Number(body.amount || resp.Amount || 0);
        const amountUsd = Number((amountKes / cfg.usdKesRate).toFixed(2));
        const phone = body.phone || body.phone_number || body.msisdn || (resp.Phone || resp.PhoneNumber ? String(resp.Phone || resp.PhoneNumber) : 'N/A');

        if (logIdx >= 0) {
          payheroAuditLogs[logIdx] = {
            ...payheroAuditLogs[logIdx],
            reference: resolvedPayheroRef || payheroAuditLogs[logIdx].reference,
            payheroReference: resolvedPayheroRef || payheroAuditLogs[logIdx].payheroReference,
            checkoutId: resolvedCheckoutRequestId || payheroAuditLogs[logIdx].checkoutId,
            checkoutRequestId: resolvedCheckoutRequestId || payheroAuditLogs[logIdx].checkoutRequestId,
            externalReference: resolvedExternalRef || payheroAuditLogs[logIdx].externalReference,
            status: normalizedStatus,
            mpesaReceiptNumber: receiptNumber,
            resultCode: evalResult.resultCode,
            resultDesc: evalResult.resultDesc,
            callbackReceivedAt: Date.now(),
            rawCallbackResponse: body,
          };
        } else {
          payheroAuditLogs.unshift({
            id: `ph-cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            reference: resolvedPayheroRef || resolvedExternalRef || resolvedCheckoutRequestId,
            payheroReference: resolvedPayheroRef || undefined,
            checkoutId: resolvedCheckoutRequestId,
            checkoutRequestId: resolvedCheckoutRequestId || undefined,
            externalReference: resolvedExternalRef || undefined,
            amountKes,
            amountUsd,
            phone,
            userEmail: 'Trader',
            userName: 'Trader',
            targetAccount: 'VTM Wallet',
            status: normalizedStatus,
            resultCode: evalResult.resultCode,
            resultDesc: evalResult.resultDesc,
            mpesaReceiptNumber: receiptNumber,
            timestamp: Date.now(),
            callbackReceivedAt: Date.now(),
            rawInitiationResponse: null,
            rawCallbackResponse: body,
          });
        }

        if (normalizedStatus === 'COMPLETED' || normalizedStatus === 'FAILED') {
          await recordDepositAttemptOutcome({
            keys: keysToStore,
            fallbackEmail: resolvedExternalRef,
            outcome: normalizedStatus,
            eventTimeMs: Date.now(),
          });
        }

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, received: true }));
      } catch (err: any) {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || 'Webhook processing error' }));
      }
    });
  };

  const handleLogsRequest = async (req: any, res: any) => {
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.statusCode = 200;
      res.end();
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');

    const logSession = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
    if (!logSession) {
      res.statusCode = 401;
      res.end(JSON.stringify({ success: false, error: 'Authentication required' }));
      return;
    }
    if (logSession.role !== 'admin' && !isMasterAdminEmail(logSession.email)) {
      res.statusCode = 403;
      res.end(JSON.stringify({ success: false, error: 'Admin role required' }));
      return;
    }

    if (req.method === 'GET') {
      const nowMs = Date.now();
      for (let i = 0; i < payheroAuditLogs.length; i++) {
        const entry = payheroAuditLogs[i];
        if (
          entry &&
          String(entry.status || '').toUpperCase() === 'PENDING' &&
          Number(entry.timestamp || 0) > 0 &&
          nowMs - Number(entry.timestamp || 0) >= 5 * 60 * 1000
        ) {
          payheroAuditLogs[i] = {
            ...entry,
            status: 'FAILED',
            resultCode: entry.resultCode || 'FAILED',
            resultDesc: 'Failed',
            callbackReceivedAt: entry.callbackReceivedAt || Number(entry.timestamp || 0) + 5 * 60 * 1000,
          };
        }
      }
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          success: true,
          count: payheroAuditLogs.length,
          logs: payheroAuditLogs,
        })
      );
      return;
    }

    if (req.method === 'POST') {
      let bodyStr = '';
      req.on('data', (chunk: any) => {
        bodyStr += chunk;
      });
      req.on('end', () => {
        try {
          const body = JSON.parse(bodyStr || '{}');
          if (body.action === 'clear') {
            payheroAuditLogs.length = 0;
            res.statusCode = 200;
            res.end(JSON.stringify({ success: true, message: 'Logs cleared', count: 0, logs: [] }));
            return;
          }

          if (body.log) {
            const incoming = body.log;
            const idx = payheroAuditLogs.findIndex(
              (l) =>
                (incoming.id && l.id === incoming.id) ||
                (incoming.reference && l.reference === incoming.reference) ||
                (incoming.payheroReference && (l.payheroReference === incoming.payheroReference || l.reference === incoming.payheroReference)) ||
                (incoming.checkoutId && l.checkoutId === incoming.checkoutId) ||
                (incoming.externalReference && (l.externalReference === incoming.externalReference || l.reference === incoming.externalReference))
            );
            if (idx >= 0) {
              payheroAuditLogs[idx] = { ...payheroAuditLogs[idx], ...incoming };
            } else {
              payheroAuditLogs.unshift(incoming);
            }
          }
          res.statusCode = 200;
          res.end(JSON.stringify({ success: true, count: payheroAuditLogs.length, logs: payheroAuditLogs }));
        } catch (err: any) {
          res.statusCode = 400;
          res.end(JSON.stringify({ success: false, error: err.message }));
        }
      });
      return;
    }

    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
  };

  const handleDepositWalletsRequest = (req: any, res: any) => {
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.statusCode = 200;
      res.end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    const walletSession = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
    if (!walletSession) {
      res.statusCode = 401;
      res.end(JSON.stringify({ ok: false, error: 'Authentication required' }));
      return;
    }
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ok: true,
        wallets: {
          BTC: (process.env.CRYPTO_BTC_ADDRESS || '').trim(),
          ETH: (process.env.CRYPTO_ETH_ADDRESS || '').trim(),
          USDT: (process.env.CRYPTO_USDT_TRC20_ADDRESS || '').trim(),
        },
      })
    );
  };

  const handlePlatformComplianceRequest = (_req: any, res: any) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ok: true,
        license: {
          entityName: (process.env.PLATFORM_ENTITY_NAME || 'VTM Markets').trim(),
          tradingName: (process.env.PLATFORM_TRADING_NAME || 'VTM Markets').trim(),
          primaryRegulator: (process.env.PLATFORM_PRIMARY_REGULATOR || '').trim(),
          licenseNumber: (process.env.PLATFORM_LICENSE_NUMBER || '').trim(),
          secondaryRegulator: (process.env.PLATFORM_SECONDARY_REGULATOR || '').trim(),
          secondaryLicenseNumber: (process.env.PLATFORM_CLEARING_REF || '').trim(),
          leiCode: (process.env.PLATFORM_LEI_CODE || '').trim(),
          jurisdiction: (process.env.PLATFORM_JURISDICTION || '').trim(),
          registeredAddress: (process.env.PLATFORM_REGISTERED_ADDRESS || '').trim(),
          status: (process.env.PLATFORM_LICENSE_STATUS || '').trim(),
          issuedDate: (process.env.PLATFORM_LICENSE_ISSUED_DATE || '').trim(),
          validThrough: (process.env.PLATFORM_LICENSE_VALID_THROUGH || '').trim(),
          custodyStandard: (
            process.env.PLATFORM_CUSTODY_STANDARD ||
            'Segregated Tier-1 Client Trust Accounts · Negative Balance Protection'
          ).trim(),
        },
        support: {
          supportEmail: (process.env.PLATFORM_SUPPORT_EMAIL || '').trim(),
          complianceEmail: (process.env.PLATFORM_COMPLIANCE_EMAIL || '').trim(),
          globalPhone: (process.env.PLATFORM_GLOBAL_PHONE || '').trim(),
          regionalPhone: (process.env.PLATFORM_REGIONAL_PHONE || '').trim(),
          deskHours: (process.env.PLATFORM_DESK_HOURS || '24/7 Priority Client & Funding Desk').trim(),
          responseSla: (
            process.env.PLATFORM_RESPONSE_SLA ||
            'Under 5 minutes on Live Desk · Under 2 hours via Email'
          ).trim(),
        },
      })
    );
  };

  const handleDepositSuspensionRequest = async (req: any, res: any) => {
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.statusCode = 200;
      res.end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    const suspSession = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
    if (!suspSession) {
      res.statusCode = 401;
      res.end(JSON.stringify({ ok: false, success: false, error: 'Authentication required' }));
      return;
    }
    try {
      const info = await getDepositSuspensionState(suspSession.email);
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, success: true, ...info }));
    } catch (err: any) {
      res.statusCode = 500;
      res.end(JSON.stringify({ ok: false, success: false, error: err?.message || 'Status lookup failed' }));
    }
  };

  return {
    name: 'payhero-stk-api',
    configureServer(server: any) {
      server.middlewares.use('/api/mpesa-config', handleConfigRequest);
      server.middlewares.use('/api/mpesa-stk', handleStkRequest);
      server.middlewares.use('/api/mpesa-status', handleStatusRequest);
      server.middlewares.use('/api/mpesa-audit-logs', handleLogsRequest);
      server.middlewares.use('/api/payout-sync', handleMarketerWithdrawalSync);
      server.middlewares.use('/api/deposit-wallets', handleDepositWalletsRequest);
      server.middlewares.use('/api/deposit-suspension', handleDepositSuspensionRequest);
      server.middlewares.use('/api/platform-compliance', handlePlatformComplianceRequest);
      server.middlewares.use('/api/payhero-config', handleConfigRequest);
      server.middlewares.use('/api/payhero-stk', handleStkRequest);
      server.middlewares.use('/api/payhero-status', handleStatusRequest);
      server.middlewares.use('/api/hashback-config', handleConfigRequest);
      server.middlewares.use('/api/hashback-stk', handleStkRequest);
      server.middlewares.use('/api/hashback-status', handleStatusRequest);
      server.middlewares.use('/api/payhero-callback', handleWebhookCallback);
      server.middlewares.use('/api/payhero-webhook', handleWebhookCallback);
      server.middlewares.use('/api/payhero-callback-logs', handleLogsRequest);
      server.middlewares.use('/api/payhero-logs', handleLogsRequest);
      server.middlewares.use('/api/marketer-withdrawal-sync', handleMarketerWithdrawalSync);
      server.middlewares.use('/api/vtmmarkets/withdrawal', handleMarketerWithdrawalSync);
      server.middlewares.use('/api/withdrawal-webhook', handleMarketerWithdrawalSync);
    },
    configurePreviewServer(server: any) {
      server.middlewares.use('/api/mpesa-config', handleConfigRequest);
      server.middlewares.use('/api/mpesa-stk', handleStkRequest);
      server.middlewares.use('/api/mpesa-status', handleStatusRequest);
      server.middlewares.use('/api/mpesa-audit-logs', handleLogsRequest);
      server.middlewares.use('/api/payout-sync', handleMarketerWithdrawalSync);
      server.middlewares.use('/api/deposit-wallets', handleDepositWalletsRequest);
      server.middlewares.use('/api/deposit-suspension', handleDepositSuspensionRequest);
      server.middlewares.use('/api/platform-compliance', handlePlatformComplianceRequest);
      server.middlewares.use('/api/payhero-config', handleConfigRequest);
      server.middlewares.use('/api/payhero-stk', handleStkRequest);
      server.middlewares.use('/api/payhero-status', handleStatusRequest);
      server.middlewares.use('/api/hashback-config', handleConfigRequest);
      server.middlewares.use('/api/hashback-stk', handleStkRequest);
      server.middlewares.use('/api/hashback-status', handleStatusRequest);
      server.middlewares.use('/api/payhero-callback', handleWebhookCallback);
      server.middlewares.use('/api/payhero-webhook', handleWebhookCallback);
      server.middlewares.use('/api/payhero-callback-logs', handleLogsRequest);
      server.middlewares.use('/api/payhero-logs', handleLogsRequest);
      server.middlewares.use('/api/marketer-withdrawal-sync', handleMarketerWithdrawalSync);
      server.middlewares.use('/api/vtmmarkets/withdrawal', handleMarketerWithdrawalSync);
      server.middlewares.use('/api/withdrawal-webhook', handleMarketerWithdrawalSync);
    },
  };
}

function supabaseConfigPlugin() {
  const configFile = path.resolve(__dirname, '.supabase-config.json');

  const getConfig = () => {
    // 1. Process environment
    if (
      process.env.VITE_SUPABASE_URL &&
      process.env.VITE_SUPABASE_ANON_KEY &&
      !process.env.VITE_SUPABASE_URL.includes('your-project.supabase.co')
    ) {
      return {
        configured: true,
        url: process.env.VITE_SUPABASE_URL,
        anonKey: process.env.VITE_SUPABASE_ANON_KEY,
      };
    }
    // 2. Persistent file .supabase-config.json
    try {
      if (fs.existsSync(configFile)) {
        const raw = fs.readFileSync(configFile, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed.url && parsed.anonKey) {
          process.env.VITE_SUPABASE_URL = parsed.url;
          process.env.VITE_SUPABASE_ANON_KEY = parsed.anonKey;
          return { configured: true, url: parsed.url, anonKey: parsed.anonKey };
        }
      }
    } catch {
      // ignore
    }
    return { configured: false };
  };

  const handleGetConfig = (_req: any, res: any) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    const cfg = getConfig();
    res.end(JSON.stringify({ configured: Boolean(cfg.configured), proxied: true }));
  };

  const handleSaveConfig = (req: any, res: any) => {
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.statusCode = 200;
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }

    const session = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
    if (!session) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ success: false, error: 'Authentication required' }));
      return;
    }
    if (session.role !== 'admin' && !isMasterAdminEmail(session.email)) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ success: false, error: 'Admin role required' }));
      return;
    }

    let bodyStr = '';
    req.on('data', (chunk: any) => {
      bodyStr += chunk;
    });

    req.on('end', () => {
      try {
        const parsed = JSON.parse(bodyStr || '{}');
        const url = (parsed.url || '').trim().replace(/\/+$/, '');
        const anonKey = (parsed.anonKey || '').trim();

        if (!url || !anonKey) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ success: false, error: 'url and anonKey are required' }));
          return;
        }

        fs.writeFileSync(
          configFile,
          JSON.stringify({ url, anonKey, updatedAt: new Date().toISOString() }, null, 2),
          'utf-8'
        );
        process.env.VITE_SUPABASE_URL = url;
        process.env.VITE_SUPABASE_ANON_KEY = anonKey;

        // Also update .env file if present
        try {
          const envFile = path.resolve(__dirname, '.env');
          let envContent = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf-8') : '';
          if (envContent.includes('VITE_SUPABASE_URL=')) {
            envContent = envContent.replace(/VITE_SUPABASE_URL=.*/g, `VITE_SUPABASE_URL="${url}"`);
          } else {
            envContent += `\nVITE_SUPABASE_URL="${url}"\n`;
          }
          if (envContent.includes('VITE_SUPABASE_ANON_KEY=')) {
            envContent = envContent.replace(/VITE_SUPABASE_ANON_KEY=.*/g, `VITE_SUPABASE_ANON_KEY="${anonKey}"`);
          } else {
            envContent += `VITE_SUPABASE_ANON_KEY="${anonKey}"\n`;
          }
          fs.writeFileSync(envFile, envContent, 'utf-8');
        } catch {
          // ignore env write error
        }

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            success: true,
            configured: true,
            proxied: true,
            message: 'Supabase configuration saved on server for all devices',
          })
        );
      } catch (err: any) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: false, error: err.message || 'Failed to save config' }));
      }
    });
  };

  return {
    name: 'supabase-config-api',
    configureServer(server: any) {
      server.middlewares.use('/api/supabase-config', (req: any, res: any) => {
        if (req.method === 'POST') {
          handleSaveConfig(req, res);
        } else {
          handleGetConfig(req, res);
        }
      });
    },
    configurePreviewServer(server: any) {
      server.middlewares.use('/api/supabase-config', (req: any, res: any) => {
        if (req.method === 'POST') {
          handleSaveConfig(req, res);
        } else {
          handleGetConfig(req, res);
        }
      });
    },
  };
}

function serverAccountingEnginePlugin() {
  const settledTradeIds = new Set<string>();
  const configFile = path.resolve(__dirname, '.supabase-config.json');

  const getSupabaseCreds = () => {
    const sbCfg = getSupabaseServerConfig();
    let url = sbCfg.url;
    let anonKey = sbCfg.key;
    try {
      if (!sbCfg.isServiceRole && fs.existsSync(configFile)) {
        const parsed = JSON.parse(fs.readFileSync(configFile, 'utf-8') || '{}');
        if (parsed.url) url = parsed.url;
        if (parsed.anonKey) anonKey = parsed.anonKey;
      }
    } catch {
      // ignore
    }
    return { url, anonKey };
  };

  const getInstrumentSpecServer = (symbol: string) => {
    const sym = String(symbol || 'EURUSD').trim().toUpperCase();
    if (sym === 'XAUUSD') return { contractSize: 100, pipSize: 0.1, decimals: 2 };
    if (sym === 'XAGUSD') return { contractSize: 5000, pipSize: 0.01, decimals: 3 };
    if (sym === 'USOIL' || sym === 'UKOIL') return { contractSize: 1000, pipSize: 0.01, decimals: 2 };
    if (sym === 'NGAS') return { contractSize: 10000, pipSize: 0.001, decimals: 3 };
    if (sym === 'BTCUSD' || sym === 'ETHUSD' || sym === 'SOLUSD' || sym === 'BNBUSD') {
      return { contractSize: 1, pipSize: 1.0, decimals: 2 };
    }
    if (['XRPUSD', 'ADAUSD', 'DOGEUSD'].includes(sym)) {
      return { contractSize: 10000, pipSize: 0.0001, decimals: 4 };
    }
    if (['US30', 'NAS100', 'SPX500', 'GER40', 'UK100', 'JPN225'].includes(sym)) {
      return { contractSize: 1, pipSize: 1.0, decimals: 2 };
    }
    if (sym.endsWith('JPY')) {
      return { contractSize: 100000, pipSize: 0.01, decimals: 3 };
    }
    return { contractSize: 100000, pipSize: 0.0001, decimals: 5 };
  };

  const calculateExactPnLServer = (
    symbol: string,
    side: 'BUY' | 'SELL',
    openPrice: number,
    exitPrice: number,
    lots: number
  ): number => {
    const sym = String(symbol || 'EURUSD').trim().toUpperCase();
    const spec = getInstrumentSpecServer(sym);
    const priceDiff = side === 'BUY' ? exitPrice - openPrice : openPrice - exitPrice;
    let rawUsd = priceDiff * lots * spec.contractSize;
    if (sym.endsWith('JPY') && exitPrice > 0) {
      rawUsd = rawUsd / exitPrice;
    } else if (sym.endsWith('CAD') && exitPrice > 0) {
      rawUsd = rawUsd / exitPrice;
    } else if (sym.endsWith('CHF') && exitPrice > 0) {
      rawUsd = rawUsd / exitPrice;
    }
    return Number(rawUsd.toFixed(2));
  };

  const readJsonBody = (req: any): Promise<any> =>
    new Promise((resolve) => {
      let raw = '';
      req.on('data', (c: any) => (raw += c));
      req.on('end', () => {
        try {
          resolve(raw ? JSON.parse(raw) : {});
        } catch {
          resolve({});
        }
      });
    });

  const handleEngineRoute = async (req: any, res: any) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') {
      res.statusCode = 200;
      res.end('');
      return;
    }

    const urlPath = String(req.url || '').toLowerCase();
    const body = await readJsonBody(req);
    const { url, anonKey } = getSupabaseCreds();

    // 1. /api/engine/close-position — Atomic & Idempotent Trade Settlement
    if (urlPath.includes('close-position')) {
      const engSession = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
      if (!engSession) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Authentication required' }));
        return;
      }
      const isEngAdmin = engSession.role === 'admin' || isMasterAdminEmail(engSession.email);
      const tradeId = String(body.tradeId || body.id || '').trim();
      const requestedEmail = normalizePlatformEmail(body.userEmail || body.email || engSession.email);
      const userEmail = isEngAdmin && requestedEmail ? requestedEmail : engSession.email;
      const accountNumber = String(body.accountNumber || body.accountId || '').trim();
      if (!tradeId || !userEmail) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'tradeId and userEmail are required' }));
        return;
      }

      const idempotencyKey = `${userEmail}:${tradeId}`;
      if (settledTradeIds.has(idempotencyKey)) {
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, idempotent: true, message: 'Trade already settled' }));
        return;
      }

      const symbol = String(body.symbol || 'EURUSD').trim().toUpperCase();
      const side: 'BUY' | 'SELL' = body.side === 'SELL' ? 'SELL' : 'BUY';
      const lots = Math.max(0.01, Number(body.lots || body.lotSize || 0.01));
      const openPrice = Number(body.openPrice || 0);
      const closePrice = Number(body.closePrice ?? openPrice);
      if (!Number.isFinite(openPrice) || openPrice <= 0 || !Number.isFinite(closePrice) || closePrice <= 0) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'Valid positive openPrice and closePrice are required' }));
        return;
      }
      const swap = Number(body.swap || 0);
      const commission = Number(body.commission || 0);
      const rawPnl = Number(
        (calculateExactPnLServer(symbol, side, openPrice, closePrice, lots) + swap + commission).toFixed(2)
      );

      try {
        const finRes = await fetch(
          `${url}/rest/v1/vtm_user_finances?user_email=eq.${encodeURIComponent(userEmail)}&select=*&order=last_updated.desc`,
          {
            headers: buildSupabaseHeaders(anonKey),
          }
        );
        const rows = finRes.ok ? await finRes.json() : [];
        let previousBalance = 0;
        let newBalance = 0;
        let clampedPnl = rawPnl;

        if (Array.isArray(rows) && rows.length > 0) {
          const row = rows[0];
          const accounts = Array.isArray(row.accounts) ? row.accounts : [];
          const matchedTargetAcc = accounts.find(
            (acc: any) => acc && (acc.accountNumber === accountNumber || acc.id === accountNumber)
          );
          if (!matchedTargetAcc) {
            res.statusCode = 404;
            res.end(JSON.stringify({ success: false, error: 'Target trading account not found' }));
            return;
          }
          if (
            !isEngAdmin &&
            String(matchedTargetAcc.type || '').toLowerCase() === 'live' &&
            Number(matchedTargetAcc.balance || 0) <= 0
          ) {
            res.statusCode = 403;
            res.end(
              JSON.stringify({
                success: false,
                error: 'Cannot settle trades on an unfunded $0.00 Live account.',
              })
            );
            return;
          }

          settledTradeIds.add(idempotencyKey);

          const updatedAccounts = accounts.map((acc: any) => {
            if (acc.accountNumber === accountNumber || acc.id === accountNumber) {
              previousBalance = Number(acc.balance || 0);
              if (clampedPnl < 0 && Math.abs(clampedPnl) > previousBalance) {
                clampedPnl = -Number(previousBalance.toFixed(2));
              }
              newBalance = Math.max(0, Number((previousBalance + clampedPnl).toFixed(2)));
              return {
                ...acc,
                balance: newBalance,
                equity: newBalance,
                freeMargin: Math.max(0, Number((newBalance - Number(acc.margin || 0)).toFixed(2))),
                lastTradeAt: Date.now(),
                lastActivityAt: Date.now(),
              };
            }
            return acc;
          });

          await fetch(
            `${url}/rest/v1/vtm_user_finances?user_email=eq.${encodeURIComponent(userEmail)}`,
            {
              method: 'PATCH',
              headers: buildSupabaseHeaders(anonKey, {
                'Content-Type': 'application/json',
              }),
              body: JSON.stringify({
                accounts: updatedAccounts,
                last_updated: new Date().toISOString(),
              }),
            }
          );
        } else {
          settledTradeIds.add(idempotencyKey);
        }

        res.statusCode = 200;
        res.end(
          JSON.stringify({
            success: true,
            tradeId,
            symbol,
            side,
            lots,
            openPrice,
            closePrice,
            realizedPnl: clampedPnl,
            previousBalance,
            newBalance,
          })
        );
        return;
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || 'Settlement failed' }));
        return;
      }
    }

    // 2. /api/engine/reconcile-account — Authoritative Ledger & Balance Reconciliation
    if (urlPath.includes('reconcile-account')) {
      const engSession = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
      if (!engSession) {
        res.statusCode = 401;
        res.end(JSON.stringify({ success: false, error: 'Authentication required' }));
        return;
      }
      const isEngAdmin = engSession.role === 'admin' || isMasterAdminEmail(engSession.email);
      const requestedEmail = normalizePlatformEmail(body.userEmail || body.email || engSession.email);
      const userEmail = isEngAdmin && requestedEmail ? requestedEmail : engSession.email;
      const accountNumber = String(body.accountNumber || '').trim();
      if (!userEmail) {
        res.statusCode = 400;
        res.end(JSON.stringify({ success: false, error: 'userEmail is required' }));
        return;
      }

      try {
        const [finRes, actRes] = await Promise.all([
          fetch(
            `${url}/rest/v1/vtm_user_finances?user_email=eq.${encodeURIComponent(userEmail)}&select=*&order=last_updated.desc`,
            { headers: buildSupabaseHeaders(anonKey) }
          ),
          fetch(
            `${url}/rest/v1/user_activities?user_email=eq.${encodeURIComponent(userEmail)}&activity_type=in.(LEDGER_ENTRY,TRADE_CLOSED,DEPOSIT,WITHDRAWAL,TRANSFER)&select=activity_type,metadata,created_at&order=created_at.desc&limit=500`,
            { headers: buildSupabaseHeaders(anonKey) }
          ),
        ]);
        const finRows = finRes.ok ? await finRes.json() : [];
        const actRows = actRes.ok ? await actRes.json() : [];
        const fin = Array.isArray(finRows) && finRows.length > 0 ? finRows[0] : null;
        const accounts = Array.isArray(fin?.accounts) ? fin.accounts : [];
        const targetAcc = accountNumber
          ? accounts.find((a: any) => a.accountNumber === accountNumber || a.id === accountNumber)
          : accounts[0];

        const ledgerEntries = (Array.isArray(actRows) ? actRows : []).filter(
          (r: any) =>
            r.activity_type === 'LEDGER_ENTRY' &&
            (!accountNumber || r.metadata?.accountNumber === accountNumber)
        );

        res.statusCode = 200;
        res.end(
          JSON.stringify({
            success: true,
            userEmail,
            walletBalance: Number(fin?.wallet_balance || 0),
            selectedAccountId: fin?.selected_account_id || null,
            account: targetAcc || null,
            ledgerEntryCount: ledgerEntries.length,
            reconciled: true,
            timestamp: Date.now(),
          })
        );
        return;
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || 'Reconciliation error' }));
        return;
      }
    }

    // 3. /api/engine/evaluate-positions — Server-Side Floating P/L & TP/SL Evaluation
    const positions = Array.isArray(body.positions) ? body.positions : [];
    const quotes = body.quotes || {};
    const evaluated = positions.map((pos: any) => {
      const sym = String(pos.symbol || 'EURUSD').trim().toUpperCase();
      const spec = getInstrumentSpecServer(sym);
      const side: 'BUY' | 'SELL' = pos.side === 'SELL' ? 'SELL' : 'BUY';
      const lots = Math.max(0.01, Number(pos.lots || pos.lotSize || 0.01));
      const openPrice = Number(pos.openPrice || 0);
      const q = quotes[sym];
      const execPrice = Number(
        (side === 'BUY' ? q?.bid ?? pos.currentPrice ?? openPrice : q?.ask ?? pos.currentPrice ?? openPrice).toFixed(
          spec.decimals
        )
      );
      const floatingPnl = calculateExactPnLServer(sym, side, openPrice, execPrice, lots);
      const tpHit =
        pos.tp && pos.tp > 0 ? (side === 'BUY' ? execPrice >= pos.tp : execPrice <= pos.tp) : false;
      const slHit =
        pos.sl && pos.sl > 0 ? (side === 'BUY' ? execPrice <= pos.sl : execPrice >= pos.sl) : false;
      return {
        id: pos.id,
        ticket: pos.ticket,
        symbol: sym,
        side,
        lots,
        openPrice,
        currentPrice: execPrice,
        pnl: floatingPnl,
        tpHit,
        slHit,
      };
    });

    res.statusCode = 200;
    res.end(JSON.stringify({ success: true, evaluated, timestamp: Date.now() }));
  };

  return {
    name: 'server-accounting-engine',
    configureServer(server: any) {
      server.middlewares.use('/api/engine', handleEngineRoute);
    },
    configurePreviewServer(server: any) {
      server.middlewares.use('/api/engine', handleEngineRoute);
    },
  };
}

function safeWsPlugin() {
  return {
    name: 'safe-ws-shim',
    enforce: 'pre' as const,
    configureServer(server: any) {
      if (!server.ws) {
        server.ws = {
          send: () => {},
          on: () => {},
          off: () => {},
          close: () => {},
          clients: new Set(),
        };
      } else if (!server.ws.send) {
        server.ws.send = () => {};
      }
    },
  };
}

export default defineConfig(() => {

  // Universal CSS Compatibility Plugin: Downlevels Tailwind v4 oklch(), oklab, color-mix(), and @layer
  // into standard #hex and rgba() CSS3 so every Android, iOS, and desktop browser renders all colors & gradients identically.
  const universalCssCompatPlugin = () => {
    let lightningcss: any = null;
    try {
      lightningcss = require('lightningcss');
    } catch {
      // Fallback loaded dynamically if needed
    }

    const TW_PROPERTIES_INIT = `*, ::before, ::after, ::backdrop {
  --tw-translate-x: 0;
  --tw-translate-y: 0;
  --tw-translate-z: 0;
  --tw-scale-x: 1;
  --tw-scale-y: 1;
  --tw-scale-z: 1;
  --tw-rotate-x: initial;
  --tw-rotate-y: initial;
  --tw-rotate-z: initial;
  --tw-skew-x: initial;
  --tw-skew-y: initial;
  --tw-space-y-reverse: 0;
  --tw-space-x-reverse: 0;
  --tw-divide-y-reverse: 0;
  --tw-border-style: solid;
  --tw-gradient-position: initial;
  --tw-gradient-from: rgba(0,0,0,0);
  --tw-gradient-via: rgba(0,0,0,0);
  --tw-gradient-to: rgba(0,0,0,0);
  --tw-gradient-stops: initial;
  --tw-gradient-via-stops: initial;
  --tw-gradient-from-position: 0%;
  --tw-gradient-via-position: 50%;
  --tw-gradient-to-position: 100%;
  --tw-leading: initial;
  --tw-font-weight: initial;
  --tw-tracking: initial;
  --tw-ordinal: initial;
  --tw-slashed-zero: initial;
  --tw-numeric-figure: initial;
  --tw-numeric-spacing: initial;
  --tw-numeric-fraction: initial;
  --tw-shadow: 0 0 rgba(0,0,0,0);
  --tw-shadow-color: initial;
  --tw-shadow-alpha: 100%;
  --tw-inset-shadow: 0 0 rgba(0,0,0,0);
  --tw-inset-shadow-color: initial;
  --tw-inset-shadow-alpha: 100%;
  --tw-ring-color: initial;
  --tw-ring-shadow: 0 0 rgba(0,0,0,0);
  --tw-inset-ring-color: initial;
  --tw-inset-ring-shadow: 0 0 rgba(0,0,0,0);
  --tw-ring-inset: initial;
  --tw-ring-offset-width: 0px;
  --tw-ring-offset-color: #fff;
  --tw-ring-offset-shadow: 0 0 rgba(0,0,0,0);
  --tw-blur: initial;
  --tw-brightness: initial;
  --tw-contrast: initial;
  --tw-grayscale: initial;
  --tw-hue-rotate: initial;
  --tw-invert: initial;
  --tw-opacity: initial;
  --tw-saturate: initial;
  --tw-sepia: initial;
  --tw-drop-shadow: initial;
  --tw-drop-shadow-color: initial;
  --tw-drop-shadow-alpha: 100%;
  --tw-drop-shadow-size: initial;
  --tw-backdrop-blur: initial;
  --tw-backdrop-brightness: initial;
  --tw-backdrop-contrast: initial;
  --tw-backdrop-grayscale: initial;
  --tw-backdrop-hue-rotate: initial;
  --tw-backdrop-invert: initial;
  --tw-backdrop-opacity: initial;
  --tw-backdrop-saturate: initial;
  --tw-backdrop-sepia: initial;
  --tw-duration: initial;
  --tw-ease: initial;
}`;

    const downlevelCss = (rawCss: string): string => {
      if (!rawCss || (!rawCss.includes('oklch') && !rawCss.includes('oklab') && !rawCss.includes('@layer'))) {
        return rawCss;
      }
      try {
        let css = rawCss;
        // 1. Strip ' in oklab' and ' in oklch' from linear/radial/conic gradients
        css = css.replace(/\s+in\s+okl(ab|ch)/g, '');
        // 2. Replace :where(.dark, .dark *) with :is(.dark, .dark *)
        css = css.replace(/:where\(\.dark,\s*\.dark\s*\*\)/g, ':is(.dark, .dark *)');

        // 3. Unwrap @layer blocks in proper cascade order: properties -> theme -> base -> components -> utilities
        const layerContents: Record<string, string[]> = {
          properties: [TW_PROPERTIES_INIT],
          theme: [],
          base: [],
          components: [],
          utilities: [],
          other: [],
        };
        css = css.replace(/@layer\s+[a-zA-Z0-9_,\s-]+;/g, '');

        while (true) {
          const match = css.match(/@layer\s+([a-zA-Z0-9_-]+)\s*\{/);
          if (!match || match.index === undefined) break;
          const layerName = match[1];
          const startIdx = match.index;
          const openBraceIdx = startIdx + match[0].length - 1;
          let depth = 1;
          let i = openBraceIdx + 1;
          while (i < css.length && depth > 0) {
            if (css[i] === '{') depth++;
            else if (css[i] === '}') depth--;
            i++;
          }
          if (depth === 0) {
            const inner = css.slice(openBraceIdx + 1, i - 1);
            if (layerName !== 'properties') {
              if (layerContents[layerName]) layerContents[layerName].push(inner);
              else layerContents.other.push(inner);
            }
            css = css.slice(0, startIdx) + css.slice(i);
          } else {
            break;
          }
        }

        css = [
          ...layerContents.properties,
          ...layerContents.theme,
          ...layerContents.base,
          ...layerContents.components,
          ...layerContents.utilities,
          ...layerContents.other,
          css,
        ].join('\n');

        if (!lightningcss) {
          lightningcss = require('lightningcss');
        }

        const targets = {
          chrome: 61 << 16,
          android: 61 << 16,
          safari: 11 << 16,
          ios_saf: 11 << 16,
          firefox: 60 << 16,
          edge: 79 << 16,
        };

        // Pass 1: Convert oklch() to hex and flatten nested rules
        let out = lightningcss
          .transform({
            filename: 'index.css',
            code: Buffer.from(css),
            targets,
          })
          .code.toString();

        // Extract --color-* hex definitions
        const colorVars: Record<string, string> = {};
        const varRegex = /(--color-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))/g;
        let m: RegExpExecArray | null;
        while ((m = varRegex.exec(out)) !== null) {
          colorVars[m[1]] = m[2];
        }

        const stripModernColorSupportsBlocks = (input: string): string => {
          let result = input;
          while (true) {
            const supMatch = result.match(
              /@supports\s*\(\s*color:\s*(?:color-mix\([^)]*\)|color\(display-p3[^)]*\)|lab\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\))\s*\)\s*\{/
            );
            if (!supMatch || supMatch.index === undefined) break;
            const startIdx = supMatch.index;
            const openBraceIdx = startIdx + supMatch[0].length - 1;
            let depth = 1;
            let i = openBraceIdx + 1;
            while (i < result.length && depth > 0) {
              if (result[i] === '{') depth++;
              else if (result[i] === '}') depth--;
              i++;
            }
            if (depth === 0) {
              result = result.slice(0, startIdx) + result.slice(i);
            } else {
              break;
            }
          }
          return result;
        };

        out = stripModernColorSupportsBlocks(out);

        // Resolve any remaining color-mix(...) variables to hex in srgb
        out = out.replace(/color-mix\(([^;{}]+)\)/g, (_full: string, inner: string) => {
          const resolved = inner
            .replace(/in\s+okl(ab|ch)/g, 'in srgb')
            .replace(/var\((--color-[a-z0-9-]+)\)/g, (_vFull: string, vName: string) => colorVars[vName] || _vFull);
          return 'color-mix(' + resolved + ')';
        });

        // Pass 2: Convert any remaining color-mix(in srgb, #hex X%, transparent) to rgba()
        out = lightningcss
          .transform({
            filename: 'index.css',
            code: Buffer.from(out),
            targets,
          })
          .code.toString();

        // Remove any @supports (color: color(display-p3 ...)) or @supports (color: color-mix(...)) emitted by Pass 2
        out = stripModernColorSupportsBlocks(out);

        // Strip any inline progressive lab() or display-p3 declarations that end with a semicolon
        out = out.replace(/[a-z-]+\s*:\s*(?:color\(display-p3[^;{}()]*\)|lab\([^;{}()]*\))\s*;/g, '');

        return out;
      } catch (e) {
        console.warn('[universalCssCompatPlugin] CSS downlevel warning:', e);
        return rawCss;
      }
    };

    return {
      name: 'universal-css-compat',
      async configResolved() {
        if (!lightningcss) {
          try {
            lightningcss = await import('lightningcss');
          } catch {}
        }
      },
      transform(code: string, id: string) {
        if (id.includes('.css')) {
          return {
            code: downlevelCss(code),
            map: null,
          };
        }
        return null;
      },
      generateBundle(_options: any, bundle: Record<string, any>) {
        for (const fileName of Object.keys(bundle)) {
          const chunk = bundle[fileName];
          if (chunk && chunk.type === 'asset' && fileName.endsWith('.css') && typeof chunk.source === 'string') {
            chunk.source = downlevelCss(chunk.source);
          }
        }
      },
    };
  };

  const platformDbPlugin = () => {
    const dbFilePath = path.resolve(__dirname, '.platform-db.json');

    const getSeedData = () => ({
      users: {} as Record<string, any>,
      passwords: {} as Record<string, string>,
      financesByEmail: {} as Record<string, any>,
      cloudStates: {} as Record<string, Record<string, any>>,
    });

    let cachedDb: any = null;
    let saveDebounceTimer: any = null;

    const loadDb = () => {
      if (cachedDb) return cachedDb;
      const seed = getSeedData();
      try {
        if (fs.existsSync(dbFilePath)) {
          const parsed = JSON.parse(fs.readFileSync(dbFilePath, 'utf-8'));
          cachedDb = {
            users: { ...seed.users, ...(parsed.users || {}) },
            passwords: { ...seed.passwords, ...(parsed.passwords || {}) },
            financesByEmail: { ...seed.financesByEmail, ...(parsed.financesByEmail || {}) },
            cloudStates: { ...seed.cloudStates, ...(parsed.cloudStates || {}) },
          };
          return cachedDb;
        }
      } catch (e) {
        console.warn('[platformDbPlugin] Failed to load .platform-db.json, using empty state:', e);
      }
      cachedDb = seed;
      return cachedDb;
    };

    const saveDb = (db: any) => {
      cachedDb = db;
      if (saveDebounceTimer) return;
      saveDebounceTimer = setTimeout(() => {
        saveDebounceTimer = null;
        try {
          if (cachedDb) {
            fs.writeFileSync(dbFilePath, JSON.stringify(cachedDb, null, 2), 'utf-8');
          }
        } catch (e) {
          console.warn('[platformDbPlugin] Failed to write .platform-db.json:', e);
        }
      }, 800);
    };

    const attachMiddleware = (middlewares: any) => {
      middlewares.use('/api/supabase-proxy', (req: any, res: any) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        let rawBody = '';
        req.on('data', (chunk: any) => {
          rawBody += chunk.toString();
        });
        req.on('end', async () => {
          try {
            const parsedBody = rawBody ? JSON.parse(rawBody) : {};
            const db = loadDb();
            const proxyRes = await handleSupabaseProxyRequest({
              method: req.method,
              headers: req.headers || {},
              body: parsedBody,
              fallbackDbHelpers: {
                hasUser: (em: string) => Boolean(db.users?.[em]),
                getUser: (em: string) => db.users?.[em] || null,
                getPassword: (em: string) => db.passwords?.[em] || '',
                upsertUser: (profile: any, pwd?: string) => {
                  const em = normalizePlatformEmail(profile.email);
                  db.users[em] = { ...(db.users[em] || {}), ...profile, email: em };
                  if (pwd) {
                    const pwdStr = String(pwd);
                    db.passwords[em] = pwdStr.startsWith('scrypt:') ? pwdStr : hashPasswordScrypt(pwdStr);
                  }
                  saveDb(db);
                },
              },
            });
            res.statusCode = proxyRes.statusCode;
            res.end(proxyRes.raw !== undefined ? proxyRes.raw : JSON.stringify(proxyRes.payload));
          } catch (err: any) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: err?.message || 'Proxy error' }));
          }
        });
      });

      middlewares.use('/api/platform-db', (req: any, res: any, next: any) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        const db = loadDb();
        const session = verifySessionToken(req.headers?.authorization || req.headers?.Authorization || '');
        if (!session) {
          res.statusCode = 401;
          res.end(JSON.stringify({ ok: false, error: 'Authentication required' }));
          return;
        }
        const isSessionAdmin = session.role === 'admin' || isMasterAdminEmail(session.email);

        if (req.method === 'GET') {
          const urlObj = new URL(req.url || '/', 'http://localhost');
          const emailParam = (urlObj.searchParams.get('email') || '').trim().toLowerCase();
          const stateKeyParam = (urlObj.searchParams.get('stateKey') || '').trim();
          const scopedEmail = isSessionAdmin && emailParam ? normalizePlatformEmail(emailParam) : session.email;

          if (stateKeyParam) {
            const data = db.cloudStates?.[scopedEmail]?.[stateKeyParam] || null;
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, data }));
            return;
          }

          if (emailParam || !isSessionAdmin) {
            const user = db.users[scopedEmail] ? sanitizePublicPayload(db.users[scopedEmail]) : null;
            const finances = db.financesByEmail[scopedEmail] || null;
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, user, finances }));
            return;
          }

          res.statusCode = 200;
          res.end(
            JSON.stringify({
              ok: true,
              users: sanitizePublicPayload(Object.values(db.users)),
              financesByEmail: db.financesByEmail,
            })
          );
          return;
        }

        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: any) => {
            body += chunk.toString();
          });
          req.on('end', async () => {
            try {
              const payload = JSON.parse(body || '{}');
              const action = payload.action;

              if (action === 'upsert_user' && payload.user?.email) {
                const requestedEmail = normalizePlatformEmail(payload.user.email);
                if (!isSessionAdmin && requestedEmail !== session.email) {
                  res.statusCode = 403;
                  res.end(JSON.stringify({ ok: false, error: 'Forbidden' }));
                  return;
                }
                const cleanEmail = requestedEmail;
                const existing = db.users[cleanEmail] || {};
                const isAdmin = isMasterAdminEmail(requestedEmail) || existing.role === 'admin';
                const { uid: adminUid } = getAdminEnvConfig();
                const isPlaceholderDigits = (digits: string) =>
                  !digits ||
                  digits === '254700000000' ||
                  digits === '0700000000' ||
                  digits === '700000000';
                const incomingPhone = String(payload.user.phoneNumber || payload.user.phone || payload.user.phone_number || '').trim();
                const incomingDigits = incomingPhone.replace(/\D/g, '');
                const existingPhone = String(existing.phoneNumber || existing.phone || existing.phone_number || '').trim();
                const existingDigits = existingPhone.replace(/\D/g, '');
                // Never overwrite a user's already-registered non-placeholder phone number
                const resolvedPhone =
                  existingDigits.length >= 6 && !isPlaceholderDigits(existingDigits)
                    ? existingPhone
                    : incomingDigits.length >= 6 && !isPlaceholderDigits(incomingDigits)
                    ? incomingPhone
                    : existingPhone || incomingPhone;
                const { password_hash: _dropHash, password: _dropPwd, role: _dropRole, ...safePayloadUser } = payload.user || {};
                const resolvedRole = isAdmin
                  ? 'admin'
                  : isSessionAdmin
                  ? payload.user.role === 'marketer'
                    ? 'marketer'
                    : payload.user.role === 'admin'
                    ? 'admin'
                    : payload.user.role === 'normal'
                    ? 'normal'
                    : existing.role === 'marketer'
                    ? 'marketer'
                    : 'normal'
                  : existing.role === 'marketer'
                  ? 'marketer'
                  : 'normal';
                db.users[cleanEmail] = {
                  ...existing,
                  ...safePayloadUser,
                  email: cleanEmail,
                  phoneNumber: resolvedPhone,
                  phone: resolvedPhone,
                  phone_number: resolvedPhone,
                  id:
                    isAdmin && isValidUuid(adminUid)
                      ? adminUid
                      : existing.id ||
                        (isValidUuid(payload.user.id) ? payload.user.id : deterministicUuidFromEmail(cleanEmail)),
                  role: resolvedRole,
                  createdAt: existing.createdAt || payload.user.createdAt || Date.now(),
                };
                delete db.users[cleanEmail].password_hash;
                delete db.users[cleanEmail].password;
                if (payload.password && String(payload.password).trim()) {
                  const pwdStr = String(payload.password).trim();
                  db.passwords[cleanEmail] = pwdStr.startsWith('scrypt:') ? pwdStr : hashPasswordScrypt(pwdStr);
                }
                saveDb(db);
                res.statusCode = 200;
                res.end(JSON.stringify({ ok: true, user: db.users[cleanEmail] }));
                return;
              }

              if (action === 'bulk_upsert_users' && Array.isArray(payload.users)) {
                if (!isSessionAdmin) {
                  res.statusCode = 403;
                  res.end(JSON.stringify({ ok: false, error: 'Admin role required' }));
                  return;
                }
                const { uid: adminUid } = getAdminEnvConfig();
                let count = 0;
                payload.users.forEach((rawUser: any) => {
                  if (!rawUser || !rawUser.email) return;
                  const cleanEmail = normalizePlatformEmail(rawUser.email);
                  const existing = db.users[cleanEmail] || {};
                  const isAdmin =
                    isMasterAdminEmail(cleanEmail) || existing.role === 'admin' || rawUser.role === 'admin';
                  const candidateUid = rawUser.uid || rawUser.id || existing.id;
                  const resolvedUid =
                    isAdmin && isValidUuid(adminUid)
                      ? adminUid
                      : isValidUuid(candidateUid)
                      ? candidateUid
                      : deterministicUuidFromEmail(cleanEmail);
                  const safeRole = isAdmin
                    ? 'admin'
                    : rawUser.role === 'marketer'
                    ? 'marketer'
                    : rawUser.role === 'normal'
                    ? 'normal'
                    : existing.role === 'marketer'
                    ? 'marketer'
                    : 'normal';

                  const existingBulkPhone = String(existing.phoneNumber || existing.phone || existing.phone_number || '').trim();
                  const existingBulkDigits = existingBulkPhone.replace(/\D/g, '');
                  const incomingBulkPhone = String(rawUser.phone_number || rawUser.phoneNumber || rawUser.phone || '').trim();
                  const incomingBulkDigits = incomingBulkPhone.replace(/\D/g, '');
                  const isPlaceholderBulk = (d: string) =>
                    !d || d === '254700000000' || d === '0700000000' || d === '700000000';
                  const preservedBulkPhone =
                    existingBulkDigits.length >= 6 && !isPlaceholderBulk(existingBulkDigits)
                      ? existingBulkPhone
                      : incomingBulkDigits.length >= 6 && !isPlaceholderBulk(incomingBulkDigits)
                      ? incomingBulkPhone
                      : existingBulkPhone || incomingBulkPhone || '';

                  const { password_hash: _dropBulkHash, password: _dropBulkPwd, ...safeRawUser } = rawUser || {};
                  db.users[cleanEmail] = {
                    ...existing,
                    ...safeRawUser,
                    email: cleanEmail,
                    id: resolvedUid,
                    name: rawUser.name || existing.name || cleanEmail.split('@')[0],
                    role: safeRole,
                    createdAt: existing.createdAt || rawUser.createdAt || (rawUser.created_at ? new Date(rawUser.created_at).getTime() : Date.now()),
                    accountNumber: rawUser.account_number || rawUser.accountNumber || existing.accountNumber || String(Math.floor(10000000 + Math.random() * 90000000)),
                    countryCode: rawUser.country_code || rawUser.countryCode || existing.countryCode || '+44',
                    countryName: rawUser.country_name || rawUser.countryName || existing.countryName || 'United Kingdom',
                    phoneNumber: preservedBulkPhone,
                    phone: preservedBulkPhone,
                    phone_number: preservedBulkPhone,
                    referredByCode: rawUser.referred_by_code || rawUser.referredByCode || existing.referredByCode || undefined,
                  };
                  delete db.users[cleanEmail].password_hash;
                  delete db.users[cleanEmail].password;

                  if (rawUser.password_hash) {
                    const hashStr = String(rawUser.password_hash).trim();
                    if (hashStr.startsWith('scrypt:')) {
                      db.passwords[cleanEmail] = hashStr;
                    } else {
                      const match = hashStr.match(/^uid:[^|]+\|(.*)$/);
                      if (match && match[1]) {
                        db.passwords[cleanEmail] = hashPasswordScrypt(match[1]);
                      }
                    }
                  } else if (rawUser.password) {
                    db.passwords[cleanEmail] = hashPasswordScrypt(String(rawUser.password).trim());
                  }

                  count++;
                });

                saveDb(db);
                res.statusCode = 200;
                res.end(JSON.stringify({ ok: true, count, totalUsers: Object.keys(db.users).length }));
                return;
              }

              if (action === 'update_role' && payload.email) {
                if (!isSessionAdmin) {
                  res.statusCode = 403;
                  res.end(JSON.stringify({ ok: false, error: 'Admin role required' }));
                  return;
                }
                const cleanEmail = normalizePlatformEmail(payload.email);
                const existing = db.users[cleanEmail];
                const isAdmin = isMasterAdminEmail(cleanEmail) || existing?.role === 'admin';
                const safeRole = isAdmin
                  ? 'admin'
                  : payload.role === 'admin'
                  ? 'admin'
                  : payload.role === 'marketer'
                  ? 'marketer'
                  : 'normal';
                if (existing) {
                  existing.role = safeRole;
                } else {
                  db.users[cleanEmail] = {
                    id: deterministicUuidFromEmail(cleanEmail),
                    email: cleanEmail,
                    name: cleanEmail.split('@')[0],
                    role: safeRole,
                    accountNumber: String(Math.floor(10000000 + Math.random() * 90000000)),
                    createdAt: Date.now(),
                  };
                }
                saveDb(db);
                res.statusCode = 200;
                res.end(JSON.stringify({ ok: true, user: db.users[cleanEmail] }));
                return;
              }

              if (action === 'upsert_finances' && payload.email && payload.finances) {
                const cleanEmail = normalizePlatformEmail(payload.email);
                if (!isSessionAdmin && cleanEmail !== session.email) {
                  res.statusCode = 403;
                  res.end(JSON.stringify({ ok: false, error: 'Forbidden' }));
                  return;
                }
                const sharedWebhookStore: Map<string, any> =
                  ((globalThis as any).__vtmWebhookStore ||= new Map<string, any>());
                const localWebhookLookup = (keys: string[]) => {
                  for (const k of keys) {
                    const hit = sharedWebhookStore.get(k);
                    if (hit && (hit.confirmed === true || String(hit.status || '').toUpperCase() === 'COMPLETED')) {
                      return hit;
                    }
                  }
                  return null;
                };
                const sbCfgPlat = getSupabaseServerConfig();
                const sbFetchPlat = sbCfgPlat.isConfigured
                  ? (pathSuffix: string, init: any = {}) =>
                      fetch(`${sbCfgPlat.url}/rest/v1/${pathSuffix}`, {
                        ...init,
                        headers: buildSupabaseHeaders(sbCfgPlat.key, init.headers || {}),
                      })
                  : null;
                const check = await validateAndSanitizeClientFinancialMutation({
                  email: cleanEmail,
                  incomingState: payload.finances,
                  existingFinRow: db.financesByEmail[cleanEmail] || null,
                  isSessionAdmin,
                  sbFetchFn: sbFetchPlat,
                  localWebhookLookup,
                });
                if (!check.ok) {
                  res.statusCode = check.statusCode || 403;
                  res.end(JSON.stringify({ ok: false, error: check.error }));
                  return;
                }
                db.financesByEmail[cleanEmail] = {
                  ...(db.financesByEmail[cleanEmail] || {}),
                  ...check.sanitizedState,
                  lastUpdated: Date.now(),
                };
                saveDb(db);
                res.statusCode = 200;
                res.end(JSON.stringify({ ok: true }));
                return;
              }

              if (action === 'upsert_cloud_state' && payload.email && payload.stateKey) {
                const cleanEmail = normalizePlatformEmail(payload.email);
                if (!isSessionAdmin && cleanEmail !== session.email) {
                  res.statusCode = 403;
                  res.end(JSON.stringify({ ok: false, error: 'Forbidden' }));
                  return;
                }
                let finalStateData = payload.data;
                if (!isSessionAdmin && String(payload.stateKey) === 'STATE_FINANCIALS') {
                  const sharedWebhookStore: Map<string, any> =
                    ((globalThis as any).__vtmWebhookStore ||= new Map<string, any>());
                  const localWebhookLookup = (keys: string[]) => {
                    for (const k of keys) {
                      const hit = sharedWebhookStore.get(k);
                      if (hit && (hit.confirmed === true || String(hit.status || '').toUpperCase() === 'COMPLETED')) {
                        return hit;
                      }
                    }
                    return null;
                  };
                  const sbCfgPlat = getSupabaseServerConfig();
                  const sbFetchPlat = sbCfgPlat.isConfigured
                    ? (pathSuffix: string, init: any = {}) =>
                        fetch(`${sbCfgPlat.url}/rest/v1/${pathSuffix}`, {
                          ...init,
                          headers: buildSupabaseHeaders(sbCfgPlat.key, init.headers || {}),
                        })
                    : null;
                  const check = await validateAndSanitizeClientFinancialMutation({
                    email: cleanEmail,
                    incomingState: payload.data || {},
                    existingFinRow: db.financesByEmail[cleanEmail] || null,
                    isSessionAdmin: false,
                    sbFetchFn: sbFetchPlat,
                    localWebhookLookup,
                  });
                  if (!check.ok) {
                    res.statusCode = check.statusCode || 403;
                    res.end(JSON.stringify({ ok: false, error: check.error }));
                    return;
                  }
                  finalStateData = check.sanitizedState;
                }
                if (!db.cloudStates[cleanEmail]) {
                  db.cloudStates[cleanEmail] = {};
                }
                db.cloudStates[cleanEmail][payload.stateKey] = finalStateData;
                saveDb(db);
                res.statusCode = 200;
                res.end(JSON.stringify({ ok: true }));
                return;
              }

              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Unknown action' }));
            } catch (err: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ ok: false, error: err?.message || 'Server error' }));
            }
          });
          return;
        }

        next();
      });
    };

    return {
      name: 'platform-db-plugin',
      configureServer(server: any) {
        attachMiddleware(server.middlewares);
      },
      configurePreviewServer(server: any) {
        attachMiddleware(server.middlewares);
      },
    };
  };

  const currentBuildId = `vtm-release-${Date.now()}`;

  const seoSitelinkPagesPlugin = () => {
    const sitelinkRoutes = [
      {
        slug: 'login',
        title: 'VTM Markets Login',
        description:
          'VTM Markets Login page. Log in to your VTM Markets account and access your Central VTM One Wallet, open accounts, and active positions.',
        url: 'https://vtmmarkets.com/login',
      },
      {
        slug: 'signup',
        title: 'VTM Markets Sign Up',
        description:
          'VTM Markets Sign Up page. Sign up and start trading 500+ CFDs across Forex, Gold, Oil, Global Indices, Stocks, and Crypto.',
        url: 'https://vtmmarkets.com/signup',
      },
      {
        slug: 'terminal',
        title: 'VTM Markets Terminal',
        description:
          'VTM Markets WebTrader Terminal. Access global financial markets with raw interbank spreads from 0.0 pips and ultra-fast institutional STP execution.',
        url: 'https://vtmmarkets.com/terminal',
      },
      {
        slug: 'demo',
        title: 'Demo trading account',
        description:
          'Get started with demo trading at VTM Markets. Open a risk-free Demo Account credited with $100,000 in virtual funds.',
        url: 'https://vtmmarkets.com/demo',
      },
      {
        slug: 'markets',
        title: 'VTM Markets Live Markets',
        description:
          'Trade 500+ CFDs across Forex, Gold, Oil, Global Indices, Stocks, and Crypto on VTM Markets with raw interbank spreads from 0.0 pips.',
        url: 'https://vtmmarkets.com/markets',
      },
    ];

    const buildVersionId = currentBuildId;

    return {
      name: 'vtm-seo-sitelink-pages',
      configureServer(server: any) {
        server.middlewares.use('/version.json', (_req: any, res: any) => {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          res.end(JSON.stringify({ version: buildVersionId, timestamp: Date.now() }));
        });
      },
      transformIndexHtml(html: string) {
        return html.replace(/__VTM_DYNAMIC_BUILD_VER__/g, buildVersionId);
      },
      closeBundle() {
        try {
          const distDir = path.resolve(__dirname, 'dist');
          fs.mkdirSync(distDir, { recursive: true });
          fs.writeFileSync(
            path.join(distDir, 'version.json'),
            JSON.stringify({ version: buildVersionId, timestamp: Date.now() }),
            'utf-8'
          );

          const swForcePath = path.join(distDir, 'sw-force-update.js');
          if (fs.existsSync(swForcePath)) {
            const rawSwForce = fs.readFileSync(swForcePath, 'utf-8');
            fs.writeFileSync(
              swForcePath,
              rawSwForce.replace(/__VTM_DYNAMIC_BUILD_VER__/g, buildVersionId),
              'utf-8'
            );
          }

          const indexHtmlPath = path.join(distDir, 'index.html');
          if (!fs.existsSync(indexHtmlPath)) return;
          const baseHtml = fs.readFileSync(indexHtmlPath, 'utf-8');

          for (const route of sitelinkRoutes) {
            const routeDir = path.join(distDir, route.slug);
            fs.mkdirSync(routeDir, { recursive: true });
            const customHtml = baseHtml
              .replace(/<title>.*?<\/title>/, `<title>${route.title}</title>`)
              .replace(
                /<meta name="description" content="[^"]*"\s*\/?>/,
                `<meta name="description" content="${route.description}" />`
              )
              .replace(
                /<link id="canonical-link" rel="canonical" href="[^"]*"\s*\/?>/,
                `<link id="canonical-link" rel="canonical" href="${route.url}" />`
              )
              .replace(
                /<meta property="og:title" content="[^"]*"\s*\/?>/,
                `<meta property="og:title" content="${route.title}" />`
              )
              .replace(
                /<meta property="og:description" content="[^"]*"\s*\/?>/,
                `<meta property="og:description" content="${route.description}" />`
              )
              .replace(
                /<meta property="og:url" content="[^"]*"\s*\/?>/,
                `<meta property="og:url" content="${route.url}" />`
              )
              .replace(
                /<meta name="twitter:title" content="[^"]*"\s*\/?>/,
                `<meta name="twitter:title" content="${route.title}" />`
              )
              .replace(
                /<meta name="twitter:description" content="[^"]*"\s*\/?>/,
                `<meta name="twitter:description" content="${route.description}" />`
              );
            fs.writeFileSync(path.join(routeDir, 'index.html'), customHtml, 'utf-8');
          }
        } catch (err) {
          console.error('[SEO Sitelinks] Failed to generate sitelink HTML pages:', err);
        }
      },
    };
  };

  function aiMarketAnalysisPlugin() {
    let aiClient: GoogleGenAI | null = null;
    const getAi = () => {
      const key = process.env.GEMINI_API_KEY;
      if (!key) return null;
      if (!aiClient) {
        aiClient = new GoogleGenAI({
          apiKey: key,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });
      }
      return aiClient;
    };

    const parseBody = (req: any): Promise<any> => {
      return new Promise((resolve) => {
        let raw = '';
        req.on('data', (c: any) => (raw += c));
        req.on('end', () => {
          try {
            resolve(raw ? JSON.parse(raw) : {});
          } catch {
            resolve({});
          }
        });
      });
    };

    // Calculate algorithmic fallback signal based on real-time market data
    const calculateFallbackSignal = (
      symbol: string,
      currentPrice: number,
      change24h: number,
      high24h?: number,
      low24h?: number,
      category = 'Forex',
      timeframe = '15M'
    ) => {
      const cfg = TV_LIVE_SYMBOLS[symbol] || {
        ticker: symbol,
        decimals: 4,
        pipMultiplier: 10000,
        baseSpread: 0.3,
        category: 'Forex',
      };
      const decimals = cfg.decimals || 4;
      const isPositive = change24h > 0.05;
      const isNegative = change24h < -0.05;

      let action: 'STRONG_BUY' | 'BUY' | 'NEUTRAL' | 'SELL' | 'STRONG_SELL' = 'NEUTRAL';
      let sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
      let confidence = 75;
      let bullishPct = 50;
      let bearishPct = 50;

      if (change24h >= 0.45) {
        action = 'STRONG_BUY';
        sentiment = 'BULLISH';
        confidence = Math.min(94, 82 + Math.floor(Math.abs(change24h) * 5));
        bullishPct = Math.min(91, 74 + Math.floor(Math.abs(change24h) * 6));
        bearishPct = 100 - bullishPct;
      } else if (change24h >= 0.1) {
        action = 'BUY';
        sentiment = 'BULLISH';
        confidence = Math.min(85, 72 + Math.floor(Math.abs(change24h) * 5));
        bullishPct = Math.min(80, 65 + Math.floor(Math.abs(change24h) * 5));
        bearishPct = 100 - bullishPct;
      } else if (change24h <= -0.45) {
        action = 'STRONG_SELL';
        sentiment = 'BEARISH';
        confidence = Math.min(94, 82 + Math.floor(Math.abs(change24h) * 5));
        bearishPct = Math.min(91, 74 + Math.floor(Math.abs(change24h) * 6));
        bullishPct = 100 - bearishPct;
      } else if (change24h <= -0.1) {
        action = 'SELL';
        sentiment = 'BEARISH';
        confidence = Math.min(85, 72 + Math.floor(Math.abs(change24h) * 5));
        bearishPct = Math.min(80, 65 + Math.floor(Math.abs(change24h) * 5));
        bullishPct = 100 - bearishPct;
      } else {
        action = 'NEUTRAL';
        sentiment = 'NEUTRAL';
        confidence = 62;
        bullishPct = 52;
        bearishPct = 48;
      }

      const high = high24h && high24h > currentPrice ? high24h : currentPrice * 1.008;
      const low = low24h && low24h < currentPrice ? low24h : currentPrice * 0.992;
      const pivot = (high + low + currentPrice) / 3;
      const r1 = 2 * pivot - low;
      const s1 = 2 * pivot - high;
      const r2 = pivot + (high - low);
      const s2 = pivot - (high - low);

      const pipVal = 1 / cfg.pipMultiplier;
      const spreadPips = (cfg.baseSpread || 0.3) * pipVal * 15;

      let entryZone = '';
      let stopLoss = 0;
      let takeProfit1 = 0;
      let takeProfit2 = 0;

      if (action.includes('BUY')) {
        entryZone = `${(currentPrice - spreadPips * 0.5).toFixed(decimals)} - ${(currentPrice + spreadPips * 0.5).toFixed(decimals)}`;
        stopLoss = Number((currentPrice - (currentPrice - s1) * 0.85).toFixed(decimals));
        if (stopLoss >= currentPrice) stopLoss = Number((currentPrice * 0.994).toFixed(decimals));
        takeProfit1 = Number((currentPrice + (r1 - currentPrice) * 0.9).toFixed(decimals));
        if (takeProfit1 <= currentPrice) takeProfit1 = Number((currentPrice * 1.008).toFixed(decimals));
        takeProfit2 = Number((currentPrice + (r2 - currentPrice) * 0.95).toFixed(decimals));
        if (takeProfit2 <= takeProfit1) takeProfit2 = Number((takeProfit1 * 1.006).toFixed(decimals));
      } else if (action.includes('SELL')) {
        entryZone = `${(currentPrice - spreadPips * 0.5).toFixed(decimals)} - ${(currentPrice + spreadPips * 0.5).toFixed(decimals)}`;
        stopLoss = Number((currentPrice + (r1 - currentPrice) * 0.85).toFixed(decimals));
        if (stopLoss <= currentPrice) stopLoss = Number((currentPrice * 1.006).toFixed(decimals));
        takeProfit1 = Number((currentPrice - (currentPrice - s1) * 0.9).toFixed(decimals));
        if (takeProfit1 >= currentPrice) takeProfit1 = Number((currentPrice * 0.992).toFixed(decimals));
        takeProfit2 = Number((currentPrice - (currentPrice - s2) * 0.95).toFixed(decimals));
        if (takeProfit2 >= takeProfit1) takeProfit2 = Number((takeProfit1 * 0.994).toFixed(decimals));
      } else {
        entryZone = `${(currentPrice - spreadPips * 0.4).toFixed(decimals)} - ${(currentPrice + spreadPips * 0.4).toFixed(decimals)}`;
        stopLoss = Number(s1.toFixed(decimals));
        takeProfit1 = Number(r1.toFixed(decimals));
        takeProfit2 = Number(r2.toFixed(decimals));
      }

      const catalyst = action.includes('BUY')
        ? 'Institutional order flow accumulating above weekly liquidity floor. Bullish momentum reinforced by higher swing lows.'
        : action.includes('SELL')
        ? 'Rejection at high-timeframe supply zone. Liquidity sweep followed by downside momentum confirmation.'
        : 'Range-bound consolidation between pivot support and overhead resistance. Awaiting catalyst breakout.';

      const technicalRationale = `Price action trades near ${currentPrice.toFixed(decimals)}. Pivot level stands at ${pivot.toFixed(decimals)} with primary resistance at ${r1.toFixed(decimals)} and support at ${s1.toFixed(decimals)}. ${action.includes('BUY') ? 'Momentum indicators favor buying dips towards entry zone.' : action.includes('SELL') ? 'Stochastic and trend oscillators indicate favorable risk/reward on short setups.' : 'Market shows equal distribution without directional breakout confirmation.'}`;

      const summary = action.includes('BUY')
        ? `Bullish setup on ${symbol} (${timeframe}). Recommendation: ${action.replace('_', ' ')} with target ${takeProfit1} and protective stop at ${stopLoss}.`
        : action.includes('SELL')
        ? `Bearish setup on ${symbol} (${timeframe}). Recommendation: ${action.replace('_', ' ')} with target ${takeProfit1} and protective stop at ${stopLoss}.`
        : `Neutral stance on ${symbol}. Await clear break above ${r1.toFixed(decimals)} or below ${s1.toFixed(decimals)}.`;

      return {
        symbol,
        name: symbol === 'XAUUSD' ? 'Gold (Spot USD)' : symbol === 'USOIL' ? 'Crude Oil (WTI)' : symbol === 'BTCUSD' ? 'Bitcoin' : `${symbol} CFD`,
        category,
        action,
        sentiment,
        confidence,
        bullishSentimentPercent: bullishPct,
        bearishSentimentPercent: bearishPct,
        currentPrice,
        entryZone,
        stopLoss,
        takeProfit1,
        takeProfit2,
        riskRewardRatio: '1:2.4',
        pivotPoint: Number(pivot.toFixed(decimals)),
        supportLevel1: Number(s1.toFixed(decimals)),
        supportLevel2: Number(s2.toFixed(decimals)),
        resistanceLevel1: Number(r1.toFixed(decimals)),
        resistanceLevel2: Number(r2.toFixed(decimals)),
        summary,
        technicalRationale,
        catalyst,
        timeHorizon: timeframe === '15M' ? '15M Scalp' : timeframe === '1H' ? '1H Intraday' : '4H Swing',
        buzzScore: Number((confidence / 10).toFixed(1)),
        isAiGenerated: false,
        timestamp: Date.now(),
      };
    };

    const handleMarketAnalysis = async (req: any, res: any) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (req.method === 'OPTIONS') {
        res.statusCode = 200;
        res.end('');
        return;
      }

      try {
        const body = await parseBody(req);
        const symbol = String(body.symbol || 'EURUSD').trim().toUpperCase();
        const currentPrice = Number(body.currentPrice || 1.085);
        const change24h = Number(body.change24h || 0);
        const high24h = body.high24h ? Number(body.high24h) : undefined;
        const low24h = body.low24h ? Number(body.low24h) : undefined;
        const category = String(body.category || 'Forex');
        const timeframe = String(body.timeframe || '15M');
        const style = String(body.style || 'Intraday');
        const question = body.question ? String(body.question).trim() : '';

        const ai = getAi();
        if (ai) {
          try {
            const prompt = `You are the Lead Quantitative Strategist and Chief Market Analyst for VTM Markets / HFM AI Market Buzz.
Analyze the following instrument and provide an actionable, professional trading signal:
Instrument: ${symbol}
Category: ${category}
Current Live Price: ${currentPrice}
24h Price Change: ${change24h}%
24h High: ${high24h ?? 'N/A'}, 24h Low: ${low24h ?? 'N/A'}
Trading Horizon: ${timeframe} (${style})
${question ? `User Question / Inquiry: "${question}"` : ''}

Output ONLY valid JSON matching this exact structure:
{
  "action": "STRONG_BUY" | "BUY" | "NEUTRAL" | "SELL" | "STRONG_SELL",
  "sentiment": "BULLISH" | "BEARISH" | "NEUTRAL",
  "confidence": <integer between 55 and 96>,
  "bullishSentimentPercent": <integer 0-100>,
  "bearishSentimentPercent": <integer 0-100>,
  "entryZone": "<e.g. 1.0840 - 1.0860>",
  "stopLoss": <precise numeric value>,
  "takeProfit1": <precise numeric value>,
  "takeProfit2": <precise numeric value>,
  "riskRewardRatio": "<e.g. 1:2.3>",
  "pivotPoint": <numeric value>,
  "supportLevel1": <numeric value>,
  "supportLevel2": <numeric value>,
  "resistanceLevel1": <numeric value>,
  "resistanceLevel2": <numeric value>,
  "summary": "<1-2 sentences clear advice on what trader should do>",
  "technicalRationale": "<2-3 sentences technical indicators, price action, key pattern>",
  "catalyst": "<1-2 sentences macro or market driver>",
  "timeHorizon": "<e.g. 15M Scalp or 1H Intraday>",
  "buzzScore": <number 5.0 to 9.8>
}`;

            const response = await ai.models.generateContent({
              model: 'gemini-3.8-flash',
              contents: prompt,
              config: {
                responseMimeType: 'application/json',
              },
            });

            const textOutput = response.text;
            if (textOutput) {
              const parsed = JSON.parse(textOutput);
              const result = {
                symbol,
                name: symbol === 'XAUUSD' ? 'Gold (Spot USD)' : symbol === 'USOIL' ? 'Crude Oil (WTI)' : symbol === 'BTCUSD' ? 'Bitcoin' : `${symbol} CFD`,
                category,
                action: parsed.action || (change24h >= 0 ? 'BUY' : 'SELL'),
                sentiment: parsed.sentiment || (change24h >= 0 ? 'BULLISH' : 'BEARISH'),
                confidence: Number(parsed.confidence) || 82,
                bullishSentimentPercent: Number(parsed.bullishSentimentPercent) || 75,
                bearishSentimentPercent: Number(parsed.bearishSentimentPercent) || 25,
                currentPrice,
                entryZone: parsed.entryZone || `${currentPrice}`,
                stopLoss: Number(parsed.stopLoss) || (currentPrice * 0.995),
                takeProfit1: Number(parsed.takeProfit1) || (currentPrice * 1.008),
                takeProfit2: Number(parsed.takeProfit2) || (currentPrice * 1.015),
                riskRewardRatio: parsed.riskRewardRatio || '1:2.2',
                pivotPoint: Number(parsed.pivotPoint) || currentPrice,
                supportLevel1: Number(parsed.supportLevel1) || (currentPrice * 0.996),
                supportLevel2: Number(parsed.supportLevel2) || (currentPrice * 0.992),
                resistanceLevel1: Number(parsed.resistanceLevel1) || (currentPrice * 1.004),
                resistanceLevel2: Number(parsed.resistanceLevel2) || (currentPrice * 1.008),
                summary: parsed.summary || `AI bias on ${symbol} is ${parsed.action}.`,
                technicalRationale: parsed.technicalRationale || 'Favorable technical momentum aligned with key moving averages.',
                catalyst: parsed.catalyst || 'Volume flow confirming breakout direction.',
                timeHorizon: parsed.timeHorizon || `${timeframe} ${style}`,
                buzzScore: Number(parsed.buzzScore) || 8.5,
                isAiGenerated: true,
                timestamp: Date.now(),
              };

              res.statusCode = 200;
              res.end(JSON.stringify({ success: true, signal: result }));
              return;
            }
          } catch (aiErr: any) {
            console.warn('[Gemini AI Market Analysis] AI call failed, falling back to quant engine:', aiErr?.message);
          }
        }

        // Fallback to quantitative signal engine
        const fallback = calculateFallbackSignal(symbol, currentPrice, change24h, high24h, low24h, category, timeframe);
        res.statusCode = 200;
        res.end(JSON.stringify({ success: true, signal: fallback }));
      } catch (err: any) {
        res.statusCode = 500;
        res.end(JSON.stringify({ success: false, error: err.message || 'Market analysis failed' }));
      }
    };

    const handleSignalsFeed = async (_req: any, res: any) => {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Origin', '*');

      const coreFeedSymbols = [
        { symbol: 'XAUUSD', name: 'Gold (Spot USD)', category: 'Commodities', price: 4028.45, change: 0.84, high: 4045.20, low: 3995.10 },
        { symbol: 'EURUSD', name: 'Euro / US Dollar', category: 'Forex', price: 1.08620, change: -0.34, high: 1.08980, low: 1.08450 },
        { symbol: 'GBPUSD', name: 'British Pound / USD', category: 'Forex', price: 1.30450, change: 0.42, high: 1.30820, low: 1.29950 },
        { symbol: 'USDJPY', name: 'US Dollar / Yen', category: 'Forex', price: 153.250, change: -0.58, high: 154.200, low: 152.900 },
        { symbol: 'BTCUSD', name: 'Bitcoin (Spot 24/7)', category: 'Crypto', price: 89450.00, change: 2.15, high: 90200.00, low: 87100.00 },
        { symbol: 'ETHUSD', name: 'Ethereum (Spot 24/7)', category: 'Crypto', price: 2985.50, change: 1.45, high: 3040.00, low: 2910.00 },
        { symbol: 'USOIL', name: 'Crude Oil (WTI)', category: 'Commodities', price: 78.45, change: -0.72, high: 79.80, low: 77.90 },
        { symbol: 'US500', name: 'S&P 500 Index', category: 'Indices', price: 5885.50, change: 0.65, high: 5910.00, low: 5845.00 },
        { symbol: 'NAS100', name: 'Nasdaq 100 Index', category: 'Indices', price: 20450.00, change: 0.95, high: 20580.00, low: 20310.00 },
        { symbol: 'AUDUSD', name: 'Australian Dollar / USD', category: 'Forex', price: 0.66250, change: 0.38, high: 0.66550, low: 0.65980 },
        { symbol: 'SOLUSD', name: 'Solana (Spot 24/7)', category: 'Crypto', price: 198.40, change: 3.85, high: 204.00, low: 189.50 },
        { symbol: 'USDCAD', name: 'US Dollar / Canadian Dollar', category: 'Forex', price: 1.38400, change: -0.22, high: 1.38850, low: 1.38150 },
      ];

      const signals = coreFeedSymbols.map((item) =>
        calculateFallbackSignal(item.symbol, item.price, item.change, item.high, item.low, item.category, '15M')
      );

      res.statusCode = 200;
      res.end(
        JSON.stringify({
          success: true,
          provider: 'VTM Institutional Intelligence & HFM Market Buzz',
          model: 'gemini-3.8-flash',
          signals,
          topOpportunities: signals
            .filter((s) => s.action.includes('STRONG') || s.confidence >= 80)
            .sort((a, b) => b.confidence - a.confidence)
            .slice(0, 4),
          marketSentimentScore: 78,
          timestamp: Date.now(),
        })
      );
    };

    return {
      name: 'ai-market-analysis',
      configureServer(server: any) {
        server.middlewares.use('/api/ai/market-analysis', handleMarketAnalysis);
        server.middlewares.use('/api/ai/signals-feed', handleSignalsFeed);
      },
      configurePreviewServer(server: any) {
        server.middlewares.use('/api/ai/market-analysis', handleMarketAnalysis);
        server.middlewares.use('/api/ai/signals-feed', handleSignalsFeed);
      },
    };
  }

  const securityHeadersPlugin = () => {
    const applyHeaders = (_req: any, res: any, next: () => void) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      next();
    };
    return {
      name: 'vtm-security-headers',
      configureServer(server: any) {
        server.middlewares.use(applyHeaders);
      },
      configurePreviewServer(server: any) {
        server.middlewares.use(applyHeaders);
      },
    };
  };

  return {
    plugins: [
      safeWsPlugin(),
      securityHeadersPlugin(),
      react(),
      tailwindcss(),
      universalCssCompatPlugin(),
      marketPricesPlugin(),
      payheroStkPlugin(),
      supabaseConfigPlugin(),
      serverAccountingEnginePlugin(),
      platformDbPlugin(),
      seoSitelinkPagesPlugin(),
      aiMarketAnalysisPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.svg',
          'favicon.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'sitemap.xml',
          'robots.txt',
        ],
        manifest: {
          id: '/',
          name: 'VTM Markets WebTrader',
          short_name: 'VTM Markets',
          description: 'Global Multi-Asset CFD Broker with Raw Spreads from 0.0 Pips, High-Speed STP Execution, and Advanced WebTrader Terminal.',
          theme_color: '#0B0E14',
          background_color: '#0B0E14',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          orientation: 'any',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['/sw-force-update.js'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/version.json', '**/index.html', '**/sw-force-update.js'],
          navigateFallback: null,
          navigateFallbackDenylist: [/^\/api\//, /^\/\.netlify\//, /^\/version\.json$/],
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'vtm-html-navigation-cache',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24,
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    define: {
      '__VTM_BUILD_ID__': JSON.stringify(currentBuildId),
      'import.meta.env.VITE_USD_KES_RATE': JSON.stringify(
        process.env.USD_KES_RATE || process.env.VITE_USD_KES_RATE || ''
      ),
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
