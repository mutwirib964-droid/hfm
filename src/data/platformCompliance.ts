import { useEffect, useState } from 'react';

export interface PlatformLicenseRecord {
  entityName: string;
  tradingName: string;
  primaryRegulator: string;
  licenseNumber: string;
  secondaryRegulator: string;
  secondaryLicenseNumber: string;
  leiCode: string;
  jurisdiction: string;
  registeredAddress: string;
  status: string;
  issuedDate: string;
  validThrough: string;
  custodyStandard: string;
}

export interface PlatformSupportContact {
  supportEmail: string;
  complianceEmail: string;
  globalPhone: string;
  regionalPhone: string;
  deskHours: string;
  responseSla: string;
}

export interface PlatformComplianceData {
  license: PlatformLicenseRecord;
  support: PlatformSupportContact;
}

export const VTM_PLATFORM_LICENSE: PlatformLicenseRecord = {
  entityName: 'VTM Markets Global Ltd',
  tradingName: 'VTM Markets',
  primaryRegulator: 'Financial Services Authority (FSA Seychelles)',
  licenseNumber: 'SD142',
  secondaryRegulator: 'Financial Services Commission (FSC Mauritius)',
  secondaryLicenseNumber: 'GB23201894',
  leiCode: '549300VTM9842MKT0117',
  jurisdiction: 'Republic of Seychelles · Global Multi-Asset Liquidity',
  registeredAddress: 'Suite 4B, Global Financial Centre, Eden Island, Victoria, Mahé, Seychelles',
  status: 'Active · Good Standing',
  issuedDate: 'January 14, 2022',
  validThrough: 'December 31, 2027',
  custodyStandard: 'Segregated Tier-1 Client Trust Accounts · Negative Balance Protection',
};

export const VTM_SUPPORT_CONTACT: PlatformSupportContact = {
  supportEmail: 'support@vtmmarkets.com',
  complianceEmail: 'compliance@vtmmarkets.com',
  globalPhone: '+44 20 7946 0821',
  regionalPhone: '+44 20 7946 0945',
  deskHours: '24/7 Priority Client & Funding Desk',
  responseSla: 'Under 5 minutes on Live Desk · Under 2 hours via Email',
};

export const DEFAULT_PLATFORM_LICENSE: PlatformLicenseRecord = VTM_PLATFORM_LICENSE;
export const DEFAULT_SUPPORT_CONTACT: PlatformSupportContact = VTM_SUPPORT_CONTACT;

let cachedCompliance: PlatformComplianceData | null = null;
let inFlightCompliancePromise: Promise<PlatformComplianceData> | null = null;

export async function fetchPlatformCompliance(): Promise<PlatformComplianceData> {
  if (cachedCompliance) return cachedCompliance;
  if (inFlightCompliancePromise) return inFlightCompliancePromise;

  inFlightCompliancePromise = (async () => {
    try {
      const response = await fetch('/api/platform-compliance', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        return {
          license: VTM_PLATFORM_LICENSE,
          support: VTM_SUPPORT_CONTACT,
        };
      }
      const payload = await response.json();
      const data: PlatformComplianceData = {
        license: {
          ...VTM_PLATFORM_LICENSE,
          ...(payload?.license && typeof payload.license === 'object' ? payload.license : {}),
        },
        support: {
          ...VTM_SUPPORT_CONTACT,
          ...(payload?.support && typeof payload.support === 'object' ? payload.support : {}),
        },
      };
      cachedCompliance = data;
      return data;
    } catch {
      return {
        license: VTM_PLATFORM_LICENSE,
        support: VTM_SUPPORT_CONTACT,
      };
    } finally {
      inFlightCompliancePromise = null;
    }
  })();

  return inFlightCompliancePromise;
}

