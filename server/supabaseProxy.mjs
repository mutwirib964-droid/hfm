import crypto from 'crypto';

export function getAdminEnvConfig() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const uid = (process.env.ADMIN_UID || '').trim();
  const rawAliases = (process.env.ADMIN_EMAIL_ALIASES || '').trim();
  const aliases = new Set(
    [
      email,
      ...rawAliases
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ].filter(Boolean)
  );
  return { email, uid, aliases };
}

export const MASTER_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
export const MASTER_ADMIN_UID = (process.env.ADMIN_UID || '').trim();

const ALLOWED_TABLES = new Set([
  'vtm_registered_users',
  'vtm_user_finances',
  'user_activities',
  'user_devices',
  'closed_trades',
  'financial_ledger',
  'vtm_cloud_states',
  'vtm_followed_strategies',
  'vtm_referrals',
  'vtm_referral_commissions',
  'vtm_referral_claims',
  'profiles',
  'trading_accounts',
]);

const USER_EMAIL_SCOPED_TABLES = new Set([
  'user_activities',
  'user_devices',
  'closed_trades',
  'financial_ledger',
  'vtm_cloud_states',
  'vtm_followed_strategies',
]);

let ephemeralDevSecret = null;
function getSigningKey() {
  const configured = (process.env.AUTH_SESSION_SECRET || '').trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  const derivedSeed = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.VTMMARKETS_WEBHOOK_SECRET ||
    process.env.PAYHERO_API_KEY ||
    ''
  ).trim();
  if (derivedSeed) {
    return crypto.createHmac('sha256', 'vtm-session-key-v1').update(derivedSeed).digest();
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32);
  }
  return ephemeralDevSecret;
}

export function isMasterAdminEmail(email) {
  if (!email) return false;
  const clean = String(email).trim().toLowerCase();
  const { aliases } = getAdminEnvConfig();
  return aliases.size > 0 && aliases.has(clean);
}

export function normalizePlatformEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const { email: adminEmail } = getAdminEnvConfig();
  return adminEmail && isMasterAdminEmail(clean) ? adminEmail : clean;
}

export function isPlaceholderPhoneDigits(digits) {
  return (
    !digits ||
    digits === '254700000000' ||
    digits === '0700000000' ||
    digits === '700000000'
  );
}

