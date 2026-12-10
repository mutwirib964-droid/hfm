import fs from 'fs';
import path from 'path';
import {
  getSupabaseServerConfig,
  buildSupabaseHeaders,
  normalizePlatformEmail,
} from './supabaseProxy.mjs';

export const MAX_FAILED_DEPOSIT_ATTEMPTS = 4;
export const DEPOSIT_SUSPENSION_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours
export const DEPOSIT_SUSPENSION_STATE_KEY = 'DEPOSIT_SUSPENSION';
const STALE_PENDING_ATTEMPT_MS = 95 * 1000; // 95s -> PayHero STK prompt expires in ~60s
const PROCESSED_OUTCOMES_LIMIT = 40;
const PENDING_INITIATIONS_LIMIT = 15;

// Authoritative in-process cache + reference owner index + per-email async mutex
const memorySuspensionStates = new Map();
const referenceOwnerMap = new Map();
const emailLocks = new Map();

function withEmailLock(emailKey, fn) {
  const prev = emailLocks.get(emailKey) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => fn());
  emailLocks.set(emailKey, next);
  next.finally(() => {
    if (emailLocks.get(emailKey) === next) {
      emailLocks.delete(emailKey);
    }
  });
  return next;
}

function cleanEmailOrEmpty(rawEmail) {
  const normalized = normalizePlatformEmail(rawEmail);
  return normalized && normalized.includes('@') ? normalized : '';
}

function normalizeKeys(keys) {
  if (!Array.isArray(keys)) {
    return keys ? [String(keys).trim()].filter(Boolean) : [];
  }
  return Array.from(
    new Set(
      keys
        .map((k) => (k !== undefined && k !== null ? String(k).trim() : ''))
        .filter((k) => Boolean(k) && k !== 'undefined' && k !== 'null')
    )
  );
}

function getDepositDayKey(ts = Date.now()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
}

function createEmptyState(nowMs = Date.now()) {
  return {
    failedAttempts: 0,
    attemptDateKey: getDepositDayKey(nowMs),
    suspendedAt: null,
    suspendedUntil: null,
    lastFailedAt: null,
    lastCompletedAt: null,
    lastResetAt: 0,
    processedOutcomes: [],
    pendingInitiations: [],
    updatedAt: 0,
  };
}

function normalizeStoredState(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyState();
  const fallbackTs = Number(raw.lastFailedAt || raw.updatedAt || Date.now());
  return {
    failedAttempts: Math.max(0, Number(raw.failedAttempts) || 0),
    attemptDateKey:
      typeof raw.attemptDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.attemptDateKey)
        ? raw.attemptDateKey
        : getDepositDayKey(fallbackTs),
    suspendedAt: raw.suspendedAt ? Number(raw.suspendedAt) : null,
    suspendedUntil: raw.suspendedUntil ? Number(raw.suspendedUntil) : null,
    lastFailedAt: raw.lastFailedAt ? Number(raw.lastFailedAt) : null,
    lastCompletedAt: raw.lastCompletedAt ? Number(raw.lastCompletedAt) : null,
    lastResetAt: Number(raw.lastResetAt) || 0,
    processedOutcomes: Array.isArray(raw.processedOutcomes)
      ? raw.processedOutcomes
          .filter((entry) => entry && Array.isArray(entry.keys) && entry.outcome)
          .slice(0, PROCESSED_OUTCOMES_LIMIT)
      : [],
    pendingInitiations: Array.isArray(raw.pendingInitiations)
      ? raw.pendingInitiations
          .filter((entry) => entry && Array.isArray(entry.keys) && Number(entry.initiatedAt) > 0)
          .slice(0, PENDING_INITIATIONS_LIMIT)
      : [],
    updatedAt: Number(raw.updatedAt) || 0,
  };
}

/**
 * Formats suspension countdown cleanly so:
 * - At 24h left: "You're suspended, try again after 24 hours"
 * - At 2h left: "You're suspended, try again after 2 hours"
 * - Under 1h: "You're suspended, try again after X minutes"
 */
