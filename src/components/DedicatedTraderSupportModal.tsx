import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  ArrowLeft,
  Send,
  Headphones,
  Bot,
  User,
  Sparkles,
  Copy,
  Check,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { LegalComplianceModal, ComplianceTab } from './LegalComplianceModal';
import {
  usePlatformCompliance,
  PlatformComplianceData,
  DEFAULT_PLATFORM_LICENSE,
  DEFAULT_SUPPORT_CONTACT,
} from '../data/platformCompliance';

interface Message {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  timestamp: string;
}

interface DedicatedTraderSupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkMode?: boolean;
  currentUser?: any;
  isPage?: boolean;
}

const QUICK_PROMPTS = [
  'What is VTM support email, phone & platform license?',
  'How do I deposit funds via Safaricom M-PESA?',
  'What is the minimum Bitcoin deposit & withdrawal?',
  'Explain leverage, free margin & lot size rules',
  'What are VTM Terms of Business & Trading Guidelines?',
  'How do automated Bots & EAs operate on my account?',
];

function generateInstitutionalAnswer(
  query: string,
  user?: any,
  compliance?: PlatformComplianceData
): string {
  const q = (query || '').toLowerCase();
  const license = compliance?.license || DEFAULT_PLATFORM_LICENSE;
  const support = compliance?.support || DEFAULT_SUPPORT_CONTACT;

  if (q.includes('m-pesa') || q.includes('mpesa') || (q.includes('deposit') && q.includes('phone'))) {
    return `### Safaricom M-PESA Express STK Deposit Guide\n\n1. **Direct Funding**: Go to the **Wallet** tab or click the green **Deposit** button in the top navigation bar.\n2. **Select Account**: Choose whether to fund your **VTM One Wallet** or a specific **Live Trading Account**.\n3. **Enter Amount**: Minimum deposit is **$16.00 USD**.\n4. **STK Push**: Enter your mobile money phone number. Your phone will receive an STK prompt to enter your M-PESA PIN.\n5. **Instant Credit**: Once confirmed, your balance is credited immediately with 0% processing fee.`;
  }

  if (q.includes('bitcoin') || q.includes('crypto') || q.includes('btc') || q.includes('usdt') || q.includes('eth')) {
    return `### Cryptocurrency Deposit & Withdrawal Policy\n\n- **Bitcoin (BTC) Deposit**: Minimum is **$50.00 USD**. Deposits are credited upon network confirmation.\n- **USDT (TRC20/ERC20) & Ethereum (ETH)**: Supported directly in the Wallet tab.\n- **Crypto Withdrawals**: Minimum withdrawal is **$35.00 USD**. Processed automatically from Pending (3 seconds) to Completed.\n- **Security**: All transactions are recorded in real time and reflected immediately in your account balance.`;
  }

  if (q.includes('withdraw') || q.includes('payout') || q.includes('cash out')) {
    return `### Withdrawal Methods & Execution Speed\n\n1. **Safaricom M-PESA & Crypto Payouts**:\n   - Minimum Withdrawal: **$35.00 USD**.\n   - Processing Flow: Every withdrawal starts as **PENDING** for **3 seconds**, then automatically transitions to **COMPLETED (Successful)**.\n   - Balance Deduction: The withdrawn amount is immediately deducted from your source account.\n2. **Fee**: 0% withdrawal fee across all supported payment channels.`;
  }

  if (q.includes('chart') || q.includes('tradingview') || q.includes('vtm pro') || q.includes('price')) {
    return `### VTM Pro Live Execution Charting\n\n- **1:1 Price Matching**: The live candlestick chart moves tick-by-tick with the **BUY (Ask)** and **SELL (Bid)** execution buttons.\n- **Accurate P/L**: Floating P/L is calculated directly from the live price difference (\`Current Price - Open Price\` for BUY, \`Open Price - Current Price\` for SELL) multiplied by your lot size and contract size.\n- **Latest 20 Trades**: Your latest 20 closed trades are visible under the Positions tab.`;
  }

  if (q.includes('leverage') || q.includes('margin') || q.includes('lot') || q.includes('stop out') || q.includes('free margin')) {
    return `### Leverage, Free Margin & Lot Size Capital Rules\n\n- **Zero Free Margin Protection**: New trades cannot be opened when your **Free Margin is $0.00** or when your account balance is $0.00.\n- **Lot Size vs. Account Balance**: Every **0.01 lot** requires at least **$10.00 USD** of account capital/free margin (e.g., **0.10 lot** requires at least **$100.00 USD** balance).\n- **Contract Sizes**:\n  - Forex Pairs: 100,000 units per 1.00 lot\n  - Bitcoin / Ethereum (BTCUSD, ETHUSD): 1 coin per 1.00 lot\n  - Gold (XAUUSD): 100 oz per 1.00 lot\n- **Zero-Balance Protection**: Your account balance is protected from going negative; if equity reaches $0, open trades close automatically.`;
  }

  if (q.includes('bot') || q.includes('ea') || q.includes('algorithmic') || q.includes('automated')) {
    return `### Algorithmic Bots & Expert Advisors (EAs)\n\n- **Access**: Click **Bots & EAs** in the navigation bar to launch the Algorithmic Trading Center.\n- **Pre-Configured EAs**: Includes **VTM Trend Matrix EA**, **Alpha Scalper Pro**, **Gold London Breakout**, and **Crypto Momentum Pulse**.\n- **Capital Safeguards**: Bots verify that your Free Margin is above $0 and that your account balance meets the required capital for the configured lot size before opening any position.`;
  }

  if (q.includes('copy') || q.includes('hfcopy') || q.includes('strategy')) {
    return `### Copy Trading (VTM Copy)\n\n- **How It Works**: Browse verified strategy providers, review their historical win rate and drawdown, and allocate capital.\n- **Risk Controls**: Configure your Volume Allocation percentage and Rescue Stop-Loss level at any time.`;
  }

  if (q.includes('cashback') || q.includes('reward') || q.includes('100 lot') || q.includes('loyalty')) {
    return `### Trader Rewards & Cashbacks Program\n\n- **Activation**: Unlocks when your cumulative trading volume reaches **100.0 Traded Lots**.\n- **Tiers**:\n  - **Silver (100–499 Lots)**: **$2.50 / lot** cash rebate.\n  - **Gold (500–1,999 Lots)**: **$4.00 / lot** cash rebate + Dedicated VPS.\n  - **Diamond VIP (2,000+ Lots)**: **$6.00 / lot** cash rebate + Zero swap fees.`;
  }

  if (q.includes('verify') || q.includes('kyc') || q.includes('2fa') || q.includes('security')) {
    return `### Account Verification (KYC) & 2FA Security\n\n- **KYC Verification**: Open the **Accounts -> Verification** tab to view your verified profile and KYC status.\n- **Two-Factor Authentication (2FA)**: Enable Google Authenticator or SMS 2FA in the **Security & 2FA** settings to protect sign-ins and withdrawals.`;
  }

  if (
    q.includes('license') ||
    q.includes('licence') ||
    q.includes('regulat') ||
    q.includes('email') ||
    q.includes('phone') ||
    q.includes('contact') ||
    q.includes('call')
  ) {
    const licenseLine = license.licenseNumber
      ? `**${license.licenseNumber}**${license.primaryRegulator ? ` (${license.primaryRegulator})` : ''}`
      : 'Configured via server environment';
    const clearingLine = [license.secondaryLicenseNumber, license.leiCode ? `LEI: \`${license.leiCode}\`` : '']
      .filter(Boolean)
      .join(' · ') || 'Configured via server environment';
    return `### VTM Markets Official License & Support Channels\n\n- **Entity**: ${license.entityName}\n- **Primary License**: ${licenseLine}\n- **Liquidity Clearing Ref**: ${clearingLine}\n- **24/7 Support Email**: **${support.supportEmail || 'Configured via server environment'}**\n- **Compliance & KYC Email**: **${support.complianceEmail || 'Configured via server environment'}**\n- **International Desk Phone**: **${support.globalPhone || 'Configured via server environment'}**\n- **Priority Client & Funding Desk**: **${support.regionalPhone || 'Configured via server environment'}**\n\nYou can also click **${license.licenseNumber ? `License (${license.licenseNumber})` : 'Platform License'}** or **Terms & Guidelines** in the bar above to inspect the full regulatory certificate and policies.`;
  }

  if (q.includes('term') || q.includes('guideline') || q.includes('policy') || q.includes('rule')) {
    return `### VTM Markets Terms of Business & Trading Guidelines\n\n1. **Deposits**: Safaricom M-PESA Express STK min **$16.00 USD**; Bitcoin/Crypto min **$50.00 USD**. Up to 4 unsuccessful attempts per day trigger a 24-hour deposit suspension (resets daily).\n2. **Withdrawals**: Minimum **$35.00 USD** with 0% fee and account password verification.\n3. **Margin & Lot Capital**: At least **$10.00 USD** balance/free margin per **0.01 lot**, zero free margin lock at **$0.00**, and automatic Negative Balance Protection.\n4. **Security**: Passwords are scrypt-hashed server-side and registration phone numbers are integrity-locked.\n\nClick **Terms & Guidelines** in the header bar above to view every clause.`;
  }

  if (q.includes('hello') || q.includes('hi') || q.includes('help') || q.includes('support')) {
    const phonesText = [support.globalPhone, support.regionalPhone].filter(Boolean).join(' / ') || 'Configured via server environment';
    return `### Welcome to VTM Dedicated Trader Support\n\nHello **${user?.name || 'Trader'}**! Our 24/7 Priority Execution Desk is online and ready to help.\n\n- **Support Email**: **${support.supportEmail || 'Configured via server environment'}**\n- **Support Phones**: **${phonesText}**\n- **Platform License**: **${license.licenseNumber || 'Platform License tab'}**\n\nAsk me about **Deposits & Withdrawals**, **Lot Size & Margin Rules**, **Bots & EAs**, or **Terms & Guidelines**!`;
  }

  const directLine = [support.supportEmail, support.regionalPhone].filter(Boolean).join(' · ') || 'Available in Platform Support tab';
  return `### VTM Priority Execution Desk Response\n\nThank you for your inquiry regarding **"${query}"**.\n\n- **Account Status**: Active session under **${user?.name || 'Trader'}** (${user?.email || 'Verified Client'}).\n- **Direct Support**: **${directLine}**\n- **Trading Rules**: Ensure your **Free Margin is above $0.00** and your **Account Balance** supports your selected lot size (at least **$10.00 per 0.01 lot**).\n- **Funding & Payouts**: Deposits start from **$16.00**, and withdrawals start from **$35.00**.\n\nPlease let us know if you would like specific details on deposits, withdrawals, license credentials, or platform guidelines!`;
}