export function isValidRealPhone(phone) {
  const trimmed = String(phone || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 6 && !isPlaceholderPhoneDigits(digits);
}

export function isValidUuid(val) {
  return typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

export function deterministicUuidFromEmail(email) {
  const clean = normalizePlatformEmail(email);
  let h1 = 0xdeadbeef ^ clean.length;
  let h2 = 0x41c6ce57 ^ clean.length;
  let h3 = 0x1b873593 ^ clean.length;
  let h4 = 0x85ebca6b ^ clean.length;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
    h3 = Math.imul(h3 ^ ch, 2246822507);
    h4 = Math.imul(h4 ^ ch, 3266489909);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  const full = hex(h1) + hex(h2) + hex(h3) + hex(h4);
  return `${full.slice(0, 8)}-${full.slice(8, 12)}-4${full.slice(13, 16)}-a${full.slice(17, 20)}-${full.slice(20, 32)}`;
}

function cleanEnvSecret(val) {
  return String(val || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

export function getSupabaseServerConfig() {
  const url = cleanEnvSecret(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = cleanEnvSecret(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY ||
      ''
  );
  const anonKey = cleanEnvSecret(process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '');
  const key = serviceKey || anonKey;
  return {
    url,
    key,
    anonKey,
    isServiceRole: Boolean(serviceKey),
    isConfigured: Boolean(url && key && !url.includes('your-project.supabase.co')),
  };
}

/**
 * Builds Supabase REST headers cleanly for BOTH legacy JWT keys (eyJ...)
 * and Supabase's newer secret API keys (sb_secret_... / sb_publishable_...).
 */
export function buildSupabaseHeaders(key, extra = {}) {
  const headers = {
    apikey: key,
    ...extra,
  };
  if (key && key.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

export function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordAgainstStored(candidate, storedHash) {
  const pwd = String(candidate || '');
  const raw = String(storedHash || '');
  if (!pwd || !raw) return { valid: false, needsUpgrade: false };

  if (raw.startsWith('scrypt:')) {
    const parts = raw.split(':');
    if (parts.length !== 3 || !parts[1] || !parts[2]) {
      return { valid: false, needsUpgrade: false };
    }
    try {
      const derived = crypto.scryptSync(pwd, parts[1], 64);
      const expected = Buffer.from(parts[2], 'hex');
      if (derived.length === expected.length && crypto.timingSafeEqual(derived, expected)) {
        return { valid: true, needsUpgrade: false };
      }
      const trimmedDerived = crypto.scryptSync(pwd.trim(), parts[1], 64);
      if (
        pwd.trim() !== pwd &&
        trimmedDerived.length === expected.length &&
        crypto.timingSafeEqual(trimmedDerived, expected)
      ) {
        return { valid: true, needsUpgrade: false };
      }
      return { valid: false, needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  const parsedLegacy = parseStoredPasswordAndUid(raw).password || '';
  if (!parsedLegacy) {
    return { valid: false, needsUpgrade: false };
  }
  const match = parsedLegacy === pwd || parsedLegacy.trim() === pwd.trim();
  return { valid: match, needsUpgrade: match };
}

export function signSessionToken(user) {
  const email = normalizePlatformEmail(user.email);
  const { uid: adminUid } = getAdminEnvConfig();
  const isAdmin = isMasterAdminEmail(email) || user.role === 'admin';
  const role = isAdmin
    ? 'admin'
    : user.role === 'marketer'
    ? 'marketer'
    : 'normal';
  const uid = isAdmin && isValidUuid(adminUid)
    ? adminUid
    : isValidUuid(user.uid || user.id)
    ? String(user.uid || user.id).trim()
    : deterministicUuidFromEmail(email);

  const payloadObj = {
    email,
    uid,
    role,
    iat: Date.now(),
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSigningKey())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function isValidServerTxReference(ref) {
  if (!ref || typeof ref !== 'string') return false;
  const trimmed = ref.trim();
  if (trimmed.length < 5) return false;
  if (/^(n\/?a|null|undefined|none|pending|test|fake|sim|mock)$/i.test(trimmed)) return false;
  return true;
}

export function normalizePayHeroBasicAuth(rawKey) {
  const clean = String(rawKey || '').trim();
  if (!clean) return '';
  return clean.startsWith('Basic ') ? clean : `Basic ${clean}`;
}

export function evaluatePayHeroApiResponse(payload) {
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

  return {
    isSuccess,
    isFailed,
    rawStatus,
    resultCode,
    payheroReference: String(
      p.payhero_reference ||
        p.payheroReference ||
        p.reference ||
        resp.reference ||
        p.transaction_reference ||
        resp.transaction_reference ||
        ''
    ).trim(),
    checkoutRequestId: String(
      resp.CheckoutRequestID ||
        resp.checkout_request_id ||
        p.CheckoutRequestID ||
        p.checkout_request_id ||
        p.checkoutRequestId ||
        p.checkout_id ||
        ''
    ).trim(),
    externalReference: String(
      resp.ExternalReference ||
        resp.external_reference ||
        p.external_reference ||
        p.ExternalReference ||
        p.externalReference ||
        p.account_reference ||
        ''
    ).trim(),
    receiptNumber: String(
      resp.MpesaReceiptNumber ||
        resp.mpesa_receipt_number ||
        p.MpesaReceiptNumber ||
        p.mpesa_receipt_number ||
        p.mpesaReceiptNumber ||
        p.provider_reference ||
        resp.provider_reference ||
        ''
    ).trim(),
    amountKes: Number(p.amount ?? resp.Amount ?? resp.amount ?? 0) || 0,
  };
}

export async function verifyPayHeroTransactionWithGateway({
  candidateKeys = [],
  basicAuth = '',
  channelId = 0,
} = {}) {
  const cleanKeys = Array.from(
    new Set(
      (Array.isArray(candidateKeys) ? candidateKeys : [])
        .map((k) => String(k || '').trim())
        .filter((k) => isValidServerTxReference(k))
    )
  );
  if (cleanKeys.length === 0) {
    return { verified: false, reason: 'Missing PayHero transaction reference' };
  }

  const rawAuth =
    basicAuth ||
    process.env.PAYHERO_BASIC_AUTH ||
    process.env.VITE_PAYHERO_BASIC_AUTH ||
    process.env.PAYHERO_API_KEY ||
    process.env.VITE_PAYHERO_API_KEY ||
    '';
  const authHeader = normalizePayHeroBasicAuth(rawAuth);
  if (!authHeader || authHeader === 'Basic ' || authHeader === 'Basic Og==') {
    return { verified: false, reason: 'PayHero gateway credentials not configured' };
  }
  const chId = Number(channelId || process.env.PAYHERO_CHANNEL_ID || process.env.VITE_PAYHERO_CHANNEL_ID || 0);

  for (const refKey of cleanKeys) {
    try {
      const statusRes = await fetch(
        `https://backend.payhero.co.ke/api/v2/transaction-status?reference=${encodeURIComponent(refKey)}`,
        {
          method: 'GET',
          headers: { Authorization: authHeader, Accept: 'application/json' },
          signal: AbortSignal.timeout(3500),
        }
      );
      if (statusRes.ok) {
        const statusData = await statusRes.json().catch(() => null);
        const evalRes = evaluatePayHeroApiResponse(statusData);
        if (evalRes.isSuccess) {
          return {
            verified: true,
            amountKes: evalRes.amountKes,
            receiptNumber: evalRes.receiptNumber,
            payheroReference: evalRes.payheroReference || refKey,
            checkoutRequestId: evalRes.checkoutRequestId,
            externalReference: evalRes.externalReference,
            raw: statusData,
          };
        }
        if (evalRes.isFailed) {
          return { verified: false, reason: `PayHero reported status '${evalRes.rawStatus || 'failed'}'` };
        }
      }
    } catch {}
  }

  if (chId > 0) {
    try {
      const listRes = await fetch(
        `https://backend.payhero.co.ke/api/v2/transactions?channel_id=${chId}&per=25`,
        {
          method: 'GET',
          headers: { Authorization: authHeader, Accept: 'application/json' },
          signal: AbortSignal.timeout(3500),
        }
      );
      if (listRes.ok) {
        const listData = await listRes.json().catch(() => null);
        const rows = Array.isArray(listData?.transactions)
          ? listData.transactions
          : Array.isArray(listData?.data)
          ? listData.data
          : [];
        const matched = rows.find((t) =>
          cleanKeys.some(
            (k) =>
              t?.reference === k ||
              t?.transaction_reference === k ||
              t?.external_reference === k ||
              t?.checkout_request_id === k ||
              t?.CheckoutRequestID === k ||
              t?.provider_reference === k
          )
        );
        if (matched) {
          const evalMatched = evaluatePayHeroApiResponse(matched);
          if (evalMatched.isSuccess) {
            return {
              verified: true,
              amountKes: evalMatched.amountKes || Number(matched.amount || 0),
              receiptNumber: evalMatched.receiptNumber,
              payheroReference: evalMatched.payheroReference || matched.reference || cleanKeys[0],
              checkoutRequestId: evalMatched.checkoutRequestId,
              externalReference: evalMatched.externalReference,
              raw: matched,
            };
          }
          if (evalMatched.isFailed) {
            return { verified: false, reason: 'PayHero transaction failed or was cancelled' };
          }
        }
      }
    } catch {}
  }

  return { verified: false, reason: 'Payment not confirmed by PayHero' };
}

function collectTxKeys(tx) {
  if (!tx || typeof tx !== 'object') return [];
  return Array.from(
    new Set(
      [
        tx.id,
        tx.payheroReference,
        tx.reference,
        tx.checkoutRequestId,
        tx.externalReference,
        tx.mpesaReceiptNumber,
      ]
        .filter(Boolean)
        .map((k) => String(k).trim())
    )
  );
}

export async function validateAndSanitizeClientFinancialMutation({
  email = '',
  incomingState = {},
  existingFinRow = null,
  isSessionAdmin = false,
  sbFetchFn = null,
  localWebhookLookup = null,
} = {}) {
  if (isSessionAdmin) {
    return { ok: true, sanitizedState: incomingState };
  }

  const cleanEmail = normalizePlatformEmail(email);
  let resolvedExistingFinRow = existingFinRow;
  if (!resolvedExistingFinRow && sbFetchFn && cleanEmail) {
    try {
      const finRes = await sbFetchFn(
        `vtm_user_finances?user_email=ilike.${encodeURIComponent(cleanEmail)}&limit=1`,
        { method: 'GET', signal: AbortSignal.timeout(3000) }
      );
      if (finRes.ok) {
        const rows = await finRes.json().catch(() => []);
        if (Array.isArray(rows) && rows.length > 0) {
          resolvedExistingFinRow = rows[0];
        }
      }
    } catch {}
  }

  const existingWallet = Math.max(
    0,
    Number(resolvedExistingFinRow?.wallet_balance ?? resolvedExistingFinRow?.walletBalance ?? 0) || 0
  );
  const existingAccounts = Array.isArray(resolvedExistingFinRow?.accounts) ? resolvedExistingFinRow.accounts : [];
  const existingLiveAccounts = existingAccounts.filter(
    (a) => a && String(a.type || '').toLowerCase() === 'live'
  );
  const existingLiveMap = new Map(
    existingLiveAccounts.map((a) => [String(a.accountNumber || a.id), a])
  );
  const existingLiveTotal = Number(
    existingLiveAccounts.reduce((s, a) => s + Math.max(0, Number(a.balance || 0)), 0).toFixed(2)
  );
  const existingTotalReal = Number((existingWallet + existingLiveTotal).toFixed(2));
  const existingTxs = Array.isArray(resolvedExistingFinRow?.transactions) ? resolvedExistingFinRow.transactions : [];

  const existingCompletedDepositKeys = new Set();
  const existingTxByKey = new Map();
  for (const etx of existingTxs) {
    if (!etx || typeof etx !== 'object') continue;
    const keys = collectTxKeys(etx);
    for (const k of keys) {
      existingTxByKey.set(k, etx);
      if (etx.type === 'DEPOSIT' && String(etx.status || '').toUpperCase() === 'COMPLETED') {
        existingCompletedDepositKeys.add(k);
      }
    }
  }

  const usdKesRate = Number(process.env.USD_KES_RATE || process.env.VITE_USD_KES_RATE || 129.56) || 129.56;
  const incomingTxs = Array.isArray(incomingState?.transactions) ? incomingState.transactions : [];
  let verifiedNewDepositCreditUsd = 0;
  let refundedWithdrawalCreditUsd = 0;

  let cachedWebhookActs = null;
  const checkServerWebhookConfirmed = async (keys) => {
    if (localWebhookLookup) {
      const localHit = localWebhookLookup(keys);
      if (localHit && (localHit.confirmed === true || String(localHit.status || '').toUpperCase() === 'COMPLETED')) {
        return { verified: true, amountKes: Number(localHit.amount || 0) };
      }
    }
    if (sbFetchFn && cachedWebhookActs === null) {
      try {
        const res = await sbFetchFn(
          'user_activities?activity_type=eq.PAYHERO_WEBHOOK&order=created_at.desc&limit=50',
          { method: 'GET', signal: AbortSignal.timeout(3000) }
        );
        cachedWebhookActs = res.ok ? await res.json().catch(() => []) : [];
      } catch {
        cachedWebhookActs = [];
      }
    }
    if (Array.isArray(cachedWebhookActs)) {
      const match = cachedWebhookActs.find((act) => {
        const rec = act?.metadata?.record || {};
        if (rec.confirmed !== true && String(rec.status || '').toLowerCase() !== 'completed') return false;
        const rowKeys = Array.isArray(act?.metadata?.keys) ? act.metadata.keys.map(String) : [];
        return keys.some(
          (k) =>
            rowKeys.includes(k) ||
            act?.device_id === k ||
            act?.metadata?.payhero_reference === k ||
            act?.metadata?.checkout_request_id === k ||
            act?.metadata?.external_reference === k ||
            rec.payhero_reference === k ||
            rec.checkout_request_id === k ||
            rec.external_reference === k ||
            rec.reference === k
        );
      });
      if (match) {
        const rec = match.metadata?.record || {};
        return { verified: true, amountKes: Number(rec.amount || rec.response?.Amount || 0) };
      }
    }
    return verifyPayHeroTransactionWithGateway({ candidateKeys: keys });
  };

  const sanitizedTxs = [];
  let hasNewPendingOrCompletedWithdrawal = false;
  let newWithdrawalsTotal = 0;

  const PENDING_TRANSACTION_TIMEOUT_MS = 5 * 60 * 1000;
  const validationNowMs = Date.now();

  for (const tx of incomingTxs) {
    if (!tx || typeof tx !== 'object') continue;
    const txType = String(tx.type || '').toUpperCase();
    const rawTxStatus = String(tx.status || '').toUpperCase();
    const txTs = Number(tx.timestamp || 0);
    const isMpesaDeposit =
      txType === 'DEPOSIT' &&
      /m-?pesa|stk|payhero/i.test(String(tx.method || '').trim());
    const isExpiredPending =
      rawTxStatus === 'PENDING' &&
      isMpesaDeposit &&
      Number.isFinite(txTs) &&
      txTs > 0 &&
      validationNowMs - txTs >= PENDING_TRANSACTION_TIMEOUT_MS;
    const txStatus = isExpiredPending ? 'FAILED' : rawTxStatus;
    const effectiveTx = isExpiredPending
      ? {
          ...tx,
          status: 'FAILED',
          details: 'Failed',
        }
      : tx;
    const primaryRef = String(tx.payheroReference || tx.reference || '').trim();
    const txKeys = collectTxKeys(tx);
    const existingMatch = txKeys.map((k) => existingTxByKey.get(k)).find(Boolean);

    if (txType === 'WITHDRAWAL') {
      if (!isValidServerTxReference(primaryRef)) {
        if (txStatus !== 'FAILED') {
          return {
            ok: false,
            statusCode: 400,
            error: 'Every withdrawal transaction requires a valid non-empty reference.',
          };
        }
        sanitizedTxs.push({
          ...effectiveTx,
          reference: '',
          status: 'FAILED',
          details: 'Blocked: Missing withdrawal reference',
        });
        continue;
      }

      const amt = Math.abs(Number(tx.amount || 0));
      if (
        existingMatch &&
        existingMatch.type === 'WITHDRAWAL' &&
        String(existingMatch.status || '').toUpperCase() === 'PENDING' &&
        txStatus === 'FAILED'
      ) {
        refundedWithdrawalCreditUsd = Number((refundedWithdrawalCreditUsd + amt).toFixed(2));
      } else if (!existingMatch && txStatus !== 'FAILED') {
        hasNewPendingOrCompletedWithdrawal = true;
        newWithdrawalsTotal = Number((newWithdrawalsTotal + amt).toFixed(2));
      }
      sanitizedTxs.push(effectiveTx);
      continue;
    }

    if (txType === 'DEPOSIT' && txStatus === 'COMPLETED') {
      const alreadyCompletedOnServer = txKeys.some((k) => existingCompletedDepositKeys.has(k));
      if (alreadyCompletedOnServer && existingMatch) {
        const existingAmt = Math.abs(Number(existingMatch.amount || 0));
        const incomingAmt = Math.abs(Number(tx.amount || 0));
        if (incomingAmt <= existingAmt + 0.01) {
          sanitizedTxs.push(tx);
          continue;
        }
      }

      const methodStr = String(tx.method || '').trim();
      const amt = Math.abs(Number(tx.amount || 0));

      if (/^Instant Deposit$/i.test(methodStr)) {
        return {
          ok: false,
          statusCode: 403,
          error: 'Unverified deposit method rejected.',
        };
      }
      if (
        /direct account adjustment|direct account deposit|institutional direct deposit|\badmin\b/i.test(methodStr) ||
        /^(DB-ADJ-|DB-DEP-|ADM-DEP-)/i.test(primaryRef)
      ) {
        return {
          ok: false,
          statusCode: 403,
          error: 'Administrator authorization required for direct deposit adjustments.',
        };
      }
      if (/crypto|btc|eth|usdt|trc20|erc20|bep20|card/i.test(methodStr)) {
        return {
          ok: false,
          statusCode: 403,
          error: 'Crypto and card deposits require administrative verification before completion.',
        };
      }

      if (/referral/i.test(methodStr) && /^REF-CLAIM-/i.test(primaryRef)) {
        if (amt < 20) {
          return { ok: false, statusCode: 400, error: 'Minimum referral claim is $20.00.' };
        }
        let claimVerified = false;
        if (sbFetchFn) {
          try {
            const claimRes = await sbFetchFn(
              `vtm_referral_claims?referrer_email=ilike.${encodeURIComponent(cleanEmail)}&wallet_tx_reference=eq.${encodeURIComponent(primaryRef)}&limit=1`,
              { method: 'GET', signal: AbortSignal.timeout(3000) }
            );
            if (claimRes.ok) {
              const claimRows = await claimRes.json().catch(() => []);
              if (Array.isArray(claimRows) && claimRows.length > 0 && Number(claimRows[0].amount_usd || 0) >= amt - 0.05) {
                claimVerified = true;
              }
            }
          } catch {}
        }
        if (!claimVerified) {
          return {
            ok: false,
            statusCode: 403,
            error: 'Referral commission claim must be backed by verified referral records.',
          };
        }
        verifiedNewDepositCreditUsd = Number((verifiedNewDepositCreditUsd + amt).toFixed(2));
        sanitizedTxs.push(tx);
        continue;
      }

      // PayHero M-PESA Deposit verification
      if (!isValidServerTxReference(primaryRef)) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Deposit requires a valid PayHero reference.',
        };
      }
      const proofKeys = Array.from(
        new Set(
          [tx.payheroReference, tx.mpesaReceiptNumber, tx.reference, tx.checkoutRequestId, tx.externalReference]
            .filter(Boolean)
            .map((k) => String(k).trim())
        )
      );
      const gwCheck = await checkServerWebhookConfirmed(proofKeys);
      if (!gwCheck.verified) {
        return {
          ok: false,
          statusCode: 403,
          error: gwCheck.reason || 'Deposit could not be verified with PayHero.',
        };
      }
      const maxUsdFromKes =
        gwCheck.amountKes > 0 ? Number((gwCheck.amountKes / usdKesRate + 1.5).toFixed(2)) : amt;
      const creditedUsd = Number(Math.min(amt, maxUsdFromKes).toFixed(2));
      verifiedNewDepositCreditUsd = Number((verifiedNewDepositCreditUsd + creditedUsd).toFixed(2));
      sanitizedTxs.push(tx);
      continue;
    }

    sanitizedTxs.push(effectiveTx);
  }

  if (hasNewPendingOrCompletedWithdrawal && newWithdrawalsTotal > existingTotalReal + verifiedNewDepositCreditUsd + 0.05) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Withdrawal exceeds verified account balance.',
    };
  }

  let incomingWallet = Math.max(
    0,
    Number(incomingState?.wallet_balance ?? incomingState?.walletBalance ?? 0) || 0
  );
  const incomingAccounts = Array.isArray(incomingState?.accounts) ? incomingState.accounts : [];

  // Strict $0 invariant: if server has $0 real money and no verified new deposit credit, no real balance can exist
  if (existingTotalReal <= 0 && verifiedNewDepositCreditUsd <= 0) {
    incomingWallet = 0;
    const clampedAccounts = incomingAccounts.map((acc) => {
      if (!acc || String(acc.type || '').toLowerCase() === 'demo') return acc;
      return {
        ...acc,
        balance: 0,
        equity: 0,
        margin: 0,
        freeMargin: 0,
      };
    });
    const nextState = { ...incomingState, transactions: sanitizedTxs, accounts: clampedAccounts };
    if ('wallet_balance' in nextState) nextState.wallet_balance = 0;
    if ('walletBalance' in nextState) nextState.walletBalance = 0;
    return { ok: true, sanitizedState: nextState };
  }

  // Conservation check when existingTotalReal > 0 or verifiedNewDepositCreditUsd > 0:
  // A $0 or newly created Live account can ONLY receive funds from verified deposits or existing funded wallet/Live accounts.
  const walletIncrease = Math.max(0, Number((incomingWallet - existingWallet).toFixed(2)));
  const walletOutflow = Math.max(0, Number((existingWallet - incomingWallet).toFixed(2)));
  let unfundedLiveIncrease = 0;
  let fundedLiveOutflows = 0;

  const validatedAccounts = incomingAccounts.map((acc) => {
    if (!acc || String(acc.type || '').toLowerCase() !== 'live') return acc;
    const accKey = String(acc.accountNumber || acc.id);
    const prevAcc = existingLiveMap.get(accKey);
    const prevBal = prevAcc ? Math.max(0, Number(prevAcc.balance || 0)) : 0;
    const newBal = Math.max(0, Number(acc.balance || 0));

    // Block accidental Demo Reset ($100,000) overwrites onto Live accounts unless backed by massive deposit
    if (prevBal < 50000 && newBal === 100000 && verifiedNewDepositCreditUsd < 50000 && walletOutflow < 50000) {
      return {
        ...acc,
        balance: prevBal,
        equity: prevAcc ? Number(prevAcc.equity ?? prevBal) : prevBal,
        freeMargin: prevAcc ? Number(prevAcc.freeMargin ?? prevBal) : prevBal,
      };
    }

    if (prevBal <= 0 && newBal > 0) {
      unfundedLiveIncrease = Number((unfundedLiveIncrease + newBal).toFixed(2));
    } else if (prevBal > 0 && newBal < prevBal) {
      fundedLiveOutflows = Number((fundedLiveOutflows + (prevBal - newBal)).toFixed(2));
    }
    return acc;
  });

  const nonTradingIncrease = Number((walletIncrease + unfundedLiveIncrease).toFixed(2));
  const allowableIncreaseBudget = Number(
    (
      verifiedNewDepositCreditUsd +
      refundedWithdrawalCreditUsd +
      walletOutflow +
      fundedLiveOutflows +
      0.5
    ).toFixed(2)
  );

  if (nonTradingIncrease > allowableIncreaseBudget) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Financial update rejected: unverified balance increase detected.',
    };
  }

  const nextState = {
    ...incomingState,
    transactions: sanitizedTxs,
    accounts: validatedAccounts,
  };
  if ('wallet_balance' in nextState) nextState.wallet_balance = Number(incomingWallet.toFixed(2));
  if ('walletBalance' in nextState) nextState.walletBalance = Number(incomingWallet.toFixed(2));
  return { ok: true, sanitizedState: nextState };
}

export function verifySessionToken(authHeaderOrToken) {
  if (!authHeaderOrToken || typeof authHeaderOrToken !== 'string') return null;
  let token = authHeaderOrToken.trim();
  if (token.toLowerCase().startsWith('bearer ')) {
    token = token.slice(7).trim();
  }
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSigB64 = crypto
    .createHmac('sha256', getSigningKey())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload || typeof payload.email !== 'string' || typeof payload.exp !== 'number') {
      return null;
    }
    if (Date.now() > payload.exp) {
      return null;
    }
    const email = normalizePlatformEmail(payload.email);
    const { uid: adminUid } = getAdminEnvConfig();
    const isAdmin = isMasterAdminEmail(email) || payload.role === 'admin';
    const role = isAdmin
      ? 'admin'
      : payload.role === 'marketer'
      ? 'marketer'
      : 'normal';
    const uid = isAdmin && isValidUuid(adminUid)
      ? adminUid
      : isValidUuid(payload.uid)
      ? payload.uid
      : deterministicUuidFromEmail(email);
    return { email, uid, role, exp: payload.exp };
  } catch {
    return null;
  }
}

export function parseStoredPasswordAndUid(rawHash) {
  if (!rawHash || typeof rawHash !== 'string') return {};
  if (rawHash.startsWith('uid:')) {
    const pipeIdx = rawHash.indexOf('|');
    if (pipeIdx > 4) {
      const uid = rawHash.slice(4, pipeIdx).trim();
      const password = rawHash.slice(pipeIdx + 1);
      return { uid: isValidUuid(uid) ? uid : undefined, password };
    }
  }
  return { password: rawHash };
}

export function sanitizePublicPayload(value) {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizePublicPayload(item));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'password_hash' || k === 'password') continue;
      out[k] = sanitizePublicPayload(v);
    }
    return out;
  }
  return value;
}