export function formatDepositSuspensionInfo(state, nowMs = Date.now()) {
  const s = state || createEmptyState(nowMs);
  const todayKey = getDepositDayKey(nowMs);
  const suspendedUntil = s.suspendedUntil ? Number(s.suspendedUntil) : null;
  const suspendedAt = s.suspendedAt ? Number(s.suspendedAt) : null;
  const isSuspended = Boolean(suspendedUntil && suspendedUntil > nowMs);
  const isNewDayWithoutSuspension = !isSuspended && Boolean(s.attemptDateKey && s.attemptDateKey !== todayKey);
  const failedAttempts = isNewDayWithoutSuspension ? 0 : Math.max(0, Number(s.failedAttempts) || 0);

  if (!isSuspended) {
    return {
      suspended: false,
      failedAttempts,
      attemptDateKey: todayKey,
      maxAttempts: MAX_FAILED_DEPOSIT_ATTEMPTS,
      remainingAttempts: Math.max(0, MAX_FAILED_DEPOSIT_ATTEMPTS - failedAttempts),
      remainingMs: 0,
      suspendedAt: null,
      suspendedUntil: null,
      tryAgainAfterText: '',
      countdownText: '',
      message: '',
    };
  }

  const remainingMs = Math.max(0, suspendedUntil - nowMs);
  const totalSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
  const hoursPart = Math.floor(totalSeconds / 3600);
  const minutesPart = Math.floor((totalSeconds % 3600) / 60);
  const secondsPart = totalSeconds % 60;

  let tryAgainAfterText = '';
  if (remainingMs > 60 * 60 * 1000) {
    const roundedHours = Math.min(24, Math.ceil(remainingMs / (60 * 60 * 1000)));
    tryAgainAfterText = `${roundedHours} ${roundedHours === 1 ? 'hour' : 'hours'}`;
  } else if (remainingMs > 59 * 60 * 1000) {
    tryAgainAfterText = '1 hour';
  } else {
    const mins = Math.max(1, Math.ceil(remainingMs / 60000));
    tryAgainAfterText = `${mins} ${mins === 1 ? 'minute' : 'minutes'}`;
  }

  const countdownText = `${String(hoursPart).padStart(2, '0')}h ${String(minutesPart).padStart(2, '0')}m ${String(secondsPart).padStart(2, '0')}s`;
  const message = `You're suspended, try again after ${tryAgainAfterText}.`;

  return {
    suspended: true,
    failedAttempts: Math.max(MAX_FAILED_DEPOSIT_ATTEMPTS, failedAttempts),
    attemptDateKey: s.attemptDateKey || todayKey,
    maxAttempts: MAX_FAILED_DEPOSIT_ATTEMPTS,
    remainingAttempts: 0,
    remainingMs,
    suspendedAt,
    suspendedUntil,
    tryAgainAfterText,
    countdownText,
    message,
  };
}

function getDiskStorePath() {
  const cwdCandidate = path.resolve(process.cwd(), '.deposit-suspension-store.json');
  try {
    if (fs.existsSync(cwdCandidate)) return cwdCandidate;
    fs.accessSync(process.cwd(), fs.constants.W_OK);
    return cwdCandidate;
  } catch {
    return '/tmp/.deposit-suspension-store.json';
  }
}

function readSuspensionStateFromDisk(cleanEmail) {
  if (!cleanEmail) return null;
  try {
    const filePath = getDiskStorePath();
    if (!fs.existsSync(filePath)) return null;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (raw && typeof raw === 'object' && raw[cleanEmail]) {
      return normalizeStoredState(raw[cleanEmail]);
    }
  } catch {}
  return null;
}

function saveSuspensionStateToDisk(cleanEmail, state) {
  if (!cleanEmail) return;
  try {
    const filePath = getDiskStorePath();
    let store = {};
    if (fs.existsSync(filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        if (parsed && typeof parsed === 'object') store = parsed;
      } catch {}
    }
    store[cleanEmail] = state;
    fs.writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf-8');
  } catch {}
}

