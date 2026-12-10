import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Shield,
  Zap,
  ArrowRight,
  CheckCircle,
  Lock,
  User,
  Mail,
  BarChart3,
  Award,
  Clock,
  Sun,
  Moon,
  Wallet,
  Activity,
  Check,
  AlertTriangle,
  Eye,
  EyeOff,
  Phone,
  ShieldAlert,
  ChevronDown,
  Building2,
  RefreshCw,
  Server,
  LockKeyhole,
  UserPlus,
  LogIn,
  ShieldCheck,
  Maximize2,
  Minimize2,
  Gift,
  Users,
} from 'lucide-react';
import { VTMLogo } from './VTMLogo';
import { Instrument } from '../types';
import { UserAuthProfile } from '../types/botTypes';
import {
  getOrCreateUserProfile,
  findRegisteredUser,
  registerNewUser,
  initializeUserFinancials,
  loadUserFinancials,
  saveUserFinancials,
  reconcileWalletBalanceWithTransactions,
  isValidUserUid,
  generateSupabaseUuid,
} from '../utils/financialStorage';
import { supabaseService } from '../services/supabaseService';
import { referralService } from '../services/referralService';

import {
  COUNTRY_OPTIONS as PHONE_CONFIGS,
  formatLocalPhoneInput,
  validatePhoneForCountry,
} from '../utils/countryPhoneConfig';
import { LegalComplianceModal, ComplianceTab } from './LegalComplianceModal';
import { VTM_PLATFORM_LICENSE, VTM_SUPPORT_CONTACT } from '../data/platformCompliance';

interface LandingPageProps {
  instruments: Instrument[];
  onSignIn: (profile: UserAuthProfile) => void;
  isDarkMode?: boolean;
  onToggleTheme?: () => void;
}

export interface CountryOption {
  name: string;
  code: string;
  dialCode: string;
  flag: string;
  placeholder: string;
  exampleFormat: string;
}

export const COUNTRY_OPTIONS: CountryOption[] = PHONE_CONFIGS.map((c) => ({
  name: c.name,
  code: c.iso,
  dialCode: c.code,
  flag: c.flag,
  placeholder: c.placeholder,
  exampleFormat: c.exampleFormat,
}));

export function detectUserCountry(): CountryOption {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const match = COUNTRY_OPTIONS.find((c) => {
      if (c.code === 'US' && (tz.includes('New_York') || tz.includes('Chicago') || tz.includes('Los_Angeles') || tz.includes('Denver'))) return true;
      if (c.code === 'GB' && tz.includes('London')) return true;
      if (c.code === 'NG' && tz.includes('Lagos')) return true;
      if (c.code === 'ZA' && tz.includes('Johannesburg')) return true;
      if (c.code === 'AE' && tz.includes('Dubai')) return true;
      if (c.code === 'IN' && (tz.includes('Kolkata') || tz.includes('Calcutta'))) return true;
      if (c.code === 'DE' && tz.includes('Berlin')) return true;
      if (c.code === 'FR' && tz.includes('Paris')) return true;
      if (c.code === 'CA' && (tz.includes('Toronto') || tz.includes('Vancouver'))) return true;
      if (c.code === 'AU' && (tz.includes('Sydney') || tz.includes('Melbourne'))) return true;
      return false;
    });
    if (match) return match;
  } catch (e) {
    // fallback
  }
  return COUNTRY_OPTIONS[0];
}