function rowToUserProfile(row, fallbackEmail = '') {
  const email = normalizePlatformEmail(row?.email || fallbackEmail);
  const { uid: adminUid } = getAdminEnvConfig();
  const isAdmin = isMasterAdminEmail(email) || row?.role === 'admin';
  const parsedHash = parseStoredPasswordAndUid(row?.password_hash);
  let resolvedUid = isAdmin && isValidUuid(adminUid)
    ? adminUid
    : row?.uid || parsedHash.uid || '';
  if (!isValidUuid(resolvedUid)) {
    resolvedUid = deterministicUuidFromEmail(email);
  }
  const safeRole = isAdmin
    ? 'admin'
    : row?.role === 'marketer'
    ? 'marketer'
    : 'normal';
  return {
    id: resolvedUid,
    name: row?.name || (isAdmin ? 'Admin' : 'Trader'),
    email,
    phoneNumber: row?.phone_number || '',
    phone: row?.phone_number || '',
    countryCode: row?.country_code || '+1',
    countryName: row?.country_name || 'United States',
    accountNumber: row?.account_number || '',
    role: safeRole,
    isLoggedIn: true,
    createdAt: row?.created_at ? new Date(row.created_at).getTime() : Date.now(),
    referredByCode: row?.referred_by_code || undefined,
  };
}