async function fetchSuspensionStateFromSupabase(cleanEmail) {
  if (!cleanEmail) return null;
  const { url, key } = getSupabaseServerConfig();
  if (!url || !key) return null;

  try {
    const res = await fetch(
      `${url}/rest/v1/vtm_cloud_states?user_email=ilike.${encodeURIComponent(
        cleanEmail
      )}&state_key=eq.${encodeURIComponent(DEPOSIT_SUSPENSION_STATE_KEY)}&select=data,updated_at&order=updated_at.desc&limit=1`,
      {
        method: 'GET',
        headers: buildSupabaseHeaders(key, { Accept: 'application/json' }),
        signal: AbortSignal.timeout(3000),
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length > 0 && rows[0]?.data) {
      return normalizeStoredState(rows[0].data);
    }
  } catch {}
  return null;
}

async function saveSuspensionStateToSupabase(cleanEmail, state) {
  if (!cleanEmail) return;
  saveSuspensionStateToDisk(cleanEmail, state);
  const { url, key } = getSupabaseServerConfig();
  if (!url || !key) return;

  try {
    await fetch(`${url}/rest/v1/vtm_cloud_states?on_conflict=user_email,state_key`, {
      method: 'POST',
      headers: buildSupabaseHeaders(key, {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify({
        user_email: cleanEmail,
        state_key: DEPOSIT_SUSPENSION_STATE_KEY,
        data: state,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(3500),
    });
  } catch {}
}

function mergeStates(memState, remoteState) {
  if (!memState && !remoteState) return createEmptyState();
  if (!memState) return normalizeStoredState(remoteState);
  if (!remoteState) return normalizeStoredState(memState);

  const m = normalizeStoredState(memState);
  const r = normalizeStoredState(remoteState);
  const newest = r.updatedAt >= m.updatedAt ? r : m;
  const older = r.updatedAt >= m.updatedAt ? m : r;
  const nowMs = Date.now();
  const latestResetAt = Math.max(m.lastResetAt || 0, r.lastResetAt || 0);

  // If a reset (COMPLETED deposit or 24h expiry) occurred more recently than `older`,
  // never resurrect `older`'s failure counts or suspension timestamp.
  if (latestResetAt > older.updatedAt) {
    return {
      ...newest,
      lastResetAt: latestResetAt,
    };
  }

  // Merge processed outcomes & pending initiations without duplicating keys
  const mergedOutcomes = [...newest.processedOutcomes];
  for (const entry of older.processedOutcomes) {
    const alreadyExists = mergedOutcomes.some(
      (e) => e.outcome === entry.outcome && e.keys.some((k) => entry.keys.includes(k))
    );
    if (!alreadyExists) mergedOutcomes.push(entry);
  }

  const mergedPending = [...newest.pendingInitiations];
  for (const entry of older.pendingInitiations) {
    if (Number(entry.initiatedAt) <= latestResetAt) continue;
    const alreadyResolved = mergedOutcomes.some((o) => o.keys.some((k) => entry.keys.includes(k)));
    const alreadyPending = mergedPending.some((p) => p.keys.some((k) => entry.keys.includes(k)));
    if (!alreadyResolved && !alreadyPending) mergedPending.push(entry);
  }

  const activeNewestUntil = newest.suspendedUntil && newest.suspendedUntil > nowMs ? newest.suspendedUntil : null;
  const activeOlderUntil = older.suspendedUntil && older.suspendedUntil > nowMs ? older.suspendedUntil : null;
  const suspendedUntil =
    activeNewestUntil && activeOlderUntil
      ? Math.max(activeNewestUntil, activeOlderUntil)
      : activeNewestUntil || activeOlderUntil || null;

  return {
    ...newest,
    lastResetAt: latestResetAt,
    failedAttempts: Math.max(newest.failedAttempts, older.failedAttempts),
    suspendedAt: suspendedUntil ? (newest.suspendedAt || older.suspendedAt || null) : null,
    suspendedUntil,
    processedOutcomes: mergedOutcomes.slice(0, PROCESSED_OUTCOMES_LIMIT),
    pendingInitiations: mergedPending.slice(0, PENDING_INITIATIONS_LIMIT),
    updatedAt: Math.max(newest.updatedAt, older.updatedAt),
  };
}

function applyOutcomeToState(state, keys, outcome, eventTimeMs) {
  const nowMs = Date.now();
  const todayKey = getDepositDayKey(nowMs);
  const cleanKeys = normalizeKeys(keys);
  const ts = Number(eventTimeMs) > 0 ? Number(eventTimeMs) : nowMs;
  const next = normalizeStoredState(state);

  // If previous suspension already expired cleanly, clear stale failure counts first
  if (next.suspendedUntil && nowMs >= next.suspendedUntil) {
    next.failedAttempts = 0;
    next.attemptDateKey = todayKey;
    next.suspendedAt = null;
    next.suspendedUntil = null;
    next.lastResetAt = nowMs;
  } else if ((!next.suspendedUntil || nowMs >= next.suspendedUntil) && next.attemptDateKey !== todayKey) {
    // New day resets daily attempt counter to zero
    next.failedAttempts = 0;
    next.attemptDateKey = todayKey;
    next.pendingInitiations = [];
    next.lastResetAt = nowMs;
  }

  if (outcome === 'COMPLETED') {
    if (cleanKeys.length > 0) {
      next.pendingInitiations = next.pendingInitiations.filter(
        (p) => !p.keys.some((k) => cleanKeys.includes(k))
      );
      const existingCompleted = next.processedOutcomes.some(
        (o) => o.outcome === 'COMPLETED' && o.keys.some((k) => cleanKeys.includes(k))
      );
      if (!existingCompleted) {
        next.processedOutcomes.unshift({ keys: cleanKeys, outcome: 'COMPLETED', at: ts });
        next.processedOutcomes = next.processedOutcomes.slice(0, PROCESSED_OUTCOMES_LIMIT);
      }
    }
    next.failedAttempts = 0;
    next.attemptDateKey = todayKey;
    next.suspendedAt = null;
    next.suspendedUntil = null;
    next.lastCompletedAt = ts;
    next.lastResetAt = nowMs;
    next.updatedAt = nowMs;
    return { state: next, changed: true };
  }

  if (outcome === 'FAILED') {
    if (cleanKeys.length > 0) {
      // Remove from pendingInitiations so it is never double-counted on expiry
      next.pendingInitiations = next.pendingInitiations.filter(
        (p) => !p.keys.some((k) => cleanKeys.includes(k))
      );

      // Deduplicate: do not count the same transaction attempt more than once
      const alreadyRecorded = next.processedOutcomes.some(
        (o) => o.outcome === 'FAILED' && o.keys.some((k) => cleanKeys.includes(k))
      );
      if (alreadyRecorded) {
        return { state: next, changed: false };
      }

      next.processedOutcomes.unshift({ keys: cleanKeys, outcome: 'FAILED', at: ts });
      next.processedOutcomes = next.processedOutcomes.slice(0, PROCESSED_OUTCOMES_LIMIT);
    }

    next.attemptDateKey = todayKey;
    next.failedAttempts = (next.failedAttempts || 0) + 1;
    next.lastFailedAt = ts;

    // Trigger 24-hour suspension once 4 failed attempts occur in the same day
    if (next.failedAttempts >= MAX_FAILED_DEPOSIT_ATTEMPTS) {
      if (!next.suspendedUntil || next.suspendedUntil <= nowMs) {
        next.suspendedAt = ts;
        next.suspendedUntil = ts + DEPOSIT_SUSPENSION_DURATION_MS;
      }
    }
    next.updatedAt = nowMs;
    return { state: next, changed: true };
  }

  return { state: next, changed: false };
}

function reconcileStateLifecycle(state, nowMs = Date.now()) {
  let next = normalizeStoredState(state);
  const todayKey = getDepositDayKey(nowMs);
  let changed = false;

  // 1. Lift suspension automatically once 24 hours have passed
  if (next.suspendedUntil && nowMs >= next.suspendedUntil) {
    next.failedAttempts = 0;
    next.attemptDateKey = todayKey;
    next.suspendedAt = null;
    next.suspendedUntil = null;
    next.pendingInitiations = [];
    next.lastResetAt = nowMs;
    next.updatedAt = nowMs;
    changed = true;
    return { state: next, changed };
  }

  // 2. Daily reset: when a new day starts and user is not actively suspended, reset attempts to 0
  if ((!next.suspendedUntil || nowMs >= next.suspendedUntil) && next.attemptDateKey !== todayKey) {
    next.failedAttempts = 0;
    next.attemptDateKey = todayKey;
    next.pendingInitiations = [];
    next.lastResetAt = nowMs;
    next.updatedAt = nowMs;
    changed = true;
  }

  // 3. Any pending STK attempt older than STALE_PENDING_ATTEMPT_MS (95s) without completion
  // counts as an unsuccessful deposit attempt (e.g., user closed tab before polling timed out)
  if (next.pendingInitiations.length > 0) {
    const staleEntries = next.pendingInitiations.filter(
      (p) => nowMs - Number(p.initiatedAt) >= STALE_PENDING_ATTEMPT_MS
    );
    for (const stale of staleEntries) {
      const staleFailAt = Math.min(nowMs, Number(stale.initiatedAt) + 60 * 1000);
      const applied = applyOutcomeToState(next, stale.keys, 'FAILED', staleFailAt);
      next = applied.state;
      if (applied.changed) changed = true;
    }
  }

  return { state: next, changed };
}

async function loadAndReconcileState(cleanEmail) {
  const mem = memorySuspensionStates.get(cleanEmail) || null;
  const disk = readSuspensionStateFromDisk(cleanEmail);
  const localMerged = mergeStates(mem, disk);
  const remote = await fetchSuspensionStateFromSupabase(cleanEmail);
  const merged = mergeStates(localMerged, remote);
  const { state: reconciled, changed } = reconcileStateLifecycle(merged, Date.now());
  memorySuspensionStates.set(cleanEmail, reconciled);
  if (changed) {
    await saveSuspensionStateToSupabase(cleanEmail, reconciled);
  }
  return reconciled;
}

export async function getDepositSuspensionState(rawEmail) {
  const cleanEmail = cleanEmailOrEmpty(rawEmail);
  if (!cleanEmail) {
    return formatDepositSuspensionInfo(createEmptyState());
  }
  return withEmailLock(cleanEmail, async () => {
    const state = await loadAndReconcileState(cleanEmail);
    return formatDepositSuspensionInfo(state, Date.now());
  });
}

/**
 * Called strictly BEFORE contacting the PayHero payment gateway.
 * Returns { allowed: false, info } when user is suspended or flooding unclosed STK prompts.
 */
export async function checkAndEnforceDepositAllowed(rawEmail) {
  const cleanEmail = cleanEmailOrEmpty(rawEmail);
  if (!cleanEmail) {
    return { allowed: true, info: formatDepositSuspensionInfo(createEmptyState()) };
  }
  return withEmailLock(cleanEmail, async () => {
    let state = await loadAndReconcileState(cleanEmail);
    const nowMs = Date.now();
    const info = formatDepositSuspensionInfo(state, nowMs);

    if (info.suspended) {
      return { allowed: false, info };
    }

    // Also block raw API spam flooding >= 4 unresolved STK pushes without completing any
    const recentUnresolvedCount = state.pendingInitiations.filter(
      (p) => nowMs - Number(p.initiatedAt) < 15 * 60 * 1000
    ).length;

    if ((state.failedAttempts || 0) + recentUnresolvedCount >= MAX_FAILED_DEPOSIT_ATTEMPTS && recentUnresolvedCount >= MAX_FAILED_DEPOSIT_ATTEMPTS) {
      state.failedAttempts = MAX_FAILED_DEPOSIT_ATTEMPTS;
      state.suspendedAt = nowMs;
      state.suspendedUntil = nowMs + DEPOSIT_SUSPENSION_DURATION_MS;
      state.pendingInitiations = [];
      state.updatedAt = nowMs;
      memorySuspensionStates.set(cleanEmail, state);
      await saveSuspensionStateToSupabase(cleanEmail, state);
      return { allowed: false, info: formatDepositSuspensionInfo(state, nowMs) };
    }

    return { allowed: true, info };
  });
}

export async function registerDepositInitiation(rawEmail, keys) {
  const cleanEmail = cleanEmailOrEmpty(rawEmail);
  const cleanKeys = normalizeKeys(keys);
  if (!cleanEmail || cleanKeys.length === 0) return;

  for (const k of cleanKeys) {
    referenceOwnerMap.set(k, cleanEmail);
  }
  if (referenceOwnerMap.size > 2000) {
    const firstKey = referenceOwnerMap.keys().next().value;
    if (firstKey) referenceOwnerMap.delete(firstKey);
  }

  await withEmailLock(cleanEmail, async () => {
    const state = await loadAndReconcileState(cleanEmail);
    const alreadyExists = state.pendingInitiations.some((p) =>
      p.keys.some((k) => cleanKeys.includes(k))
    );
    if (!alreadyExists) {
      state.pendingInitiations.unshift({
        keys: cleanKeys,
        initiatedAt: Date.now(),
      });
      state.pendingInitiations = state.pendingInitiations.slice(0, PENDING_INITIATIONS_LIMIT);
      state.updatedAt = Date.now();
      memorySuspensionStates.set(cleanEmail, state);
      await saveSuspensionStateToSupabase(cleanEmail, state);
    }
  });
}

export async function resolveDepositOwnerEmail(keys = [], fallbackEmail = '') {
  const direct = cleanEmailOrEmpty(fallbackEmail);
  if (direct) return direct;

  const cleanKeys = normalizeKeys(keys);
  for (const k of cleanKeys) {
    const mapped = referenceOwnerMap.get(k);
    if (mapped) return mapped;
  }

  if (cleanKeys.length === 0) return '';

  const { url, key } = getSupabaseServerConfig();
  if (!url || !key) return '';

  try {
    const res = await fetch(
      `${url}/rest/v1/user_activities?activity_type=eq.PAYHERO_INIT&select=user_email,device_id,metadata&order=created_at.desc&limit=40`,
      {
        method: 'GET',
        headers: buildSupabaseHeaders(key, { Accept: 'application/json' }),
        signal: AbortSignal.timeout(2500),
      }
    );
    if (!res.ok) return '';
    const rows = await res.json();
    if (!Array.isArray(rows)) return '';

    const match = rows.find((r) => {
      const rowKeys = Array.isArray(r?.metadata?.keys) ? r.metadata.keys.map(String) : [];
      return cleanKeys.some(
        (k) =>
          rowKeys.includes(k) ||
          r.device_id === k ||
          r?.metadata?.payhero_reference === k ||
          r?.metadata?.checkout_request_id === k ||
          r?.metadata?.external_reference === k
      );
    });
    if (match?.user_email) {
      const resolved = cleanEmailOrEmpty(match.user_email);
      if (resolved) {
        for (const k of cleanKeys) referenceOwnerMap.set(k, resolved);
        return resolved;
      }
    }
  } catch {}
  return '';
}

export async function recordDepositAttemptOutcome({
  email = '',
  keys = [],
  fallbackEmail = '',
  outcome = '',
  eventTimeMs = 0,
} = {}) {
  if (outcome !== 'FAILED' && outcome !== 'COMPLETED') {
    return formatDepositSuspensionInfo(createEmptyState());
  }

  const cleanKeys = normalizeKeys(keys);
  const ownerEmail = await resolveDepositOwnerEmail(cleanKeys, email || fallbackEmail);
  if (!ownerEmail) {
    return formatDepositSuspensionInfo(createEmptyState());
  }

  for (const k of cleanKeys) {
    referenceOwnerMap.set(k, ownerEmail);
  }

  return withEmailLock(ownerEmail, async () => {
    const current = await loadAndReconcileState(ownerEmail);
    const { state: updated, changed } = applyOutcomeToState(
      current,
      cleanKeys,
      outcome,
      eventTimeMs || Date.now()
    );
    memorySuspensionStates.set(ownerEmail, updated);
    if (changed) {
      await saveSuspensionStateToSupabase(ownerEmail, updated);
    }
    return formatDepositSuspensionInfo(updated, Date.now());
  });
}
