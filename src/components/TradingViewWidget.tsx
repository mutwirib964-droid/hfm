import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { Timeframe, ChartType } from '../types';
import { TradingViewPriceService } from '../services/tradingViewService';
import { checkInstrumentMarketHours } from '../utils/marketHours';
import {
  Maximize2,
  Minimize2,
  RefreshCw,
  Lock,
  PenTool,
} from 'lucide-react';

declare global {
  interface Window {
    TradingView?: {
      widget: new (options: Record<string, unknown>) => void;
    };
  }
}

const TV_SCRIPT_ID = 'tradingview-tv-js-script';
const TV_SCRIPT_SRC = 'https://s3.tradingview.com/tv.js';
let tvScriptPromise: Promise<void> | null = null;

function loadTradingViewScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is not available'));
  }
  if (window.TradingView?.widget) {
    return Promise.resolve();
  }
  if (tvScriptPromise) {
    return tvScriptPromise;
  }

  tvScriptPromise = new Promise<void>((resolve, reject) => {
    let script = document.getElementById(TV_SCRIPT_ID) as HTMLScriptElement | null;

    if (script && script.dataset.tvError === '1') {
      script.remove();
      script = null;
    }

    if (!script) {
      script = document.createElement('script');
      script.id = TV_SCRIPT_ID;
      script.src = TV_SCRIPT_SRC;
      script.async = true;
      document.head.appendChild(script);
    }

    if (window.TradingView?.widget) {
      resolve();
      return;
    }

    let settled = false;
    const cleanup = () => {
      script?.removeEventListener('load', onLoad);
      script?.removeEventListener('error', onError);
      window.clearTimeout(timeoutId);
    };

    const onLoad = () => {
      if (settled) return;
      settled = true;
      if (script) script.dataset.tvLoaded = '1';
      cleanup();
      if (window.TradingView?.widget) {
        resolve();
      } else {
        tvScriptPromise = null;
        reject(new Error('TradingView widget constructor unavailable'));
      }
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      if (script) script.dataset.tvError = '1';
      cleanup();
      tvScriptPromise = null;
      reject(new Error('Failed to load TradingView script'));
    };

    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      if (window.TradingView?.widget) {
        onLoad();
      } else {
        onError();
      }
    }, 9000);

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);

    // Handle edge case where index.html async script finished right before listener attachment
    if (script.dataset.tvLoaded === '1' && window.TradingView?.widget) {
      onLoad();
    }
  });

  return tvScriptPromise;
}

interface TradingViewWidgetProps {
  symbol: string;
  timeframe: Timeframe;
  onTimeframeChange?: (tf: Timeframe) => void;
  chartType?: ChartType;
  isDarkMode: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  bid?: number;
  ask?: number;
  spread?: number;
  decimals?: number;
  pipMultiplier?: number;
  tickDirection?: 'UP' | 'DOWN' | 'NEUTRAL';
  externalShowDrawingToolbar?: boolean;
  onToggleExternalDrawingToolbar?: () => void;
}