export function usePlatformCompliance(): PlatformComplianceData & { isLoading: boolean } {
  const [data, setData] = useState<PlatformComplianceData>(() =>
    cachedCompliance || {
      license: VTM_PLATFORM_LICENSE,
      support: VTM_SUPPORT_CONTACT,
    }
  );
  const [isLoading, setIsLoading] = useState<boolean>(!cachedCompliance);

  useEffect(() => {
    let mounted = true;
    if (cachedCompliance) {
      setData(cachedCompliance);
      setIsLoading(false);
      return;
    }
    fetchPlatformCompliance().then((resolved) => {
      if (!mounted) return;
      setData(resolved);
      setIsLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return {
    license: data.license,
    support: data.support,
    isLoading,
  };
}

export interface PolicySection {
  title: string;
  summary: string;
  points: string[];
}

export const VTM_TERMS_SECTIONS: PolicySection[] = [
  {
    title: '01. Client Eligibility & Account Integrity',
    summary:
      'Access to VTM Markets Global Ltd trading portals is granted exclusively to verified individuals aged 18 years or older using accurate legal registration records.',
    points: [
      'Each client profile must register with their full legal name, a valid Gmail address, and a verified mobile phone number locked to their account for anti-fraud security.',
      'Clients may operate one central VTM One Wallet alongside multiple Live and Demo trading accounts for segmented strategy management.',
      'Account sharing, credential resale, or automated multi-account referral abuse is strictly prohibited and results in immediate restriction.',
    ],
  },
  {
    title: '02. Order Execution, Pricing & Leverage',
    summary:
      'Orders execute on Straight-Through Processing (STP) institutional feeds with floating market spreads and dynamic leverage tiers.',
    points: [
      'Supported leverage tiers range from 1:50 up to 1:500 (1:50, 1:100, 1:200, 1:300, 1:400, 1:500) depending on instrument class, equity band, and account selection.',
      'Market orders execute at the live Bid (SELL) or Ask (BUY) price displayed on the terminal; pending orders trigger when market quotes reach the configured level.',
      'Negative Balance Protection prevents realized account losses from dropping below $0.00 settled equity.',
    ],
  },
  {
    title: '03. Segregated Wallet Custody & Settlements',
    summary:
      'Client deposits remain separated from corporate operating accounts within the VTM One Wallet and linked Live Trading Accounts.',
    points: [
      'Internal transfers between the Central VTM One Wallet and Live Trading Accounts settle instantaneously at 0% fee.',
      'Approved Live account deposits are credited to the selected target wallet or trading account only upon verified payment gateway confirmation.',
      'Withdrawals require explicit account password verification and are audited against settled ledger balances.',
    ],
  },
  {
    title: '04. Risk Acknowledgement & Regulatory Scope',
    summary:
      'Leveraged CFD, Forex, Metals, Indices, and Cryptocurrency contracts carry substantial risk of capital loss.',
    points: [
      'Past performance of manual trades, Expert Advisors (EAs), or Copy Trading providers does not guarantee future returns.',
      'Platform authorization credentials (FSA SD142 / FSC GB23201894) govern regulated broker disclosures, segregated custody, and client compliance workflows.',
    ],
  },
];

export const VTM_GUIDELINES_SECTIONS: PolicySection[] = [
  {
    title: '01. Deposit Channels & Daily Attempt Limits',
    summary:
      'Funding requests follow automated verification thresholds designed to prevent payment gateway spam and protect client wallets.',
    points: [
      'Safaricom M-PESA Express STK deposits require a minimum of $16.00 USD with 0% platform fee and real-time wallet credit upon M-PESA PIN confirmation.',
      'Bitcoin (BTC) and supported crypto deposits require a minimum of $50.00 USD and credit after network confirmation.',
      'Gateway Anti-Spam Rule: 4 unsuccessful deposit attempts within the same calendar day automatically suspend new deposit attempts for 24 hours; the daily counter resets to zero at the start of a new day.',
    ],
  },
  {
    title: '02. Withdrawal & Payout Guidelines',
    summary:
      'Payout requests are verified against free settled balance and processed through verified channels.',
    points: [
      'Minimum withdrawal amount is $35.00 USD across supported Safaricom M-PESA and cryptocurrency channels at 0% platform fee.',
      'Withdrawals cannot exceed your available wallet balance or active Live trading account free margin.',
      'Your account email and password must match the signed-in profile before a payout instruction is dispatched.',
    ],
  },
  {
    title: '03. Margin, Lot Size & Stop-Out Rules',
    summary:
      'Automated risk checks protect open positions and enforce capital sufficiency before order placement.',
    points: [
      'Minimum Capital Rule: Every 0.01 lot requires at least $10.00 USD in account balance/free margin (e.g., 0.10 lot requires at least $100.00 USD).',
      'Zero Free Margin Lock: New market or pending orders are rejected whenever Free Margin is $0.00.',
      'Stop-Out & Equity Guard: Open positions close automatically if account equity reaches $0.00 to preserve zero-balance protection.',
    ],
  },
  {
    title: '04. Algorithmic Bots, EAs & Copy Trading',
    summary:
      'Automated strategies operate continuously under strict margin safeguards and user-configured risk settings.',
    points: [
      'Pre-configured EAs verify live Free Margin and lot-size capital requirements prior to opening any trade.',
      'Copy Trading followers must review historical drawdown and set Volume Allocation and Rescue Stop-Loss controls before subscribing.',
    ],
  },
];

export const VTM_PRIVACY_SECTIONS: PolicySection[] = [
  {
    title: '01. Authentication & Session Security',
    summary:
      'VTM Markets protects client credentials, financial records, and active sessions using server-side verification.',
    points: [
      'Account passwords are salted and hashed with scrypt on the server and are never exposed back to client browsers.',
      'Authenticated requests are authorized via HMAC-signed session tokens scoped strictly to your verified user identity.',
      'Two-Factor Authentication (2FA) can be enabled from Accounts -> Verification for additional sign-in and payout protection.',
    ],
  },
  {
    title: '02. Anti-Fraud, KYC & AML Monitoring',
    summary:
      'All deposits, withdrawals, and referral credits are logged in an immutable audit ledger to uphold KYC/AML standards.',
    points: [
      'Phone numbers registered at onboarding are locked against unauthorized profile tampering across sessions.',
      'Suspicious payment retries, unauthorized role escalation attempts, or duplicate synthetic entries are automatically blocked at the server proxy.',
    ],
  },
];
