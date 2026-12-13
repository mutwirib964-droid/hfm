import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ShieldCheck,
  Wallet,
  Building,
  Save,
  CheckCircle2,
  DollarSign,
  Users,
  ArrowDownLeft,
  Search,
  RefreshCw,
  LogOut,
  PlusCircle,
  Sun,
  Moon,
  Lock,
  Calendar,
  SlidersHorizontal,
  Hash,
  Download,
  ArrowUpRight,
  FileText,
   Gift,
  Share2,
  Copy,
  Check,
  XCircle,
  Activity,
  Layers,
  AlertTriangle,
  Megaphone,
} from 'lucide-react';
import { TradingAccount } from '../types';
import { UserAuthProfile } from '../types/botTypes';
import { getUsdKesRate } from '../services/payheroService';
import { referralService } from '../services/referralService';
import { normalizeLeverageLabel } from '../utils/contractSpecs';
import {
  getAllRegisteredUsers,
  loadUserFinancials,
  saveUserFinancials,
  assignUserRole,
  getAllPlatformDeposits,
  getAllPlatformTransactions,
  getAllPlatformUsersWithMetrics,
  PlatformDepositTransaction,
  PlatformTransactionRecord,
  PlatformUserMetric,
  isAdminUser,
  replaceLocalRegistryWithSupabase,
  adminResolveCryptoDeposit,
  getAdminCloudReferralsSnapshot,
  AdminCloudReferralsSnapshot,
} from '../utils/financialStorage';
import { supabaseService } from '../services/supabaseService';

interface AdminAccountManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAuthProfile | null;
  currentAccounts: TradingAccount[];
  currentWalletBalance: number;
  onApplyChanges: (updatedWallet: number, updatedAccounts: TradingAccount[]) => void;
  isDarkMode?: boolean;
  onToggleTheme?: () => void;
  onSignOut?: () => void;
  isFullPage?: boolean;
  onBroadcastAnnouncement?: (title: string) => void;
}

type AdminTab = 'users' | 'balances' | 'deposits' | 'referrals' | 'broadcast';

function formatAccountCreatedDate(ts?: number): string {
  if (!ts || isNaN(ts)) {
    return 'Sep 24, 2026';
  }
  try {
    return new Date(ts).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Sep 24, 2026';
  }
}