export const TradingViewWidget: React.FC<TradingViewWidgetProps> = ({
  symbol,
  timeframe,
  isDarkMode,
  isFullscreen = false,
  onToggleFullscreen,
  bid,
  ask,
  spread,
  decimals = 2,
  externalShowDrawingToolbar,
  onToggleExternalDrawingToolbar,
}) => {
  const [iframeKey, setIframeKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [internalIsFullscreen, setInternalIsFullscreen] = useState(false);
  const effectiveFullscreen = isFullscreen || internalIsFullscreen;

  const handleToggleFullscreen = useCallback(() => {
    if (onToggleFullscreen) {
      onToggleFullscreen();
    } else {
      setInternalIsFullscreen((prev) => !prev);
    }
  }, [onToggleFullscreen]);

  const marketStatus = checkInstrumentMarketHours(symbol);

  // Native TradingView drawing toolbar visibility (Persisted in localStorage; default is false/hidden unless user explicitly clicked to make it visible)
  const DRAW_TOOLBAR_KEY = 'vtm_chart_draw_toolbar';
  const [internalShowDrawingToolbar, setInternalShowDrawingToolbar] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DRAW_TOOLBAR_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const showDrawingToolbar =
    externalShowDrawingToolbar !== undefined ? externalShowDrawingToolbar : internalShowDrawingToolbar;

  const toggleDrawingToolbar = useCallback(() => {
    const next = !showDrawingToolbar;
    if (onToggleExternalDrawingToolbar) {
      onToggleExternalDrawingToolbar();
    } else {
      setInternalShowDrawingToolbar(next);
      try {
        localStorage.setItem(DRAW_TOOLBAR_KEY, next ? 'true' : 'false');
        window.dispatchEvent(new CustomEvent('vtm_chart_draw_toolbar_changed', { detail: next }));
      } catch {}
    }
  }, [showDrawingToolbar, onToggleExternalDrawingToolbar]);

  // Synchronize drawing toolbar across all mounted chart instances
  useEffect(() => {
    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<boolean>;
      if (typeof customEvent.detail === 'boolean') {
        setInternalShowDrawingToolbar(customEvent.detail);
      }
    };
    window.addEventListener('vtm_chart_draw_toolbar_changed', handleSync);
    return () => window.removeEventListener('vtm_chart_draw_toolbar_changed', handleSync);
  }, []);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const tvWidgetContainerRef = useRef<HTMLDivElement | null>(null);

  // Live real-time tick detection for top badges (disabled when market is closed)
  const prevBidRef = React.useRef(bid);
  const prevAskRef = React.useRef(ask);
  const [bidTick, setBidTick] = useState<'UP' | 'DOWN' | null>(null);
  const [askTick, setAskTick] = useState<'UP' | 'DOWN' | null>(null);
  const bidTickRef = React.useRef<'UP' | 'DOWN' | null>(null);
  const askTickRef = React.useRef<'UP' | 'DOWN' | null>(null);
  const setBidTickSafe = (val: 'UP' | 'DOWN' | null) => {
    if (bidTickRef.current === val) return;
    bidTickRef.current = val;
    setBidTick(val);
  };
  const setAskTickSafe = (val: 'UP' | 'DOWN' | null) => {
    if (askTickRef.current === val) return;
    askTickRef.current = val;
    setAskTick(val);
  };

  React.useEffect(() => {
    if (!marketStatus.isOpen) {
      prevBidRef.current = bid;
      setBidTickSafe(null);
      return;
    }
    if (bid !== undefined && prevBidRef.current !== undefined && bid !== prevBidRef.current) {
      setBidTickSafe(bid > prevBidRef.current ? 'UP' : 'DOWN');
      const t = setTimeout(() => setBidTickSafe(null), 650);
      prevBidRef.current = bid;
      return () => clearTimeout(t);
    }
    prevBidRef.current = bid;
  }, [bid, marketStatus.isOpen]);

  React.useEffect(() => {
    if (!marketStatus.isOpen) {
      prevAskRef.current = ask;
      setAskTickSafe(null);
      return;
    }
    if (ask !== undefined && prevAskRef.current !== undefined && ask !== prevAskRef.current) {
      setAskTickSafe(ask > prevAskRef.current ? 'UP' : 'DOWN');
      const t = setTimeout(() => setAskTickSafe(null), 650);
      prevAskRef.current = ask;
      return () => clearTimeout(t);
    }
    prevAskRef.current = ask;
  }, [ask, marketStatus.isOpen]);

  // Map timeframe to TradingView interval string
  const tvInterval = useMemo(() => {
    switch (timeframe) {
      case '1M':
        return '1';
      case '5M':
        return '5';
      case '15M':
        return '15';
      case '1H':
        return '60';
      case '4H':
        return '240';
      case '1D':
        return 'D';
      case '1W':
        return 'W';
      default:
        return '15';
    }
  }, [timeframe]);

  const tvSymbol = useMemo(() => {
    return TradingViewPriceService.getTVSymbolForEmbed(symbol);
  }, [symbol]);

  const initializedSignatureRef = useRef<string | null>(null);
  const widgetInstanceCounterRef = useRef(0);

  // Initialize official TradingView Advanced Chart Widget with visibility deferral & real iframe load tracking
  useEffect(() => {
    const containerEl = tvWidgetContainerRef.current;
    if (!containerEl) return;

    let isDisposed = false;
    let mutationObserver: MutationObserver | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let fallbackTimer: number | null = null;
    let attachedIframe: HTMLIFrameElement | null = null;

    const currentSignature = `${tvSymbol}|${tvInterval}|${isDarkMode ? 'dark' : 'light'}|${showDrawingToolbar ? '1' : '0'}|${iframeKey}`;

    const clearFrameWatchers = () => {
      if (mutationObserver) {
        mutationObserver.disconnect();
        mutationObserver = null;
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (attachedIframe) {
        attachedIframe.removeEventListener('load', handleIframeLoaded);
        attachedIframe = null;
      }
    };

    function handleIframeLoaded() {
      if (isDisposed) return;
      clearFrameWatchers();
      setIsLoading(false);
    }

    const mountChartWidget = async () => {
      if (isDisposed || !tvWidgetContainerRef.current) return;
      if (initializedSignatureRef.current === currentSignature) {
        setIsLoading(false);
        return;
      }

      setLoadError(false);
      setIsLoading(true);

      try {
        await loadTradingViewScript();
      } catch {
        if (!isDisposed) {
          setIsLoading(false);
          setLoadError(true);
        }
        return;
      }

      const targetContainer = tvWidgetContainerRef.current;
      if (isDisposed || !targetContainer || !window.TradingView?.widget) return;

      // Skip mounting while hidden via display:none; ResizeObserver will trigger mount as soon as visible
      if (targetContainer.clientWidth === 0 || targetContainer.clientHeight === 0) {
        return;
      }

      initializedSignatureRef.current = currentSignature;
      clearFrameWatchers();
      targetContainer.replaceChildren();

      widgetInstanceCounterRef.current += 1;
      const chartDiv = document.createElement('div');
      const uniqueId = `tv_chart_${tvSymbol.replace(/[^A-Za-z0-9]/g, '')}_${widgetInstanceCounterRef.current}`;
      chartDiv.id = uniqueId;
      chartDiv.style.width = '100%';
      chartDiv.style.height = '100%';
      targetContainer.appendChild(chartDiv);

      const watchIframe = (iframeEl: HTMLIFrameElement) => {
        if (attachedIframe === iframeEl) return;
        if (attachedIframe) {
          attachedIframe.removeEventListener('load', handleIframeLoaded);
        }
        attachedIframe = iframeEl;
        iframeEl.addEventListener('load', handleIframeLoaded);
      };

      mutationObserver = new MutationObserver(() => {
        const iframeEl = targetContainer.querySelector('iframe');
        if (iframeEl) {
          watchIframe(iframeEl);
        }
      });
      mutationObserver.observe(targetContainer, { childList: true, subtree: true });

      // Safety fallback so slow third-party iframe load events never block chart interaction
      fallbackTimer = window.setTimeout(() => {
        if (!isDisposed) {
          clearFrameWatchers();
          setIsLoading(false);
        }
      }, 2200);

      try {
        new window.TradingView.widget({
          autosize: true,
          symbol: tvSymbol,
          interval: tvInterval,
          timezone: 'Etc/UTC',
          theme: isDarkMode ? 'dark' : 'light',
          style: '1', // Candlesticks
          locale: 'en',
          toolbar_bg: isDarkMode ? '#181B20' : '#F8FAFC',
          loading_screen: {
            backgroundColor: isDarkMode ? '#121418' : '#FFFFFF',
            foregroundColor: '#E51937',
          },
          enable_publishing: false,
          hide_side_toolbar: !showDrawingToolbar, // false = SHOW left drawing toolbar; true = HIDE
          allow_symbol_change: false,
          container_id: uniqueId,
          withdateranges: false,
          details: false,
          hotlist: false,
          calendar: false,
          show_popup_button: false,
          hide_legend: false,
          save_image: false,
          disabled_features: [
            'header_symbol_search',
            'header_compare',
            'header_saveload',
            'popup_hints',
          ],
        });

        const immediateIframe = targetContainer.querySelector('iframe');
        if (immediateIframe) {
          watchIframe(immediateIframe);
        }
      } catch (err) {
        console.warn('Failed to initialize TradingView tv.js widget:', err);
        clearFrameWatchers();
        if (!isDisposed) {
          setIsLoading(false);
          setLoadError(true);
        }
      }
    };

    if (containerEl.clientWidth > 0 && containerEl.clientHeight > 0) {
      void mountChartWidget();
    }

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        if (isDisposed) return;
        const entry = entries[0];
        const width = entry?.contentRect?.width ?? containerEl.clientWidth;
        const height = entry?.contentRect?.height ?? containerEl.clientHeight;
        if (width > 0 && height > 0) {
          if (initializedSignatureRef.current !== currentSignature) {
            void mountChartWidget();
          } else {
            window.dispatchEvent(new Event('resize'));
          }
        }
      });
      resizeObserver.observe(containerEl);
    }

    return () => {
      isDisposed = true;
      clearFrameWatchers();
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
    };
  }, [tvSymbol, tvInterval, isDarkMode, showDrawingToolbar, iframeKey]);

  // Dispose active iframe DOM nodes strictly on full component unmount
  useEffect(() => {
    return () => {
      initializedSignatureRef.current = null;
      tvWidgetContainerRef.current?.replaceChildren();
    };
  }, []);

  const handleRefresh = useCallback(() => {
    initializedSignatureRef.current = null;
    setIsRefreshing(true);
    setLoadError(false);
    setIsLoading(true);
    setIframeKey((prev) => prev + 1);
    setTimeout(() => {
      setIsRefreshing(false);
    }, 600);
  }, []);

  return (
    <div
      ref={containerRef}
      id="tradingview-live-widget-container"
      className={`relative flex flex-col w-full overflow-hidden transition-all duration-200 border rounded-xl shadow-lg select-none ${
        isDarkMode
          ? 'bg-[#121418] border-neutral-800/90 text-white'
          : 'bg-white border-slate-200 text-slate-900'
      } ${effectiveFullscreen ? 'fixed inset-0 z-50 rounded-none h-screen' : 'h-full min-h-[380px] sm:min-h-[440px]'}`}
    >
      {/* Top Chart Bar: Left retains ONLY Live Quote + Currency; Right retains SELL/BUY quotes + Draw, Refresh & Expand */}
      <div
        className={`flex items-center justify-between px-3 py-2 border-b text-xs z-30 ${
          isDarkMode
            ? 'bg-[#181B20] border-neutral-800/80 text-neutral-300'
            : 'bg-slate-50 border-slate-200 text-slate-700'
        }`}
      >
        {/* Left: Live Quote status + Currency Symbol only */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {marketStatus.isOpen ? (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-500 font-bold text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live Quote</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-400 font-bold text-[10px]">
              <Lock className="w-2.5 h-2.5" />
              <span>Market Closed</span>
            </div>
          )}

          <span className="font-mono font-bold text-xs">{symbol}</span>
        </div>

        {/* Right: Live SELL/BUY badges + Draw, Refresh, Expand */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Real-time SELL (Bid) and BUY (Ask) badges synchronized with execution buttons */}
          {bid !== undefined && ask !== undefined && (() => {
            const mStatus = checkInstrumentMarketHours(symbol);
            return (
              <div className="hidden md:flex items-center gap-1 font-mono text-[10px] shrink-0">
                {!mStatus.isOpen && (
                  <span className="hidden xs:flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/40 text-[9px] font-extrabold tracking-wider uppercase">
                    <Lock className="w-2.5 h-2.5" />
                    <span>Closed</span>
                  </span>
                )}

                <div
                  title="SELL (Bid) Price"
                  className={`flex items-center rounded overflow-hidden shadow-xs border transition-colors duration-150 ${
                    bidTick === 'UP'
                      ? 'border-emerald-400'
                      : bidTick === 'DOWN'
                      ? 'border-rose-400'
                      : 'border-red-800/80'
                  } bg-[#1A1215]`}
                >
                  <span className="bg-[#990F20] text-red-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider flex items-center gap-0.5 select-none">
                    SELL
                    {bidTick === 'UP' && <span className="text-emerald-300 text-[9px]">▲</span>}
                    {bidTick === 'DOWN' && <span className="text-rose-300 text-[9px]">▼</span>}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums min-w-[52px] text-right transition-colors duration-150 ${
                      bidTick === 'UP'
                        ? 'bg-[#00C076]'
                        : bidTick === 'DOWN'
                        ? 'bg-[#FF2E4D]'
                        : 'bg-[#E51937]'
                    }`}
                  >
                    {bid.toFixed(decimals)}
                  </span>
                </div>

                <div className="hidden lg:flex items-center px-1.5 py-0.5 rounded bg-neutral-800/80 text-amber-300 text-[9px] font-semibold border border-neutral-700/60 tabular-nums">
                  <span>
                    {`${(spread !== undefined && spread > 0 && spread <= 1.2 ? spread : 0.42).toFixed(2)} pts`}
                  </span>
                </div>

                <div
                  title="BUY (Ask) Price"
                  className={`flex items-center rounded overflow-hidden shadow-xs border transition-colors duration-150 ${
                    askTick === 'UP'
                      ? 'border-emerald-400'
                      : askTick === 'DOWN'
                      ? 'border-rose-400'
                      : 'border-emerald-800/80'
                  } bg-[#121A15]`}
                >
                  <span className="bg-[#007A4A] text-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider flex items-center gap-0.5 select-none">
                    BUY
                    {askTick === 'UP' && <span className="text-emerald-300 text-[9px]">▲</span>}
                    {askTick === 'DOWN' && <span className="text-rose-300 text-[9px]">▼</span>}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums min-w-[52px] text-right transition-colors duration-150 ${
                      askTick === 'UP'
                        ? 'bg-[#00E58D] text-black font-extrabold'
                        : askTick === 'DOWN'
                        ? 'bg-[#FF2E4D]'
                        : 'bg-[#00C076]'
                    }`}
                  >
                    {ask.toFixed(decimals)}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Native TradingView Drawing Tools Toggle Button */}
          <button
            type="button"
            onClick={toggleDrawingToolbar}
            title={showDrawingToolbar ? 'Hide Drawing Toolbar' : 'Show Drawing Toolbar'}
            className={`px-2 py-1 rounded flex items-center gap-1 text-[11px] font-bold transition-colors cursor-pointer border ${
              showDrawingToolbar
                ? 'bg-[#0066FF] text-white border-[#0066FF] shadow-xs'
                : isDarkMode
                ? 'border-neutral-700/80 hover:bg-neutral-800 text-neutral-300 hover:text-white'
                : 'border-slate-300 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Draw</span>
          </button>

          {/* Reload / Refresh Chart */}
          <button
            type="button"
            onClick={handleRefresh}
            title="Refresh Live Chart"
            className={`p-1 rounded transition-colors cursor-pointer ${
              isDarkMode ? 'hover:bg-neutral-800 text-neutral-400 hover:text-white' : 'hover:bg-slate-200 text-slate-500'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-emerald-400' : ''}`} />
          </button>

          {/* Fullscreen / Expand Toggle */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={effectiveFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className={`p-1 rounded transition-colors cursor-pointer ${
              isDarkMode ? 'hover:bg-neutral-800 text-neutral-400 hover:text-white' : 'hover:bg-slate-200 text-slate-500'
            }`}
          >
            {effectiveFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Loading Overlay */}
      {isLoading && !loadError && (
        <div
          className={`absolute inset-0 top-9 flex flex-col items-center justify-center z-10 pointer-events-none ${
            isDarkMode ? 'bg-[#121418]' : 'bg-white'
          }`}
        >
          <div className="w-6 h-6 border-2 border-[#E51937] border-t-transparent rounded-full animate-spin mb-2" />
          <span className="text-xs text-neutral-400 font-mono">
            Loading Real-Time Market Chart...
          </span>
        </div>
      )}

      {/* Retry Overlay if Network/Script Fails */}
      {loadError && (
        <div
          className={`absolute inset-0 top-9 flex flex-col items-center justify-center z-20 px-4 text-center ${
            isDarkMode ? 'bg-[#121418]/95 text-neutral-300' : 'bg-white/95 text-slate-700'
          }`}
        >
          <p className="text-xs mb-3">Chart feed took too long to respond.</p>
          <button
            type="button"
            onClick={handleRefresh}
            className="px-3 py-1.5 rounded-lg bg-[#E51937] hover:bg-[#c9142f] text-white text-xs font-bold cursor-pointer transition-colors"
          >
            Reload Chart
          </button>
        </div>
      )}

      {/* Main Chart: Real Native TradingView Chart with Native Drawing Toolbar & Native Indicators */}
      <div
        ref={tvWidgetContainerRef}
        className="relative flex-1 w-full h-full overflow-hidden min-h-[300px]"
      />
    </div>
  );
};