export const DedicatedTraderSupportModal: React.FC<DedicatedTraderSupportModalProps> = ({
  isOpen,
  onClose,
  isDarkMode = true,
  currentUser,
  isPage = false,
}) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'ai',
      text: `Welcome to **VTM Dedicated Trader Support** (24/7 Priority Execution Desk).\n\nAsk me anything about:\n- **Deposits & Payouts** (M-PESA STK min $16, Withdrawals min $35)\n- **Order Execution & Margin** (Lot size capital rules, Free Margin protection)\n- **Trading Bots, EAs & Live Charts**\n\nHow can I assist your trading session today?`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [legalModalTab, setLegalModalTab] = useState<ComplianceTab | null>(null);
  const compliance = usePlatformCompliance();
  const { license, support } = compliance;

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen && messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [isOpen, messages, isTyping]);

  if (!isOpen) return null;

  const handleSendMessage = (textToSend?: string) => {
    const raw = typeof textToSend === 'string' ? textToSend : inputValue;
    const query = (raw || '').trim();
    if (!query || isTyping) return;

    const userMsg: Message = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (typeof textToSend !== 'string') {
      setInputValue('');
    }
    setIsTyping(true);

    setTimeout(() => {
      try {
        const answer = generateInstitutionalAnswer(query, currentUser, compliance);
        const aiMsg: Message = {
          id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sender: 'ai',
          text: answer,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, aiMsg]);
      } catch {
        const fallbackMsg: Message = {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          text: 'Our 24/7 execution desk has received your message. Deposits start at $16, withdrawals at $35, and every 0.01 lot requires at least $10 in account balance.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, fallbackMsg]);
      } finally {
        setIsTyping(false);
      }
    }, 350);
  };

  const handleCopy = (id: string, text: string) => {
    try {
      navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className={
        isPage
          ? 'w-full min-h-[calc(100vh-80px)] flex flex-col py-2'
          : `fixed inset-0 z-[100] w-full h-screen flex flex-col ${
              isDarkMode ? 'bg-[#0B0C0E] text-neutral-100' : 'bg-[#F4F6F9] text-slate-900'
            }`
      }
    >
      <div
        className={`w-full flex-1 rounded-none sm:rounded-2xl border-0 sm:border overflow-hidden flex flex-col ${
          isDarkMode
            ? 'bg-[#0E1117] border-neutral-800 text-neutral-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-4 sm:px-6 py-4 border-b shrink-0 ${
            isDarkMode
              ? 'border-neutral-800 bg-[#141822]'
              : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                isDarkMode
                  ? 'bg-neutral-800 hover:bg-neutral-700 border-neutral-700 text-neutral-200'
                  : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
              }`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <div className="relative">
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                  isDarkMode
                    ? 'bg-blue-500/20 border-blue-500/40 text-blue-400'
                    : 'bg-blue-50 border-blue-200 text-blue-600'
                }`}
              >
                <Headphones className="w-5 h-5" />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-[#10131A]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className={`text-base sm:text-lg font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  Dedicated Trader Support
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                    isDarkMode
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  24/7 Live Desk
                </span>
              </div>
              <p className={`text-xs ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                Priority Market Queries, Risk &amp; Account Advisory
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
              isDarkMode
                ? 'hover:bg-neutral-800 text-neutral-400 hover:text-white'
                : 'hover:bg-slate-200 text-slate-500 hover:text-slate-900'
            }`}
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Official Contact & Regulatory Governance Bar */}
        <div
          className={`px-4 sm:px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0 ${
            isDarkMode ? 'border-neutral-800 bg-[#10131A] text-neutral-300' : 'border-slate-200 bg-slate-100/70 text-slate-700'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {support.supportEmail ? (
              <a
                href={`mailto:${support.supportEmail}`}
                className="inline-flex items-center gap-1.5 font-mono font-semibold hover:underline"
              >
                <Mail className="w-3.5 h-3.5 text-[#E51937] shrink-0" />
                <span>{support.supportEmail}</span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-neutral-400">
                <Mail className="w-3.5 h-3.5 text-[#E51937] shrink-0" />
                <span>Support Email via Server Env</span>
              </span>
            )}
            {support.globalPhone && (
              <a
                href={`tel:${support.globalPhone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1.5 font-mono tabular-nums font-semibold hover:underline"
              >
                <Phone className="w-3.5 h-3.5 text-[#E51937] shrink-0" />
                <span>{support.globalPhone}</span>
              </a>
            )}
            {support.regionalPhone && (
              <a
                href={`tel:${support.regionalPhone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold hover:underline"
              >
                <span>{support.regionalPhone}</span>
              </a>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setLegalModalTab('license')}
              className="inline-flex items-center gap-1 font-semibold text-[#E51937] hover:underline cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{license.licenseNumber ? `License (${license.licenseNumber})` : 'Platform License'}</span>
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setLegalModalTab('guidelines')}
              className="font-semibold text-[#E51937] hover:underline cursor-pointer whitespace-nowrap"
            >
              Terms &amp; Guidelines
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div
          ref={messagesContainerRef}
          className={`flex-1 p-4 sm:p-6 overflow-y-auto space-y-3.5 ${
            isDarkMode ? 'bg-[#0E1117]' : 'bg-slate-50/70'
          }`}
        >
          {messages.map((m) => {
            const isAi = m.sender === 'ai';
            return (
              <div
                key={m.id}
                className={`flex gap-2.5 max-w-[92%] ${
                  isAi ? 'mr-auto items-start' : 'ml-auto flex-row-reverse items-end'
                }`}
              >
                {/* Avatar */}
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold ${
                    isAi
                      ? isDarkMode
                        ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                        : 'bg-blue-100 text-blue-700 border border-blue-200'
                      : 'bg-[#E51937] text-white'
                  }`}
                >
                  {isAi ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
                </div>

                {/* Content Bubble */}
                <div
                  className={`rounded-2xl px-4 py-3 text-xs leading-relaxed space-y-1.5 shadow-xs relative group ${
                    isAi
                      ? isDarkMode
                        ? 'bg-[#181C26] border border-neutral-800 text-neutral-200'
                        : 'bg-white border border-slate-200 text-slate-800'
                      : 'bg-[#E51937] text-white font-medium'
                  }`}
                >
                  <div className="whitespace-pre-line font-sans space-y-1">
                    {m.text}
                  </div>

                  <div
                    className={`flex items-center justify-between gap-3 pt-1 text-[10px] font-mono ${
                      isAi
                        ? isDarkMode
                          ? 'text-neutral-400'
                          : 'text-slate-400'
                        : 'text-white/80'
                    }`}
                  >
                    <span>{m.timestamp}</span>
                    {isAi && (
                      <button
                        type="button"
                        onClick={() => handleCopy(m.id, m.text)}
                        className="opacity-80 hover:opacity-100 transition-opacity flex items-center gap-1 cursor-pointer"
                        title="Copy Response"
                      >
                        {copiedId === m.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" />
                            <span className="text-emerald-500">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {isTyping && (
            <div className={`flex items-center gap-2 text-xs px-2 py-1 ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
              <Bot className="w-4 h-4 text-blue-500 animate-pulse" />
              <span>Compiling institutional response...</span>
            </div>
          )}
        </div>

        {/* Suggested Quick Prompt Chips */}
        <div
          className={`px-4 py-2 border-t overflow-x-auto no-scrollbar whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
            isDarkMode
              ? 'border-neutral-800 bg-[#10131A]'
              : 'border-slate-200 bg-slate-100'
          }`}
        >
          <span className={`text-[10px] uppercase font-bold mr-1 flex items-center gap-1 ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
            <Sparkles className="w-3 h-3 text-amber-500" />
            <span>Topics:</span>
          </span>
          {QUICK_PROMPTS.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSendMessage(p)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer shrink-0 ${
                isDarkMode
                  ? 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border-neutral-800'
                  : 'bg-white hover:bg-slate-200/70 text-slate-700 hover:text-slate-900 border-slate-300 shadow-2xs'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        {/* Message Input Footer */}
        <div
          className={`p-3 border-t flex items-center gap-2 shrink-0 ${
            isDarkMode
              ? 'border-neutral-800 bg-[#0E1117]'
              : 'border-slate-200 bg-white'
          }`}
        >
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            placeholder="Type your question (e.g., M-Pesa deposit, Bitcoin min, live charts, leverage)..."
            className={`flex-1 border rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-blue-500 font-sans ${
              isDarkMode
                ? 'bg-neutral-900 border-neutral-800 text-white placeholder-neutral-500'
                : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
            }`}
          />
          <button
            type="button"
            onClick={() => handleSendMessage()}
            disabled={!inputValue.trim() || isTyping}
            className={`p-2.5 rounded-xl font-bold transition-all cursor-pointer ${
              inputValue.trim() && !isTyping
                ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-md active:scale-95'
                : isDarkMode
                ? 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>

      <LegalComplianceModal
        isOpen={legalModalTab !== null}
        onClose={() => setLegalModalTab(null)}
        initialTab={legalModalTab || 'license'}
        isDarkMode={isDarkMode}
      />
    </div>
  );
};