export const AdminAccountManagerModal: React.FC<AdminAccountManagerModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onApplyChanges,
  isDarkMode = true,
  onToggleTheme,
  onSignOut,
  isFullPage = true,
  onBroadcastAnnouncement,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'admin' | 'marketer' | 'normal'>('ALL');
  const [txStatusFilter, setTxStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED' | 'FAILED'>('ALL');
  const [txTypeFilter, setTxTypeFilter] = useState<'ALL' | 'DEPOSIT' | 'WITHDRAWAL'>('ALL');
  const [txDateFilter, setTxDateFilter] = useState<'today' | 'yesterday' | '7days' | 'month' | 'all' | 'custom'>('all');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);

  // Users, Deposits, and Transactions state
  const [userMetrics, setUserMetrics] = useState<PlatformUserMetric[]>([]);
  const [depositsData, setDepositsData] = useState<{
    totalDepositedUsd: number;
    totalDepositedKes: number;
    deposits: PlatformDepositTransaction[];
  }>({ totalDepositedUsd: 0, totalDepositedKes: 0, deposits: [] });
  const [allTransactions, setAllTransactions] = useState<PlatformTransactionRecord[]>([]);

  // Selected user for Account Balances & Role Editor
  const [selectedUserEmail, setSelectedUserEmail] = useState<string>('');
  const [selectedUserRole, setSelectedUserRole] = useState<'normal' | 'marketer' | 'admin'>('normal');
  const [editableWallet, setEditableWallet] = useState<number>(0);
  const [editableAccounts, setEditableAccounts] = useState<TradingAccount[]>([]);
  const [selectedAccIndex, setSelectedAccIndex] = useState<number>(0);
  const [isSavingChanges, setIsSavingChanges] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);
  const [confirmedCryptoTxMap, setConfirmedCryptoTxMap] = useState<Record<string, boolean>>({});
  const [resolvingCryptoTxKey, setResolvingCryptoTxKey] = useState<string | null>(null);
  const [copiedCryptoTxKey, setCopiedCryptoTxKey] = useState<string | null>(null);

  const [cloudSyncWarning, setCloudSyncWarning] = useState<string | null>(null);
  const [cloudReferralsSnapshot, setCloudReferralsSnapshot] = useState<AdminCloudReferralsSnapshot | null>(null);
  const [hasSyncedCloudOnce, setHasSyncedCloudOnce] = useState(false);

  // Global Broadcast state
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastSuccess, setBroadcastSuccess] = useState(false);

  const loadLocalAdminMetrics = useCallback(() => {
    const metrics = getAllPlatformUsersWithMetrics();
    setUserMetrics(metrics);
    const deposits = getAllPlatformDeposits();
    setDepositsData(deposits);
    const txObj = getAllPlatformTransactions();
    setAllTransactions(txObj.transactions);
    setCloudReferralsSnapshot(getAdminCloudReferralsSnapshot());
    return metrics;
  }, []);

  // Select a user to edit their Role, Wallet Balance, and Live Trading Account Balances
  const handleSelectUserForEdit = useCallback((emailOrKey: string) => {
    const clean = emailOrKey.trim().toLowerCase();
    setSelectedUserEmail(clean);

    const allUsers = getAllRegisteredUsers();
    const targetUser =
      allUsers.find((u) => u.email.toLowerCase() === clean) ||
      ({ id: clean, email: clean, name: clean.split('@')[0], role: 'normal' } as UserAuthProfile);

    setSelectedUserRole(
      isAdminUser(targetUser)
        ? 'admin'
        : targetUser.role === 'marketer'
        ? 'marketer'
        : 'normal'
    );

    const rawFin = loadUserFinancials(targetUser);
    if (rawFin) {
      setEditableWallet(rawFin.walletBalance);
      setEditableAccounts(rawFin.accounts || []);
      setSelectedAccIndex(0);
    } else {
      setEditableWallet(0);
      setEditableAccounts([]);
      setSelectedAccIndex(0);
    }
  }, []);

  const selectedUserEmailRef = useRef(selectedUserEmail);
  selectedUserEmailRef.current = selectedUserEmail;
  const inFlightSyncRef = useRef<Promise<void> | null>(null);

  // Fetch all real users & finances from Supabase and replace local cache with authoritative Supabase state
  const syncFromSupabaseCloud = useCallback(async () => {
    if (inFlightSyncRef.current) {
      return inFlightSyncRef.current;
    }

    const runSync = (async () => {
      setIsSyncingCloud(true);
      try {
        if (!supabaseService.isConfigured()) {
          await supabaseService.initServerConfig();
        }
        const cloudData = await supabaseService.fetchAllPlatformUsersAndFinances();
        if (cloudData) {
          replaceLocalRegistryWithSupabase(
            cloudData.users,
            cloudData.financesByEmail,
            cloudData.openTradesByEmail,
            cloudData.cloudReferralsData
          );
          setCloudSyncWarning(null);
        } else {
          const detail = supabaseService.getLastAdminSyncError();
          setCloudSyncWarning(
            detail
              ? `Database sync error: ${detail}. Displayed counts may be cached on this device — tap Retry Sync.`
              : 'Unable to sync latest users from the cloud database. Displayed counts may be cached on this device — tap Refresh Data.'
          );
        }
      } catch (e: any) {
        console.warn('Admin cloud sync notice:', e);
        const detail = supabaseService.getLastAdminSyncError() || e?.message;
        setCloudSyncWarning(
          detail
            ? `Cloud database sync interrupted (${detail}). Displayed counts may differ from live totals — tap Retry Sync.`
            : 'Cloud database sync interrupted. Displayed counts may differ from live totals — tap Refresh Data.'
        );
      } finally {
        const updatedMetrics = loadLocalAdminMetrics();
        setHasSyncedCloudOnce(true);
        setIsSyncingCloud(false);

        const currentSelected = selectedUserEmailRef.current;
        if (
          updatedMetrics.length > 0 &&
          (!currentSelected || !updatedMetrics.some((m) => m.user.email.toLowerCase() === currentSelected))
        ) {
          const firstClient =
            updatedMetrics.find((m) => !isAdminUser(m.user)) || updatedMetrics[0];
          if (firstClient) {
            handleSelectUserForEdit(firstClient.user.email);
          }
        }
        inFlightSyncRef.current = null;
      }
    })();

    inFlightSyncRef.current = runSync;
    return runSync;
  }, [loadLocalAdminMetrics, handleSelectUserForEdit]);

  useEffect(() => {
    if (!isOpen) {
      setHasSyncedCloudOnce(false);
      return;
    }
    syncFromSupabaseCloud();
    const handleFocus = () => {
      syncFromSupabaseCloud();
    };
    window.addEventListener('focus', handleFocus);
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        syncFromSupabaseCloud();
      }
    }, 30000);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [isOpen, syncFromSupabaseCloud]);

  // Create a new Live Trading Account for the selected user immediately
  const handleAddLiveAccountForUser = () => {
    const newAccNumber = `${Math.floor(1000000 + Math.random() * 9000000)}`;
    const newLiveAccount: TradingAccount = {
      id: `acc-${Date.now()}`,
      accountNumber: newAccNumber,
      type: 'Live',
      tier: 'Premium',
      balance: 0,
      equity: 0,
      margin: 0,
      freeMargin: 0,
      marginLevel: 0,
      currency: 'USD',
      leverage: '1:500',
      server: 'VTM-Live-Server1',
      isDefault: editableAccounts.length === 0,
    };

    setEditableAccounts((prev) => {
      const next = [...prev, newLiveAccount];
      setSelectedAccIndex(next.length - 1);
      return next;
    });

    setStatusMessage({
      text: `Live Account #${newAccNumber} created for ${selectedUserEmail}. Enter the account balance below and click Save Balances & Role Immediately.`,
      type: 'info',
    });
  };

  // Update a field on the selected user's Live Account
  const handleUpdateAccountField = (index: number, field: keyof TradingAccount, val: any) => {
    setEditableAccounts((prev) => {
      const copy = [...prev];
      const current = { ...copy[index] };

      if (field === 'balance') {
        const numVal = Number(val) || 0;
        current.balance = numVal;
        current.equity = numVal;
        current.freeMargin = Math.max(0, numVal - (current.margin || 0));
      } else if (field === 'equity') {
        const numVal = Number(val) || 0;
        current.equity = numVal;
        current.freeMargin = Math.max(0, numVal - (current.margin || 0));
      } else {
        (current as any)[field] = val;
      }
      current.lastActivityAt = Date.now();

      copy[index] = current;
      return copy;
    });
  };

  // Save Role + Wallet + Live Accounts immediately
  const handleSaveUserAndLiveAccounts = async () => {
    if (!selectedUserEmail) return;
    setIsSavingChanges(true);

    try {
      const cleanEmail = selectedUserEmail.trim().toLowerCase();
      const allUsers = getAllRegisteredUsers();
      const existingProfile =
        allUsers.find((u) => u.email.toLowerCase() === cleanEmail) ||
        ({
          id: cleanEmail,
          email: cleanEmail,
          name: cleanEmail.split('@')[0],
          role: selectedUserRole,
        } as UserAuthProfile);

      const effectiveRole: 'normal' | 'marketer' | 'admin' = isAdminUser(existingProfile)
        ? 'admin'
        : selectedUserRole === 'marketer'
        ? 'marketer'
        : 'normal';

      const prevRole: 'normal' | 'marketer' | 'admin' = isAdminUser(existingProfile)
        ? 'admin'
        : existingProfile.role === 'marketer'
        ? 'marketer'
        : 'normal';

      // 1. Update role in database first and confirm persistence
      const roleSaved = await supabaseService.updateUserRoleInDatabase(
        cleanEmail,
        effectiveRole,
        existingProfile
      );
      if (!roleSaved) {
        setSelectedUserRole(prevRole);
        setStatusMessage({
          text: `Failed to save role change for ${cleanEmail} to database. Please check connection and try again.`,
          type: 'error',
        });
        setIsSavingChanges(false);
        return;
      }
      assignUserRole(cleanEmail, effectiveRole);

      // 2. Preserve user's existing transactions and record any newly credited deposit to database
      const existingFin = loadUserFinancials(existingProfile);
      const prevWallet = existingFin?.walletBalance || 0;
      const prevLiveTotal = (existingFin?.accounts || [])
        .filter((a) => a.type === 'Live')
        .reduce((sum, a) => sum + (a.balance || 0), 0);
      const newWallet = Number(editableWallet.toFixed(2));
      const newLiveTotal = editableAccounts
        .filter((a) => a.type === 'Live')
        .reduce((sum, a) => sum + (a.balance || 0), 0);

      const nextTransactions = [...(existingFin?.transactions || [])];
      const netCreditedUsd = Number((newWallet + newLiveTotal - (prevWallet + prevLiveTotal)).toFixed(2));
      const nowEditTs = Date.now();

      if (newWallet !== prevWallet) {
        const walletDelta = Number((newWallet - prevWallet).toFixed(2));
        const adjRef = `DB-ADJ-${Math.floor(10000000 + Math.random() * 90000000)}`;
        const adjTx = {
          id: `tx-${nowEditTs}-wal`,
          type: (walletDelta >= 0 ? 'DEPOSIT' : 'WITHDRAWAL') as 'DEPOSIT' | 'WITHDRAWAL',
          method: 'Direct Account Adjustment',
          amount: Math.abs(walletDelta),
          currency: 'USD',
          status: 'COMPLETED' as const,
          timestamp: nowEditTs,
          reference: adjRef,
          accountNumber: 'VTM Wallet',
          details: `Admin adjustment to VTM Wallet (New Bal: $${newWallet.toFixed(2)})`,
        };
        nextTransactions.unshift(adjTx);
      }

      if (netCreditedUsd > 0 && newLiveTotal > prevLiveTotal) {
        const targetAcc = `Account #${editableAccounts.find((a) => a.type === 'Live')?.accountNumber || 'Live'}`;
        const depRef = `DB-DEP-${Math.floor(10000000 + Math.random() * 90000000)}`;
        const depTx = {
          id: `tx-${nowEditTs}-acc`,
          type: 'DEPOSIT' as const,
          method: 'Direct Account Deposit',
          amount: Number((newLiveTotal - prevLiveTotal).toFixed(2)),
          currency: 'USD',
          status: 'COMPLETED' as const,
          timestamp: nowEditTs,
          reference: depRef,
          accountNumber: targetAcc,
          details: `Deposited to ${targetAcc}`,
        };
        nextTransactions.unshift(depTx);
        await supabaseService
          .saveDeposit(existingProfile, {
            id: depTx.id,
            targetAccount: targetAcc,
            amountUsd: depTx.amount,
            amountKes: Number((depTx.amount * getUsdKesRate()).toFixed(2)),
            method: 'Direct Account Deposit',
            reference: depRef,
            status: 'COMPLETED',
          })
          .catch(() => {});
      }

      const prevAccMap = new Map(
        (existingFin?.accounts || []).map((a) => [a.accountNumber || a.id, Number(a.balance || 0)])
      );
      const stampedAccounts = editableAccounts.map((a) => {
        const prevBal = prevAccMap.get(a.accountNumber || a.id) ?? 0;
        const increasedLive = a.type === 'Live' && Number(a.balance || 0) > prevBal;
        return {
          ...a,
          ...(increasedLive ? { lastDepositAt: nowEditTs } : {}),
          lastActivityAt: Math.max(Number(a.lastActivityAt || 0), nowEditTs),
        };
      });

      const updatedFinState = {
        walletBalance: newWallet,
        accounts: stampedAccounts,
        selectedAccountId:
          stampedAccounts[selectedAccIndex]?.id ||
          stampedAccounts[0]?.id ||
          existingFin?.selectedAccountId ||
          null,
        transactions: nextTransactions,
        lastUpdated: nowEditTs,
      };

      // 3. Save locally and push authoritatively to cloud database
      saveUserFinancials(existingProfile, updatedFinState);
      await supabaseService.syncUserFinancials(existingProfile, updatedFinState, {
        authoritativeOverride: true,
      });

      // 4. If editing current active user session, apply immediately
      if (currentUser && currentUser.email.toLowerCase() === cleanEmail) {
        onApplyChanges(editableWallet, editableAccounts);
      }

      loadLocalAdminMetrics();

      const liveCount = editableAccounts.filter((a) => a.type === 'Live').length;
      setStatusMessage({
        text: `Changes saved immediately for ${existingProfile.name} (${cleanEmail}). Role: ${
          effectiveRole === 'marketer' ? 'Marketer' : effectiveRole === 'admin' ? 'Administrator' : 'Retail Trader'
        } · Live Accounts: ${liveCount}.`,
        type: 'success',
      });
      setTimeout(() => setStatusMessage(null), 4000);
    } catch {
      setStatusMessage({
        text: 'Unable to save changes. Please try again.',
        type: 'error',
      });
    } finally {
      setIsSavingChanges(false);
    }
  };

  // Instant Role Assignment from the Users Directory Table
  const handleQuickAssignRole = async (email: string, newRole: 'normal' | 'marketer') => {
    const clean = email.trim().toLowerCase();
    const targetRow = getAllRegisteredUsers().find((u) => u.email.toLowerCase() === clean);
    if (isAdminUser(targetRow)) return;

    const prevRole: 'normal' | 'marketer' = targetRow?.role === 'marketer' ? 'marketer' : 'normal';
    assignUserRole(clean, newRole);
    if (selectedUserEmail.toLowerCase() === clean) {
      setSelectedUserRole(newRole);
    }
    loadLocalAdminMetrics();

    const dbOk = await supabaseService.updateUserRoleInDatabase(clean, newRole, targetRow);
    if (dbOk) {
      setStatusMessage({
        text: `Role for ${clean} updated to ${
          newRole === 'marketer' ? 'Marketer' : 'Retail Trader'
        } across all devices.`,
        type: 'success',
      });
      setTimeout(() => setStatusMessage(null), 3500);
    } else {
      assignUserRole(clean, prevRole);
      if (selectedUserEmail.toLowerCase() === clean) {
        setSelectedUserRole(prevRole);
      }
      loadLocalAdminMetrics();
      setStatusMessage({
        text: `Failed to save role for ${clean} to cloud database. Reverted to previous role.`,
        type: 'error',
      });
    }
  };

  // Trigger cloud sync when searching if user isn't in loaded metrics yet
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 3) return;
    const alreadyPresent = userMetrics.some(
      (m) =>
        (m.user.name && m.user.name.toLowerCase().includes(q)) ||
        (m.user.email && m.user.email.toLowerCase().includes(q))
    );
    if (alreadyPresent) return;
    const timer = setTimeout(() => {
      syncFromSupabaseCloud();
    }, 450);
    return () => clearTimeout(timer);
  }, [searchQuery, userMetrics, syncFromSupabaseCloud]);

  // Filtered users — strictly from database records, sorted newest at top and oldest at bottom
  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return userMetrics
      .filter((m) => {
        const u = m.user;
        const matchesSearch =
          !q ||
          (u.name && u.name.toLowerCase().includes(q)) ||
          (u.email && u.email.toLowerCase().includes(q)) ||
          (u.accountNumber && u.accountNumber.toLowerCase().includes(q));

        const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
        return matchesSearch && matchesRole;
      })
      .sort((a, b) => {
        const tsA =
          typeof a.user.createdAt === 'number'
            ? a.user.createdAt
            : a.user.createdAt
            ? new Date(a.user.createdAt).getTime()
            : 0;
        const tsB =
          typeof b.user.createdAt === 'number'
            ? b.user.createdAt
            : b.user.createdAt
            ? new Date(b.user.createdAt).getTime()
            : 0;
        return (Number.isFinite(tsB) ? tsB : 0) - (Number.isFinite(tsA) ? tsA : 0);
      });
  }, [userMetrics, searchQuery, roleFilter]);

  // Comprehensive Filtered Transactions (Deposits and Withdrawals)
  const filteredTransactions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const sevenDaysAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    let customStartMs = 0;
    let customEndMs = Infinity;
    if (txDateFilter === 'custom') {
      if (customStartDate) customStartMs = new Date(`${customStartDate}T00:00:00`).getTime();
      if (customEndDate) customEndMs = new Date(`${customEndDate}T23:59:59.999`).getTime();
    }

    return allTransactions.filter((tx) => {
      // 1. Text Search
      const matchesSearch =
        !q ||
        tx.userEmail.toLowerCase().includes(q) ||
        tx.userName.toLowerCase().includes(q) ||
        (tx.referenceId && tx.referenceId.toLowerCase().includes(q)) ||
        tx.method.toLowerCase().includes(q) ||
        (tx.accountNumber && tx.accountNumber.toLowerCase().includes(q));

      // 2. Transaction Type Filter
      const matchesType =
        txTypeFilter === 'ALL' || tx.type === txTypeFilter;

      // 3. Status Filter
      const rawStatus = (tx.status || '').toUpperCase().trim();
      const isFailed =
        rawStatus.includes('FAIL') ||
        rawStatus.includes('REJECT') ||
        rawStatus.includes('CANCEL') ||
        rawStatus.includes('ERROR');
      const isPending =
        rawStatus.includes('PEND') ||
        rawStatus.includes('PROCESS') ||
        rawStatus === 'PENDING';
      const isCompleted = !isFailed && !isPending;

      const matchesStatus =
        txStatusFilter === 'ALL' ||
        (txStatusFilter === 'PENDING' && isPending) ||
        (txStatusFilter === 'COMPLETED' && isCompleted) ||
        (txStatusFilter === 'FAILED' && isFailed);

      // 4. Date Range Filter
      const ts = tx.timestamp || 0;
      let matchesDate = true;
      if (txDateFilter === 'today') {
        matchesDate = ts >= startOfToday;
      } else if (txDateFilter === 'yesterday') {
        matchesDate = ts >= startOfYesterday && ts < startOfToday;
      } else if (txDateFilter === '7days') {
        matchesDate = ts >= sevenDaysAgo;
      } else if (txDateFilter === 'month') {
        matchesDate = ts >= startOfMonth;
      } else if (txDateFilter === 'custom') {
        matchesDate = ts >= customStartMs && ts <= customEndMs;
      }

      return matchesSearch && matchesType && matchesStatus && matchesDate;
    });
  }, [allTransactions, searchQuery, txTypeFilter, txStatusFilter, txDateFilter, customStartDate, customEndDate]);

  // Backward-compatible filteredDeposits
  const filteredDeposits = useMemo(() => {
    return filteredTransactions.filter((t) => t.type === 'DEPOSIT');
  }, [filteredTransactions]);

  // Filtered period transaction metrics
  const transactionPeriodMetrics = useMemo(() => {
    let totalVolume = 0;
    let approvedVolume = 0;
    let pendingVolume = 0;
    let failedVolume = 0;
    let completedCount = 0;

    filteredTransactions.forEach((tx) => {
      totalVolume += tx.amountUsd;
      if (tx.status === 'COMPLETED') {
        approvedVolume += tx.amountUsd;
        completedCount++;
      } else if (tx.status === 'PENDING') {
        pendingVolume += tx.amountUsd;
      } else {
        failedVolume += tx.amountUsd;
      }
    });

    const totalCount = filteredTransactions.length;
    const successRate = totalCount > 0 ? Number(((completedCount / totalCount) * 100).toFixed(1)) : 100;

    return {
      totalVolume: Number(totalVolume.toFixed(2)),
      approvedVolume: Number(approvedVolume.toFixed(2)),
      pendingVolume: Number(pendingVolume.toFixed(2)),
      failedVolume: Number(failedVolume.toFixed(2)),
      totalCount,
      completedCount,
      successRate,
    };
  }, [filteredTransactions]);

  // CSV Export for filtered transactions
  const handleExportTransactionsCsv = () => {
    if (filteredTransactions.length === 0) return;
    const headers = ['Date', 'Type', 'User Name', 'User Email', 'Account', 'Payment Method', 'Reference', 'Amount USD', 'Amount KES', 'Status'];
    const rows = filteredTransactions.map((t) => [
      `"${t.dateStr}"`,
      `"${t.type}"`,
      `"${t.userName.replace(/"/g, '""')}"`,
      `"${t.userEmail}"`,
      `"${t.accountNumber || ''}"`,
      `"${t.method.replace(/"/g, '""')}"`,
      `"${t.referenceId || ''}"`,
      t.amountUsd.toFixed(2),
      (t.amountKes || 0).toFixed(2),
      `"${t.status}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `vtm_financial_transactions_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Manual Admin Approval / Rejection strictly for Pending Crypto Deposits after confirming TxHash / TxID
  const handleResolveCryptoDeposit = async (
    tx: PlatformTransactionRecord,
    action: 'APPROVE' | 'REJECT'
  ) => {
    const txKey = `${tx.id}-${tx.referenceId || ''}`;
    if (!confirmedCryptoTxMap[txKey]) {
      setStatusMessage({
        text: 'Please confirm the submitted TxHash / TxID first before approving or rejecting this crypto deposit.',
        type: 'error',
      });
      return;
    }

    setResolvingCryptoTxKey(txKey);
    try {
      const result = await adminResolveCryptoDeposit({
        userEmail: tx.userEmail,
        txId: tx.id,
        referenceId: tx.referenceId,
        action,
      });

      if (!result.success) {
        setStatusMessage({
          text: result.message,
          type: 'error',
        });
        return;
      }

      if (action === 'APPROVE' && result.user && tx.amountUsd >= 16) {
        const refCode =
          result.user.referredByCode ||
          referralService.getReferredByCodeForUser(result.user.email);
        if (refCode) {
          referralService.recordDepositForReferrerCode(refCode, tx.amountUsd, {
            email: result.user.email,
            name: result.user.name || 'Referred Trader',
            accountNumber: tx.accountNumber || 'VTM Wallet',
            reference: tx.referenceId || tx.id,
          });
        }
      }

      loadLocalAdminMetrics();
      if (selectedUserEmail.toLowerCase() === (tx.userEmail || '').toLowerCase()) {
        handleSelectUserForEdit(tx.userEmail);
      }

      if (
        currentUser &&
        result.updatedState &&
        currentUser.email.toLowerCase() === (tx.userEmail || '').toLowerCase()
      ) {
        onApplyChanges(result.updatedState.walletBalance, result.updatedState.accounts);
      }

      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel('vtm_global_sync');
          bc.postMessage({
            type: 'ADMIN_CRYPTO_DEPOSIT_RESOLVED',
            email: tx.userEmail,
            reference: tx.referenceId,
            status: action === 'APPROVE' ? 'COMPLETED' : 'FAILED',
            timestamp: Date.now(),
          });
          bc.close();
        }
      } catch {
        // ignore
      }

      setStatusMessage({
        text: result.message,
        type: action === 'APPROVE' ? 'success' : 'info',
      });
    } finally {
      setResolvingCryptoTxKey(null);
    }
  };

  // Platform Aggregate Totals (Live Accounts, Active Demo Accounts & Open Trades strictly in terms of numbers/count)
  const platformStats = useMemo(() => {
    const totalUsers = userMetrics.length;
    const marketersCount = userMetrics.filter((m) => m.user.role === 'marketer').length;
    const tradersCount = userMetrics.filter((m) => m.user.role === 'normal').length;
    const totalLiveAccountsCount = userMetrics.reduce((s, m) => s + (m.accountsCount || 0), 0);
    const totalDemoAccountsCount = userMetrics.reduce((s, m) => s + (m.demoAccountsCount || 0), 0);
    const usersWithDemoCount = userMetrics.filter((m) => (m.demoAccountsCount || 0) > 0).length;
    const totalOpenManualTradesCount = userMetrics.reduce(
      (s, m) => s + (m.openManualTradesCount || 0),
      0
    );
    const totalOpenBotTradesCount = userMetrics.reduce(
      (s, m) => s + (m.openBotTradesCount || 0),
      0
    );
    const totalOpenTradesCount = userMetrics.reduce((s, m) => s + (m.openTradesCount || 0), 0);

    return {
      totalUsers,
      marketersCount,
      tradersCount,
      totalLiveAccountsCount,
      totalDemoAccountsCount,
      usersWithDemoCount,
      totalOpenManualTradesCount,
      totalOpenBotTradesCount,
      totalOpenTradesCount,
    };
  }, [userMetrics]);

  // Marketers-Only Referral Analytics (Strictly Marketers & their referred users + deposits from Supabase)
  const marketersReferralsData = useMemo(() => {
    const marketers = userMetrics.filter((m) => m.user.role === 'marketer');
    const rate = getUsdKesRate();
    const metricsByEmail = new Map<string, PlatformUserMetric>();
    userMetrics.forEach((um) => {
      if (um?.user?.email) {
        metricsByEmail.set(um.user.email.trim().toLowerCase(), um);
      }
    });

    const normalizeRefCode = (val?: string | null): string | null => {
      if (!val || !String(val).trim()) return null;
      const upper = String(val).trim().toUpperCase();
      if (upper === 'VTM-GLOBAL') return null;
      if (upper.startsWith('VTM-') && upper.length >= 7) return upper;
      const digits = upper.replace(/\D/g, '');
      if (digits.length >= 4) return `VTM-${digits.slice(-6)}`;
      return null;
    };

    const marketerRows = marketers.map((m) => {
      const cleanMarketerEmail = (m.user.email || '').trim().toLowerCase();
      const primaryCode = referralService.getReferralCode(
        cleanMarketerEmail,
        m.user.accountNumber
      );
      const referralLink = referralService.getReferralLink(primaryCode);

      const acceptedCodeSet = new Set<string>();
      const pushCode = (raw?: string | null) => {
        const c = normalizeRefCode(raw);
        if (c) acceptedCodeSet.add(c);
      };
      pushCode(primaryCode);
      pushCode(m.user.accountNumber);
      (m.accounts || []).forEach((a) => pushCode(a?.accountNumber));
      (cloudReferralsSnapshot?.codesByMarketer?.[cleanMarketerEmail] || []).forEach((c) =>
        pushCode(c)
      );

      // Merge referrals stored in Supabase (vtm_referrals + STATE_REFERRALS) + registered users whose Supabase referredByCode matches this marketer
      const mergedReferralsMap = new Map<
        string,
        {
          id: string;
          name: string;
          email: string;
          accountNumber: string;
          joinedAt: string;
          totalDepositedUsd: number;
          commissionUsd: number;
        }
      >();

      const cloudRefs = cloudReferralsSnapshot?.referralsByMarketer?.[cleanMarketerEmail] || [];
      cloudRefs.forEach((ref) => {
        const refEmail = (ref.referredEmail || '').trim().toLowerCase();
        if (!refEmail || refEmail === cleanMarketerEmail) return;
        const matchedMetric = metricsByEmail.get(refEmail);
        // If user exists in platform database, strictly verify their referredByCode does not point to a different marketer
        if (matchedMetric) {
          const verifiedRefCode = (
            matchedMetric.user.referredByCode ||
            cloudReferralsSnapshot?.referredByEmail?.[refEmail] ||
            ''
          )
            .trim()
            .toUpperCase();
          if (verifiedRefCode && !acceptedCodeSet.has(verifiedRefCode)) {
            return;
          }
        }
        const actualDepositedUsd = matchedMetric
          ? Number(matchedMetric.totalDepositedUsd || 0)
          : Number(ref.totalDepositedUsd || 0);
        const commissionUsd = Number((actualDepositedUsd * 0.05).toFixed(2));
        const rawTs = matchedMetric?.user.createdAt || ref.createdAt || 0;
        const joinedTs = Number.isFinite(Number(rawTs)) && Number(rawTs) > 0 ? Number(rawTs) : 0;
        mergedReferralsMap.set(refEmail, {
          id: ref.id,
          name: matchedMetric?.user.name || ref.referredName || 'Referred Trader',
          email: refEmail,
          accountNumber: matchedMetric?.user.accountNumber || ref.referredAccountNumber || 'N/A',
          joinedAt: joinedTs > 0 ? new Date(joinedTs).toISOString() : new Date(0).toISOString(),
          totalDepositedUsd: Number(actualDepositedUsd.toFixed(2)),
          commissionUsd,
        });
      });

      // Also check all platform users who signed up with any of this marketer's referral codes
      userMetrics.forEach((um) => {
        const umEmail = (um.user.email || '').trim().toLowerCase();
        if (!umEmail || umEmail === cleanMarketerEmail) return;
        const userRefCode = (
          um.user.referredByCode ||
          cloudReferralsSnapshot?.referredByEmail?.[umEmail] ||
          ''
        )
          .trim()
          .toUpperCase();

        if (userRefCode && acceptedCodeSet.has(userRefCode)) {
          const existing = mergedReferralsMap.get(umEmail);
          const actualDepositedUsd = Number(um.totalDepositedUsd || 0);
          const commissionUsd = Number((actualDepositedUsd * 0.05).toFixed(2));
          const rawTs =
            um.user.createdAt ||
            (existing?.joinedAt ? new Date(existing.joinedAt).getTime() : 0);
          const joinedTs = Number.isFinite(Number(rawTs)) && Number(rawTs) > 0 ? Number(rawTs) : 0;
          mergedReferralsMap.set(umEmail, {
            id: existing?.id || `ref-${um.user.id}`,
            name: um.user.name || existing?.name || 'Referred Trader',
            email: um.user.email,
            accountNumber: um.user.accountNumber || existing?.accountNumber || 'N/A',
            joinedAt: joinedTs > 0 ? new Date(joinedTs).toISOString() : new Date(0).toISOString(),
            totalDepositedUsd: Number(actualDepositedUsd.toFixed(2)),
            commissionUsd,
          });
        }
      });

      const referralsList = Array.from(mergedReferralsMap.values()).sort(
        (a, b) => new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime()
      );

      const totalReferralsCount = referralsList.length;
      const totalReferralsDepositedUsd = Number(
        referralsList.reduce((sum, r) => sum + r.totalDepositedUsd, 0).toFixed(2)
      );
      const totalReferralsDepositedKes = Number((totalReferralsDepositedUsd * rate).toFixed(2));
      const totalCommissionEarnedUsd = Number(
        referralsList.reduce((sum, r) => sum + r.commissionUsd, 0).toFixed(2)
      );

      return {
        marketer: m.user,
        referralCode: primaryCode,
        referralLink,
        referralsList,
        totalReferralsCount,
        totalReferralsDepositedUsd,
        totalReferralsDepositedKes,
        totalCommissionEarnedUsd,
      };
    });

    // Filter by search query if active on referrals tab
    const q = searchQuery.trim().toLowerCase();
    const filteredMarketers = q
      ? marketerRows.filter(
          (row) =>
            row.marketer.name.toLowerCase().includes(q) ||
            row.marketer.email.toLowerCase().includes(q) ||
            row.referralCode.toLowerCase().includes(q) ||
            row.referralsList.some(
              (r) =>
                r.name.toLowerCase().includes(q) ||
                r.email.toLowerCase().includes(q)
            )
        )
      : marketerRows;

    const totalMarketerReferrals = marketerRows.reduce((s, r) => s + r.totalReferralsCount, 0);
    const totalMarketerReferralDepositsUsd = Number(
      marketerRows.reduce((s, r) => s + r.totalReferralsDepositedUsd, 0).toFixed(2)
    );
    const totalMarketerReferralDepositsKes = Number(
      (totalMarketerReferralDepositsUsd * rate).toFixed(2)
    );
    const totalMarketerCommissionsUsd = Number(
      marketerRows.reduce((s, r) => s + r.totalCommissionEarnedUsd, 0).toFixed(2)
    );

    return {
      marketers: filteredMarketers,
      allMarketersCount: marketerRows.length,
      totalMarketerReferrals,
      totalMarketerReferralDepositsUsd,
      totalMarketerReferralDepositsKes,
      totalMarketerCommissionsUsd,
    };
  }, [userMetrics, cloudReferralsSnapshot, searchQuery]);

  if (!isOpen) return null;

  const selectedAcc = editableAccounts[selectedAccIndex] || null;
  const selectedUserObj =
    userMetrics.find((m) => m.user.email.toLowerCase() === selectedUserEmail)?.user || null;

  const mutedText = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const secondaryText = isDarkMode ? 'text-slate-300' : 'text-slate-700';
  const cardBg = isDarkMode
    ? 'bg-[#0E1118] border-white/[0.08]'
    : 'bg-white border-slate-200 shadow-xs';
  const inputBg = isDarkMode
    ? 'bg-[#090B10] border-white/[0.1] text-white placeholder:text-slate-500'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400';

  return (
    <div
      className={`${
        isFullPage
          ? 'min-h-screen w-full flex flex-col'
          : 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-xs'
      } ${
        isDarkMode ? 'dark bg-[#090B10] text-slate-100' : 'bg-slate-50 text-slate-900'
      } font-['Plus_Jakarta_Sans',sans-serif] antialiased transition-colors duration-200`}
    >
      {/* TOP BAR */}
      <header
        className={`pwa-safe-top sticky top-0 z-40 w-full border-b transition-colors duration-200 ${
          isDarkMode
            ? 'bg-[#0E1118]/95 backdrop-blur-md border-white/[0.08]'
            : 'bg-white/95 backdrop-blur-md border-slate-200 shadow-2xs'
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#E51937] text-white flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xs sm:text-base font-semibold tracking-tight truncate">
                VTM Markets Administration
              </h1>
              <div className={`flex items-center gap-1.5 text-[11px] sm:text-xs truncate ${mutedText}`}>
                <span className="hidden xs:inline">Administrator</span>
                <span className="hidden xs:inline" aria-hidden="true">·</span>
                <span className={`font-medium truncate ${secondaryText}`}>{currentUser?.email || 'Administrator'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={syncFromSupabaseCloud}
              disabled={isSyncingCloud}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                isDarkMode
                  ? 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
              }`}
              title="Refresh Data"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-emerald-500 ${isSyncingCloud ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">{isSyncingCloud ? 'Refreshing...' : 'Refresh Data'}</span>
            </button>

            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isDarkMode
                    ? 'border-white/[0.1] bg-white/[0.05] text-amber-400 hover:bg-white/[0.1]'
                    : 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
                }`}
                title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {isDarkMode ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span className="hidden sm:inline">Light Mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-slate-700" />
                    <span className="hidden sm:inline">Dark Mode</span>
                  </>
                )}
              </button>
            )}

            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-[#E51937] hover:bg-[#c9142f] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            )}

            {!isFullPage && (
              <button
                type="button"
                onClick={onClose}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                  isDarkMode
                    ? 'border-white/10 text-slate-400 hover:text-white'
                    : 'border-slate-300 text-slate-600 hover:text-slate-900'
                }`}
              >
                Close
              </button>
            )}
          </div>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {cloudSyncWarning && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
              isDarkMode
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
              <span>{cloudSyncWarning}</span>
            </div>
            <button
              type="button"
              onClick={syncFromSupabaseCloud}
              disabled={isSyncingCloud}
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 font-semibold whitespace-nowrap cursor-pointer"
            >
              {isSyncingCloud ? 'Syncing...' : 'Retry Sync'}
            </button>
          </div>
        )}

        {/* EXECUTIVE KPI SUMMARY ROW (6 CARDS: USERS, MONEY DEPOSITED, MARKETER REFERRALS, LIVE ACCOUNTS, ACTIVE DEMO ACCOUNTS, OPEN TRADES) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {/* KPI 1: Number of Users in the Website */}
          <div
            onClick={() => setActiveTab('users')}
            className={`p-4 sm:p-5 rounded-xl border cursor-pointer transition-colors ${cardBg}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-medium ${mutedText}`}>
                Total Website Users
              </span>
              <Users className={`w-4 h-4 ${mutedText}`} />
            </div>
            <div className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums tracking-tight">
              {hasSyncedCloudOnce ? platformStats.totalUsers : '—'}
            </div>
            <div className={`mt-2 flex flex-wrap items-center gap-1.5 text-xs ${mutedText}`}>
              {hasSyncedCloudOnce ? (
                <>
                  <span>{platformStats.marketersCount} Marketers</span>
                  <span aria-hidden="true">·</span>
                  <span>{platformStats.tradersCount} Retail Traders</span>
                </>
              ) : (
                <span>Syncing live database...</span>
              )}
            </div>
          </div>

          {/* KPI 2: Money Deposited (Money In - Strictly COMPLETED Transactions Only) */}
          <div
            onClick={() => setActiveTab('deposits')}
            className={`p-4 sm:p-5 rounded-xl border cursor-pointer transition-colors ${cardBg}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-medium ${mutedText}`}>
                Total Money Deposited
              </span>
              <ArrowDownLeft className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums tracking-tight text-emerald-600 dark:text-emerald-400">
              {hasSyncedCloudOnce
                ? `$${depositsData.totalDepositedUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                : '—'}
            </div>
            <div className={`mt-2 flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums ${mutedText}`}>
              {hasSyncedCloudOnce ? (
                <>
                  <span>
                    KES {depositsData.totalDepositedKes.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">
                    {depositsData.deposits.filter((d) => d.status === 'COMPLETED').length} completed
                  </span>
                </>
              ) : (
                <span className="font-sans">Syncing live database...</span>
              )}
            </div>
          </div>

          {/* KPI 3: Marketers Referrals & Deposits (Strictly Marketers Only) */}
          <div
            onClick={() => setActiveTab('referrals')}
            className={`p-4 sm:p-5 rounded-xl border cursor-pointer transition-colors ${cardBg}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-medium ${mutedText}`}>
                Marketer Referrals
              </span>
              <Gift className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums tracking-tight text-amber-500">
              {hasSyncedCloudOnce ? marketersReferralsData.totalMarketerReferrals : '—'}
            </div>
            <div className={`mt-2 flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums ${mutedText}`}>
              {hasSyncedCloudOnce ? (
                <>
                  <span className="text-emerald-500 font-semibold">
                    ${marketersReferralsData.totalMarketerReferralDepositsUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })} deposited
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">{marketersReferralsData.allMarketersCount} Marketers</span>
                </>
              ) : (
                <span className="font-sans">Syncing live database...</span>
              )}
            </div>
          </div>

          {/* KPI 4: Live Trading Accounts (Strictly in terms of numbers / count, NOT dollar amount) */}
          <div
            onClick={() => setActiveTab('balances')}
            className={`p-4 sm:p-5 rounded-xl border cursor-pointer transition-colors ${cardBg}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-medium ${mutedText}`}>
                Live Trading Accounts
              </span>
              <Hash className="w-4 h-4 text-sky-500" />
            </div>
            <div className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums tracking-tight">
              {hasSyncedCloudOnce ? platformStats.totalLiveAccountsCount : '—'}
            </div>
            <div className={`mt-2 flex items-center gap-2 text-xs ${mutedText}`}>
              <span>{hasSyncedCloudOnce ? 'Active live accounts opened' : 'Syncing live database...'}</span>
            </div>
          </div>

          {/* KPI 5: Active Demo Accounts (Strictly in terms of numbers / count, NOT dollar amount) */}
          <div
            onClick={() => setActiveTab('users')}
            className={`p-4 sm:p-5 rounded-xl border cursor-pointer transition-colors ${cardBg}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-medium ${mutedText}`}>
                Active Demo Accounts
              </span>
              <Layers className="w-4 h-4 text-purple-500" />
            </div>
            <div className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums tracking-tight">
              {hasSyncedCloudOnce ? platformStats.totalDemoAccountsCount : '—'}
            </div>
            <div className={`mt-2 flex flex-wrap items-center gap-1.5 text-xs ${mutedText}`}>
              <span>
                {hasSyncedCloudOnce
                  ? `${platformStats.usersWithDemoCount} users with active demo`
                  : 'Syncing live database...'}
              </span>
            </div>
          </div>

          {/* KPI 6: Open Trades (Strictly in terms of numbers / count, NOT dollar amount) */}
          <div
            onClick={() => setActiveTab('users')}
            className={`p-4 sm:p-5 rounded-xl border cursor-pointer transition-colors ${cardBg}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-medium ${mutedText}`}>
                Open Trades
              </span>
              <Activity className="w-4 h-4 text-[#E51937]" />
            </div>
            <div className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums tracking-tight">
              {hasSyncedCloudOnce ? platformStats.totalOpenTradesCount : '—'}
            </div>
            <div className={`mt-2 flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums ${mutedText}`}>
              {hasSyncedCloudOnce ? (
                <>
                  <span>{platformStats.totalOpenManualTradesCount} manual</span>
                  <span aria-hidden="true">·</span>
                  <span>{platformStats.totalOpenBotTradesCount} bot</span>
                </>
              ) : (
                <span className="font-sans">Syncing live database...</span>
              )}
            </div>
          </div>
        </section>

        {/* SEGMENTED NAVIGATION BAR (MOBILE-COMPACT GRID + DESKTOP FLEX) */}
        <div
          className={`flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b pb-3 ${
            isDarkMode ? 'border-white/[0.08]' : 'border-slate-200'
          }`}
        >
          <div
            className={`grid grid-cols-2 sm:inline-flex sm:flex-wrap items-center gap-1.5 p-1.5 rounded-xl border w-full lg:w-auto ${
              isDarkMode
                ? 'bg-[#0E1118] border-white/[0.08]'
                : 'bg-slate-200/70 border-slate-300/80'
            }`}
          >
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 min-w-0 ${
                activeTab === 'users'
                  ? 'bg-[#E51937] text-white shadow-xs'
                  : isDarkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Users ({userMetrics.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('balances')}
              className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 min-w-0 ${
                activeTab === 'balances'
                  ? 'bg-[#E51937] text-white shadow-xs'
                  : isDarkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Balances &amp; Roles</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('deposits')}
              className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 min-w-0 ${
                activeTab === 'deposits'
                  ? 'bg-[#E51937] text-white shadow-xs'
                  : isDarkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Deposited (${depositsData.totalDepositedUsd.toFixed(0)})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('referrals')}
              className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 min-w-0 ${
                activeTab === 'referrals'
                  ? 'bg-[#E51937] text-white shadow-xs'
                  : isDarkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Gift className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Marketer Referrals ({marketersReferralsData.totalMarketerReferrals})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('broadcast')}
              className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 min-w-0 ${
                activeTab === 'broadcast'
                  ? 'bg-[#E51937] text-white shadow-xs'
                  : isDarkMode
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Broadcast Notice</span>
            </button>
          </div>

          {/* Global Admin User Search Bar (Search by Username or Email) */}
          <div className="relative w-full sm:w-80">
            <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${mutedText}`} />
            <input
              type="text"
              placeholder="Search user by username or email..."
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                if (val.trim()) {
                  const q = val.trim().toLowerCase();
                  const match = userMetrics.find(
                    (m) =>
                      m.user.name.toLowerCase().includes(q) ||
                      m.user.email.toLowerCase().includes(q)
                  );
                  if (match) {
                    handleSelectUserForEdit(match.user.email);
                  }
                }
              }}
              className={`w-full pl-9 pr-8 py-2 rounded-xl border text-xs focus:outline-none focus:border-[#E51937] ${inputBg}`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 text-xs px-1 cursor-pointer ${mutedText}`}
                title="Clear search"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* STATUS FEEDBACK BANNER */}
        {statusMessage && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
              statusMessage.type === 'success'
                ? isDarkMode
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : statusMessage.type === 'info'
                ? isDarkMode
                  ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                  : 'bg-sky-50 border-sky-300 text-sky-800'
                : isDarkMode
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                : 'bg-rose-50 border-rose-300 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* TAB 1: WEBSITE USERS DIRECTORY */}
        {activeTab === 'users' && (
          <section className={`rounded-xl border overflow-hidden ${cardBg}`}>
            {/* Table Toolbar */}
            <div
              className={`p-4 border-b flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 ${
                isDarkMode ? 'border-white/[0.08]' : 'border-slate-200'
              }`}
            >
              <div className="relative flex-1 max-w-md">
                <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${mutedText}`} />
                <input
                  type="text"
                  placeholder="Search user by name or email..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={`w-full pl-9 pr-4 py-2 rounded-lg border text-xs focus:outline-none focus:border-[#E51937] ${inputBg}`}
                />
              </div>

              <div className="flex items-center gap-2">
                <span className={`text-xs ${mutedText}`}>Role:</span>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as any)}
                  className={`px-3 py-2 rounded-lg border text-xs font-medium focus:outline-none focus:border-[#E51937] ${inputBg}`}
                >
                  <option value="ALL">All Users ({userMetrics.length})</option>
                  <option value="marketer">Marketers ({platformStats.marketersCount})</option>
                  <option value="normal">Retail Traders ({platformStats.tradersCount})</option>
                  <option value="admin">Administrator (1)</option>
                </select>
              </div>
            </div>

            {/* Clean Professional Users Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    className={`border-b text-[11px] font-semibold ${mutedText} ${
                      isDarkMode ? 'border-white/[0.08] bg-white/[0.02]' : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <th className="py-3.5 px-4">Name &amp; Email</th>
                    <th className="py-3.5 px-4">Account Created</th>
                    <th className="py-3.5 px-4">Money Deposited</th>
                    <th className="py-3.5 px-4">Live Accounts</th>
                    <th className="py-3.5 px-4">Demo Accounts</th>
                    <th className="py-3.5 px-4">Open Trades</th>
                    <th className="py-3.5 px-4">Assigned Role</th>
                    <th className="py-3.5 px-4 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody
                  className={`divide-y text-xs ${
                    isDarkMode ? 'divide-white/[0.06]' : 'divide-slate-200'
                  }`}
                >
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className={`py-10 text-center ${mutedText}`}>
                        No user found
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((m) => {
                      const u = m.user;
                      const isMaster = isAdminUser(u);
                      const displayEmail = u.email;

                      return (
                        <tr
                          key={u.email || u.id}
                          className={`transition-colors ${
                            isDarkMode ? 'hover:bg-white/[0.02]' : 'hover:bg-slate-50'
                          }`}
                        >
                          {/* 1. Name & Email */}
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-sm">
                              {u.name || 'Trader'}
                            </div>
                            <div className={`text-xs mt-0.5 ${mutedText}`}>{displayEmail}</div>
                          </td>

                          {/* 2. When They Created Account */}
                          <td className={`py-3.5 px-4 whitespace-nowrap ${secondaryText}`}>
                            <div className="inline-flex items-center gap-1.5">
                              <Calendar className={`w-3.5 h-3.5 ${mutedText}`} />
                              <span>{formatAccountCreatedDate(u.createdAt)}</span>
                            </div>
                          </td>

                          {/* 3. Money They Have Deposited */}
                          <td className="py-3.5 px-4 whitespace-nowrap font-mono tabular-nums">
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              ${m.totalDepositedUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </span>
                            {m.depositsCount > 0 && (
                              <span className={`text-[11px] ml-1.5 font-sans ${mutedText}`}>
                                ({m.depositsCount})
                              </span>
                            )}
                          </td>

                          {/* 4. Live Trading Accounts (strictly numeric count) */}
                          <td className="py-3.5 px-4 whitespace-nowrap font-mono tabular-nums">
                            <span className="font-semibold text-sm">
                              {m.accountsCount}
                            </span>
                          </td>

                          {/* 5. Active Demo Accounts (strictly numeric count) */}
                          <td className="py-3.5 px-4 whitespace-nowrap font-mono tabular-nums">
                            <span className="font-semibold text-sm">
                              {m.demoAccountsCount}
                            </span>
                          </td>

                          {/* 6. Open Trades (strictly numeric count) */}
                          <td className="py-3.5 px-4 whitespace-nowrap font-mono tabular-nums">
                            <span className="font-semibold text-sm">
                              {m.openTradesCount}
                            </span>
                            {m.openTradesCount > 0 && (
                              <span className={`text-[11px] ml-1.5 ${mutedText}`}>
                                ({m.openManualTradesCount}M / {m.openBotTradesCount}B)
                              </span>
                            )}
                          </td>

                          {/* 5. Assigning Roles */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {isMaster ? (
                              <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${mutedText}`}>
                                <Lock className="w-3.5 h-3.5 text-[#E51937]" />
                                <span>Administrator</span>
                              </span>
                            ) : (
                              <select
                                value={u.role === 'marketer' ? 'marketer' : 'normal'}
                                onChange={(e) =>
                                  handleQuickAssignRole(
                                    u.email,
                                    e.target.value as 'normal' | 'marketer'
                                  )
                                }
                                className={`px-3 py-1.5 rounded-lg border text-xs font-medium focus:outline-none cursor-pointer transition-colors ${
                                  u.role === 'marketer'
                                    ? isDarkMode
                                      ? 'bg-purple-500/15 border-purple-500/40 text-purple-300'
                                      : 'bg-purple-50 border-purple-300 text-purple-800'
                                    : inputBg
                                }`}
                              >
                                <option value="normal">Retail Trader</option>
                                <option value="marketer">Marketer</option>
                              </select>
                            )}
                          </td>

                          {/* 6. Edit Account Balances Button */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                handleSelectUserForEdit(u.email);
                                setActiveTab('balances');
                              }}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                                isDarkMode
                                  ? 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.1] text-white'
                                  : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-900'
                              }`}
                            >
                              <Wallet className="w-3.5 h-3.5 text-[#E51937]" />
                              <span>Edit Balances</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: PLACE TO EDIT USERS ACCOUNT BALANCES AND ASSIGNING ROLES */}
        {activeTab === 'balances' && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: User & Role Selection + Wallet Balance */}
            <div className={`lg:col-span-5 p-5 rounded-xl border space-y-5 h-fit ${cardBg}`}>
              <div>
                <h2 className="text-sm font-semibold">1. Select User &amp; Assign Role</h2>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Role and balance updates apply immediately to the user&apos;s account.
                </p>
              </div>

              {/* Search Bar + User Selector (Search by Username or Email) */}
              <div className="space-y-2.5">
                <div>
                  <label className={`text-xs font-medium block mb-1.5 ${mutedText}`}>
                    Search User by Username or Email
                  </label>
                  <div className="relative">
                    <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedText}`} />
                    <input
                      type="text"
                      placeholder="Type username or email to find user..."
                      value={searchQuery}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSearchQuery(val);
                        if (val.trim()) {
                          const q = val.trim().toLowerCase();
                          const match = userMetrics.find(
                            (m) =>
                              m.user.name.toLowerCase().includes(q) ||
                              m.user.email.toLowerCase().includes(q)
                          );
                          if (match) {
                            handleSelectUserForEdit(match.user.email);
                          }
                        }
                      }}
                      className={`w-full pl-9 pr-8 py-2 rounded-lg border text-xs focus:outline-none focus:border-[#E51937] ${inputBg}`}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className={`absolute right-2.5 top-1/2 -translate-y-1/2 text-xs px-1 cursor-pointer ${mutedText}`}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  {searchQuery.trim() && filteredUsers.length === 0 && (
                    <p className="text-[11px] font-medium text-rose-500 mt-1.5">
                      No user found
                    </p>
                  )}
                </div>

                <div>
                  <label className={`text-xs font-medium block mb-1.5 ${mutedText}`}>
                    Select Website User ({filteredUsers.length} matching)
                  </label>
                  <select
                    value={selectedUserEmail}
                    onChange={(e) => handleSelectUserForEdit(e.target.value)}
                    className={`w-full p-2.5 rounded-lg border text-xs font-medium focus:outline-none focus:border-[#E51937] ${inputBg}`}
                  >
                    {(filteredUsers.length > 0 ? filteredUsers : userMetrics).map((m) => (
                      <option key={m.user.email} value={m.user.email.toLowerCase()}>
                        {m.user.name} — {m.user.email} ({m.accountsCount} Live Accounts)
                      </option>
                    ))}
                  </select>
                </div>

                {selectedUserObj && (
                  <div className={`pt-1 flex items-center justify-between text-xs ${mutedText}`}>
                    <span>Created: {formatAccountCreatedDate(selectedUserObj.createdAt)}</span>
                    <span>
                      Live Accounts: {editableAccounts.filter((a) => a.type === 'Live').length}
                    </span>
                  </div>
                )}
              </div>

              {/* Role Assignment Selector */}
              <div className="space-y-1.5">
                <label className={`text-xs font-medium block ${mutedText}`}>
                  Assign Account Role
                </label>
                {isAdminUser(selectedUserObj) || selectedUserRole === 'admin' ? (
                  <div
                    className={`p-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                      isDarkMode
                        ? 'border-white/[0.08] bg-white/[0.02] text-slate-300'
                        : 'border-slate-200 bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5 text-[#E51937]" />
                    <span>Administrator ({selectedUserObj?.email || selectedUserEmail})</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedUserRole('normal')}
                      className={`py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        selectedUserRole === 'normal'
                          ? 'bg-[#E51937] border-[#E51937] text-white'
                          : isDarkMode
                          ? 'bg-[#090B10] border-white/[0.08] text-slate-400 hover:text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Retail Trader
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUserRole('marketer')}
                      className={`py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        selectedUserRole === 'marketer'
                          ? 'bg-purple-600 border-purple-500 text-white'
                          : isDarkMode
                          ? 'bg-[#090B10] border-white/[0.08] text-slate-400 hover:text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Marketer
                    </button>
                  </div>
                )}
              </div>

              {/* Central Wallet Balance Editor */}
              <div
                className={`pt-3 border-t space-y-2.5 ${
                  isDarkMode ? 'border-white/[0.08]' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <label className={`text-xs font-medium ${secondaryText}`}>
                    Central Wallet Balance (USD)
                  </label>
                  <span className="text-xs font-mono tabular-nums text-amber-600 dark:text-amber-400 font-semibold">
                    ${editableWallet.toFixed(2)}
                  </span>
                </div>

                <div className="relative">
                  <DollarSign className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedText}`} />
                  <input
                    type="number"
                    step="0.01"
                    value={editableWallet}
                    onChange={(e) => setEditableWallet(parseFloat(e.target.value) || 0)}
                    className={`w-full pl-9 pr-4 py-2.5 rounded-lg border font-mono tabular-nums font-semibold text-sm focus:outline-none focus:border-[#E51937] ${inputBg}`}
                  />
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {[50, 100, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() =>
                        setEditableWallet((prev) => Number((prev + amt).toFixed(2)))
                      }
                      className={`px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums font-medium border cursor-pointer ${
                        isDarkMode
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25 hover:bg-emerald-500/20'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      +${amt}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setEditableWallet(0)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums font-medium border cursor-pointer ${
                      isDarkMode
                        ? 'bg-rose-500/10 text-rose-400 border-rose-500/25 hover:bg-rose-500/20'
                        : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                    }`}
                  >
                    Reset $0
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Live Trading Accounts Balances Editor */}
            <div className={`lg:col-span-7 p-5 rounded-xl border space-y-5 flex flex-col justify-between ${cardBg}`}>
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      2. Edit User&apos;s Live Trading Accounts ({editableAccounts.length})
                    </h2>
                    <p className={`text-xs mt-0.5 ${mutedText}`}>
                      Select an account below or create a new Live Account for this user.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddLiveAccountForUser}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors self-start ${
                      isDarkMode
                        ? 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-white'
                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-900'
                    }`}
                  >
                    <PlusCircle className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Add Live Account</span>
                  </button>
                </div>

                {editableAccounts.length === 0 ? (
                  <div
                    className={`p-8 rounded-xl border border-dashed text-center space-y-3 ${
                      isDarkMode ? 'border-white/[0.1]' : 'border-slate-300'
                    }`}
                  >
                    <Building className={`w-6 h-6 mx-auto ${mutedText}`} />
                    <p className={`text-xs ${mutedText}`}>
                      This user currently has 0 Live Trading Accounts.
                    </p>
                    <button
                      type="button"
                      onClick={handleAddLiveAccountForUser}
                      className="px-4 py-2 rounded-lg bg-[#E51937] hover:bg-[#c9142f] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Create Live Trading Account</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Account Number Selector Tabs */}
                    <div className="flex items-center gap-2 flex-wrap">
                      {editableAccounts.map((acc, idx) => (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => setSelectedAccIndex(idx)}
                          className={`px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors flex items-center gap-2 ${
                            selectedAccIndex === idx
                              ? 'bg-[#E51937] border-[#E51937] text-white'
                              : isDarkMode
                              ? 'bg-[#090B10] border-white/[0.08] text-slate-400 hover:text-white'
                              : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className="font-semibold">{acc.type}</span>
                          <span className="font-mono">#{acc.accountNumber}</span>
                        </button>
                      ))}
                    </div>

                    {selectedAcc && (
                      <div
                        className={`p-4 rounded-xl border space-y-4 ${
                          isDarkMode
                            ? 'bg-[#090B10] border-white/[0.08]'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {/* Live Account Balance */}
                          <div>
                            <label className={`text-xs font-medium block mb-1.5 ${mutedText}`}>
                              Account #{selectedAcc.accountNumber} Balance (USD)
                            </label>
                            <div className="relative">
                              <DollarSign className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedText}`} />
                              <input
                                type="number"
                                step="0.01"
                                value={selectedAcc.balance}
                                onChange={(e) =>
                                  handleUpdateAccountField(
                                    selectedAccIndex,
                                    'balance',
                                    parseFloat(e.target.value) || 0
                                  )
                                }
                                className={`w-full pl-9 pr-3 py-2 rounded-lg border font-mono tabular-nums font-semibold text-sm focus:outline-none focus:border-[#E51937] ${
                                  isDarkMode
                                    ? 'bg-[#0E1118] border-white/[0.1] text-white'
                                    : 'bg-white border-slate-300 text-slate-900'
                                }`}
                              />
                            </div>
                          </div>

                          {/* Account Equity */}
                          <div>
                            <label className={`text-xs font-medium block mb-1.5 ${mutedText}`}>
                              Account Equity (USD)
                            </label>
                            <div className="relative">
                              <DollarSign className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedText}`} />
                              <input
                                type="number"
                                step="0.01"
                                value={selectedAcc.equity}
                                onChange={(e) =>
                                  handleUpdateAccountField(
                                    selectedAccIndex,
                                    'equity',
                                    parseFloat(e.target.value) || 0
                                  )
                                }
                                className={`w-full pl-9 pr-3 py-2 rounded-lg border font-mono tabular-nums font-semibold text-sm focus:outline-none focus:border-[#E51937] ${
                                  isDarkMode
                                    ? 'bg-[#0E1118] border-white/[0.1] text-white'
                                    : 'bg-white border-slate-300 text-slate-900'
                                }`}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Quick Balance Presets for Live Account */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {[100, 500, 1000, 5000, 10000].map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() =>
                                handleUpdateAccountField(
                                  selectedAccIndex,
                                  'balance',
                                  Number(((selectedAcc.balance || 0) + amt).toFixed(2))
                                )
                              }
                              className={`px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums font-medium border cursor-pointer ${
                                isDarkMode
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25 hover:bg-emerald-500/20'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              +${amt.toLocaleString()}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateAccountField(selectedAccIndex, 'balance', 0)
                            }
                            className={`px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums font-medium border cursor-pointer ${
                              isDarkMode
                                ? 'bg-rose-500/10 text-rose-400 border-rose-500/25 hover:bg-rose-500/20'
                                : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                            }`}
                          >
                            Reset $0
                          </button>
                        </div>

                        <div
                          className={`grid grid-cols-2 gap-3 pt-2 border-t ${
                            isDarkMode ? 'border-white/[0.06]' : 'border-slate-200'
                          }`}
                        >
                          <div>
                            <label className={`text-[11px] font-medium block mb-1 ${mutedText}`}>
                              Account Type
                            </label>
                            <select
                              value={selectedAcc.type}
                              onChange={(e) =>
                                handleUpdateAccountField(
                                  selectedAccIndex,
                                  'type',
                                  e.target.value
                                )
                              }
                              className={`w-full p-2 rounded-lg border text-xs font-medium ${
                                isDarkMode
                                  ? 'bg-[#0E1118] border-white/[0.1] text-white'
                                  : 'bg-white border-slate-300 text-slate-900'
                              }`}
                            >
                              <option value="Live">Live Account</option>
                              <option value="Demo">Demo Account</option>
                            </select>
                          </div>

                          <div>
                            <label className={`text-[11px] font-medium block mb-1 ${mutedText}`}>
                              Leverage
                            </label>
                            <select
                              value={normalizeLeverageLabel(selectedAcc.leverage)}
                              onChange={(e) =>
                                handleUpdateAccountField(
                                  selectedAccIndex,
                                  'leverage',
                                  e.target.value
                                )
                              }
                              className={`w-full p-2 rounded-lg border text-xs font-medium ${
                                isDarkMode
                                  ? 'bg-[#0E1118] border-white/[0.1] text-white'
                                  : 'bg-white border-slate-300 text-slate-900'
                              }`}
                            >
                              <option value="1:50">1:50</option>
                              <option value="1:100">1:100</option>
                              <option value="1:200">1:200</option>
                              <option value="1:300">1:300</option>
                              <option value="1:400">1:400</option>
                              <option value="1:500">1:500</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Save Action Footer */}
              <div
                className={`pt-5 border-t flex items-center justify-end ${
                  isDarkMode ? 'border-white/[0.08]' : 'border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={handleSaveUserAndLiveAccounts}
                  disabled={isSavingChanges}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-lg bg-[#E51937] hover:bg-[#c9142f] text-white font-semibold text-xs shadow-sm cursor-pointer transition-colors flex items-center justify-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {isSavingChanges ? 'Saving Changes...' : 'Save Balances & Role Immediately'}
                  </span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* TAB 3: MONEY DEPOSITED & WITHDRAWALS TRANSACTION LEDGER */}
        {activeTab === 'deposits' && (
          <section className={`rounded-xl border overflow-hidden ${cardBg} space-y-4 p-4`}>
            {/* Header: Title, Search, and Export */}
            <div className={`flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pb-3 border-b ${isDarkMode ? 'border-white/[0.08]' : 'border-slate-200'}`}>
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#E51937]" />
                  <span>Financial Transactions &amp; Audit Ledger</span>
                </h2>
                <p className={`text-xs ${mutedText} mt-0.5`}>
                  Complete verifiable transaction history of all deposits, withdrawals, and account movements.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportTransactionsCsv}
                  disabled={filteredTransactions.length === 0}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    isDarkMode
                      ? 'border-white/[0.1] bg-white/[0.05] hover:bg-white/[0.1] text-slate-200'
                      : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800'
                  }`}
                  title="Export filtered records to CSV"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {/* PERIOD SUMMARY METRICS KPI CARD — Prominently at the top so Total Volume is immediately visible on mobile */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`text-[11px] font-medium block ${mutedText}`}>Total Volume</span>
                <span className={`text-sm sm:text-base font-bold font-mono tracking-tight break-words ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  ${transactionPeriodMetrics.totalVolume.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className={`text-[10px] block mt-0.5 ${mutedText}`}>{transactionPeriodMetrics.totalCount} transactions</span>
              </div>

              <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`text-[11px] font-medium block ${mutedText}`}>Approved Volume</span>
                <span className="text-sm sm:text-base font-bold font-mono tracking-tight break-words text-emerald-600 dark:text-emerald-400">
                  ${transactionPeriodMetrics.approvedVolume.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className="text-[10px] block mt-0.5 text-emerald-600 dark:text-emerald-400">{transactionPeriodMetrics.completedCount} completed</span>
              </div>

              <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`text-[11px] font-medium block ${mutedText}`}>Pending Volume</span>
                <span className="text-sm sm:text-base font-bold font-mono tracking-tight break-words text-amber-600 dark:text-amber-400">
                  ${transactionPeriodMetrics.pendingVolume.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className={`text-[10px] block mt-0.5 ${mutedText}`}>In flight</span>
              </div>

              <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`text-[11px] font-medium block ${mutedText}`}>Success Rate</span>
                <span className="text-sm sm:text-base font-bold font-mono tracking-tight break-words text-sky-600 dark:text-sky-400">
                  {transactionPeriodMetrics.successRate}%
                </span>
                <span className={`text-[10px] block mt-0.5 ${mutedText}`}>Execution reliability</span>
              </div>
            </div>

            {/* Filter Controls Row */}
            <div className="space-y-3">
              {/* Row 1: Search and Type Filters */}
              <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${mutedText}`} />
                  <input
                    type="text"
                    placeholder="Search by name, email, reference, method, or account..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className={`w-full pl-9 pr-4 py-2 rounded-lg border text-xs focus:outline-none focus:border-[#E51937] ${inputBg}`}
                  />
                </div>

                {/* Transaction Type Filter */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`text-xs font-semibold ${mutedText} mr-1`}>Type:</span>
                  {(['ALL', 'DEPOSIT', 'WITHDRAWAL'] as const).map((tp) => (
                    <button
                      key={tp}
                      type="button"
                      onClick={() => setTxTypeFilter(tp)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        txTypeFilter === tp
                          ? 'bg-[#E51937] text-white'
                          : isDarkMode
                          ? 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {tp === 'ALL' ? 'All Types' : tp === 'DEPOSIT' ? 'Deposits' : 'Withdrawals'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 2: Status & Date Filters */}
              <div className={`flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-2 border-t ${isDarkMode ? 'border-white/[0.06]' : 'border-slate-200'}`}>
                {/* Status Filter */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`text-xs font-semibold ${mutedText} mr-1`}>Status:</span>
                  <button
                    type="button"
                    onClick={() => setTxStatusFilter('ALL')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      txStatusFilter === 'ALL'
                        ? 'bg-[#E51937] text-white'
                        : isDarkMode
                        ? 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    All Statuses
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxStatusFilter('COMPLETED')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                      txStatusFilter === 'COMPLETED'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : isDarkMode
                        ? 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>Completed</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxStatusFilter('PENDING')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                      txStatusFilter === 'PENDING'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : isDarkMode
                        ? 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                        : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    <span>Pending</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxStatusFilter('FAILED')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                      txStatusFilter === 'FAILED'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : isDarkMode
                        ? 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
                        : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                    <span>Cancelled / Failed</span>
                  </button>
                </div>

                {/* Date Filter */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={`text-xs font-semibold ${mutedText} mr-1`}>Date:</span>
                  {[
                    { key: 'today', label: 'Today' },
                    { key: 'yesterday', label: 'Yesterday' },
                    { key: '7days', label: '7 Days' },
                    { key: 'month', label: 'This Month' },
                    { key: 'all', label: 'All History' },
                    { key: 'custom', label: 'Custom' },
                  ].map((df) => (
                    <button
                      key={df.key}
                      type="button"
                      onClick={() => setTxDateFilter(df.key as any)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        txDateFilter === df.key
                          ? 'bg-[#E51937] text-white'
                          : isDarkMode
                          ? 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {df.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Date Pickers */}
              {txDateFilter === 'custom' && (
                <div className="flex items-center gap-2 text-xs font-mono pt-1">
                  <span className={mutedText}>From:</span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className={`px-2 py-1 rounded-lg border text-xs focus:outline-none focus:border-[#E51937] ${inputBg}`}
                  />
                  <span className={mutedText}>To:</span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className={`px-2 py-1 rounded-lg border text-xs focus:outline-none focus:border-[#E51937] ${inputBg}`}
                  />
                </div>
              )}
            </div>

            {/* TRANSACTIONS TABLE */}
            {filteredTransactions.length === 0 ? (
              <div className={`p-10 text-center text-xs ${mutedText}`}>
                No transaction records match the current filters.
              </div>
            ) : (
              <div className={`overflow-x-auto rounded-xl border ${isDarkMode ? 'border-white/[0.06]' : 'border-slate-200'}`}>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr
                      className={`border-b text-[11px] font-semibold ${mutedText} ${
                        isDarkMode ? 'border-white/[0.08] bg-white/[0.02]' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <th className="py-3 px-4">Date &amp; Time</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">User &amp; Account</th>
                      <th className="py-3 px-4">Payment Method</th>
                      <th className="py-3 px-4">Reference</th>
                      <th className="py-3 px-4 text-right">Amount (USD)</th>
                      <th className="py-3 px-4 text-right">Amount (KES)</th>
                      <th className="py-3 px-4 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody
                    className={`divide-y text-xs ${
                      isDarkMode ? 'divide-white/[0.06]' : 'divide-slate-200'
                    }`}
                  >
                    {filteredTransactions.map((tx, idx) => {
                      const isDeposit = tx.type === 'DEPOSIT';
                      const isCompleted = tx.status === 'COMPLETED';
                      const isPending = tx.status === 'PENDING';
                      const isCryptoDeposit =
                        isDeposit &&
                        /crypto|btc|eth|usdt|trc20|erc20|bep20/i.test(String(tx.method || ''));
                      const txKey = `${tx.id}-${tx.referenceId || ''}`;
                      const isTxHashConfirmed = Boolean(confirmedCryptoTxMap[txKey]);
                      const isProcessingThisTx = resolvingCryptoTxKey === txKey;

                      return (
                        <tr
                          key={`${tx.id}-${tx.userEmail || ''}-${idx}`}
                          className={`transition-colors ${
                            isDarkMode ? 'hover:bg-white/[0.02]' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className={`py-3 px-4 whitespace-nowrap ${mutedText}`}>
                            {tx.dateStr}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                isDeposit
                                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                              }`}
                            >
                              {tx.type}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold">{tx.userName}</div>
                            <div className={`text-[11px] ${mutedText}`}>{tx.userEmail}</div>
                            {tx.accountNumber && (
                              <div className="text-[10px] font-mono text-slate-400">
                                Acc: {tx.accountNumber}
                              </div>
                            )}
                          </td>
                          <td className={`py-3 px-4 font-medium ${secondaryText}`}>
                            {tx.method}
                          </td>
                          <td className={`py-3 px-4 font-mono text-[11px] ${mutedText}`}>
                            {isCryptoDeposit ? (
                              <div className="flex flex-col gap-1 max-w-[240px]">
                                <div className="flex items-center gap-1.5">
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
                                    TxHash / TxID
                                  </span>
                                  {tx.referenceId && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(tx.referenceId).catch(() => {});
                                        setCopiedCryptoTxKey(txKey);
                                        setTimeout(() => {
                                          setCopiedCryptoTxKey((prev) => (prev === txKey ? null : prev));
                                        }, 2000);
                                      }}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-sans font-medium border transition-colors cursor-pointer ${
                                        isDarkMode
                                          ? 'border-white/10 bg-white/[0.04] hover:bg-white/[0.1] text-slate-300'
                                          : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
                                      }`}
                                      title="Copy TxHash / TxID"
                                    >
                                      {copiedCryptoTxKey === txKey ? (
                                        <>
                                          <Check className="w-3 h-3 text-emerald-400" />
                                          <span className="text-emerald-400">Copied</span>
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
                                <span
                                  className="break-all select-all text-[11px] font-mono"
                                  title={tx.referenceId}
                                >
                                  {tx.referenceId || 'N/A'}
                                </span>
                              </div>
                            ) : (
                              <div className="flex flex-col gap-0.5">
                                <span className="font-semibold text-blue-400">
                                  {tx.payheroReference || tx.referenceId || 'Missing Reference'}
                                </span>
                                {tx.checkoutRequestId && tx.checkoutRequestId !== (tx.payheroReference || tx.referenceId) && (
                                  <span className="text-[10px] text-slate-500">
                                    CheckoutID: {tx.checkoutRequestId}
                                  </span>
                                )}
                                {tx.mpesaReceiptNumber && (
                                  <span className="text-[10px] text-emerald-400 font-semibold">
                                    M-PESA Receipt: {tx.mpesaReceiptNumber}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                              isDeposit ? 'text-emerald-500' : 'text-rose-400'
                            }`}
                          >
                            {isDeposit ? '+' : '-'}${tx.amountUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className={`py-3 px-4 text-right font-mono tabular-nums ${secondaryText}`}>
                            KES {(tx.amountKes || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                                isCompleted
                                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                  : isPending
                                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                  : 'border border-rose-500 text-rose-500 bg-rose-500/10'
                              }`}
                            >
                              {isCompleted ? 'Completed' : isPending ? 'Pending' : 'Failed'}
                            </span>

                            {isCryptoDeposit && isPending && (
                              <div className="mt-2 flex flex-col items-end gap-1.5">
                                <label
                                  className={`inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer select-none px-2 py-1 rounded-md border ${
                                    isTxHashConfirmed
                                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                                      : isDarkMode
                                      ? 'border-white/10 bg-white/[0.03] text-slate-300'
                                      : 'border-slate-300 bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isTxHashConfirmed}
                                    onChange={(e) =>
                                      setConfirmedCryptoTxMap((prev) => ({
                                        ...prev,
                                        [txKey]: e.target.checked,
                                      }))
                                    }
                                    className="w-3.5 h-3.5 accent-emerald-500 rounded cursor-pointer"
                                  />
                                  <span>Confirm TxHash / TxID</span>
                                </label>

                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={!isTxHashConfirmed || isProcessingThisTx}
                                    onClick={() => handleResolveCryptoDeposit(tx, 'APPROVE')}
                                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1"
                                    title={
                                      isTxHashConfirmed
                                        ? 'Approve crypto deposit and credit user balance'
                                        : 'Tick "Confirm TxHash / TxID" first to enable approval'
                                    }
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{isProcessingThisTx ? 'Processing...' : 'Approve'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={!isTxHashConfirmed || isProcessingThisTx}
                                    onClick={() => handleResolveCryptoDeposit(tx, 'REJECT')}
                                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1"
                                    title={
                                      isTxHashConfirmed
                                        ? 'Reject crypto deposit'
                                        : 'Tick "Confirm TxHash / TxID" first to enable rejection'
                                    }
                                  >
                                    <XCircle className="w-3 h-3" />
                                    <span>Reject</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {tx.status === 'FAILED' && (
                              <div className={`text-[11px] mt-1 max-w-[220px] ml-auto text-right font-normal ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                                {tx.details || (tx as any).resultDesc || 'You cancelled the M-PESA payment request.'}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 4: MARKETERS ONLY REFERRALS & TOTAL REFERRED DEPOSITS */}
        {activeTab === 'referrals' && (
          <section className={`rounded-xl border overflow-hidden ${cardBg} space-y-4 p-3.5 sm:p-5`}>
            {/* Header */}
            <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b ${isDarkMode ? 'border-white/[0.08]' : 'border-slate-200'}`}>
              <div>
                <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
                  <Gift className="w-4 h-4 text-[#E51937] shrink-0" />
                  <span>Marketers Referral Performance &amp; Deposit Ledger</span>
                </h2>
                <p className={`text-xs ${mutedText} mt-0.5`}>
                  Strictly showing assigned Marketers only, their total referred traders, and the total money their referrals have deposited.
                </p>
              </div>
            </div>

            {/* 4 Summary KPI Cards for Marketer Referrals */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`text-[11px] font-medium block ${mutedText}`}>Active Marketers</span>
                <span className={`text-base sm:text-lg font-bold font-mono tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  {marketersReferralsData.allMarketersCount}
                </span>
                <span className={`text-[10px] block mt-0.5 ${mutedText}`}>Marketer role accounts</span>
              </div>

              <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`text-[11px] font-medium block ${mutedText}`}>Total Referrals</span>
                <span className="text-base sm:text-lg font-bold font-mono tracking-tight text-amber-500">
                  {marketersReferralsData.totalMarketerReferrals}
                </span>
                <span className={`text-[10px] block mt-0.5 ${mutedText}`}>Referred by marketers</span>
              </div>

              <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`text-[11px] font-medium block ${mutedText}`}>Referrals Total Deposited</span>
                <span className="text-base sm:text-lg font-bold font-mono tracking-tight text-emerald-600 dark:text-emerald-400">
                  ${marketersReferralsData.totalMarketerReferralDepositsUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className={`text-[10px] font-mono block mt-0.5 ${mutedText}`}>
                  KES {marketersReferralsData.totalMarketerReferralDepositsKes.toLocaleString('en-US', { minimumFractionDigits: 0 })}
                </span>
              </div>

              <div className={`p-3 rounded-xl border ${isDarkMode ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50 border-slate-200'}`}>
                <span className={`text-[11px] font-medium block ${mutedText}`}>Marketer Commissions</span>
                <span className="text-base sm:text-lg font-bold font-mono tracking-tight text-sky-600 dark:text-sky-400">
                  ${marketersReferralsData.totalMarketerCommissionsUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className={`text-[10px] block mt-0.5 ${mutedText}`}>Earned from referral deposits</span>
              </div>
            </div>

            {/* Marketers List */}
            {marketersReferralsData.marketers.length === 0 ? (
              <div className={`p-8 rounded-xl border text-center space-y-2 ${isDarkMode ? 'bg-white/[0.01] border-white/[0.06]' : 'bg-slate-50 border-slate-200'}`}>
                <Share2 className={`w-7 h-7 mx-auto ${mutedText}`} />
                <div className="text-sm font-semibold">No Marketers Assigned Yet</div>
                <p className={`text-xs max-w-md mx-auto ${mutedText}`}>
                  Assign a user the <span className="font-semibold text-amber-500">Marketer</span> role in the Website Users tab to track their referrals and total referral deposits here.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {marketersReferralsData.marketers.map((item) => (
                  <div
                    key={item.marketer.email}
                    className={`rounded-xl border overflow-hidden ${
                      isDarkMode ? 'bg-[#090B10]/80 border-white/[0.08]' : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    {/* Marketer Top Summary Bar */}
                    <div className={`p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b ${
                      isDarkMode ? 'border-white/[0.06]' : 'border-slate-200'
                    }`}>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm truncate">{item.marketer.name}</span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-500 border border-amber-500/30">
                            Marketer
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold ${
                            isDarkMode ? 'bg-white/[0.06] text-emerald-400' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}>
                            Code: {item.referralCode}
                          </span>
                        </div>
                        <div className={`text-xs truncate ${mutedText}`}>
                          {item.marketer.email} · Acc: <span className="font-mono">{item.marketer.accountNumber}</span>
                        </div>
                      </div>

                      {/* Marketer KPI Pills (Mobile-friendly 3-column grid on small screens) */}
                      <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/60 dark:border-white/[0.06]">
                        <div>
                          <span className={`text-[10px] block ${mutedText}`}>Referrals</span>
                          <span className="text-xs sm:text-sm font-bold font-mono text-amber-500">
                            {item.totalReferralsCount} {item.totalReferralsCount === 1 ? 'Trader' : 'Traders'}
                          </span>
                        </div>
                        <div>
                          <span className={`text-[10px] block ${mutedText}`}>Referrals Deposited</span>
                          <span className="text-xs sm:text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                            ${item.totalReferralsDepositedUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div>
                          <span className={`text-[10px] block ${mutedText}`}>Commission</span>
                          <span className="text-xs sm:text-sm font-bold font-mono text-sky-600 dark:text-sky-400">
                            ${item.totalCommissionEarnedUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Marketer's Referred Traders Breakdown */}
                    {item.referralsList.length === 0 ? (
                      <div className={`px-4 py-3 text-xs ${mutedText}`}>
                        No traders have signed up with <span className="font-mono font-semibold">{item.referralCode}</span> yet.
                      </div>
                    ) : (
                      <div className={`divide-y ${isDarkMode ? 'divide-white/[0.05]' : 'divide-slate-200/80'}`}>
                        {item.referralsList.map((ref) => (
                          <div
                            key={ref.id}
                            className={`px-3.5 sm:px-4 py-2.5 flex flex-col xs:flex-row xs:items-center justify-between gap-2 text-xs ${
                              isDarkMode ? 'hover:bg-white/[0.02]' : 'hover:bg-white'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold truncate">{ref.name}</span>
                                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                  isDarkMode ? 'bg-white/[0.05] text-slate-300' : 'bg-slate-200/70 text-slate-700'
                                }`}>
                                  #{ref.accountNumber}
                                </span>
                              </div>
                              <div className={`text-[11px] truncate ${mutedText}`}>
                                {ref.email || 'Registered via referral link'} · Joined {new Date(ref.joinedAt).toLocaleDateString()}
                              </div>
                            </div>

                            <div className="flex items-center justify-between xs:justify-end gap-3 shrink-0 pt-1 xs:pt-0">
                              <div className="text-left xs:text-right">
                                <span className={`text-[10px] block ${mutedText}`}>Total Deposited</span>
                                <span className={`font-mono font-bold ${
                                  ref.totalDepositedUsd > 0 ? 'text-emerald-600 dark:text-emerald-400' : mutedText
                                }`}>
                                  ${ref.totalDepositedUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className={`text-[10px] block ${mutedText}`}>Marketer Earned</span>
                                <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">
                                  +${ref.commissionUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {/* TAB 5: GLOBAL BROADCAST ANNOUNCEMENT TO ALL USERS */}
        {activeTab === 'broadcast' && (
          <section className={`rounded-xl border overflow-hidden ${cardBg} space-y-5 p-4 sm:p-6 max-w-2xl`}>
            <div>
              <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#E51937] shrink-0" />
                <span>Global Broadcast Notification to All Users</span>
              </h2>
              <p className={`text-xs ${mutedText} mt-1`}>
                Write a platform-wide announcement or notification. Every registered user across all devices will receive this notification in real time.
              </p>
            </div>

            {broadcastSuccess && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Global broadcast notice successfully sent to all platform users!</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!broadcastTitle.trim()) return;
                const fullText = broadcastMessage.trim() ? `${broadcastTitle.trim()} — ${broadcastMessage.trim()}` : broadcastTitle.trim();
                if (onBroadcastAnnouncement) {
                  onBroadcastAnnouncement(fullText);
                }
                setBroadcastSuccess(true);
                setBroadcastTitle('');
                setBroadcastMessage('');
                setTimeout(() => setBroadcastSuccess(false), 4000);
              }}
              className="space-y-4"
            >
              <div>
                <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-neutral-200' : 'text-slate-700'}`}>
                  Notification Title / Headline
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Scheduled System Maintenance / Bonus Promotion Live"
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#E51937]/30 focus:border-[#E51937] ${
                    isDarkMode ? 'bg-[#090B10] border-white/[0.1] text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className={`block text-xs font-bold mb-1.5 ${isDarkMode ? 'text-neutral-200' : 'text-slate-700'}`}>
                  Announcement Details / Message (Optional)
                </label>
                <textarea
                  rows={4}
                  placeholder="Enter detailed announcement message..."
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#E51937]/30 focus:border-[#E51937] ${
                    isDarkMode ? 'bg-[#090B10] border-white/[0.1] text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <button
                type="submit"
                disabled={!broadcastTitle.trim()}
                className={`py-3 px-5 rounded-xl bg-[#E51937] hover:bg-[#C0102A] text-white font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  !broadcastTitle.trim() ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                <Megaphone className="w-4 h-4" />
                <span>Broadcast Notice to All Users</span>
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
};
