export const VAULT_RETENTION_DAYS = 30;
export const VAULT_RENEW_WARNING_DAYS = 5;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const VAULT_RETENTION_MS = VAULT_RETENTION_DAYS * MS_PER_DAY;

export interface VaultRetentionInfo {
  createdAtMs: number;
  expiresAtMs: number;
  expiresAtIso: string;
  msRemaining: number;
  daysRemaining: number;
  isExpired: boolean;
  needsRenewal: boolean;
  progressPercent: number;
  label: string;
}

export function computeVaultExpirationIso(
  createdAt?: string | null,
  explicitExpiresAt?: string | null,
  nowMs = Date.now()
): string {
  if (explicitExpiresAt) {
    const parsedExplicit = Date.parse(explicitExpiresAt);
    if (Number.isFinite(parsedExplicit)) {
      return new Date(parsedExplicit).toISOString();
    }
  }
  const parsedCreated = createdAt ? Date.parse(createdAt) : NaN;
  const baseMs = Number.isFinite(parsedCreated) ? parsedCreated : nowMs;
  return new Date(baseMs + VAULT_RETENTION_MS).toISOString();
}

export function getVaultRetentionInfo(
  record: { created_at?: string | null; expires_at?: string | null },
  nowMs = Date.now()
): VaultRetentionInfo {
  const parsedCreated = record.created_at ? Date.parse(record.created_at) : NaN;
  const createdAtMs = Number.isFinite(parsedCreated) ? parsedCreated : nowMs;

  const parsedExplicit = record.expires_at ? Date.parse(record.expires_at) : NaN;
  const expiresAtMs = Number.isFinite(parsedExplicit)
    ? parsedExplicit
    : createdAtMs + VAULT_RETENTION_MS;

  const msRemaining = expiresAtMs - nowMs;
  const isExpired = msRemaining <= 0;
  const daysRemaining = isExpired ? 0 : Math.ceil(msRemaining / MS_PER_DAY);
  const needsRenewal = !isExpired && daysRemaining <= VAULT_RENEW_WARNING_DAYS;
  const progressPercent = isExpired
    ? 0
    : Math.min(100, Math.max(4, Math.round((msRemaining / VAULT_RETENTION_MS) * 100)));

  let label = '';
  if (isExpired) {
    label = 'Expirado';
  } else if (daysRemaining === 1) {
    label = 'Queda 1 día';
  } else {
    label = `Quedan ${daysRemaining} días`;
  }

  return {
    createdAtMs,
    expiresAtMs,
    expiresAtIso: new Date(expiresAtMs).toISOString(),
    msRemaining,
    daysRemaining,
    isExpired,
    needsRenewal,
    progressPercent,
    label,
  };
}

export function partitionExpiredVaultRecords<
  T extends { created_at?: string | null; expires_at?: string | null },
>(records: T[], nowMs = Date.now()): { active: T[]; expired: T[] } {
  const active: T[] = [];
  const expired: T[] = [];
  for (const rec of records) {
    const info = getVaultRetentionInfo(rec, nowMs);
    if (info.isExpired) {
      expired.push(rec);
    } else {
      active.push({
        ...rec,
        expires_at: info.expiresAtIso,
      });
    }
  }
  return { active, expired };
}
