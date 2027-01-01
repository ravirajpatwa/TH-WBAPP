import { apiRequest } from './dbClient';

export interface SecurityApiKeyEntry {
  id: string;
  name: string;
  envVars: string;
  configured: boolean;
  required: boolean;
  storageLocation: string;
  note: string;
}

export interface SecurityRateLimitTier {
  id: string;
  label: string;
  scope: string;
  windowSeconds: number;
  maxRequests: number;
  batchCapLabel: string;
  activeKeys: number;
  totalAllowed: number;
  totalBlocked: number;
  lastBlockedAt: string | null;
}

export interface SecurityBlockedEvent {
  tierId: string;
  tierLabel: string;
  actorHint: string;
  path: string;
  method: string;
  timestamp: string;
}

export interface EncryptedVaultSecretSlot {
  keyId: string;
  label: string;
  description: string;
  placeholder: string;
  configured: boolean;
  maskedHint: string;
  keyMode: string;
  updatedByName: string;
  updatedByEmail: string;
  updatedAt: string;
}

export interface SecurityStatusSnapshot {
  checkedAtIso: string;
  isSuperAdmin: boolean;
  apiKeys: SecurityApiKeyEntry[];
  rateLimiting: {
    tiers: SecurityRateLimitTier[];
    recentBlockedEvents: SecurityBlockedEvent[];
    totalBlockedAcrossAllTiers: number;
  };
  credentials: {
    authModes: string[];
    passwordsStoredInDb: number;
    pinHashAlgorithm: string;
    totalActiveWorkers: number;
    workersWithHashedPin: number;
    workersUsingPhoneFallback: number;
  };
  encryption: {
    algorithm: string;
    masterKeyConfigured: boolean;
    keyMode: 'master_env' | 'ephemeral_preview';
    httpSecurityHeaders: string[];
  };
  vaultSecrets: EncryptedVaultSecretSlot[];
}

export async function fetchSecurityStatus(): Promise<SecurityStatusSnapshot> {
  return apiRequest<SecurityStatusSnapshot>('/security/status');
}

export async function saveEncryptedIntegrationSecret(
  keyId: string,
  secretValue: string
): Promise<{
  keyId: string;
  label: string;
  configured: boolean;
  maskedHint: string;
  keyMode: string;
  updatedByName: string;
  updatedByEmail: string;
  updatedAt: string;
}> {
  return apiRequest(`/security/secrets/${encodeURIComponent(keyId)}`, {
    method: 'PUT',
    body: JSON.stringify({ secretValue }),
  });
}

export async function deleteEncryptedIntegrationSecret(
  keyId: string
): Promise<{ deleted: boolean; keyId: string }> {
  return apiRequest(`/security/secrets/${encodeURIComponent(keyId)}`, {
    method: 'DELETE',
  });
}
