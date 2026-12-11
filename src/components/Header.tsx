import React, { useState, useRef, useEffect } from 'react';
import { VTMLogo } from './VTMLogo';
import { TradingAccount, ActiveTab, PriceAlert } from '../types';
import {
  ChevronDown,
  Bell,
  BellRing,
  Info,
  Smartphone,
  Monitor,
  Moon,
  Sun,
  Zap,
  PlusCircle,
  CheckCircle2,
  RefreshCw,
  X,
  LogOut,
  Wallet,
  Download,
  Maximize2,
  Minimize2,
  Trash2,
} from 'lucide-react';
import { UserAuthProfile } from '../types/botTypes';

interface NotificationItem {
  id: string;
  title: string;
  time: string;
  read: boolean;
  createdAt?: number;
}

interface HeaderProps {
  accounts: TradingAccount[];
  selectedAccount: TradingAccount | null;
  walletBalance?: number;
  onSelectAccount: (acc: TradingAccount) => void;
  onOpenDeposit: () => void;
  onOpenNewAccount: () => void;
  onDeleteAccount?: (accountIdOrNumber: string) => void;
  onResetDemo: () => void;
  isMobileFrame: boolean;
  onToggleMobileFrame: () => void;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  oneClickTrading: boolean;
  onToggleOneClick: () => void;
  setActiveTab: (tab: ActiveTab) => void;
  activeTab?: ActiveTab;
  notifications: NotificationItem[];
  onMarkNotificationsRead: () => void;
  onToggleNotificationRead?: (id: string) => void;
  onOpenMenuDrawer?: () => void;
  currentUser?: UserAuthProfile | null;
  onSignOut?: () => void;
  onOpenInstall?: () => void;
  isInstalled?: boolean;
  onOpenAdminManager?: () => void;
  priceAlerts?: PriceAlert[];
  onOpenPriceAlerts?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  accounts,
  selectedAccount,
  walletBalance = 0,
  onSelectAccount,
  onOpenDeposit,
  onOpenNewAccount,
  onDeleteAccount,
  onResetDemo,
  isMobileFrame,
  onToggleMobileFrame,
  isDarkMode,
  onToggleTheme,
  oneClickTrading,
  onToggleOneClick,
  setActiveTab,
  activeTab,
  notifications,
  onMarkNotificationsRead,
  onToggleNotificationRead,
  onOpenMenuDrawer,
  currentUser,
  onSignOut,
  onOpenInstall,
  isInstalled = false,
  onOpenAdminManager,
  priceAlerts = [],
  onOpenPriceAlerts,
}) => {
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showNotificationDrawer, setShowNotificationDrawer] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const accountMenuRef = useRef<HTMLDivElement>(null);
  const notifDrawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFs);
    return () => document.removeEventListener('fullscreenchange', handleFs);
  }, []);

  useEffect(() => {
    if (!showAccountMenu && !showNotificationDrawer) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (showAccountMenu && accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setShowAccountMenu(false);
      }
      if (showNotificationDrawer && notifDrawerRef.current && !notifDrawerRef.current.contains(e.target as Node)) {
        setShowNotificationDrawer(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAccountMenu(false);
        setShowNotificationDrawer(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showAccountMenu, showNotificationDrawer]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const parseNotificationContent = (rawTitle: string): { heading: string | null; body: string } => {
    const clean = (rawTitle || '').trim();
    const bracketMatch = clean.match(/^\[([^\]]+)\]\s+(.+)$/s);
    if (bracketMatch) {
      return {
        heading: bracketMatch[1].trim(),
        body: bracketMatch[2].trim(),
      };
    }
    const emDashIdx = clean.indexOf(' — ');
    if (emDashIdx > 0 && emDashIdx < 80) {
      return {
        heading: clean.slice(0, emDashIdx).trim(),
        body: clean.slice(emDashIdx + 3).trim(),
      };
    }
    const newlineIdx = clean.indexOf('\n');
    if (newlineIdx > 0 && newlineIdx < 80) {
      return {
        heading: clean.slice(0, newlineIdx).trim(),
        body: clean.slice(newlineIdx + 1).trim(),
      };
    }
    if (clean.startsWith('Global broadcast sent to all users:')) {
      return {
        heading: 'Broadcast Sent',
        body: clean.replace('Global broadcast sent to all users:', '').trim(),
      };
    }
    if (clean.toLowerCase().includes('maintenance')) {
      return {
        heading: 'Maintenance Notice',
        body: clean,
      };
    }
    if (clean.toLowerCase().startsWith('welcome')) {
      return {
        heading: 'Welcome to VTM Markets',
        body: clean,
      };
    }
    if (clean.toLowerCase().includes('withdrawal')) {
      return {
        heading: 'Withdrawal Update',
        body: clean,
      };
    }
    if (clean.toLowerCase().includes('deposit')) {
      return {
        heading: 'Deposit Update',
        body: clean,
      };
    }
    if (clean.toLowerCase().includes('bot trade')) {
      return {
        heading: 'Bot Execution',
        body: clean,
      };
    }
    return { heading: null, body: clean };
  };

  const formatNotificationTimestamp = (n: NotificationItem): string => {
    if (typeof n.createdAt === 'number' && Number.isFinite(n.createdAt) && n.createdAt > 0) {
      try {
        return new Date(n.createdAt).toLocaleString([], {
          month: 'numeric',
          day: 'numeric',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          second: '2-digit',
        });
      } catch {
        // fallback to stored time
      }
    }
    return n.time;
  };

  const getNotificationTone = (rawTitle: string): 'info' | 'success' | 'warning' => {
    const t = (rawTitle || '').toLowerCase();
    if (t.includes('closed (+') || t.includes('deposit') || t.includes('completed') || t.includes('approved') || t.includes('credited')) {
      return 'success';
    }
    if (t.includes('alert') || t.includes('stop') || t.includes('failed') || t.includes('rejected') || t.includes('warning')) {
      return 'warning';
    }
    return 'info';
  };

  return (
    <header
      id="vtm-main-header"
      className={`pwa-safe-top sticky top-0 z-40 w-full border-b px-2 sm:px-4 pb-1.5 sm:pb-2 flex items-center justify-between gap-2 sm:gap-3 lg:gap-4 shadow-xs transition-colors duration-200 ${
        isDarkMode
          ? 'bg-[#111317] border-neutral-800 text-white'
          : 'bg-white border-neutral-200 text-neutral-900 shadow-xs'
      }`}
    >
      {/* Left: Hamburger Menu, VTM Logo & Desktop Navigation */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {onOpenMenuDrawer && (
          <button
            onClick={onOpenMenuDrawer}
            className="p-1.5 -ml-0.5 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer transition-colors shrink-0"
            title="Open Menu"
            aria-label="Open navigation menu"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="4" y1="6" x2="20" y2="6" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="18" x2="20" y2="18" />
            </svg>
          </button>
        )}

        <button
          onClick={() => setActiveTab('markets')}
          className="flex items-center focus:outline-none cursor-pointer shrink-0"
          title="VTM Markets"
        >
          <VTMLogo size="sm" variant="icon-only" isDarkMode={isDarkMode} />
        </button>

        {/* Desktop Navigation Tabs for Full Screen PC View */}
        <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1 ml-1.5 xl:ml-2 border-l border-neutral-200 dark:border-neutral-800 pl-1.5 xl:pl-2">
          {[
            { id: 'markets', label: 'Markets' },
            { id: 'trade', label: 'Trade' },
            { id: 'trades', label: 'Positions' },
            { id: 'bots', label: 'Bots & EAs' },
            { id: 'news', label: 'News' },
            { id: 'wallet', label: 'Wallet' },
            { id: 'account', label: 'Accounts' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as ActiveTab)}
              className={`px-2 xl:px-2.5 py-1 rounded-lg text-[11px] xl:text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#E51937] text-white shadow-xs'
                  : isDarkMode
                  ? 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Right Workspace Cluster: Account Selector + Deposit (cleanly separated) + Tools & Notifications */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 lg:gap-3 min-w-0 flex-1 sm:flex-none justify-end">
        {/* Active Trading Account Dropdown Switcher (Never crushed or overlaid by Deposit) */}
        <div ref={accountMenuRef} className="relative flex-1 min-w-0 max-w-[165px] sm:flex-none sm:max-w-none sm:shrink-0">
          {!selectedAccount || accounts.length === 0 ? (
            <div
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 sm:py-1.5 border rounded-xl text-left transition-colors ${
                isDarkMode
                  ? 'bg-[#1A1D23] border-neutral-700/70 text-white'
                  : 'bg-white border-slate-300 text-slate-900 shadow-xs'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 shrink-0" />
              <div className="flex flex-col min-w-0">
                <span className="text-[8px] sm:text-[9px] uppercase font-bold text-neutral-500 dark:text-neutral-400 leading-none">Wallet</span>
                <span className="text-[11px] sm:text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 truncate tabular-nums">
                  ${(walletBalance ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} <span className="text-[9px] text-neutral-500 dark:text-neutral-400 font-sans">USD</span>
                </span>
              </div>
            </div>
          ) : (
            <button
              id="account-selector-btn"
              onClick={() => {
                setShowNotificationDrawer(false);
                setShowAccountMenu(!showAccountMenu);
              }}
              className={`w-full sm:w-auto sm:min-w-[152px] flex items-center justify-between gap-1.5 sm:gap-2.5 px-2.5 sm:px-3 py-1.5 border rounded-xl text-left transition-all active:scale-[0.98] min-w-0 whitespace-nowrap cursor-pointer ${
                isDarkMode
                  ? 'bg-[#1A1D23] hover:bg-[#22262E] border-neutral-700/80 text-white'
                  : 'bg-slate-100 hover:bg-slate-200/90 border-slate-300 text-slate-900 shadow-xs'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span
                  className={`text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded leading-none shrink-0 ${
                    selectedAccount.type === 'Live'
                      ? 'bg-[#E51937] text-white shadow-xs'
                      : 'bg-amber-500 text-black font-extrabold'
                  }`}
                >
                  {selectedAccount.type}
                </span>
                <div className="flex items-baseline gap-1 min-w-0 truncate">
                  <span className="text-xs sm:text-sm font-black font-mono tracking-tight text-emerald-600 dark:text-emerald-400 truncate tabular-nums">
                    ${(selectedAccount.equity ?? selectedAccount.balance).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className="text-[9px] sm:text-[10px] text-neutral-500 dark:text-neutral-400 font-sans font-semibold shrink-0">
                    {selectedAccount.currency}
                  </span>
                </div>
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0 transition-transform duration-200 ${
                  showAccountMenu ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}

          {/* Account Selector Dropdown - Mobile Responsive Sheet/Dropdown */}
          {showAccountMenu && selectedAccount && (
            <div
              id="account-dropdown-menu"
              className={`fixed sm:absolute left-3 right-3 sm:left-0 sm:right-auto top-13 sm:top-full sm:mt-2 sm:w-72 border rounded-xl shadow-2xl p-2.5 z-50 text-xs whitespace-normal ${
                isDarkMode
                  ? 'bg-[#1A1D24] border-neutral-700/80 text-white'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between pb-2 border-b border-neutral-200 dark:border-neutral-700/50 mb-2">
                <span className="font-semibold text-slate-600 dark:text-neutral-400">My Trading Accounts</span>
                <button
                  id="btn-open-new-acc"
                  onClick={() => {
                    setShowAccountMenu(false);
                    onOpenNewAccount();
                  }}
                  className="flex items-center gap-1 text-[11px] font-bold text-[#E51937] hover:underline cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Open New</span>
                </button>
              </div>

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {accounts.map((acc) => {
                  const isSelected = selectedAccount ? acc.id === selectedAccount.id : false;
                  return (
                    <div
                      key={acc.id}
                      onClick={() => {
                        onSelectAccount(acc);
                        setShowAccountMenu(false);
                      }}
                      className={`p-2 rounded-lg cursor-pointer transition-all border ${
                        isSelected
                          ? isDarkMode
                            ? 'bg-neutral-800/90 border-[#E51937]'
                            : 'bg-red-50 border-[#E51937]'
                          : isDarkMode
                          ? 'bg-neutral-900/60 border-neutral-800 hover:border-neutral-700'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300 text-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${
                              acc.type === 'Live' ? 'bg-[#E51937] text-white' : 'bg-amber-500 text-black'
                            }`}
                          >
                            {acc.type}
                          </span>
                          <span className="font-semibold">#{acc.accountNumber}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-[#E51937]" />}
                          {onDeleteAccount && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteAccount(acc.id);
                              }}
                              className="p-1 rounded-md text-rose-500 hover:bg-rose-500/15 transition-colors cursor-pointer"
                              title={`Delete ${acc.type} Account #${acc.accountNumber}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between mt-1 text-[11px]">
                        <span className="text-slate-600 dark:text-neutral-400">
                          Lev: <span className="font-semibold text-slate-800 dark:text-neutral-300">{acc.leverage}</span>
                        </span>
                        <span className="font-bold font-mono text-slate-900 dark:text-white tabular-nums">
                          ${(acc.equity ?? acc.balance).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-700/50 space-y-1.5">
                {selectedAccount?.type === 'Demo' && (
                  <button
                    id="reset-demo-balance-btn"
                    onClick={() => {
                      onResetDemo();
                      setShowAccountMenu(false);
                    }}
                    className={`w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-amber-500 font-medium text-xs transition-colors cursor-pointer ${
                      isDarkMode ? 'bg-neutral-800 hover:bg-neutral-700' : 'bg-amber-50 hover:bg-amber-100'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reset Demo to $100,000</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Distinct Quick Deposit Pill Button (Explicit spacing from Account Selector) */}
        <button
          id="header-deposit-btn"
          onClick={onOpenDeposit}
          className="flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 bg-[#22C55E] hover:bg-[#16A34A] active:scale-95 text-white font-bold text-xs rounded-full transition-all shadow-sm shrink-0 whitespace-nowrap cursor-pointer"
          title="Deposit Funds"
        >
          <PlusCircle className="w-3.5 h-3.5 stroke-[2.5]" />
          <span className="text-[11px] sm:text-xs tracking-tight font-extrabold">Deposit</span>
        </button>

        {/* Right Utility Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Light / Dark Mode Toggle */}
          <button
            id="theme-toggle-btn"
            onClick={onToggleTheme}
            title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className={`p-1.5 sm:p-2 rounded-xl transition-colors border shrink-0 cursor-pointer ${
              isDarkMode
                ? 'bg-neutral-800 hover:bg-neutral-700 text-amber-400 border-neutral-700/60'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
            }`}
          >
            {isDarkMode ? <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          </button>

          {/* PWA Install Button */}
          {onOpenInstall && (
            <button
              id="pwa-install-header-btn"
              onClick={onOpenInstall}
              title={isInstalled ? 'VTM Markets App Installed' : 'Install VTM Markets App'}
              className="hidden sm:flex items-center gap-1.5 p-1.5 2xl:px-2.5 2xl:py-1.5 rounded-lg border text-xs font-bold transition-all bg-gradient-to-r from-[#E51937]/15 to-red-500/20 hover:from-[#E51937]/25 hover:to-red-500/30 border-red-500/40 text-red-500 shrink-0 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden 2xl:inline text-[11px]">{isInstalled ? 'App Ready' : 'Install App'}</span>
            </button>
          )}

          {/* 1-Click Trading Toggle */}
          <button
            id="one-click-trading-btn"
            title={`One-Click Trading: ${oneClickTrading ? 'Enabled' : 'Disabled'}`}
            onClick={onToggleOneClick}
            className={`hidden md:flex items-center gap-1 p-1.5 xl:px-2 xl:py-1.5 rounded-lg border text-xs font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
              oneClickTrading
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-500'
                : isDarkMode
                ? 'bg-neutral-800/80 border-neutral-700 text-neutral-400 hover:text-white'
                : 'bg-slate-100 border-slate-200 text-slate-600'
            }`}
          >
            <Zap className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${oneClickTrading ? 'fill-amber-500 text-amber-500' : ''}`} />
            <span className="hidden xl:inline text-[11px]">1-Click</span>
          </button>

          {/* Mobile Mockup vs Desktop Terminal Switcher */}
          <button
            id="toggle-view-mode-btn"
            onClick={onToggleMobileFrame}
            title={isMobileFrame ? 'Switch to Full WebTrader View' : 'Switch to VTM Mobile App View'}
            className={`hidden xl:flex p-1.5 rounded-lg transition-colors border shrink-0 cursor-pointer ${
              isDarkMode
                ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border-neutral-700/60'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
            }`}
          >
            {isMobileFrame ? (
              <Monitor className="w-4 h-4 text-sky-400" />
            ) : (
              <Smartphone className="w-4 h-4 text-[#E51937]" />
            )}
          </button>

          {/* Native Browser Fullscreen Button for Desktop PC */}
          <button
            id="fullscreen-toggle-btn"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Full Screen' : 'Toggle Full Screen WebTrader Terminal'}
            className={`hidden md:flex p-1.5 sm:p-2 rounded-lg transition-colors border shrink-0 cursor-pointer ${
              isDarkMode
                ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border-neutral-700/60'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
            }`}
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>

          {/* Price Alerts Target Button (Visible on sm+ screens; on mobile accessed via Notification Drawer) */}
          {onOpenPriceAlerts && (
            <button
              id="price-alerts-header-btn"
              onClick={onOpenPriceAlerts}
              className={`hidden sm:flex p-1.5 sm:p-2 rounded-lg transition-colors border relative shrink-0 cursor-pointer ${
                isDarkMode
                  ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border-neutral-700/60'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
              }`}
              title="Price Alerts & Targets"
            >
              <BellRing className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500" />
              {priceAlerts.filter((a) => a.status === 'ACTIVE').length > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-amber-500 text-black text-[9px] font-black rounded-full flex items-center justify-center tabular-nums">
                  {priceAlerts.filter((a) => a.status === 'ACTIVE').length}
                </span>
              )}
            </button>
          )}

          {/* Notifications Bell & Clean Popover (Pic 1 Style) */}
          <div ref={notifDrawerRef} className="relative shrink-0">
            <button
              id="notifications-bell-btn"
              onClick={() => {
                setShowAccountMenu(false);
                setShowNotificationDrawer(!showNotificationDrawer);
              }}
              className={`p-1.5 sm:p-2 rounded-lg transition-colors border relative shrink-0 cursor-pointer ${
                isDarkMode
                  ? 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border-neutral-700/60'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
              }`}
              title="Notifications"
            >
              <Bell className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 bg-[#E51937] text-white text-[9px] font-bold rounded-full flex items-center justify-center tabular-nums">
                  {unreadCount > 200 ? (
                    <span className="inline-flex items-center leading-none">
                      200<sup className="text-[8px] -top-1 ml-px font-black leading-none">+</sup>
                    </span>
                  ) : (
                    unreadCount
                  )}
                </span>
              )}
            </button>

            {/* Notifications Popover - Clean Wrapped Card Design Matching Pic 1 */}
            {showNotificationDrawer && (
              <div
                className={`fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-14 sm:top-full sm:mt-2 sm:w-[420px] border rounded-2xl shadow-2xl z-50 overflow-hidden whitespace-normal text-left ${
                  isDarkMode
                    ? 'bg-[#151821] border-neutral-800 text-white'
                    : 'bg-white border-slate-200/90 text-slate-900'
                }`}
              >
                {/* Header Strip */}
                <div
                  className={`flex items-center justify-between gap-2 px-5 py-3.5 border-b ${
                    isDarkMode
                      ? 'bg-[#1A1E29] border-neutral-800'
                      : 'bg-white border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Bell className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0" />
                    <span className="text-[13px] font-extrabold tracking-wider uppercase text-slate-900 dark:text-white whitespace-nowrap">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-neutral-400 whitespace-nowrap tabular-nums">
                        · {unreadCount > 200 ? '200+' : unreadCount} unread
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onMarkNotificationsRead()}
                        className="text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowNotificationDrawer(false)}
                      className="text-slate-400 hover:text-slate-800 dark:text-neutral-400 dark:hover:text-white cursor-pointer p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors"
                      aria-label="Close notifications"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Scrollable Body (Zero Horizontal Scrollbar) */}
                <div
                  className={`max-h-[400px] overflow-y-auto overflow-x-hidden divide-y ${
                    isDarkMode ? 'divide-neutral-800/80' : 'divide-slate-100'
                  }`}
                >
                  {notifications.length === 0 ? (
                    <div className="py-10 px-5 text-center text-slate-400 dark:text-neutral-500 text-xs font-medium">
                      No notifications yet
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const { heading, body } = parseNotificationContent(n.title);
                      const tone = getNotificationTone(n.title);
                      const formattedTime = formatNotificationTimestamp(n);
                      const iconBoxClasses =
                        tone === 'success'
                          ? isDarkMode
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-emerald-50 text-emerald-600'
                          : tone === 'warning'
                          ? isDarkMode
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-amber-50 text-amber-600'
                          : isDarkMode
                          ? 'bg-blue-500/15 text-blue-400'
                          : 'bg-[#EFF6FF] text-[#2563EB]';

                      return (
                        <div
                          key={n.id}
                          onClick={() => onToggleNotificationRead && onToggleNotificationRead(n.id)}
                          className={`w-full px-5 py-4 text-left transition-colors cursor-pointer whitespace-normal ${
                            !n.read
                              ? isDarkMode
                                ? 'bg-blue-500/[0.07] hover:bg-blue-500/[0.12]'
                                : 'bg-blue-50/40 hover:bg-blue-50/75'
                              : isDarkMode
                              ? 'bg-transparent hover:bg-white/[0.03]'
                              : 'bg-white hover:bg-slate-50/80'
                          }`}
                        >
                          <div className="flex items-start gap-3.5 min-w-0">
                            {/* Left Rounded Icon Square (Pic 1 Style) */}
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${iconBoxClasses}`}
                            >
                              {tone === 'success' ? (
                                <CheckCircle2 className="w-[18px] h-[18px]" />
                              ) : tone === 'warning' ? (
                                <BellRing className="w-[18px] h-[18px]" />
                              ) : (
                                <Info className="w-[18px] h-[18px]" />
                              )}
                            </div>

                            {/* Text Column (Full Multi-Line Wrap, Zero Clipping) */}
                            <div className="flex-1 min-w-0">
                              {heading ? (
                                <>
                                  <h4
                                    className={`text-sm leading-snug break-words [overflow-wrap:anywhere] ${
                                      !n.read
                                        ? 'font-bold text-slate-900 dark:text-white'
                                        : 'font-semibold text-slate-700 dark:text-neutral-200'
                                    }`}
                                  >
                                    {heading}
                                  </h4>
                                  <p
                                    className={`text-[13px] leading-relaxed mt-1 break-words [overflow-wrap:anywhere] ${
                                      !n.read
                                        ? 'text-slate-600 dark:text-neutral-300'
                                        : 'text-slate-500 dark:text-neutral-400'
                                    }`}
                                  >
                                    {body}
                                  </p>
                                </>
                              ) : (
                                <p
                                  className={`text-[13px] leading-relaxed break-words [overflow-wrap:anywhere] ${
                                    !n.read
                                      ? 'font-semibold text-slate-900 dark:text-white'
                                      : 'font-normal text-slate-600 dark:text-neutral-300'
                                  }`}
                                >
                                  {body}
                                </p>
                              )}

                              <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-[11.5px] text-slate-400 dark:text-neutral-500 tabular-nums">
                                  {formattedTime}
                                </span>

                                {onToggleNotificationRead && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onToggleNotificationRead(n.id);
                                    }}
                                    className={`text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                                      !n.read
                                        ? 'text-[#2563EB] dark:text-blue-400 hover:underline'
                                        : 'text-slate-400 hover:text-slate-700 dark:text-neutral-500 dark:hover:text-neutral-300'
                                    }`}
                                  >
                                    {!n.read ? 'Mark as read' : 'Mark unread'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Mobile Price Alerts Quick Link */}
                {onOpenPriceAlerts && (
                  <div
                    className={`sm:hidden px-4 py-2.5 border-t flex items-center justify-between ${
                      isDarkMode
                        ? 'bg-[#1A1E29] border-neutral-800'
                        : 'bg-slate-50/90 border-slate-200/80'
                    }`}
                  >
                    <span className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                      Manage custom price targets
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotificationDrawer(false);
                        onOpenPriceAlerts();
                      }}
                      className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      <span>Price Alerts</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* User Profile & Sign Out Button */}
          {onSignOut && (
            <div
              className={`hidden sm:flex items-center gap-1.5 pl-1.5 border-l shrink-0 ${
                isDarkMode ? 'border-neutral-700/60' : 'border-slate-300'
              }`}
            >
              <div
                className={`hidden lg:flex items-center gap-2 p-1 2xl:px-2.5 2xl:py-1 rounded-xl border text-xs transition-colors ${
                  isDarkMode
                    ? 'bg-neutral-800/60 border-neutral-700/60 text-neutral-200'
                    : 'bg-slate-100 border-slate-300 text-slate-800 shadow-xs'
                }`}
                title={`Logged in as ${currentUser?.name || 'Trader'}`}
              >
                <div className="w-5 h-5 rounded-full bg-[#E51937] text-white flex items-center justify-center font-bold text-[10px] shrink-0">
                  {currentUser?.name ? currentUser.name[0].toUpperCase() : 'T'}
                </div>
                <span className="hidden 2xl:inline font-semibold max-w-[100px] truncate">
                  {currentUser?.name || 'Trader'}
                </span>
              </div>

              <button
                onClick={onSignOut}
                className={`p-1.5 rounded-lg border transition-all cursor-pointer flex items-center gap-1 shrink-0 whitespace-nowrap ${
                  isDarkMode
                    ? 'border-neutral-700/60 text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/30'
                    : 'border-slate-300 text-slate-700 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-300 shadow-xs'
                }`}
                title="Sign Out to Landing Page"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden xl:inline text-xs font-semibold">Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