export const LandingPage: React.FC<LandingPageProps> = ({
  instruments,
  onSignIn,
  isDarkMode = false,
  onToggleTheme,
}) => {
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('register');
  const [marketFilter, setMarketFilter] = useState<'ALL' | 'FOREX' | 'METALS' | 'INDICES' | 'CRYPTO'>('ALL');

  // Registration & Sign In form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [selectedCountry, setSelectedCountry] = useState<CountryOption>(detectUserCountry());
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [referralCodeInput, setReferralCodeInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<ComplianceTab | null>(null);

  // Native Full Screen state and handler for Desktop PC
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Detect incoming referral parameter or Google Search sitelink route from URL
  useEffect(() => {
    const incomingRef =
      referralService.captureIncomingReferral() || referralService.getReferredByCode();
    if (incomingRef) {
      setReferralCodeInput(incomingRef);
      setAuthMode('register');
    }

    try {
      const path = (window.location.pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
      if (path === '/login') {
        setAuthMode('signin');
        setValidationError(null);
        setShowAuthModal(true);
      } else if (path === '/signup' || path === '/demo') {
        setAuthMode('register');
        setValidationError(null);
        setShowAuthModal(true);
      } else if (path === '/terminal') {
        const el = document.getElementById('platform');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      } else if (path === '/markets') {
        const el = document.getElementById('markets');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  // Automatically detect user location and fetch server Supabase config on mount
  useEffect(() => {
    const detected = detectUserCountry();
    setSelectedCountry(detected);

    // Load server-backed Supabase configuration silently in the background
    supabaseService.initServerConfig();
  }, []);

  const filteredInstruments = instruments.filter((inst) => {
    if (marketFilter === 'ALL') return true;
    if (marketFilter === 'FOREX') return ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF'].includes(inst.symbol);
    if (marketFilter === 'METALS') return ['XAUUSD', 'XAGUSD', 'BRENT', 'WTI'].includes(inst.symbol);
    if (marketFilter === 'INDICES') return ['US500', 'NAS100', 'GER40', 'UK100', 'DJ30'].includes(inst.symbol);
    if (marketFilter === 'CRYPTO') return ['BTCUSD', 'ETHUSD', 'SOLUSD', 'XRPUSD'].includes(inst.symbol);
    return true;
  });

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (authMode === 'register') {
      const nameParts = name.trim().split(/\s+/);
      if (nameParts.length < 2) {
        setValidationError('Please enter your full legal name (at least two names).');
        return;
      }
      const emailRegex = /^[a-zA-Z0-9._%+-]+@gmail\.com$/;
      if (!email.trim() || !emailRegex.test(email.trim().toLowerCase())) {
        setValidationError('Invalid email format.');
        return;
      }
      const phoneValidation = validatePhoneForCountry(phoneLocal, selectedCountry.dialCode);
      if (!phoneValidation.valid) {
        setValidationError(phoneValidation.error || 'Please enter a valid phone number.');
        return;
      }
      if (password.length < 6) {
        setValidationError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setValidationError('Passwords do not match. Please re-enter.');
        return;
      }

      const cleanEmail = email.trim().toLowerCase();
      setIsSubmitting(true);

      if (!supabaseService.isConfigured()) {
        await supabaseService.initServerConfig();
      }

      // Check if user is already registered
      const emailExists = await supabaseService.checkEmailExists(cleanEmail);
      if (emailExists) {
        setIsSubmitting(false);
        setValidationError('An account with this email already exists. Please sign in instead.');
        return;
      }

      const fullPhoneNumber = phoneValidation.formattedDisplay;
      const cleanRefCode = referralCodeInput.trim().toUpperCase();

      const newUserProfile: UserAuthProfile = {
        id: generateSupabaseUuid(),
        name: name.trim(),
        email: cleanEmail,
        phoneNumber: fullPhoneNumber,
        phone: fullPhoneNumber,
        countryCode: selectedCountry.dialCode,
        countryName: selectedCountry.name,
        accountNumber: `${Math.floor(10000000 + Math.random() * 90000000)}`,
        role: 'normal',
        isLoggedIn: true,
        isNewRegistration: true,
        createdAt: Date.now(),
        referredByCode: cleanRefCode || undefined,
      };

      // Server-verified registration (mints signed sessionToken + locks phone/role integrity)
      const regRes = await supabaseService.registerWithServer(newUserProfile, password);
      if (!regRes.ok || !regRes.profile || !isValidUserUid(regRes.profile.id)) {
        setIsSubmitting(false);
        setValidationError(
          regRes.error || 'Unable to complete registration at this moment. Please try again.'
        );
        return;
      }

      const savedProfile: UserAuthProfile = {
        ...regRes.profile,
        isLoggedIn: true,
        isNewRegistration: true,
        referredByCode: regRes.profile.referredByCode || cleanRefCode || undefined,
      };

      // Initialize financials in Supabase & server fallback DB using signed session token
      await supabaseService.syncUserFinancials(savedProfile, {
        walletBalance: 0.0,
        accounts: [],
        lastUpdated: Date.now(),
      });

      // Save to local device cache
      registerNewUser(savedProfile, password);
      initializeUserFinancials(savedProfile, true);

      // Connect referral attribution immediately if referral code was entered or captured
      if (cleanRefCode) {
        referralService.registerReferralSignup(cleanRefCode, {
          email: savedProfile.email,
          name: savedProfile.name,
          accountNumber: savedProfile.accountNumber,
        });
      }

      await supabaseService.syncActivity(savedProfile, {
        type: 'REGISTRATION',
        description: `New user registration for ${savedProfile.email}`,
        metadata: {
          name: savedProfile.name,
          accountNumber: savedProfile.accountNumber,
          referredByCode: cleanRefCode || undefined,
        },
      });
      await supabaseService.syncDevice(savedProfile);

      setIsSubmitting(false);
      onSignIn(savedProfile);
    } else {
      // SIGN IN MODE
      const emailRegex = /^[a-zA-Z0-9._%+-]+@gmail\.com$/;
      if (!email.trim() || !emailRegex.test(email.trim().toLowerCase())) {
        setValidationError('Please provide a valid Gmail address (must end with @gmail.com).');
        return;
      }
      if (!password) {
        setValidationError('Please enter your password.');
        return;
      }

      const cleanEmail = email.trim().toLowerCase();
      setIsSubmitting(true);

      if (!supabaseService.isConfigured()) {
        await supabaseService.initServerConfig();
      }

      try {
        // Authenticate directly on server (verifies credentials & returns signed sessionToken without exposing password_hash)
        const loginRes = await supabaseService.authenticateWithServer(cleanEmail, password);

        if (!loginRes.ok || !loginRes.profile) {
          setIsSubmitting(false);
          setValidationError(
            loginRes.error ||
              (loginRes.code === 'ACCOUNT_NOT_FOUND'
                ? 'No registered account found for this email. Please create an account first.'
                : 'Invalid email or password. Please try again.')
          );
          return;
        }

        // Strict Enforcement: No user can ever sign in without a valid assigned UID
        if (!isValidUserUid(loginRes.profile.id)) {
          setIsSubmitting(false);
          setValidationError('No registered account found for this email. Please create an account first.');
          return;
        }

        supabaseService.setActiveSessionPassword(password);

        const safeRole =
          loginRes.profile.role === 'admin'
            ? 'admin'
            : loginRes.profile.role === 'marketer'
            ? 'marketer'
            : 'normal';

        const verifiedProfile: UserAuthProfile = {
          ...loginRes.profile,
          id: loginRes.profile.id,
          role: safeRole,
          isLoggedIn: true,
        };

        registerNewUser({ ...verifiedProfile, isNewRegistration: false }, password);

        if (verifiedProfile.role === 'admin') {
          supabaseService.updateUserLastLoginInDatabase(verifiedProfile.email).catch(() => {});
          setIsSubmitting(false);
          onSignIn({ ...verifiedProfile, isNewRegistration: false });
          return;
        }

        try {
          const localFinances = loadUserFinancials(verifiedProfile);
          const remoteFinances = await supabaseService.fetchUserFinancials(verifiedProfile);
          if (remoteFinances) {
            const safeWallet = reconcileWalletBalanceWithTransactions(
              Number((remoteFinances.walletBalance || 0).toFixed(2)),
              remoteFinances.transactions,
              remoteFinances.accounts
            );
            saveUserFinancials(
              verifiedProfile,
              {
                ...remoteFinances,
                walletBalance: safeWallet,
              },
              false
            );
          } else if (localFinances) {
            saveUserFinancials(verifiedProfile, localFinances, false);
          } else {
            initializeUserFinancials(verifiedProfile, false);
          }
        } catch {
          initializeUserFinancials(verifiedProfile, false);
        }

        setIsSubmitting(false);
        supabaseService.updateUserLastLoginInDatabase(cleanEmail).catch(() => {});
        supabaseService
          .syncActivity(verifiedProfile, {
            type: 'LOGIN',
            description: `User ${verifiedProfile.email} logged in successfully`,
          })
          .catch(() => {});
        supabaseService.syncDevice(verifiedProfile).catch(() => {});
        onSignIn({ ...verifiedProfile, isNewRegistration: false });
        return;
      } catch {
        setIsSubmitting(false);
        setValidationError('Unable to sign in right now. Please try again.');
        return;
      }
    }
  };

  return (
    <div
      id="vtm-broker-landing"
      className={`min-h-screen w-full max-w-full overflow-x-hidden flex flex-col font-['Plus_Jakarta_Sans',sans-serif] selection:bg-[#E51937] selection:text-white transition-colors duration-200 ${
        isDarkMode ? 'bg-[#0A0C10] text-white' : 'bg-white text-slate-900'
      }`}
    >
      {/* MAIN HEADER NAVIGATION */}
      <header
        className={`pwa-safe-top vtm-glass-header sticky top-0 z-40 w-full max-w-full px-3 sm:px-6 lg:px-8 pb-2.5 sm:pb-3.5 flex items-center justify-between transition-colors overflow-hidden ${
          isDarkMode ? 'bg-[#0A0C10]/95 border-neutral-800 text-white' : 'bg-white/95 border-slate-200 text-slate-900 shadow-xs'
        }`}
      >
        <div className="flex items-center gap-4 lg:gap-8 min-w-0">
          <VTMLogo size="sm" isDarkMode={isDarkMode} className="sm:hidden shrink-0" />
          <VTMLogo size="md" isDarkMode={isDarkMode} className="hidden sm:flex shrink-0" />

          <nav className="hidden lg:flex items-center gap-7 text-xs font-bold">
            <a
              href="#markets"
              className={`transition-colors ${
                isDarkMode ? 'text-neutral-300 hover:text-white' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Live Markets
            </a>
            <a
              href="#why-vtm"
              className={`transition-colors ${
                isDarkMode ? 'text-neutral-300 hover:text-white' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              The VTM Edge
            </a>
            <a
              href="#platform"
              className={`transition-colors ${
                isDarkMode ? 'text-neutral-300 hover:text-white' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              WebTrader Terminal
            </a>
            <a
              href="#how-it-works"
              className={`transition-colors ${
                isDarkMode ? 'text-neutral-300 hover:text-white' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              How It Works
            </a>
            <a
              href="#company"
              className={`transition-colors ${
                isDarkMode ? 'text-neutral-300 hover:text-white' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Regulation & Safety
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Native Fullscreen Button for Desktop PC */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className={`p-2.5 rounded-xl border transition-all cursor-pointer hidden md:flex items-center justify-center ${
              isDarkMode
                ? 'border-neutral-800 text-neutral-300 hover:text-white hover:bg-neutral-800/80'
                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
            title={isFullscreen ? 'Exit Full Screen' : 'Toggle Full Screen WebTrader'}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>

          {onToggleTheme && (
            <button
              onClick={onToggleTheme}
              className={`p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl border transition-all cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'border-neutral-800 text-amber-400 hover:bg-neutral-800/80'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
              title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDarkMode ? <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
            </button>
          )}

          {/* Client Portal Login & Register CTA */}
          <button
            id="header-signin-btn"
            onClick={() => {
              setAuthMode('signin');
              setValidationError(null);
              setShowAuthModal(true);
            }}
            className={`px-2.5 py-1.5 sm:px-4 sm:py-2.5 rounded-lg sm:rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              isDarkMode
                ? 'text-neutral-200 hover:text-white hover:bg-neutral-800/70 border border-neutral-700'
                : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100 border border-slate-300 shadow-xs'
            }`}
          >
            <span className="sm:hidden">Login</span>
            <span className="hidden sm:inline">Client Portal Login</span>
          </button>

          <button
            id="header-register-btn"
            onClick={() => {
              setAuthMode('register');
              setValidationError(null);
              setShowAuthModal(true);
            }}
            className="px-2.5 py-1.5 sm:px-5 sm:py-2.5 rounded-lg sm:rounded-xl bg-[#E51937] hover:bg-[#C0102A] text-white text-xs font-black transition-all shadow-md active:scale-95 cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <span className="sm:hidden">Join</span>
            <span className="hidden sm:inline">Create Account</span>
            <ArrowRight className="w-3.5 h-3.5 hidden sm:inline" />
          </button>
        </div>
      </header>

      {/* 3. LIVE TICKER STRIP */}
      <div
        className={`border-b py-2 px-3 sm:px-6 w-full max-w-full overflow-hidden font-mono text-xs transition-colors shrink-0 select-none ${
          isDarkMode ? 'bg-[#0E1117] border-neutral-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center overflow-hidden w-full max-w-full">
          <div className="flex items-center gap-1.5 pr-3 text-[11px] font-bold font-sans shrink-0 border-r border-neutral-700/50 dark:border-neutral-800 z-10">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className={`uppercase tracking-wider hidden xs:inline ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Live Feeds
            </span>
          </div>

          <div className="overflow-hidden flex-1 relative ml-3">
            <div className="animate-ticker-marquee flex items-center gap-6 sm:gap-8">
              {[...instruments, ...instruments].map((inst, idx) => (
                <div key={`${inst.symbol}-${idx}`} className="flex items-center gap-2 font-bold shrink-0">
                  <span className={isDarkMode ? 'text-neutral-300' : 'text-slate-800 font-extrabold'}>{inst.symbol}</span>
                  <span className={`font-mono ${isDarkMode ? 'text-white' : 'text-slate-900 font-extrabold'}`}>
                    {inst.bid.toFixed(inst.decimals)}
                  </span>
                  <span className={`text-[11px] ${inst.change24h >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {inst.change24h >= 0 ? '+' : ''}
                    {inst.change24h.toFixed(2)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <main aria-label="VTM Markets Platform Overview" className="w-full max-w-full flex-1">
      {/* 4. HERO SECTION */}
      <section className="relative px-3 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-10 sm:pt-14 pb-16 sm:pb-20 w-full max-w-full overflow-hidden mx-auto text-center flex flex-col items-center">
        {/* Glow effect */}
        <div className="absolute top-10 left-1/2 -translate-x-1/2 w-[320px] sm:w-[600px] h-[260px] sm:h-[350px] bg-[#E51937]/10 rounded-full blur-[100px] sm:blur-[140px] pointer-events-none" />

        <h1
          className={`text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight max-w-4xl leading-[1.12] ${
            isDarkMode ? 'text-white' : 'text-slate-950'
          }`}
        >
          Trade the World's Financial Markets with a{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#E51937] via-[#FF3355] to-amber-500">
            Trusted Global Leader
          </span>
        </h1>

        <p
          className={`mt-5 text-sm sm:text-base max-w-2xl leading-relaxed font-medium ${
            isDarkMode ? 'text-neutral-400' : 'text-slate-600'
          }`}
        >
          Access 500+ CFDs across Forex, Gold, Oil, Global Indices, Stocks, and Crypto. Enjoy raw interbank spreads from 0.0 pips,
          ultra-fast institutional execution, and tier-1 bank fund segregation.
        </p>

        {/* Hero CTA Buttons */}
        <div className="mt-8 flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto">
          <button
            onClick={() => {
              setAuthMode('register');
              setValidationError(null);
              setShowAuthModal(true);
            }}
            className="w-full sm:w-auto px-8 py-4 rounded-xl bg-[#E51937] hover:bg-[#C0102A] text-white font-black text-sm shadow-xl active:scale-95 transition-all flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <span>Create Free Account</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              setAuthMode('signin');
              setValidationError(null);
              setShowAuthModal(true);
            }}
            className={`w-full sm:w-auto px-8 py-4 rounded-xl border font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
              isDarkMode
                ? 'border-neutral-700 bg-neutral-900/80 hover:bg-neutral-800 text-white'
                : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800 shadow-xs'
            }`}
          >
            <span>Client Portal Login</span>
          </button>
        </div>

        {/* Account reassurance */}
        <div className="mt-3 flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-xs font-semibold">
          <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <CheckCircle className="w-3.5 h-3.5" />
            <span>Open your account to access Central Wallet, Live, and Demo trading</span>
          </span>
          <span className={`hidden sm:inline ${isDarkMode ? 'text-neutral-600' : 'text-slate-300'}`}>•</span>
          <span className={`text-[11px] ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
            Zero fees • Instant setup
          </span>
        </div>

        {/* Institutional Benchmarks Banner */}
        <div
          className={`grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mt-16 w-full pt-10 border-t ${
            isDarkMode ? 'border-neutral-800/80' : 'border-slate-200'
          }`}
        >
          <div
            className={`vtm-stat-tile ${
              isDarkMode ? 'border-neutral-800 bg-[#12151C]' : 'border-slate-200 bg-white shadow-xs'
            }`}
          >
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#E51937]">0.0 Pips</div>
            <div className={`text-xs mt-1.5 font-bold ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Raw Interbank Pool Spreads
            </div>
          </div>

          <div
            className={`vtm-stat-tile ${
              isDarkMode ? 'border-neutral-800 bg-[#12151C]' : 'border-slate-200 bg-white shadow-xs'
            }`}
          >
            <div className={`text-2xl sm:text-3xl font-black font-mono ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              1:500
            </div>
            <div className={`text-xs mt-1.5 font-bold ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Flexible Dynamic Leverage
            </div>
          </div>

          <div
            className={`vtm-stat-tile ${
              isDarkMode ? 'border-neutral-800 bg-[#12151C]' : 'border-slate-200 bg-white shadow-xs'
            }`}
          >
            <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-600 dark:text-emerald-400">
              &lt; 9.8 ms
            </div>
            <div className={`text-xs mt-1.5 font-bold ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Direct STP / ECN Execution
            </div>
          </div>

          <div
            className={`vtm-stat-tile ${
              isDarkMode ? 'border-neutral-800 bg-[#12151C]' : 'border-slate-200 bg-white shadow-xs'
            }`}
          >
            <div className="text-2xl sm:text-3xl font-black font-mono text-amber-500">
              $0 Fee
            </div>
            <div className={`text-xs mt-1.5 font-bold ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Zero Commission on Deposits
            </div>
          </div>
        </div>
      </section>

      {/* 5. LIVE MARKETS TABLE */}
      <section
        id="markets"
        className={`py-16 px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 border-t transition-colors ${
          isDarkMode ? 'bg-[#0E1117] border-neutral-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="w-full max-w-[1920px] mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
            <div>
              <div className="text-xs font-bold text-[#E51937] uppercase tracking-wider mb-1.5">
                Global Financial Instruments
              </div>
              <h2 className={`text-2xl sm:text-3xl font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                Real-Time Pricing & Interbank Spreads
              </h2>
            </div>

            {/* Category Filter Tabs - Wrapped and fitted so no horizontal scroll */}
            <div
              className={`flex flex-wrap items-center gap-1 sm:gap-1.5 p-1 rounded-xl border max-w-full ${
                isDarkMode ? 'bg-neutral-900/90 border-neutral-800' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              {(['ALL', 'FOREX', 'METALS', 'INDICES', 'CRYPTO'] as const).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setMarketFilter(cat)}
                  className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                    marketFilter === cat
                      ? 'bg-[#E51937] text-white shadow-xs'
                      : isDarkMode
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Table Container - Responsive: Cards on Mobile (No Horizontal Scrolling Ever), Table on Desktop */}
          <div
            className={`rounded-2xl border overflow-hidden shadow-sm w-full max-w-full ${
              isDarkMode ? 'bg-[#141820] border-neutral-800' : 'bg-white border-slate-200'
            }`}
          >
            {/* Mobile View: High-density cards that fit 100% screen width without right-to-left scrolling */}
            <div className="block md:hidden divide-y divide-neutral-800/60 dark:divide-neutral-800/60 w-full max-w-full">
              {filteredInstruments.map((inst) => {
                const spreadPips = ((inst.ask - inst.bid) * (inst.symbol.includes('JPY') ? 100 : 10000)).toFixed(1);
                return (
                  <div
                    key={inst.symbol}
                    className={`p-3.5 space-y-2.5 w-full max-w-full ${
                      isDarkMode ? 'bg-[#141820]' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`font-mono text-sm font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                          {inst.symbol}
                        </span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider shrink-0 ${
                          isDarkMode ? 'bg-neutral-800 text-neutral-400' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {inst.category}
                        </span>
                        <span className={`text-[11px] truncate hidden xs:inline ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                          {inst.name}
                        </span>
                      </div>

                      <span
                        className={`text-xs font-mono font-bold shrink-0 ${
                          inst.change24h >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {inst.change24h >= 0 ? '+' : ''}
                        {inst.change24h.toFixed(2)}%
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 py-1.5 px-2.5 rounded-xl bg-neutral-900/40 dark:bg-neutral-900/60 border border-neutral-800/60">
                      <div>
                        <div className="text-[10px] uppercase font-bold text-neutral-400">Bid</div>
                        <div className={`font-mono text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                          {inst.bid.toFixed(inst.decimals)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-neutral-400">Ask</div>
                        <div className={`font-mono text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                          {inst.ask.toFixed(inst.decimals)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-bold text-neutral-400">Spread</div>
                        <div className="font-mono text-xs font-bold text-sky-400">
                          {Math.max(0.1, Math.abs(parseFloat(spreadPips)) || 0.2).toFixed(1)} pips
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register');
                        setValidationError(null);
                        setShowAuthModal(true);
                      }}
                      className="w-full py-2 rounded-xl bg-[#E51937] hover:bg-[#C0102A] text-white text-xs font-black transition-all cursor-pointer text-center"
                    >
                      Trade Live {inst.symbol}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Desktop View: Full tabular layout */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead
                  className={`border-b text-[11px] font-bold uppercase tracking-wider ${
                    isDarkMode
                      ? 'bg-neutral-900/90 text-neutral-400 border-neutral-800'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  <tr>
                    <th className="p-3.5 pl-5">Instrument</th>
                    <th className="p-3.5">Category</th>
                    <th className="p-3.5 font-mono">Bid Price</th>
                    <th className="p-3.5 font-mono">Ask Price</th>
                    <th className="p-3.5 font-mono">Spread (Pips)</th>
                    <th className="p-3.5 font-mono">24h Change</th>
                    <th className="p-3.5 pr-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody
                  className={`divide-y font-sans ${
                    isDarkMode ? 'divide-neutral-800/60' : 'divide-slate-200'
                  }`}
                >
                  {filteredInstruments.map((inst) => {
                    const spreadPips = ((inst.ask - inst.bid) * (inst.symbol.includes('JPY') ? 100 : 10000)).toFixed(1);
                    return (
                      <tr
                        key={inst.symbol}
                        className={`transition-colors ${
                          isDarkMode ? 'hover:bg-neutral-800/40' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="p-3.5 pl-5 font-bold">
                          <div className="flex items-center gap-2">
                            <span className={`font-mono text-sm ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                              {inst.symbol}
                            </span>
                            <span className={`text-[11px] hidden sm:inline ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                              {inst.name}
                            </span>
                          </div>
                        </td>
                        <td className={`p-3.5 font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
                          {inst.category}
                        </td>
                        <td className={`p-3.5 font-mono font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                          {inst.bid.toFixed(inst.decimals)}
                        </td>
                        <td className={`p-3.5 font-mono font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                          {inst.ask.toFixed(inst.decimals)}
                        </td>
                        <td className="p-3.5 font-mono font-bold text-sky-500 dark:text-sky-400">
                          {Math.max(0.1, Math.abs(parseFloat(spreadPips)) || 0.2).toFixed(1)}
                        </td>
                        <td className="p-3.5 font-mono font-bold">
                          <span
                            className={
                              inst.change24h >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {inst.change24h >= 0 ? '+' : ''}
                            {inst.change24h.toFixed(2)}%
                          </span>
                        </td>
                        <td className="p-3.5 pr-5 text-right">
                          <button
                            onClick={() => {
                              setAuthMode('register');
                              setValidationError(null);
                              setShowAuthModal(true);
                            }}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              isDarkMode
                                ? 'bg-neutral-800 hover:bg-[#E51937] text-neutral-200 hover:text-white'
                                : 'bg-slate-100 hover:bg-[#E51937] text-slate-700 hover:text-white border border-slate-200'
                            }`}
                          >
                            Trade Live
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 6. WHY TRADE WITH VTM (Bento Grid) */}
      <section
        id="why-vtm"
        className={`py-16 px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 w-full max-w-[1920px] mx-auto transition-colors`}
      >
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="text-xs font-bold text-[#E51937] uppercase tracking-wider mb-2">
            The VTM Advantage
          </div>
          <h2 className={`text-2xl sm:text-4xl font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
            Built for Serious Institutional & Retail Traders
          </h2>
          <p className={`text-xs sm:text-sm mt-3 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
            Experience uncompromised execution reliability, bank-grade fund custody, and comprehensive risk management.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div
            className={`p-6 rounded-2xl border transition-all ${
              isDarkMode ? 'bg-[#141820] border-neutral-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-500 dark:text-emerald-400 flex items-center justify-center mb-4 border border-emerald-500/20">
              <Shield className="w-6 h-6" />
            </div>
            <h3 className={`text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              Tier-1 Segregated Custody
            </h3>
            <p className={`text-xs mt-2 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Client funds are held in segregated bank accounts with international credit institutions, completely isolated
              from corporate capital.
            </p>
          </div>

          <div
            className={`p-6 rounded-2xl border transition-all ${
              isDarkMode ? 'bg-[#141820] border-neutral-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-sky-500/10 text-sky-500 dark:text-sky-400 flex items-center justify-center mb-4 border border-sky-500/20">
              <Zap className="w-6 h-6" />
            </div>
            <h3 className={`text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              Ultra-Low Latency Execution
            </h3>
            <p className={`text-xs mt-2 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Direct institutional liquidity cross-connects ensure lightning order routing under 10ms with minimal
              slippage.
            </p>
          </div>

          <div
            className={`p-6 rounded-2xl border transition-all ${
              isDarkMode ? 'bg-[#141820] border-neutral-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center mb-4 border border-amber-500/20">
              <Wallet className="w-6 h-6" />
            </div>
            <h3 className={`text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              Instant Wallet & Crypto
            </h3>
            <p className={`text-xs mt-2 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Deposit instantly with Zero Fees via Credit Card, TRC20 USDT, Bitcoin, or Wire Transfer. All withdrawals are
              protected by anti-fraud phone verification.
            </p>
          </div>

          <div
            className={`p-6 rounded-2xl border transition-all ${
              isDarkMode ? 'bg-[#141820] border-neutral-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-[#E51937]/10 text-[#E51937] flex items-center justify-center mb-4 border border-[#E51937]/20">
              <CheckCircle className="w-6 h-6" />
            </div>
            <h3 className={`text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              Negative Balance Protection
            </h3>
            <p className={`text-xs mt-2 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Trade volatile economic news with total confidence. Automated risk safeguards guarantee you can never lose more
              than your deposited capital.
            </p>
          </div>
        </div>
      </section>

      {/* 7. WEBTRADER PLATFORM TERMINAL SHOWCASE */}
      <section
        id="platform"
        className={`py-16 px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 border-y transition-colors ${
          isDarkMode ? 'bg-[#0E1117] border-neutral-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="w-full max-w-[1920px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div>
            <div className="text-xs font-bold text-[#E51937] uppercase tracking-wider mb-2">
              Next-Generation Browser Terminal
            </div>
            <h2 className={`text-2xl sm:text-4xl font-black tracking-tight leading-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              Trade Anywhere with VTM WebTrader
            </h2>
            <p className={`text-xs sm:text-sm mt-4 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              No bulky software downloads required. Launch our responsive web workstation across desktop, tablet, and mobile
              browsers with real-time TradingView price charts.
            </p>

            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-lg bg-[#E51937]/15 text-[#E51937] flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="w-4 h-4" />
                </div>
                <div>
                  <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    Professional TradingView Candlestick Engine
                  </h3>
                  <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
                    Over 50+ technical indicators, multiple chart timeframes (M1 to W1), and high-contrast candlestick modes.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-lg bg-[#E51937]/15 text-[#E51937] flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="w-4 h-4" />
                </div>
                <div>
                  <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    1-Click Order Execution with SL/TP Protection
                  </h3>
                  <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
                    Instant Buy/Sell market orders with visual price flash alerts and integrated pending limit orders.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-lg bg-[#E51937]/15 text-[#E51937] flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="w-4 h-4" />
                </div>
                <div>
                  <h3 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    Central VTM Wallet & Separate Account Segregation
                  </h3>
                  <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
                    Keep your core funds in your central wallet, and open tailored Live or Demo accounts whenever you're ready.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 flex items-center gap-3">
              <button
                onClick={() => {
                  setAuthMode('register');
                  setValidationError(null);
                  setShowAuthModal(true);
                }}
                className="px-6 py-3 rounded-xl bg-[#E51937] hover:bg-[#C0102A] text-white font-bold text-xs shadow-md transition-all cursor-pointer"
              >
                Launch WebTrader Now
              </button>
              <button
                onClick={() => {
                  setAuthMode('signin');
                  setValidationError(null);
                  setShowAuthModal(true);
                }}
                className={`px-6 py-3 rounded-xl border font-bold text-xs transition-all cursor-pointer ${
                  isDarkMode
                    ? 'border-neutral-700 hover:bg-neutral-800 text-neutral-200'
                    : 'border-slate-300 hover:bg-slate-100 text-slate-800 bg-white shadow-xs'
                }`}
              >
                <span>Client Portal Login</span>
              </button>
            </div>
          </div>

          {/* Terminal Mockup Card */}
          <div
            className={`p-6 rounded-2xl border shadow-xl relative overflow-hidden transition-all ${
              isDarkMode ? 'bg-[#141820] border-neutral-800' : 'bg-white border-slate-300'
            }`}
          >
            <div
              className={`flex items-center justify-between pb-3 border-b text-xs ${
                isDarkMode ? 'border-neutral-800' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <div className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span className={`font-mono text-[11px] ml-2 font-bold ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
                  VTM WebTrader • XAUUSD Gold M15
                </span>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                Connected • 9.8ms
              </span>
            </div>

            <div className="py-6 space-y-4">
              {(() => {
                const goldInst = instruments.find((i) => i.symbol === 'XAUUSD') || instruments[0];
                const goldBid = goldInst ? goldInst.bid : 3738.29;
                const goldAsk = goldInst ? goldInst.ask : 3738.74;
                const goldChange = goldInst ? goldInst.change24h : -2.48;
                const isPositive = goldChange >= 0;
                return (
                  <>
                    <div className="flex items-baseline justify-between">
                      <div>
                        <div className={`text-xs font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                          Gold vs US Dollar (Spot)
                        </div>
                        <div className={`text-3xl font-black font-mono mt-1 ${isDarkMode ? 'text-white' : 'text-slate-950'}`}>
                          ${goldAsk.toFixed(2)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-xs font-semibold ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                          24h Change
                        </div>
                        <div className={`text-sm font-mono font-bold ${isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {isPositive ? '+' : ''}{goldChange.toFixed(2)}%
                        </div>
                      </div>
                    </div>

                    {/* Graphical Candlestick Simulation */}
                    <div
                      className={`h-32 w-full rounded-xl border p-3 flex items-end gap-1.5 justify-between ${
                        isDarkMode ? 'bg-neutral-900/60 border-neutral-800/80' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      {[45, 52, 48, 60, 58, 65, 72, 68, 75, 82, 79, 88, 92, 85, 96].map((val, idx) => (
                        <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <div
                            style={{ height: `${val}%` }}
                            className={`w-full rounded-xs transition-all ${
                              idx % 3 === 0 ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                          />
                        </div>
                      ))}
                    </div>

                    {/* Order Execution Bar */}
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <button
                        onClick={() => {
                          setAuthMode('register');
                          setValidationError(null);
                          setShowAuthModal(true);
                        }}
                        className="py-3 rounded-xl bg-rose-600/15 border border-rose-500/40 hover:bg-rose-600/25 text-rose-600 dark:text-rose-400 font-black text-xs transition-all cursor-pointer text-center"
                      >
                        SELL {goldBid.toFixed(2)}
                      </button>
                      <button
                        onClick={() => {
                          setAuthMode('register');
                          setValidationError(null);
                          setShowAuthModal(true);
                        }}
                        className="py-3 rounded-xl bg-emerald-600/15 border border-emerald-500/40 hover:bg-emerald-600/25 text-emerald-600 dark:text-emerald-400 font-black text-xs transition-all cursor-pointer text-center"
                      >
                        BUY {goldAsk.toFixed(2)}
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      </section>

      {/* 8. HOW TO START TRADING IN 3 STEPS */}
      <section
        id="how-it-works"
        className={`py-16 px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 w-full max-w-[1920px] mx-auto`}
      >
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="text-xs font-bold text-[#E51937] uppercase tracking-wider mb-2">
            Seamless Onboarding
          </div>
          <h2 className={`text-2xl sm:text-4xl font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
            Start Trading in 3 Simple Steps
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div
            className={`p-6 rounded-2xl border transition-all ${
              isDarkMode ? 'bg-[#141820] border-neutral-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-[#E51937] text-white font-black text-sm flex items-center justify-center mb-4">
              1
            </div>
            <h3 className={`text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              Create Your Account & Central Wallet
            </h3>
            <p className={`text-xs mt-2 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Register in under 2 minutes with your legal name, email, and security-locked phone number. Your central VTM
              Wallet activates instantly.
            </p>
          </div>

          <div
            className={`p-6 rounded-2xl border transition-all ${
              isDarkMode ? 'bg-[#141820] border-neutral-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-[#E51937] text-white font-black text-sm flex items-center justify-center mb-4">
              2
            </div>
            <h3 className={`text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              Fund Wallet or Open Demo Practice
            </h3>
            <p className={`text-xs mt-2 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Deposit funds safely with zero fees via Cards, Wire, or Crypto, or open a risk-free Demo Account credited with
              $100,000 in virtual funds.
            </p>
          </div>

          <div
            className={`p-6 rounded-2xl border transition-all ${
              isDarkMode ? 'bg-[#141820] border-neutral-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-[#E51937] text-white font-black text-sm flex items-center justify-center mb-4">
              3
            </div>
            <h3 className={`text-base font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              Open Live Trading Accounts & Execute
            </h3>
            <p className={`text-xs mt-2 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              Choose your leverage from 1:50 up to 1:500, launch the WebTrader terminal, and execute trades with institutional STP/ECN
              pricing.
            </p>
          </div>
        </div>

        <div className="mt-12 text-center">
          <button
            onClick={() => {
              setAuthMode('register');
              setValidationError(null);
              setShowAuthModal(true);
            }}
            className="px-8 py-3.5 rounded-xl bg-[#E51937] hover:bg-[#C0102A] text-white font-black text-xs shadow-lg transition-all active:scale-95 cursor-pointer"
          >
            Open Your Free Account Today
          </button>
        </div>
      </section>
      </main>

      {/* 9. REGULATORY & RISK WARNING FOOTER */}
      <footer
        id="company"
        className={`mt-auto border-t py-12 px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 text-xs transition-colors ${
          isDarkMode ? 'bg-[#08090D] border-neutral-800 text-neutral-400' : 'bg-white border-slate-200 text-slate-600'
        }`}
      >
        <div className="w-full max-w-[1920px] mx-auto space-y-8">
          {/* Top footer row */}
          <div
            className={`flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-8 border-b ${
              isDarkMode ? 'border-neutral-800/80' : 'border-slate-200'
            }`}
          >
            <VTMLogo size="md" variant="full" isDarkMode={isDarkMode} />

            <div className="flex flex-wrap items-center gap-6 text-xs font-semibold">
              <a href="#markets" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-slate-900'}`}>
                Markets
              </a>
              <a href="#why-vtm" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-slate-900'}`}>
                Trading Edge
              </a>
              <a href="#platform" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-slate-900'}`}>
                WebTrader Terminal
              </a>
              <button
                onClick={() => {
                  setAuthMode('signin');
                  setValidationError(null);
                  setShowAuthModal(true);
                }}
                className={`transition-colors cursor-pointer font-bold ${
                  isDarkMode ? 'text-neutral-300 hover:text-white' : 'text-slate-800 hover:text-slate-950'
                }`}
              >
                Client Portal
              </button>
            </div>
          </div>

          {/* Regulatory License & Official VTM Support Channels */}
          <div
            className={`grid grid-cols-1 md:grid-cols-3 gap-6 pb-8 border-b ${
              isDarkMode ? 'border-neutral-800/80' : 'border-slate-200'
            }`}
          >
            <div className="space-y-2">
              <div className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                Regulatory License
              </div>
              <div className="text-[11px] space-y-1">
                <div>
                  {VTM_PLATFORM_LICENSE.primaryRegulator}:{' '}
                  <span className={`font-mono font-bold tabular-nums ${isDarkMode ? 'text-neutral-200' : 'text-slate-800'}`}>
                    {VTM_PLATFORM_LICENSE.licenseNumber}
                  </span>
                </div>
                <div>
                  Clearing Ref:{' '}
                  <span className={`font-mono tabular-nums ${isDarkMode ? 'text-neutral-300' : 'text-slate-700'}`}>
                    {VTM_PLATFORM_LICENSE.secondaryLicenseNumber}
                  </span>{' '}
                  · LEI:{' '}
                  <span className="font-mono tabular-nums">{VTM_PLATFORM_LICENSE.leiCode}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setLegalModalTab('license')}
                  className="text-[#E51937] hover:underline font-semibold cursor-pointer inline-flex items-center gap-1 pt-0.5"
                >
                  <span>Inspect License Certificate</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                VTM Client Support Desk
              </div>
              <div className="text-[11px] space-y-1.5">
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-[#E51937] shrink-0" />
                  <a
                    href={`mailto:${VTM_SUPPORT_CONTACT.supportEmail}`}
                    className={`font-mono font-semibold hover:underline ${isDarkMode ? 'text-neutral-200' : 'text-slate-800'}`}
                  >
                    {VTM_SUPPORT_CONTACT.supportEmail}
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-[#E51937] shrink-0" />
                  <a
                    href={`tel:${VTM_SUPPORT_CONTACT.globalPhone.replace(/\s+/g, '')}`}
                    className={`font-mono tabular-nums font-semibold hover:underline ${isDarkMode ? 'text-neutral-200' : 'text-slate-800'}`}
                  >
                    {VTM_SUPPORT_CONTACT.globalPhone}
                  </a>
                  <span aria-hidden="true">·</span>
                  <a
                    href={`tel:${VTM_SUPPORT_CONTACT.regionalPhone.replace(/\s+/g, '')}`}
                    className={`font-mono tabular-nums font-semibold hover:underline ${isDarkMode ? 'text-neutral-200' : 'text-slate-800'}`}
                  >
                    {VTM_SUPPORT_CONTACT.regionalPhone}
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => setLegalModalTab('support')}
                  className="text-[#E51937] hover:underline font-semibold cursor-pointer inline-flex items-center gap-1 pt-0.5"
                >
                  <span>All Support &amp; Compliance Contacts</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className={`text-xs font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                Terms &amp; Platform Guidelines
              </div>
              <div className="text-[11px] space-y-1">
                <p className="leading-relaxed">
                  Review account margin rules ($10 min per 0.01 lot), deposit &amp; withdrawal thresholds ($16 / $35), and
                  daily payment gateway safeguards.
                </p>
                <div className="flex items-center gap-3 pt-0.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('terms')}
                    className="text-[#E51937] hover:underline font-semibold cursor-pointer"
                  >
                    Terms of Business
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('guidelines')}
                    className="text-[#E51937] hover:underline font-semibold cursor-pointer"
                  >
                    Trading Guidelines
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Legal Entity Information */}
          <div className="space-y-3 text-[11px] leading-relaxed">
            <p>
              <strong className={isDarkMode ? 'text-neutral-200' : 'text-slate-800'}>{VTM_PLATFORM_LICENSE.entityName}</strong> is
              authorized under securities dealer registration{' '}
              <span className="font-mono tabular-nums font-semibold">{VTM_PLATFORM_LICENSE.licenseNumber}</span>. Registered
              address: {VTM_PLATFORM_LICENSE.registeredAddress}. VTM Markets adheres strictly to international anti-money
              laundering (AML) and counter-terrorism financing (CTF) mandates.
            </p>
            <p>
              {VTM_PLATFORM_LICENSE.custodyStandard}. For formal compliance or account inquiries, contact{' '}
              <a href={`mailto:${VTM_SUPPORT_CONTACT.complianceEmail}`} className="underline">
                {VTM_SUPPORT_CONTACT.complianceEmail}
              </a>
              .
            </p>
          </div>

          {/* PROMINENT RISK WARNING BOX */}
          <div className="p-5 rounded-2xl border border-rose-500/30 bg-rose-500/5 text-slate-700 dark:text-neutral-300 space-y-2.5">
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-bold text-xs uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Risk Warning &amp; Regulatory Disclosure</span>
            </div>

            <p className="text-[11px] leading-relaxed">
              <strong>Risk Warning:</strong> Trading leveraged derivative products such as Contracts for Difference (CFDs) and
              foreign exchange (Forex) on margin carries a high level of risk and may not be suitable for all investors. The
              high degree of leverage can work against you as well as for you. Before deciding to trade Forex or CFDs, you should
              carefully consider your investment objectives, level of experience, and risk appetite.
            </p>

            <p className="text-[11px] leading-relaxed font-semibold text-rose-700 dark:text-rose-300/90">
              Between 74% and 89% of retail investor accounts lose money when trading CFDs with this provider. You should consider
              whether you understand how CFDs work and whether you can afford to take the high risk of losing your money.
            </p>
          </div>

          {/* Copyright */}
          <div
            data-nosnippet
            className={`pt-6 border-t flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] ${
              isDarkMode ? 'border-neutral-800/80 text-neutral-400' : 'border-slate-200 text-slate-500'
            }`}
          >
            <div>© {new Date().getFullYear()} {VTM_PLATFORM_LICENSE.entityName}. All rights reserved.</div>
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => setLegalModalTab('license')}
                className="hover:underline cursor-pointer whitespace-nowrap"
              >
                Platform License ({VTM_PLATFORM_LICENSE.licenseNumber})
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setLegalModalTab('terms')}
                className="hover:underline cursor-pointer whitespace-nowrap"
              >
                Terms of Business
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setLegalModalTab('guidelines')}
                className="hover:underline cursor-pointer whitespace-nowrap"
              >
                Trading Guidelines
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setLegalModalTab('privacy')}
                className="hover:underline cursor-pointer whitespace-nowrap"
              >
                Privacy &amp; Anti-Fraud Policy
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setLegalModalTab('support')}
                className="hover:underline cursor-pointer whitespace-nowrap"
              >
                Support Contact
              </button>
            </div>
          </div>

          {/* Crawlable Google Search Sitelinks Navigation (Visually Hidden) */}
          <nav aria-label="VTM Markets Site Links" className="sr-only">
            <ul>
              <li>
                <a href="/login">VTM Markets Login</a>
                <p>VTM Markets Login page. Log in to your VTM Markets account and access your Central VTM One Wallet, open accounts, and active positions.</p>
              </li>
              <li>
                <a href="/signup">VTM Markets Sign Up</a>
                <p>VTM Markets Sign Up page. Sign up and start trading 500+ CFDs across Forex, Gold, Oil, Global Indices, Stocks, and Crypto.</p>
              </li>
              <li>
                <a href="/terminal">VTM Markets Terminal</a>
                <p>VTM Markets WebTrader Terminal. Access global financial markets with raw interbank spreads from 0.0 pips and ultra-fast institutional STP execution.</p>
              </li>
              <li>
                <a href="/demo">Demo trading account</a>
                <p>Get started with demo trading at VTM Markets. Open a risk-free Demo Account credited with $100,000 in virtual funds.</p>
              </li>
              <li>
                <a href="/markets">VTM Markets Live Markets</a>
                <p>Trade 500+ CFDs across Forex, Gold, Oil, Global Indices, Stocks, and Crypto on VTM Markets with raw interbank spreads from 0.0 pips.</p>
              </li>
            </ul>
          </nav>
        </div>
      </footer>

      {/* 10. AUTH MODAL (CREATE ACCOUNT / CLIENT PORTAL SIGN IN) */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 md:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-200 overflow-x-hidden">
          <div
            className={`w-full max-w-full h-full sm:h-auto sm:max-h-[94vh] sm:max-w-lg rounded-none sm:rounded-3xl border-0 sm:border shadow-2xl transition-all flex flex-col overflow-x-hidden overflow-y-hidden ${
              isDarkMode
                ? 'bg-[#11141C] border-neutral-700/70 text-white shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85)]'
                : 'bg-white border-slate-200 text-slate-900 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.25)]'
            }`}
          >
            {/* Modal Full Container */}
            <div className="flex-1 flex flex-col min-w-0 w-full max-w-full h-full sm:h-auto sm:max-h-[94vh] overflow-x-hidden overflow-y-hidden">
              {/* Header - Sticky top on mobile for instant close/navigation */}
              <div
                className={`px-4 sm:px-6 py-3 sm:py-4 border-b flex items-center justify-between shrink-0 w-full max-w-full ${
                  isDarkMode ? 'bg-[#161B26] border-neutral-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <VTMLogo size="sm" isDarkMode={isDarkMode} />
                  <span className="text-xs font-black tracking-tight text-neutral-400 truncate">
                    {authMode === 'register' ? '• Registration' : '• Portal Sign In'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowAuthModal(false);
                    setValidationError(null);
                  }}
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold cursor-pointer transition-all shrink-0 ${
                    isDarkMode
                      ? 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                      : 'text-slate-400 hover:text-slate-800 hover:bg-slate-200'
                  }`}
                  title="Close"
                >
                  ✕
                </button>
              </div>

              {/* Scrollable Form Body - Strictly prevented from horizontal scrolling & iOS auto-zoom */}
              <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar p-4 sm:p-7 space-y-4 overscroll-contain pb-12 sm:pb-7 w-full max-w-full">
                {/* Title & Subtitle */}
                <div className="text-center sm:text-left w-full max-w-full">
                  <h3 className={`text-lg sm:text-xl font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    {authMode === 'register' ? 'Open Institutional Trading Account' : 'Client Portal Authentication'}
                  </h3>
                  <p className={`text-xs sm:text-sm mt-1 font-medium ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                    {authMode === 'register'
                      ? 'Instant VTM One central wallet • 0.0 pip raw interbank spreads'
                      : 'Access your Central VTM One Wallet, open accounts, and active positions'}
                  </p>
                </div>

                {/* Mode Switch Tabs with Icons */}
                <div
                  className={`grid grid-cols-2 p-1 rounded-xl border w-full max-w-full ${
                    isDarkMode ? 'bg-neutral-900/90 border-neutral-800' : 'bg-slate-100 border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setValidationError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs sm:text-sm font-black transition-all cursor-pointer ${
                      authMode === 'register'
                        ? 'bg-[#E51937] text-white shadow-xs'
                        : isDarkMode
                        ? 'text-neutral-400 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Create Account</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signin');
                      setValidationError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs sm:text-sm font-black transition-all cursor-pointer ${
                      authMode === 'signin'
                        ? 'bg-[#E51937] text-white shadow-xs'
                        : isDarkMode
                        ? 'text-neutral-400 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Client Login</span>
                  </button>
                </div>

                {/* Validation Error Message */}
                {validationError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs sm:text-sm font-semibold flex flex-col gap-1.5 animate-in slide-in-from-top-1 w-full max-w-full break-words">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="leading-snug break-words">{validationError}</span>
                    </div>
                  </div>
                )}

                <form onSubmit={handleAuthSubmit} className="space-y-3 sm:space-y-3.5 w-full max-w-full">
                  {/* Full Legal Name (Register only) */}
                  {authMode === 'register' && (
                    <div className="w-full max-w-full">
                      <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-neutral-200' : 'text-slate-700'}`}>
                        Full Legal Name
                      </label>
                      <div className="relative w-full max-w-full">
                        <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                        <input
                          type="text"
                          required
                          placeholder="e.g. Alexander Mercer"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className={`w-full pl-10 pr-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#E51937]/30 focus:border-[#E51937] transition-all box-border ${
                            isDarkMode
                              ? 'bg-neutral-900/90 border-neutral-700 text-white placeholder-neutral-500'
                              : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                          }`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Email Address */}
                  <div className="w-full max-w-full">
                    <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-neutral-200' : 'text-slate-700'}`}>
                      Email Address
                    </label>
                    <div className="relative w-full max-w-full">
                      <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                      <input
                        type="email"
                        required
                        placeholder="trader@vtmmarket.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className={`w-full pl-10 pr-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#E51937]/30 focus:border-[#E51937] transition-all box-border ${
                          isDarkMode
                            ? 'bg-neutral-900/90 border-neutral-700 text-white placeholder-neutral-500'
                            : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Phone Number with Country-Specific Format (Register only) */}
                  {authMode === 'register' && (
                    <div className="w-full max-w-full">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className={`text-xs font-bold ${isDarkMode ? 'text-neutral-200' : 'text-slate-700'}`}>
                          Mobile Phone Number
                        </label>
                        <span className={`text-[10px] font-medium ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                          {selectedCountry.flag} {selectedCountry.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 w-full max-w-full">
                        {/* Country code selector */}
                        <div className="relative w-28 sm:w-32 shrink-0">
                          <select
                            value={selectedCountry.code}
                            onChange={(e) => {
                              const found = COUNTRY_OPTIONS.find((c) => c.code === e.target.value);
                              if (found) {
                                setSelectedCountry(found);
                                setPhoneLocal((prev) =>
                                  prev ? formatLocalPhoneInput(prev, found.dialCode) : ''
                                );
                              }
                            }}
                            className={`w-full py-2.5 pl-2.5 sm:pl-3 pr-6 sm:pr-7 rounded-xl border text-base sm:text-xs font-bold appearance-none focus:outline-none focus:border-[#E51937] focus:ring-2 focus:ring-[#E51937]/30 cursor-pointer box-border ${
                              isDarkMode
                                ? 'bg-neutral-900/90 border-neutral-700 text-white'
                                : 'bg-slate-50 border-slate-300 text-slate-900'
                            }`}
                          >
                            {COUNTRY_OPTIONS.map((c) => (
                              <option key={`${c.code}-${c.dialCode}`} value={c.code} className={isDarkMode ? 'bg-neutral-900 text-white' : 'bg-white text-slate-900'}>
                                {c.flag} {c.dialCode} ({c.code})
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400" />
                        </div>

                        {/* Local number input formatted for selected country */}
                        <div className="relative flex-1 min-w-0">
                          <Phone className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                          <input
                            type="tel"
                            required
                            placeholder={selectedCountry.placeholder}
                            value={phoneLocal}
                            onChange={(e) =>
                              setPhoneLocal(
                                formatLocalPhoneInput(e.target.value, selectedCountry.dialCode)
                              )
                            }
                            className={`w-full pl-8 sm:pl-9 pr-3 py-2.5 rounded-xl border text-base sm:text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#E51937]/30 focus:border-[#E51937] box-border ${
                              isDarkMode
                                ? 'bg-neutral-900/90 border-neutral-700 text-white placeholder-neutral-500'
                                : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                            }`}
                          />
                        </div>
                      </div>

                      <div className={`mt-1 text-[10px] ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                        Format for {selectedCountry.name} ({selectedCountry.dialCode}): {selectedCountry.exampleFormat}
                      </div>
                    </div>
                  )}

                  {/* Password with Show/Hide Toggle */}
                  <div className="w-full max-w-full">
                    <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-neutral-200' : 'text-slate-700'}`}>
                      Password
                    </label>
                    <div className="relative w-full max-w-full">
                      <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        placeholder="••••••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-base sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#E51937]/30 focus:border-[#E51937] box-border ${
                          isDarkMode
                            ? 'bg-neutral-900/90 border-neutral-700 text-white placeholder-neutral-500'
                            : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className={`absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md transition-colors cursor-pointer ${
                          isDarkMode ? 'text-neutral-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'
                        }`}
                        title={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Confirm Password with Show/Hide Toggle (Register only) */}
                  {authMode === 'register' && (
                    <div className="w-full max-w-full">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className={`text-xs font-bold ${isDarkMode ? 'text-neutral-200' : 'text-slate-700'}`}>
                          Confirm Password
                        </label>
                        {confirmPassword && (
                          <span
                            className={`text-[10px] font-bold ${
                              password === confirmPassword ? 'text-emerald-500' : 'text-rose-500'
                            }`}
                          >
                            {password === confirmPassword ? '✓ Passwords match' : '✗ Must match'}
                          </span>
                        )}
                      </div>
                      <div className="relative w-full max-w-full">
                        <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          required
                          placeholder="••••••••••••"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-base sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#E51937]/30 focus:border-[#E51937] box-border ${
                            isDarkMode
                              ? 'bg-neutral-900/90 border-neutral-700 text-white placeholder-neutral-500'
                              : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className={`absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md transition-colors cursor-pointer ${
                            isDarkMode ? 'text-neutral-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'
                          }`}
                          title={showConfirmPassword ? 'Hide password' : 'Show password'}
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Referral Code (Optional) */}
                  {authMode === 'register' && (
                    <div className="w-full max-w-full">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className={`text-xs font-bold flex items-center gap-1.5 ${isDarkMode ? 'text-neutral-200' : 'text-slate-700'}`}>
                          <Gift className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Referral Code</span>
                          <span className="text-[10px] font-normal text-neutral-400 font-sans">(Optional)</span>
                        </label>
                        {referralCodeInput.trim() && (
                          <span className="text-[10px] font-bold text-emerald-500 font-mono flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            Applied
                          </span>
                        )}
                      </div>
                      <div className="relative w-full max-w-full">
                        <Users className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                        <input
                          type="text"
                          placeholder="e.g. VTM-123456"
                          value={referralCodeInput}
                          onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                          className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-base sm:text-sm font-mono uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-[#E51937]/30 focus:border-[#E51937] box-border ${
                            isDarkMode
                              ? 'bg-neutral-900/90 border-neutral-700 text-white placeholder-neutral-500'
                              : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                          }`}
                        />
                      </div>
                      <p className={`text-[10px] mt-1 ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                        {referralCodeInput.trim()
                          ? 'Referral benefits linked. Your referrer will be attributed immediately upon account creation.'
                          : 'Invited by a fellow trader? Paste their referral code above (or leave blank).'}
                      </p>
                    </div>
                  )}

                  {/* Submit Button */}
                  <button
                    type="submit"
                    id="submit-auth-btn"
                    disabled={isSubmitting}
                    className={`w-full max-w-full mt-2 py-3.5 px-4 rounded-xl bg-[#E51937] hover:bg-[#C0102A] text-white font-black text-sm shadow-xl hover:shadow-[#E51937]/30 active:scale-[0.98] transition-all flex items-center justify-center gap-2 min-h-[48px] ${
                      isSubmitting ? 'opacity-70 cursor-wait' : 'cursor-pointer'
                    }`}
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>{authMode === 'register' ? 'Creating Live Account...' : 'Signing in to Terminal...'}</span>
                      </>
                    ) : (
                      <>
                        <span>{authMode === 'register' ? 'Open Account & Access Central Wallet' : 'Log In to Client Portal'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>

                {/* Switch between Register and Login */}
                <div className="pt-3 border-t border-slate-200 dark:border-neutral-800 text-center w-full max-w-full space-y-2">
                  {authMode === 'register' ? (
                    <p className={`text-xs sm:text-sm ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('signin');
                          setValidationError(null);
                        }}
                        className="font-bold text-[#E51937] hover:underline cursor-pointer ml-1"
                      >
                        Log In to Client Portal
                      </button>
                    </p>
                  ) : (
                    <p className={`text-xs sm:text-sm ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
                      Need a new VTM Markets trading profile?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('register');
                          setValidationError(null);
                        }}
                        className="font-bold text-[#E51937] hover:underline cursor-pointer ml-1"
                      >
                        Create Free Account
                      </button>
                    </p>
                  )}

                  <p className={`text-[11px] ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                    By continuing, you agree to our{' '}
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('terms')}
                      className="underline hover:text-[#E51937] cursor-pointer"
                    >
                      Terms of Business
                    </button>
                    ,{' '}
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('guidelines')}
                      className="underline hover:text-[#E51937] cursor-pointer"
                    >
                      Trading Guidelines
                    </button>{' '}
                    &amp;{' '}
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('license')}
                      className="underline hover:text-[#E51937] cursor-pointer"
                    >
                      License ({VTM_PLATFORM_LICENSE.licenseNumber})
                    </button>
                    .
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Legal, Platform License, Support & Guidelines Modal */}
      <LegalComplianceModal
        isOpen={legalModalTab !== null}
        onClose={() => setLegalModalTab(null)}
        initialTab={legalModalTab || 'license'}
        isDarkMode={isDarkMode}
      />
    </div>
  );
};
