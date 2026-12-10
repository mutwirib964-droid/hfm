import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  FileText,
  BookOpen,
  Lock,
  Headphones,
  Mail,
  Phone,
  Copy,
  Check,
  Building2,
  Scale,
  ExternalLink,
} from 'lucide-react';
import {
  usePlatformCompliance,
  VTM_TERMS_SECTIONS,
  VTM_GUIDELINES_SECTIONS,
  VTM_PRIVACY_SECTIONS,
  PolicySection,
} from '../data/platformCompliance';

export type ComplianceTab = 'license' | 'terms' | 'guidelines' | 'privacy' | 'support';

interface LegalComplianceModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: ComplianceTab;
  isDarkMode?: boolean;
  onOpenLiveChat?: () => void;
}

const TAB_ITEMS: Array<{ id: ComplianceTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'license', label: 'Platform License', icon: ShieldCheck },
  { id: 'support', label: 'Support & Contact', icon: Headphones },
  { id: 'terms', label: 'Terms of Business', icon: Scale },
  { id: 'guidelines', label: 'Trading Guidelines', icon: BookOpen },
  { id: 'privacy', label: 'Privacy & Security', icon: Lock },
];

export const LegalComplianceModal: React.FC<LegalComplianceModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'license',
  isDarkMode = false,
  onOpenLiveChat,
}) => {
  const [activeTab, setActiveTab] = useState<ComplianceTab>(initialTab);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const { license, support } = usePlatformCompliance();

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = (key: string, value: string) => {
    try {
      navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore
    }
  };

  const renderPolicySections = (sections: PolicySection[]) => (
    <div className="space-y-6">
      {sections.map((section) => (
        <section
          key={section.title}
          className={`pb-6 border-b last:border-b-0 last:pb-0 ${
            isDarkMode ? 'border-neutral-800' : 'border-slate-200'
          }`}
        >
          <h4 className={`text-sm font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
            {section.title}
          </h4>
          <p className={`text-xs mt-1.5 leading-relaxed ${isDarkMode ? 'text-neutral-300' : 'text-slate-600'}`}>
            {section.summary}
          </p>
          <ul className="mt-3 space-y-2">
            {section.points.map((point, idx) => (
              <li
                key={idx}
                className={`text-xs leading-relaxed flex items-start gap-2.5 ${
                  isDarkMode ? 'text-neutral-400' : 'text-slate-600'
                }`}
              >
                <span className="text-[#E51937] font-mono text-[11px] mt-0.5 shrink-0">•</span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-0 sm:p-4 md:p-6 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="VTM Markets Legal, License and Support Information"
    >
      <div
        className={`w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-3xl rounded-none sm:rounded-2xl border-0 sm:border shadow-2xl flex flex-col overflow-hidden transition-colors ${
          isDarkMode
            ? 'bg-[#11141C] border-neutral-800 text-neutral-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Modal Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-4 shrink-0 ${
            isDarkMode ? 'bg-[#161B26] border-neutral-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="min-w-0">
            <h3 className={`text-base sm:text-lg font-bold tracking-tight truncate ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
              VTM Markets Regulatory &amp; Client Governance
            </h3>
            <p className={`text-xs mt-0.5 truncate ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
              {license.entityName}
              {license.licenseNumber ? ` · License ${license.licenseNumber}` : ''}
              {' · 24/7 Support'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal and compliance dialog"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isDarkMode
                ? 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Segmented Tab Bar */}
        <div
          className={`px-4 sm:px-5 py-2.5 border-b overflow-x-auto no-scrollbar flex items-center gap-1.5 shrink-0 ${
            isDarkMode ? 'bg-[#0E1117] border-neutral-800' : 'bg-slate-100/80 border-slate-200'
          }`}
        >
          {TAB_ITEMS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#E51937] text-white shadow-xs'
                    : isDarkMode
                    ? 'text-neutral-400 hover:text-white hover:bg-neutral-800/80'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {activeTab === 'license' && (
            <div className="space-y-6">
              {/* Regulatory Certificate Card */}
              <div
                className={`p-5 rounded-xl border space-y-4 ${
                  isDarkMode
                    ? 'bg-[#161B26] border-neutral-800'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-neutral-800">
                  <div className="space-y-1">
                    <div className={`text-xs font-medium ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                      Broker Authorization Certificate
                    </div>
                    <h4 className={`text-lg font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      {license.entityName}
                    </h4>
                    <div className={`text-xs ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'} font-semibold`}>
                      {license.status || 'Configured via server environment'}
                    </div>
                  </div>

                  {license.licenseNumber && (
                    <button
                      type="button"
                      onClick={() => handleCopy('license-num', license.licenseNumber)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isDarkMode
                          ? 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:border-neutral-600'
                          : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <span>License {license.licenseNumber}</span>
                      {copiedKey === 'license-num' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-neutral-400" />
                      )}
                    </button>
                  )}
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <dt className={isDarkMode ? 'text-neutral-400' : 'text-slate-500'}>Primary Supervisory Body</dt>
                    <dd className={`font-semibold mt-0.5 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      {license.primaryRegulator || 'Configured via server environment'}
                    </dd>
                  </div>
                  <div>
                    <dt className={isDarkMode ? 'text-neutral-400' : 'text-slate-500'}>Securities Dealer License No.</dt>
                    <dd className={`font-mono tabular-nums font-bold mt-0.5 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      {license.licenseNumber || 'Not configured'}
                    </dd>
                  </div>
                  <div>
                    <dt className={isDarkMode ? 'text-neutral-400' : 'text-slate-500'}>Secondary Liquidity License</dt>
                    <dd className={`font-semibold mt-0.5 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      {license.secondaryRegulator || 'Configured via server environment'}
                    </dd>
                  </div>
                  <div>
                    <dt className={isDarkMode ? 'text-neutral-400' : 'text-slate-500'}>Clearing Reference &amp; LEI</dt>
                    <dd className={`font-mono tabular-nums font-semibold mt-0.5 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      {[license.secondaryLicenseNumber, license.leiCode].filter(Boolean).join(' · ') || 'Not configured'}
                    </dd>
                  </div>
                  <div>
                    <dt className={isDarkMode ? 'text-neutral-400' : 'text-slate-500'}>Authorization Period</dt>
                    <dd className={`tabular-nums font-medium mt-0.5 ${isDarkMode ? 'text-neutral-200' : 'text-slate-800'}`}>
                      {license.issuedDate && license.validThrough
                        ? `${license.issuedDate} — ${license.validThrough}`
                        : license.issuedDate || license.validThrough || 'Configured via server environment'}
                    </dd>
                  </div>
                  <div>
                    <dt className={isDarkMode ? 'text-neutral-400' : 'text-slate-500'}>Client Asset Protection</dt>
                    <dd className={`font-medium mt-0.5 ${isDarkMode ? 'text-neutral-200' : 'text-slate-800'}`}>
                      {license.custodyStandard}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className={isDarkMode ? 'text-neutral-400' : 'text-slate-500'}>Registered Corporate Office</dt>
                    <dd className={`font-medium mt-0.5 flex items-start gap-1.5 ${isDarkMode ? 'text-neutral-200' : 'text-slate-800'}`}>
                      <Building2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#E51937]" />
                      <span>{license.registeredAddress || 'Configured via server environment'}</span>
                    </dd>
                  </div>
                </dl>
              </div>

              <p className={`text-xs leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
                {license.entityName}
                {license.licenseNumber || license.secondaryLicenseNumber
                  ? ` maintains securities dealer registration (${[license.licenseNumber, license.secondaryLicenseNumber].filter(Boolean).join(' / ')}) with `
                  : ' maintains '}
                segregated tier-1 client asset custody and international AML/CTF compliance oversight.
              </p>
            </div>
          )}

          {activeTab === 'support' && (
            <div className="space-y-6">
              <div>
                <h4 className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  Official VTM Markets Support Channels
                </h4>
                <p className={`text-xs mt-1 leading-relaxed ${isDarkMode ? 'text-neutral-400' : 'text-slate-600'}`}>
                  {support.deskHours} · {support.responseSla}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Support Email */}
                <div
                  className={`p-4 rounded-xl border space-y-2 ${
                    isDarkMode ? 'bg-[#161B26] border-neutral-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className={`text-xs font-medium flex items-center gap-1.5 ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                    <Mail className="w-3.5 h-3.5 text-[#E51937]" />
                    <span>24/7 Client Support Email</span>
                  </div>
                  <div className={`text-sm font-mono font-bold break-all ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    {support.supportEmail || 'Configured via server environment'}
                  </div>
                  {support.supportEmail && (
                    <div className="flex items-center gap-2 pt-1">
                      <a
                        href={`mailto:${support.supportEmail}?subject=VTM%20Markets%20Client%20Support`}
                        className="px-3 py-1.5 rounded-lg bg-[#E51937] hover:bg-[#c9142f] text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>Send Email</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopy('support-email', support.supportEmail)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                          isDarkMode
                            ? 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:bg-neutral-800'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {copiedKey === 'support-email' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedKey === 'support-email' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Compliance Email */}
                <div
                  className={`p-4 rounded-xl border space-y-2 ${
                    isDarkMode ? 'bg-[#161B26] border-neutral-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className={`text-xs font-medium flex items-center gap-1.5 ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                    <FileText className="w-3.5 h-3.5 text-[#E51937]" />
                    <span>Compliance &amp; KYC Desk Email</span>
                  </div>
                  <div className={`text-sm font-mono font-bold break-all ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    {support.complianceEmail || 'Configured via server environment'}
                  </div>
                  {support.complianceEmail && (
                    <div className="flex items-center gap-2 pt-1">
                      <a
                        href={`mailto:${support.complianceEmail}?subject=VTM%20Compliance%20Inquiry`}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                          isDarkMode
                            ? 'bg-neutral-800 border-neutral-700 text-white hover:bg-neutral-700'
                            : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <span>Email Compliance</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopy('compliance-email', support.complianceEmail)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                          isDarkMode
                            ? 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:bg-neutral-800'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {copiedKey === 'compliance-email' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedKey === 'compliance-email' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Global Phone */}
                <div
                  className={`p-4 rounded-xl border space-y-2 ${
                    isDarkMode ? 'bg-[#161B26] border-neutral-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className={`text-xs font-medium flex items-center gap-1.5 ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                    <Phone className="w-3.5 h-3.5 text-[#E51937]" />
                    <span>International Trading Desk Phone</span>
                  </div>
                  <div className={`text-sm font-mono tabular-nums font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    {support.globalPhone || 'Configured via server environment'}
                  </div>
                  {support.globalPhone && (
                    <div className="flex items-center gap-2 pt-1">
                      <a
                        href={`tel:${support.globalPhone.replace(/\s+/g, '')}`}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                          isDarkMode
                            ? 'bg-neutral-800 border-neutral-700 text-white hover:bg-neutral-700'
                            : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <span>Call Desk</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopy('global-phone', support.globalPhone)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                          isDarkMode
                            ? 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:bg-neutral-800'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {copiedKey === 'global-phone' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedKey === 'global-phone' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Regional Phone */}
                <div
                  className={`p-4 rounded-xl border space-y-2 ${
                    isDarkMode ? 'bg-[#161B26] border-neutral-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className={`text-xs font-medium flex items-center gap-1.5 ${isDarkMode ? 'text-neutral-400' : 'text-slate-500'}`}>
                    <Phone className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Priority Client &amp; Funding Desk Line</span>
                  </div>
                  <div className={`text-sm font-mono tabular-nums font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    {support.regionalPhone || 'Configured via server environment'}
                  </div>
                  {support.regionalPhone && (
                    <div className="flex items-center gap-2 pt-1">
                      <a
                        href={`tel:${support.regionalPhone.replace(/\s+/g, '')}`}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
                          isDarkMode
                            ? 'bg-neutral-800 border-neutral-700 text-white hover:bg-neutral-700'
                            : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <span>Call Line</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopy('regional-phone', support.regionalPhone)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                          isDarkMode
                            ? 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:bg-neutral-800'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {copiedKey === 'regional-phone' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedKey === 'regional-phone' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {onOpenLiveChat && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLiveChat();
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#E51937] hover:bg-[#c9142f] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Headphones className="w-4 h-4" />
                    <span>Open 24/7 Live Support Chat</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === 'terms' && renderPolicySections(VTM_TERMS_SECTIONS)}
          {activeTab === 'guidelines' && renderPolicySections(VTM_GUIDELINES_SECTIONS)}
          {activeTab === 'privacy' && renderPolicySections(VTM_PRIVACY_SECTIONS)}
        </div>

        {/* Footer Action Row */}
        <div
          className={`px-5 py-3 border-t flex items-center justify-between gap-3 shrink-0 text-xs ${
            isDarkMode ? 'bg-[#161B26] border-neutral-800 text-neutral-400' : 'bg-slate-50 border-slate-200 text-slate-500'
          }`}
        >
          <span className="truncate">
            {support.supportEmail || support.regionalPhone
              ? `Support: ${[support.supportEmail, support.regionalPhone].filter(Boolean).join(' · ')}`
              : `${license.entityName} · 24/7 Support Desk`}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#E51937] hover:bg-[#c9142f] text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