async function sbFetch(pathAndQuery, init = {}) {
  const cfg = getSupabaseServerConfig();
  if (!cfg.isConfigured) {
    return new Response(JSON.stringify({ error: 'Database is not configured on the server.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const extraHeaders = init.headers || {};
  return fetch(`${cfg.url}/rest/v1/${pathAndQuery.replace(/^\/+/, '')}`, {
    ...init,
    headers: buildSupabaseHeaders(cfg.key, extraHeaders),
  });
}

function isTimeoutError(err) {
  if (!err) return false;
  const name = String(err.name || '').toLowerCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    name === 'timeouterror' ||
    name === 'aborterror' ||
    msg.includes('signal timed out') ||
    msg.includes('aborted due to timeout') ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  );
}

function formatServerError(err, fallback = 'Database connection error. Please try again.') {
  if (isTimeoutError(err)) {
    return 'The database took too long to respond. Please try again.';
  }
  const msg = String(err?.message || '').trim();
  if (!msg || /fetch failed|network|econnrefused|enotfound|etimedout|socket/i.test(msg)) {
    return fallback;
  }
  return msg;
}

async function lookupSupabaseUserRow(cleanEmail, timeoutMs = 5500) {
  const email = normalizePlatformEmail(cleanEmail);
  const { aliases } = getAdminEnvConfig();
  const isAdmin = isMasterAdminEmail(email);
  const queryFilter =
    isAdmin && aliases.size > 1
      ? `or=(${Array.from(aliases).map((e) => `email.ilike.${encodeURIComponent(e)}`).join(',')})`
      : `email=ilike.${encodeURIComponent(email)}`;
  try {
    const res = await sbFetch(`vtm_registered_users?${queryFilter}&select=*&limit=1`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, status: res.status, row: null, timedOut: false, networkError: false };
    const rows = await res.json().catch(() => []);
    return {
      ok: true,
      status: res.status,
      row: Array.isArray(rows) && rows.length > 0 ? rows[0] : null,
      timedOut: false,
      networkError: false,
    };
  } catch (err) {
    return {
      ok: false,
      status: isTimeoutError(err) ? 504 : 503,
      row: null,
      timedOut: isTimeoutError(err),
      networkError: !isTimeoutError(err),
    };
  }
}

function setQueryParam(searchParams, key, value) {
  searchParams.set(key, value);
}

function parseTableAndQuery(rawPath) {
  const cleanPath = String(rawPath || '').replace(/^\/+/, '');
  const qIdx = cleanPath.indexOf('?');
  const table = (qIdx >= 0 ? cleanPath.slice(0, qIdx) : cleanPath).trim();
  const queryString = qIdx >= 0 ? cleanPath.slice(qIdx + 1) : '';
  return { table, queryString, params: new URLSearchParams(queryString) };
}

function enforceBodyOwnership(body, applyFn) {
  if (Array.isArray(body)) {
    return body.map((item) => applyFn(item && typeof item === 'object' ? { ...item } : {}));
  }
  if (body && typeof body === 'object') {
    return applyFn({ ...body });
  }
  return body;
}

async function fetchExistingPhoneForEmail(email) {
  try {
    const res = await sbFetch(
      `vtm_registered_users?email=eq.${encodeURIComponent(normalizePlatformEmail(email))}&select=phone_number&limit=1`,
      { method: 'GET', signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return '';
    const rows = await res.json().catch(() => []);
    if (Array.isArray(rows) && rows[0]?.phone_number && isValidRealPhone(rows[0].phone_number)) {
      return String(rows[0].phone_number).trim();
    }
  } catch {
    // ignore
  }
  return '';
}

export async function handleSupabaseProxyRequest({ method, headers, body, fallbackDbHelpers }) {
  const cfg = getSupabaseServerConfig();
  const authHeader = headers?.authorization || headers?.Authorization || '';
  const action = String(body?.action || '').trim();

  if (method !== 'POST') {
    return { statusCode: 405, payload: { ok: false, error: 'Method not allowed' } };
  }

  // 1. Test Connection (health check only)
  if (action === 'test_connection') {
    if (!cfg.isConfigured) {
      return { statusCode: 200, payload: { success: false, message: 'Database is not configured on the server.' } };
    }
    try {
      const res = await fetch(`${cfg.url}/rest/v1/`, {
        method: 'GET',
        headers: buildSupabaseHeaders(cfg.key),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok || res.status === 200 || res.status === 404) {
        return { statusCode: 200, payload: { success: true, message: 'Connected to Supabase endpoint successfully.' } };
      }
      return { statusCode: 200, payload: { success: false, message: `Supabase returned HTTP ${res.status}` } };
    } catch (err) {
      return {
        statusCode: 200,
        payload: { success: false, message: formatServerError(err, 'Unable to reach Supabase endpoint right now.') },
      };
    }
  }

  // 2. Check if email exists (non-leaking boolean for signup check)
  if (action === 'check_email_exists') {
    const cleanEmail = normalizePlatformEmail(body?.email);
    if (!cleanEmail) {
      return { statusCode: 400, payload: { ok: false, exists: false } };
    }
    try {
      const lookup = await lookupSupabaseUserRow(cleanEmail);
      if (lookup.ok && lookup.row) {
        return { statusCode: 200, payload: { ok: true, exists: true } };
      }
    } catch {
      // fallback below
    }
    if (fallbackDbHelpers?.hasUser) {
      const existsLocal = Boolean(fallbackDbHelpers.hasUser(cleanEmail));
      return { statusCode: 200, payload: { ok: true, exists: existsLocal } };
    }
    return { statusCode: 200, payload: { ok: true, exists: false } };
  }

  // 3. Resolve Referrer Code for Signup Attribution (minimal safe fields only)
  if (action === 'resolve_referrer') {
    const cleanCode = String(body?.code || '').trim().toUpperCase();
    if (!cleanCode) {
      return { statusCode: 200, payload: { ok: true, referrer: null } };
    }
    const suffix = cleanCode.replace(/^VTM-/i, '').trim();
    try {
      if (suffix && /^\d{4,8}$/.test(suffix)) {
        const res = await sbFetch(
          `vtm_registered_users?account_number=like.*${encodeURIComponent(suffix)}&select=email,account_number&limit=5`,
          { method: 'GET', signal: AbortSignal.timeout(4500) }
        );
        if (res.ok) {
          const rows = await res.json().catch(() => []);
          if (Array.isArray(rows) && rows[0]?.email) {
            return {
              statusCode: 200,
              payload: {
                ok: true,
                referrer: {
                  email: String(rows[0].email).trim().toLowerCase(),
                  accountNumber: rows[0].account_number ? String(rows[0].account_number) : undefined,
                },
              },
            };
          }
        }
      }
      const refRes = await sbFetch(
        `vtm_referrals?referrer_code=ilike.${encodeURIComponent(cleanCode)}&select=referrer_email&limit=1`,
        { method: 'GET', signal: AbortSignal.timeout(4500) }
      );
      if (refRes.ok) {
        const refRows = await refRes.json().catch(() => []);
        if (Array.isArray(refRows) && refRows[0]?.referrer_email) {
          return {
            statusCode: 200,
            payload: {
              ok: true,
              referrer: { email: String(refRows[0].referrer_email).trim().toLowerCase() },
            },
          };
        }
      }
      if (suffix) {
        const prefixRes = await sbFetch(
          `vtm_registered_users?email=ilike.${encodeURIComponent(suffix.toLowerCase())}*&select=email,account_number&limit=5`,
          { method: 'GET', signal: AbortSignal.timeout(4500) }
        );
        if (prefixRes.ok) {
          const pRows = await prefixRes.json().catch(() => []);
          if (Array.isArray(pRows) && pRows[0]?.email) {
            return {
              statusCode: 200,
              payload: {
                ok: true,
                referrer: {
                  email: String(pRows[0].email).trim().toLowerCase(),
                  accountNumber: pRows[0].account_number ? String(pRows[0].account_number) : undefined,
                },
              },
            };
          }
        }
      }
    } catch {
      // ignore
    }
    return { statusCode: 200, payload: { ok: true, referrer: null } };
  }

  // 4. Server-Verified Login (never leaks password_hash)
  if (action === 'auth_login') {
    const cleanEmail = normalizePlatformEmail(body?.email);
    const password = String(body?.password || '');
    if (!cleanEmail || !password) {
      return { statusCode: 400, payload: { ok: false, error: 'Email and password are required.' } };
    }
    const { uid: adminUid } = getAdminEnvConfig();
    const startedAt = Date.now();

    let sbRow = null;
    let sbLookupOk = false;
    let sbErrorStatus = 0;
    let sbTimedOut = false;

    let lookup = await lookupSupabaseUserRow(cleanEmail, 5000);
    if (!lookup.ok && (lookup.timedOut || lookup.networkError) && cfg.isConfigured) {
      await new Promise((r) => setTimeout(r, 250));
      lookup = await lookupSupabaseUserRow(cleanEmail, 4000);
    }
    sbLookupOk = Boolean(lookup.ok);
    sbErrorStatus = lookup.status;
    sbRow = lookup.row;
    sbTimedOut = Boolean(lookup.timedOut);

    const fallbackUser = fallbackDbHelpers?.getUser?.(cleanEmail) || null;
    const fallbackPassword = fallbackDbHelpers?.getPassword?.(cleanEmail) || '';

    if (!sbRow && !fallbackUser) {
      if (!cfg.isConfigured) {
        return {
          statusCode: 503,
          payload: {
            ok: false,
            code: 'DATABASE_NOT_CONFIGURED',
            error: 'Server database connection is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY and redeploy.',
          },
        };
      }
      if (!sbLookupOk) {
        if (sbErrorStatus === 401 || sbErrorStatus === 403) {
          return {
            statusCode: 503,
            payload: {
              ok: false,
              code: 'DATABASE_AUTH_ERROR',
              error: `Database authentication failed (HTTP ${sbErrorStatus}). Verify SUPABASE_SERVICE_ROLE_KEY in your Production environment variables and trigger a fresh deploy.`,
            },
          };
        }
        if (sbTimedOut) {
          return {
            statusCode: 504,
            payload: {
              ok: false,
              code: 'DATABASE_TIMEOUT',
              error: 'Account verification timed out while connecting to the database. Please try again.',
            },
          };
        }
        return {
          statusCode: 503,
          payload: {
            ok: false,
            code: 'DATABASE_UNAVAILABLE',
            error: 'Unable to reach the account database right now. Please try again shortly.',
          },
        };
      }
      if (!cfg.isServiceRole) {
        return {
          statusCode: 503,
          payload: {
            ok: false,
            code: 'SERVICE_KEY_REQUIRED',
            error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY. Add it to your Production environment variables and redeploy.',
          },
        };
      }
      return {
        statusCode: 404,
        payload: { ok: false, code: 'ACCOUNT_NOT_FOUND', error: 'No registered account found for this email. Please create an account first.' },
      };
    }

    const rawStoredHash = sbRow ? String(sbRow.password_hash || '') : String(fallbackPassword || '');
    const verification = verifyPasswordAgainstStored(password, rawStoredHash);
    let passwordValid = verification.valid;
    const needsHashUpgrade = Boolean(sbRow && verification.needsUpgrade);

    if (!passwordValid && cfg.isConfigured && cfg.anonKey) {
      // Verify against Supabase Auth password grant within remaining request budget
      const remainingBudget = Math.max(1500, 9000 - (Date.now() - startedAt));
      try {
        const authRes = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: cfg.anonKey,
          },
          body: JSON.stringify({ email: cleanEmail, password }),
          signal: AbortSignal.timeout(Math.min(4000, remainingBudget)),
        });
        if (authRes.ok) {
          passwordValid = true;
        }
      } catch {
        // ignore
      }
    }

    if (!passwordValid) {
      return {
        statusCode: 401,
        payload: { ok: false, code: 'INVALID_CREDENTIALS', error: 'Invalid email or password. Please try again.' },
      };
    }

    const isAdmin = isMasterAdminEmail(cleanEmail) || sbRow?.role === 'admin' || fallbackUser?.role === 'admin';
    const profile = sbRow
      ? rowToUserProfile(sbRow, cleanEmail)
      : {
          ...fallbackUser,
          email: cleanEmail,
          id: isAdmin && isValidUuid(adminUid) ? adminUid : fallbackUser?.id || deterministicUuidFromEmail(cleanEmail),
          role: isAdmin ? 'admin' : fallbackUser?.role === 'marketer' ? 'marketer' : 'normal',
          isLoggedIn: true,
        };

    // Transparently upgrade legacy plaintext/uid-prefixed password_hash to scrypt on successful login
    if (needsHashUpgrade && cfg.isConfigured) {
      sbFetch(`vtm_registered_users?email=ilike.${encodeURIComponent(sbRow.email || cleanEmail)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password_hash: hashPasswordScrypt(password),
          last_login_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
    }

    // Keep fallback DB synchronized if needed (stored hashed)
    if (fallbackDbHelpers?.upsertUser && profile) {
      fallbackDbHelpers.upsertUser(profile, hashPasswordScrypt(password));
    }

    const sessionToken = signSessionToken(profile);
    return {
      statusCode: 200,
      payload: {
        ok: true,
        profile,
        sessionToken,
        quotaLimited: sbErrorStatus === 402 || sbErrorStatus === 429,
      },
    };
  }

  // 5. Server-Verified Registration (locks existing accounts/phones, prevents admin spoofing)
  if (action === 'auth_register') {
    const incomingProfile = body?.profile || {};
    const cleanEmail = normalizePlatformEmail(incomingProfile.email || body?.email);
    const password = String(body?.password || '');
    if (!cleanEmail || !password || password.length < 6) {
      return { statusCode: 400, payload: { ok: false, error: 'Valid email and password (min 6 characters) are required.' } };
    }
    const { uid: adminUid } = getAdminEnvConfig();
    const isAdmin = isMasterAdminEmail(cleanEmail);
    const regStartedAt = Date.now();

    let existingRow = null;
    try {
      const lookup = await lookupSupabaseUserRow(cleanEmail, 4500);
      existingRow = lookup.row;
    } catch {
      // ignore
    }

    if (existingRow) {
      const regPwdCheck = verifyPasswordAgainstStored(password, existingRow.password_hash);
      if (!regPwdCheck.valid) {
        return {
          statusCode: 409,
          payload: { ok: false, code: 'ACCOUNT_EXISTS', error: 'An account with this email already exists. Please sign in instead.' },
        };
      }
    }

    let authUid = isAdmin && isValidUuid(adminUid)
      ? adminUid
      : existingRow?.uid && isValidUuid(existingRow.uid)
      ? existingRow.uid
      : isValidUuid(incomingProfile.id)
      ? incomingProfile.id
      : deterministicUuidFromEmail(cleanEmail);

    if (!isAdmin && cfg.isConfigured && cfg.anonKey && !existingRow) {
      const remainingSignupBudget = Math.max(1500, 8500 - (Date.now() - regStartedAt));
      try {
        const signUpRes = await fetch(`${cfg.url}/auth/v1/signup`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: cfg.anonKey,
            Authorization: `Bearer ${cfg.anonKey}`,
          },
          body: JSON.stringify({
            email: cleanEmail,
            password,
            data: {
              display_name: incomingProfile.name,
              name: incomingProfile.name,
              phone: incomingProfile.phoneNumber,
              country_name: incomingProfile.countryName,
              account_number: incomingProfile.accountNumber,
              role: 'normal',
            },
          }),
          signal: AbortSignal.timeout(Math.min(4000, remainingSignupBudget)),
        });
        if (signUpRes.ok) {
          const signUpJson = await signUpRes.json().catch(() => null);
          const gotUid = signUpJson?.user?.id || signUpJson?.id;
          if (isValidUuid(gotUid)) {
            authUid = gotUid;
          }
        }
      } catch {
        // ignore
      }
    }

    const incomingPhone = String(incomingProfile.phoneNumber || incomingProfile.phone || '').trim();
    const existingPhone =
      existingRow?.phone_number && isValidRealPhone(existingRow.phone_number)
        ? String(existingRow.phone_number).trim()
        : '';
    const authoritativePhone =
      existingPhone || (isValidRealPhone(incomingPhone) ? incomingPhone : '');

    // Prevent arbitrary privilege escalation on registration
    const authoritativeRole = isAdmin || existingRow?.role === 'admin'
      ? 'admin'
      : existingRow?.role === 'marketer'
      ? 'marketer'
      : 'normal';

    const nowIso = new Date().toISOString();
    const hashedPassword = hashPasswordScrypt(password);
    const upsertRow = {
      email: cleanEmail,
      uid: authUid,
      password_hash: hashedPassword,
      name: String(incomingProfile.name || existingRow?.name || (isAdmin ? 'Admin' : 'Trader')).trim(),
      phone_number: authoritativePhone,
      country_code: String(incomingProfile.countryCode || existingRow?.country_code || '+1'),
      country_name: String(incomingProfile.countryName || existingRow?.country_name || 'United States'),
      account_number: String(incomingProfile.accountNumber || existingRow?.account_number || `${Math.floor(10000000 + Math.random() * 90000000)}`),
      role: authoritativeRole,
      last_login_at: nowIso,
      updated_at: nowIso,
    };

    try {
      const upsertRes = await sbFetch('vtm_registered_users?on_conflict=email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify(upsertRow),
        signal: AbortSignal.timeout(6000),
      });
      if (upsertRes.ok) {
        const savedRows = await upsertRes.json().catch(() => []);
        if (Array.isArray(savedRows) && savedRows[0]) {
          existingRow = savedRows[0];
        }
      }
    } catch {
      // ignore
    }

    const finalProfile = {
      id: existingRow?.uid && isValidUuid(existingRow.uid) ? existingRow.uid : authUid,
      name: upsertRow.name,
      email: cleanEmail,
      phoneNumber: authoritativePhone,
      phone: authoritativePhone,
      countryCode: upsertRow.country_code,
      countryName: upsertRow.country_name,
      accountNumber: upsertRow.account_number,
      role: authoritativeRole,
      isLoggedIn: true,
      isNewRegistration: !existingRow,
      createdAt: existingRow?.created_at ? new Date(existingRow.created_at).getTime() : Date.now(),
      referredByCode: incomingProfile.referredByCode || undefined,
    };

    if (fallbackDbHelpers?.upsertUser) {
      fallbackDbHelpers.upsertUser(finalProfile, hashedPassword);
    }

    const sessionToken = signSessionToken(finalProfile);
    return {
      statusCode: 200,
      payload: {
        ok: true,
        profile: finalProfile,
        sessionToken,
      },
    };
  }

  // =========================================================================
  // ALL REMAINING ACTIONS REQUIRE A VALID HMAC-SIGNED SESSION TOKEN
  // =========================================================================
  const session = verifySessionToken(authHeader);
  if (!session) {
    return {
      statusCode: 401,
      payload: { ok: false, code: 'UNAUTHORIZED', error: 'Valid signed session token required.' },
    };
  }

  const isSessionAdmin = session.role === 'admin' || isMasterAdminEmail(session.email);

  // 6. Server-side password verification for withdrawals (no password_hash sent to client)
  if (action === 'auth_verify_password') {
    const candidatePwd = String(body?.password || '').trim();
    if (!candidatePwd) {
      return { statusCode: 400, payload: { valid: false, error: 'Password is required.' } };
    }
    try {
      const lookup = await lookupSupabaseUserRow(session.email);
      const dbHash = lookup.row ? String(lookup.row.password_hash || '') : '';
      const fallbackPwd = fallbackDbHelpers?.getPassword?.(session.email) || '';
      const storedHash = dbHash || fallbackPwd;
      const check = verifyPasswordAgainstStored(candidatePwd, storedHash);
      if (check.valid) {
        return { statusCode: 200, payload: { valid: true } };
      }
      if (cfg.isConfigured && cfg.anonKey) {
        try {
          const authRes = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: cfg.anonKey,
            },
            body: JSON.stringify({ email: session.email, password: candidatePwd }),
            signal: AbortSignal.timeout(4000),
          });
          if (authRes.ok) {
            return { statusCode: 200, payload: { valid: true } };
          }
        } catch {
          // ignore
        }
      }
      return {
        statusCode: 200,
        payload: {
          valid: false,
          error: 'Account email and password do not match. Both accounts must use the exact same email and password.',
        },
      };
    } catch {
      return {
        statusCode: 503,
        payload: {
          valid: false,
          error: 'Unable to verify account credentials right now. Please try again.',
        },
      };
    }
  }

  // 7. Scoped Marketer/User Referral Dashboard Aggregation
  if (action === 'fetch_referral_dashboard') {
    const cleanEmail = session.email;
    const acceptedRaw = Array.isArray(body?.acceptedCodes) ? body.acceptedCodes : [];
    const uniqueCodes = Array.from(
      new Set(acceptedRaw.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean))
    );
    try {
      const selfLookup = await lookupSupabaseUserRow(cleanEmail);
      const referrerAccountNumber = selfLookup.row?.account_number
        ? String(selfLookup.row.account_number)
        : undefined;

      const codeSet = new Set(uniqueCodes);
      if (referrerAccountNumber) {
        const digits = referrerAccountNumber.replace(/\D/g, '');
        if (digits.length >= 4) codeSet.add(`VTM-${digits.slice(-6)}`);
      }
      const allCodes = Array.from(codeSet);
      const codeOrFilter = allCodes.map((c) => `referred_by_code.ilike.${encodeURIComponent(c)}`).join(',');

      const [regRefRes, actRes, tblRefRes, claimsRes, cloudStateRes, selfFinRes] = await Promise.all([
        codeOrFilter
          ? sbFetch(
              `vtm_registered_users?or=(${codeOrFilter})&select=uid,email,name,account_number,referred_by_code,created_at&limit=2000`,
              { method: 'GET', signal: AbortSignal.timeout(6000) }
            ).catch(() => null)
          : Promise.resolve(null),
        sbFetch(
          `user_activities?activity_type=in.(SIGNUP,REGISTRATION)&select=user_email,metadata,created_at&limit=3000`,
          { method: 'GET', signal: AbortSignal.timeout(6000) }
        ).catch(() => null),
        sbFetch(
          `vtm_referrals?referrer_email=ilike.${encodeURIComponent(cleanEmail)}&select=*&limit=2000`,
          { method: 'GET', signal: AbortSignal.timeout(5000) }
        ).catch(() => null),
        sbFetch(
          `vtm_referral_claims?referrer_email=ilike.${encodeURIComponent(cleanEmail)}&order=claimed_at.desc&select=*&limit=500`,
          { method: 'GET', signal: AbortSignal.timeout(5000) }
        ).catch(() => null),
        sbFetch(
          `vtm_cloud_states?user_email=ilike.${encodeURIComponent(cleanEmail)}&state_key=eq.STATE_REFERRALS&select=data&limit=1`,
          { method: 'GET', signal: AbortSignal.timeout(5000) }
        ).catch(() => null),
        sbFetch(
          `vtm_user_finances?user_email=ilike.${encodeURIComponent(cleanEmail)}&select=transactions&limit=5`,
          { method: 'GET', signal: AbortSignal.timeout(5000) }
        ).catch(() => null),
      ]);

      const regRows = regRefRes && regRefRes.ok ? await regRefRes.json().catch(() => []) : [];
      const allActRows = actRes && actRes.ok ? await actRes.json().catch(() => []) : [];
      const matchedActRows = Array.isArray(allActRows)
        ? allActRows.filter((a) => {
            const metaCode = String(a?.metadata?.referredByCode || '').trim().toUpperCase();
            return metaCode && codeSet.has(metaCode);
          })
        : [];
      const tblRows = tblRefRes && tblRefRes.ok ? await tblRefRes.json().catch(() => []) : [];
      const claimRows = claimsRes && claimsRes.ok ? await claimsRes.json().catch(() => []) : [];
      const csRows = cloudStateRes && cloudStateRes.ok ? await cloudStateRes.json().catch(() => []) : [];
      const selfFinRows = selfFinRes && selfFinRes.ok ? await selfFinRes.json().catch(() => []) : [];

      let cloudStateData = Array.isArray(csRows) && csRows[0]?.data ? csRows[0].data : null;
      if (!cloudStateData) {
        const legacyRefActRes = await sbFetch(
          `user_activities?user_email=ilike.${encodeURIComponent(cleanEmail)}&activity_type=eq.STATE_REFERRALS&order=created_at.desc&limit=1`,
          { method: 'GET', signal: AbortSignal.timeout(4000) }
        ).catch(() => null);
        if (legacyRefActRes && legacyRefActRes.ok) {
          const lrRows = await legacyRefActRes.json().catch(() => []);
          if (Array.isArray(lrRows) && lrRows[0]?.metadata?.data) {
            cloudStateData = lrRows[0].metadata.data;
          }
        }
      }

      const refEmailSet = new Set();
      if (Array.isArray(regRows)) regRows.forEach((r) => r?.email && refEmailSet.add(String(r.email).trim().toLowerCase()));
      matchedActRows.forEach((a) => a?.user_email && refEmailSet.add(String(a.user_email).trim().toLowerCase()));
      if (Array.isArray(tblRows)) tblRows.forEach((r) => r?.referred_email && refEmailSet.add(String(r.referred_email).trim().toLowerCase()));
      if (cloudStateData && Array.isArray(cloudStateData.referrals)) {
        cloudStateData.referrals.forEach((r) => r?.referredEmail && refEmailSet.add(String(r.referredEmail).trim().toLowerCase()));
      }
      refEmailSet.delete(cleanEmail);

      // Fetch ONLY deposit transactions for verified referred users
      const referredFinRows = [];
      const refEmails = Array.from(refEmailSet);
      for (let i = 0; i < refEmails.length; i += 35) {
        const chunk = refEmails.slice(i, i + 35);
        const inFilter = chunk.map((e) => `"${e.replace(/"/g, '')}"`).join(',');
        const finRes = await sbFetch(
          `vtm_user_finances?user_email=in.(${encodeURIComponent(inFilter)})&select=user_email,transactions,last_updated`,
          { method: 'GET', signal: AbortSignal.timeout(6000) }
        ).catch(() => null);
        if (finRes && finRes.ok) {
          const rows = await finRes.json().catch(() => []);
          if (Array.isArray(rows)) {
            rows.forEach((row) => {
              const depositTxs = Array.isArray(row?.transactions)
                ? row.transactions.filter((tx) => tx && tx.type === 'DEPOSIT')
                : [];
              referredFinRows.push({
                user_email: row.user_email,
                transactions: depositTxs,
                last_updated: row.last_updated,
              });
            });
          }
        }
      }

      return {
        statusCode: 200,
        payload: {
          ok: true,
          referrerAccountNumber,
          regRows: sanitizePublicPayload(regRows),
          actRows: sanitizePublicPayload(matchedActRows),
          tblRows: sanitizePublicPayload(tblRows),
          claimRows: sanitizePublicPayload(claimRows),
          cloudStateData: sanitizePublicPayload(cloudStateData),
          selfFinRows: sanitizePublicPayload(selfFinRows),
          referredFinRows: sanitizePublicPayload(referredFinRows),
        },
      };
    } catch (err) {
      return {
        statusCode: isTimeoutError(err) ? 504 : 500,
        payload: { ok: false, error: formatServerError(err, 'Referral fetch failed. Please try again.') },
      };
    }
  }

  // 8. Authenticated REST Proxy (action === 'rest')
  if (action === 'rest') {
    const rawPath = String(body?.path || '');
    const restMethod = String(body?.method || 'GET').toUpperCase();
    const { table, params } = parseTableAndQuery(rawPath);

    if (!ALLOWED_TABLES.has(table)) {
      return { statusCode: 403, payload: { ok: false, error: `Access to table '${table}' denied.` } };
    }

    const incomingHeaders = body?.headers && typeof body.headers === 'object' ? { ...body.headers } : {};
    delete incomingHeaders.apikey;
    delete incomingHeaders.Apikey;
    delete incomingHeaders.authorization;
    delete incomingHeaders.Authorization;

    let forwardBody = body?.body;
    if (typeof forwardBody === 'string' && forwardBody.trim()) {
      try {
        forwardBody = JSON.parse(forwardBody);
      } catch {
        // leave raw string if not JSON
      }
    }

    // Strict Non-Admin Row Isolation & Privilege Guard
    if (!isSessionAdmin) {
      const cleanSessionEmail = session.email;

      if (table === 'vtm_registered_users') {
        if (restMethod === 'GET') {
          params.set('email', `ilike.${cleanSessionEmail}`);
          params.delete('or');
        } else if (restMethod === 'POST' || restMethod === 'PATCH') {
          if (restMethod === 'PATCH') {
            params.set('email', `ilike.${cleanSessionEmail}`);
          }
          const existingPhone = await fetchExistingPhoneForEmail(cleanSessionEmail);
          const existingUserLookup = await lookupSupabaseUserRow(cleanSessionEmail).catch(() => ({ row: null }));
          const authoritativeRole = existingUserLookup.row?.role === 'marketer' ? 'marketer' : 'normal';
          forwardBody = enforceBodyOwnership(forwardBody, (row) => {
            if (restMethod === 'PATCH') {
              delete row.email;
            } else {
              row.email = cleanSessionEmail;
            }
            row.role = authoritativeRole;
            delete row.password_hash; // Use auth_register/change-password, not arbitrary raw patch
            if (existingPhone) {
              row.phone_number = existingPhone;
            } else if (row.phone_number && !isValidRealPhone(row.phone_number)) {
              delete row.phone_number;
            }
            return row;
          });
        } else {
          return { statusCode: 403, payload: { ok: false, error: 'Forbidden operation on users table.' } };
        }
      } else if (table === 'vtm_user_finances') {
        const cleanUid = session.uid;
        const safeOrFilter = `(user_email.ilike.${cleanSessionEmail},user_key.eq.${cleanUid},user_key.eq.${cleanSessionEmail})`;
        if (restMethod === 'GET' || restMethod === 'PATCH' || restMethod === 'DELETE') {
          params.delete('user_email');
          params.delete('user_key');
          params.set('or', safeOrFilter);
        }
        if (restMethod === 'POST' || restMethod === 'PATCH') {
          let existingRow = null;
          try {
            const exRes = await sbFetch(
              `vtm_user_finances?or=${encodeURIComponent(safeOrFilter)}&select=user_key,wallet_balance,accounts,transactions,last_updated&order=last_updated.desc&limit=1`,
              { method: 'GET', signal: AbortSignal.timeout(4000) }
            );
            if (exRes.ok) {
              const exRows = await exRes.json().catch(() => []);
              if (Array.isArray(exRows) && exRows.length > 0) existingRow = exRows[0];
            }
          } catch {}

          const rowsToValidate = Array.isArray(forwardBody) ? forwardBody : [forwardBody];
          const validatedRows = [];
          for (const rawRow of rowsToValidate) {
            if (!rawRow || typeof rawRow !== 'object') continue;
            const check = await validateAndSanitizeClientFinancialMutation({
              email: cleanSessionEmail,
              incomingState: rawRow,
              existingFinRow: existingRow,
              isSessionAdmin: false,
              sbFetchFn: sbFetch,
            });
            if (!check.ok) {
              return { statusCode: check.statusCode || 403, payload: { ok: false, error: check.error } };
            }
            const cleanRow = { ...check.sanitizedState, user_email: cleanSessionEmail };
            if (restMethod === 'POST') {
              if (!cleanRow.user_key || (cleanRow.user_key !== cleanUid && cleanRow.user_key !== cleanSessionEmail)) {
                cleanRow.user_key = cleanUid || cleanSessionEmail;
              }
            } else {
              delete cleanRow.user_key; // Never mutate PK user_key across multi-row PATCH (prevents 23505 vtm_user_finances_pkey)
            }
            validatedRows.push(cleanRow);
          }
          forwardBody = Array.isArray(forwardBody) ? validatedRows : validatedRows[0];
        }
      } else if (USER_EMAIL_SCOPED_TABLES.has(table)) {
        if (restMethod === 'GET' || restMethod === 'PATCH' || restMethod === 'DELETE') {
          params.delete('or');
          params.set('user_email', `ilike.${cleanSessionEmail}`);
        }
        if (restMethod === 'POST' || restMethod === 'PATCH') {
          const rowsToCheck = Array.isArray(forwardBody) ? forwardBody : [forwardBody];
          for (const row of rowsToCheck) {
            if (!row || typeof row !== 'object') continue;
            if (table === 'user_activities') {
              const actType = String(row.activity_type || '').toUpperCase();
              const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
              if (actType === 'PAYHERO_WEBHOOK') {
                return { statusCode: 403, payload: { ok: false, error: 'PAYHERO_WEBHOOK records are server-only.' } };
              }
              if (actType === 'DEPOSIT' && String(meta.status || '').toUpperCase() === 'COMPLETED') {
                const depRef = String(meta.payheroReference || meta.reference || '').trim();
                if (/^Instant Deposit$/i.test(String(meta.method || '')) || !isValidServerTxReference(depRef)) {
                  return { statusCode: 403, payload: { ok: false, error: 'Completed deposits require verified payment reference.' } };
                }
              }
              if (actType === 'WITHDRAWAL' && !isValidServerTxReference(meta.reference)) {
                return { statusCode: 400, payload: { ok: false, error: 'Withdrawal activity requires a valid reference.' } };
              }
            } else if (table === 'vtm_cloud_states' && String(row.state_key || '') === 'STATE_FINANCIALS') {
              let existingRow = null;
              try {
                const exRes = await sbFetch(
                  `vtm_user_finances?user_email=ilike.${encodeURIComponent(cleanSessionEmail)}&select=wallet_balance,accounts,transactions&order=last_updated.desc&limit=1`,
                  { method: 'GET', signal: AbortSignal.timeout(4000) }
                );
                if (exRes.ok) {
                  const exRows = await exRes.json().catch(() => []);
                  if (Array.isArray(exRows) && exRows.length > 0) existingRow = exRows[0];
                }
              } catch {}
              const check = await validateAndSanitizeClientFinancialMutation({
                email: cleanSessionEmail,
                incomingState: row.data || {},
                existingFinRow: existingRow,
                isSessionAdmin: false,
                sbFetchFn: sbFetch,
              });
              if (!check.ok) {
                return { statusCode: check.statusCode || 403, payload: { ok: false, error: check.error } };
              }
              row.data = check.sanitizedState;
            }
          }
          forwardBody = enforceBodyOwnership(forwardBody, (row) => {
            row.user_email = cleanSessionEmail;
            return row;
          });
        }
      } else if (table === 'vtm_referrals') {
        if (restMethod === 'GET' || restMethod === 'PATCH' || restMethod === 'DELETE') {
          params.set('or', `(referrer_email.ilike.${cleanSessionEmail},referred_email.ilike.${cleanSessionEmail})`);
        }
        if (restMethod === 'POST' || restMethod === 'PATCH') {
          const checkOwnership = (row) => {
            const r1 = normalizePlatformEmail(row.referrer_email);
            const r2 = normalizePlatformEmail(row.referred_email);
            if (r1 !== cleanSessionEmail && r2 !== cleanSessionEmail) {
              row.referrer_email = cleanSessionEmail;
            }
            return row;
          };
          forwardBody = enforceBodyOwnership(forwardBody, checkOwnership);
        }
      } else if (table === 'vtm_referral_claims' || table === 'vtm_referral_commissions') {
        if (restMethod === 'GET' || restMethod === 'PATCH' || restMethod === 'DELETE') {
          params.set('referrer_email', `ilike.${cleanSessionEmail}`);
        }
        if (restMethod === 'POST' || restMethod === 'PATCH') {
          forwardBody = enforceBodyOwnership(forwardBody, (row) => {
            if (table === 'vtm_referral_commissions' && normalizePlatformEmail(row.referred_email) === cleanSessionEmail) {
              return row;
            }
            row.referrer_email = cleanSessionEmail;
            return row;
          });
        }
      }
    } else {
      // Admin: STILL protect existing phone_number immutability on vtm_registered_users writes
      if (table === 'vtm_registered_users' && (restMethod === 'POST' || restMethod === 'PATCH')) {
        const targetEmail =
          (Array.isArray(forwardBody) ? forwardBody[0]?.email : forwardBody?.email) ||
          (params.get('email') || '').replace(/^(eq|ilike)\./i, '');
        if (targetEmail && !Array.isArray(forwardBody)) {
          const existingPhone = await fetchExistingPhoneForEmail(targetEmail);
          if (existingPhone && forwardBody && typeof forwardBody === 'object') {
            forwardBody = { ...forwardBody, phone_number: existingPhone };
          }
        }
      }
    }

    const qs = params.toString();
    const targetPath = qs ? `${table}?${qs}` : table;

    try {
      const fetchInit = {
        method: restMethod,
        headers: incomingHeaders,
        signal: AbortSignal.timeout(9000),
      };
      if (restMethod !== 'GET' && restMethod !== 'HEAD' && forwardBody !== undefined) {
        fetchInit.body = typeof forwardBody === 'string' ? forwardBody : JSON.stringify(forwardBody);
      }
      const res = await sbFetch(targetPath, fetchInit);
      const rawText = await res.text();
      let data = null;
      if (rawText) {
        try {
          data = sanitizePublicPayload(JSON.parse(rawText));
        } catch {
          data = rawText;
        }
      }
      return {
        statusCode: res.status,
        payload: data,
        raw: typeof data === 'string' ? data : undefined,
      };
    } catch (err) {
      return {
        statusCode: isTimeoutError(err) ? 504 : 502,
        payload: { ok: false, error: formatServerError(err, 'Unable to reach Supabase gateway.') },
      };
    }
  }

  // 9. Authoritative Admin Role Update (persists directly to vtm_registered_users & verifies result)
  if (action === 'admin_update_user_role') {
    if (!isSessionAdmin) {
      return {
        statusCode: 403,
        payload: { ok: false, error: 'Administrator privileges required to update user roles.' },
      };
    }

    const cleanEmail = normalizePlatformEmail(body?.email);
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { statusCode: 400, payload: { ok: false, error: 'Valid user email is required.' } };
    }

    const requestedRole = String(body?.role || '').trim().toLowerCase();
    const safeRole = isMasterAdminEmail(cleanEmail)
      ? 'admin'
      : requestedRole === 'admin'
      ? 'admin'
      : requestedRole === 'marketer'
      ? 'marketer'
      : 'normal';

    if (!cfg.isConfigured || !cfg.isServiceRole) {
      return {
        statusCode: 503,
        payload: {
          ok: false,
          error: 'Server database connection or service role key is not configured.',
        },
      };
    }

    const nowIso = new Date().toISOString();
    try {
      const patchRes = await sbFetch(
        `vtm_registered_users?email=ilike.${encodeURIComponent(cleanEmail)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
          },
          body: JSON.stringify({
            role: safeRole,
            updated_at: nowIso,
          }),
          signal: AbortSignal.timeout(7000),
        }
      );

      if (!patchRes.ok) {
        const errText = await patchRes.text().catch(() => '');
        return {
          statusCode: patchRes.status || 502,
          payload: {
            ok: false,
            error: `Database role update failed (HTTP ${patchRes.status})${errText ? `: ${errText.slice(0, 160)}` : ''}`,
          },
        };
      }

      const patchedRows = await patchRes.json().catch(() => []);
      if (Array.isArray(patchedRows) && patchedRows.length > 0) {
        const syncedProfile = rowToUserProfile(patchedRows[0], cleanEmail);
        if (fallbackDbHelpers?.upsertUser) {
          fallbackDbHelpers.upsertUser(syncedProfile);
        }
        return {
          statusCode: 200,
          payload: {
            ok: true,
            email: cleanEmail,
            role: syncedProfile.role,
            user: syncedProfile,
          },
        };
      }

      // Row didn't exist yet in vtm_registered_users (e.g. migrated from vtm_user_finances) — insert full row
      const fallbackName = String(body?.name || cleanEmail.split('@')[0]).trim() || 'Trader';
      const fallbackAccountNum =
        String(body?.accountNumber || '').trim() ||
        String(Math.floor(10000000 + Math.random() * 90000000));
      const insertRes = await sbFetch('vtm_registered_users?on_conflict=email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify({
          email: cleanEmail,
          uid: deterministicUuidFromEmail(cleanEmail),
          name: fallbackName,
          phone_number: '',
          country_code: '+44',
          country_name: 'United Kingdom',
          account_number: fallbackAccountNum,
          role: safeRole,
          created_at: nowIso,
          updated_at: nowIso,
        }),
        signal: AbortSignal.timeout(7000),
      });

      if (!insertRes.ok) {
        const insErr = await insertRes.text().catch(() => '');
        return {
          statusCode: insertRes.status || 502,
          payload: {
            ok: false,
            error: `Database role upsert failed (HTTP ${insertRes.status})${insErr ? `: ${insErr.slice(0, 160)}` : ''}`,
          },
        };
      }

      const insertedRows = await insertRes.json().catch(() => []);
      const syncedProfile =
        Array.isArray(insertedRows) && insertedRows[0]
          ? rowToUserProfile(insertedRows[0], cleanEmail)
          : {
              id: deterministicUuidFromEmail(cleanEmail),
              email: cleanEmail,
              name: fallbackName,
              accountNumber: fallbackAccountNum,
              role: safeRole,
              isLoggedIn: false,
              createdAt: Date.now(),
            };

      if (fallbackDbHelpers?.upsertUser) {
        fallbackDbHelpers.upsertUser(syncedProfile);
      }

      return {
        statusCode: 200,
        payload: {
          ok: true,
          email: cleanEmail,
          role: syncedProfile.role,
          user: syncedProfile,
        },
      };
    } catch (err) {
      return {
        statusCode: isTimeoutError(err) ? 504 : 502,
        payload: { ok: false, error: formatServerError(err, 'Unable to update user role in database.') },
      };
    }
  }

  // 10. Server-side Compacted Admin Cloud States Page (avoids transferring multi-MB trade history JSONB over Netlify)
  if (action === 'admin_cloud_states_page') {
    if (!isSessionAdmin) {
      return {
        statusCode: 403,
        payload: { ok: false, error: 'Administrator privileges required.' },
      };
    }
    if (!cfg.isConfigured || !cfg.isServiceRole) {
      return {
        statusCode: 503,
        payload: {
          ok: false,
          error: cfg.isConfigured
            ? 'SUPABASE_SERVICE_ROLE_KEY is required on the server.'
            : 'Database is not configured on the server.',
        },
      };
    }

    const safeOffset = Math.max(0, Math.min(50000, Math.trunc(Number(body?.offset || 0))));
    const safeLimit = Math.max(10, Math.min(100, Math.trunc(Number(body?.limit || 50))));

    try {
      const res = await sbFetch(
        `vtm_cloud_states?state_key=in.(STATE_TRADES,STATE_BOTS,STATE_REFERRALS)&select=user_email,state_key,data&order=user_email.asc,state_key.asc&limit=${safeLimit}&offset=${safeOffset}`,
        { method: 'GET', signal: AbortSignal.timeout(8500) }
      );

      if (res.status === 404) {
        return {
          statusCode: 200,
          payload: { ok: true, missingTable: true, rowCount: 0, hasMore: false, rows: [] },
        };
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          statusCode: res.status || 502,
          payload: {
            ok: false,
            error: `vtm_cloud_states query failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 160)}` : ''}`,
          },
        };
      }

      const rawRows = await res.json().catch(() => null);
      if (!Array.isArray(rawRows)) {
        return {
          statusCode: 502,
          payload: { ok: false, error: 'Invalid response format from vtm_cloud_states.' },
        };
      }

      const compactRows = rawRows
        .filter((r) => r && r.user_email && r.data && typeof r.data === 'object')
        .map((r) => {
          const email = String(r.user_email).trim().toLowerCase();
          const stateKey = String(r.state_key || '');
          const data = r.data;

          if (stateKey === 'STATE_TRADES') {
            return {
              user_email: email,
              state_key: stateKey,
              data: {
                positions: Array.isArray(data.positions)
                  ? data.positions.slice(0, 500).map((p) => ({ id: p?.id, ticket: p?.ticket }))
                  : [],
                closedTrades: Array.isArray(data.closedTrades)
                  ? data.closedTrades.slice(0, 5000).map((c) => ({ id: c?.id, ticket: c?.ticket }))
                  : [],
              },
            };
          }

          if (stateKey === 'STATE_BOTS') {
            return {
              user_email: email,
              state_key: stateKey,
              data: {
                botTrades: Array.isArray(data.botTrades)
                  ? data.botTrades
                      .filter((t) => t && t.status === 'OPEN')
                      .slice(0, 500)
                      .map((t) => ({
                        id: t.id,
                        ticket: t.ticket,
                        status: 'OPEN',
                        openTime: t.openTime,
                        botRunId: t.botRunId,
                        botId: t.botId,
                        botName: t.botName,
                      }))
                  : [],
                deletedBotIds: Array.isArray(data.deletedBotIds) ? data.deletedBotIds.slice(0, 500) : [],
                deletedBotMap:
                  data.deletedBotMap && typeof data.deletedBotMap === 'object' ? data.deletedBotMap : {},
              },
            };
          }

          if (stateKey === 'STATE_REFERRALS') {
            return {
              user_email: email,
              state_key: stateKey,
              data: {
                referralCode: data.referralCode,
                referrals: Array.isArray(data.referrals) ? data.referrals.slice(0, 1000) : [],
              },
            };
          }

          return { user_email: email, state_key: stateKey, data };
        });

      return {
        statusCode: 200,
        payload: {
          ok: true,
          rowCount: rawRows.length,
          hasMore: rawRows.length >= safeLimit,
          rows: compactRows,
        },
      };
    } catch (err) {
      return {
        statusCode: isTimeoutError(err) ? 504 : 502,
        payload: { ok: false, error: formatServerError(err, 'vtm_cloud_states query timed out') },
      };
    }
  }

  // 11. Server-side Compacted Admin Activities Page (strips oversized unused metadata fields)
  if (action === 'admin_activities_page') {
    if (!isSessionAdmin) {
      return {
        statusCode: 403,
        payload: { ok: false, error: 'Administrator privileges required.' },
      };
    }
    if (!cfg.isConfigured || !cfg.isServiceRole) {
      return {
        statusCode: 503,
        payload: {
          ok: false,
          error: cfg.isConfigured
            ? 'SUPABASE_SERVICE_ROLE_KEY is required on the server.'
            : 'Database is not configured on the server.',
        },
      };
    }

    const safeOffset = Math.max(0, Math.min(100000, Math.trunc(Number(body?.offset || 0))));
    const safeLimit = Math.max(25, Math.min(400, Math.trunc(Number(body?.limit || 250))));

    try {
      const res = await sbFetch(
        `user_activities?select=id,user_email,activity_type,description,metadata,created_at&activity_type=in.(SIGNUP,REGISTRATION,DEPOSIT,DEPOSIT_CRYPTO_PENDING,ACCOUNT_CREATED,OPEN_ACCOUNT,ACCOUNT_DELETED,STATE_REFERRALS)&order=created_at.desc,id.desc&limit=${safeLimit}&offset=${safeOffset}`,
        { method: 'GET', signal: AbortSignal.timeout(8500) }
      );

      if (res.status === 404) {
        return {
          statusCode: 200,
          payload: { ok: true, missingTable: true, rowCount: 0, hasMore: false, rows: [] },
        };
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          statusCode: res.status || 502,
          payload: {
            ok: false,
            error: `user_activities query failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 160)}` : ''}`,
          },
        };
      }

      const rawRows = await res.json().catch(() => null);
      if (!Array.isArray(rawRows)) {
        return {
          statusCode: 502,
          payload: { ok: false, error: 'Invalid response format from user_activities.' },
        };
      }

      const slimRows = rawRows.map((act) => {
        const m = act?.metadata && typeof act.metadata === 'object' ? act.metadata : {};
        const slimMeta = {};
        if (m.referredByCode) slimMeta.referredByCode = m.referredByCode;
        if (m.silent !== undefined) slimMeta.silent = m.silent;
        if (m.accountNumber) slimMeta.accountNumber = m.accountNumber;
        if (m.type) slimMeta.type = m.type;
        if (m.tier) slimMeta.tier = m.tier;
        if (m.balance !== undefined) slimMeta.balance = m.balance;
        if (m.currency) slimMeta.currency = m.currency;
        if (m.leverage) slimMeta.leverage = m.leverage;
        if (m.amountUsd !== undefined) slimMeta.amountUsd = m.amountUsd;
        if (m.amount !== undefined) slimMeta.amount = m.amount;
        if (m.status) slimMeta.status = m.status;
        if (m.targetAccount) slimMeta.targetAccount = m.targetAccount;
        if (m.method) slimMeta.method = m.method;
        if (m.id) slimMeta.id = m.id;
        if (m.reference) slimMeta.reference = m.reference;
        if (m.payheroReference) slimMeta.payheroReference = m.payheroReference;
        if (m.checkoutRequestId) slimMeta.checkoutRequestId = m.checkoutRequestId;
        if (m.checkoutId) slimMeta.checkoutId = m.checkoutId;
        if (m.externalReference) slimMeta.externalReference = m.externalReference;
        if (m.mpesaReceiptNumber) slimMeta.mpesaReceiptNumber = m.mpesaReceiptNumber;
        if (m.details) slimMeta.details = String(m.details).slice(0, 180);
        if (act?.activity_type === 'STATE_REFERRALS' && m.data) slimMeta.data = m.data;

        return {
          id: act?.id,
          user_email: act?.user_email,
          activity_type: act?.activity_type,
          description: act?.description ? String(act.description).slice(0, 180) : undefined,
          metadata: slimMeta,
          created_at: act?.created_at,
        };
      });

      return {
        statusCode: 200,
        payload: {
          ok: true,
          rowCount: rawRows.length,
          hasMore: rawRows.length >= safeLimit,
          rows: slimRows,
        },
      };
    } catch (err) {
      return {
        statusCode: isTimeoutError(err) ? 504 : 502,
        payload: { ok: false, error: formatServerError(err, 'user_activities query timed out') },
      };
    }
  }

  return { statusCode: 400, payload: { ok: false, error: `Unknown action '${action}'` } };
}
