import crypto from 'crypto';

const ENVELOPE_VERSION = 'v1';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

// Process-lifetime fallback key when ENCRYPTION_MASTER_KEY is not configured in env.
// Never persisted to disk; Admin Security Panel warns when running on ephemeral preview mode.
const EPHEMERAL_PREVIEW_KEY = crypto.randomBytes(32);

export type VaultKeyMode = 'master_env' | 'ephemeral_preview';

export interface IntegrationSecretSlotDefinition {
  keyId: string;
  label: string;
  description: string;
  placeholder: string;
}

export const INTEGRATION_SECRET_SLOTS: readonly IntegrationSecretSlotDefinition[] = [
  {
    keyId: 'tawk_webhook_secret',
    label: 'Tawk.to Webhook Secret',
    description: 'Used to verify incoming Tawk.to live support webhook signatures on the server.',
    placeholder: 'Paste Tawk.to webhook secret key',
  },
  {
    keyId: 'erp_webhook_signing_key',
    label: 'Outbound ERP Webhook Signing Key',
    description: 'HMAC secret for signing automated order & dispatch webhooks to external systems.',
    placeholder: 'Paste or generate a 32+ character signing secret',
  },
  {
    keyId: 'tally_bridge_api_key',
    label: 'Tally / Accounting Sync API Key',
    description: 'Encrypted credential for automated accounting bridge or GST ledger sync.',
    placeholder: 'Paste accounting connector API key',
  },
  {
    keyId: 'courier_tracking_api_key',
    label: 'Transport / LR Tracking API Key',
    description: 'Encrypted API token for third-party logistics & LR tracking lookups.',
    placeholder: 'Paste courier or LR tracking API token',
  },
] as const;

const ALLOWED_SLOT_MAP = new Map<string, IntegrationSecretSlotDefinition>(
  INTEGRATION_SECRET_SLOTS.map((s) => [s.keyId, s])
);

export function getAllowedSecretSlot(keyId: string): IntegrationSecretSlotDefinition | null {
  return ALLOWED_SLOT_MAP.get((keyId || '').trim()) || null;
}

export function getEncryptionPosture(): {
  algorithm: 'AES-256-GCM';
  keyMode: VaultKeyMode;
  masterKeyConfigured: boolean;
} {
  const raw = (process.env.ENCRYPTION_MASTER_KEY || '').trim();
  const isPlaceholder =
    !raw ||
    raw.startsWith('MY_') ||
    raw.startsWith('YOUR_') ||
    raw.length < 16;
  return {
    algorithm: 'AES-256-GCM',
    keyMode: isPlaceholder ? 'ephemeral_preview' : 'master_env',
    masterKeyConfigured: !isPlaceholder,
  };
}

function deriveActiveAesKey(): { key: Buffer; mode: VaultKeyMode } {
  const raw = (process.env.ENCRYPTION_MASTER_KEY || '').trim();
  const posture = getEncryptionPosture();
  if (posture.masterKeyConfigured) {
    // Derive a fixed 32-byte AES-256 key via SHA-256 with domain separation
    const key = crypto
      .createHash('sha256')
      .update(`orderbook-vault-aes256gcm-v1:${raw}`, 'utf8')
      .digest();
    return { key, mode: 'master_env' };
  }
  return { key: EPHEMERAL_PREVIEW_KEY, mode: 'ephemeral_preview' };
}

/**
 * Produces a non-reversible masked hint (e.g. "••••a9f2") suitable for Admin UI display.
 */
export function maskSecretValue(plaintext: string): string {
  const clean = plaintext.trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

/**
 * Encrypts a sensitive string with AES-256-GCM, binding the `aadKeyId` slot as
 * Additional Authenticated Data so ciphertexts cannot be swapped across slots.
 */
export function encryptSecretValue(
  plaintext: string,
  aadKeyId: string
): { ciphertext: string; maskedHint: string; keyMode: VaultKeyMode } {
  const clean = plaintext.trim();
  if (!clean) {
    throw new Error('Secret value cannot be empty.');
  }
  const { key, mode } = deriveActiveAesKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  cipher.setAAD(Buffer.from(`slot:${aadKeyId}`, 'utf8'));

  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const envelope = [
    ENVELOPE_VERSION,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':');

  return {
    ciphertext: envelope,
    maskedHint: maskSecretValue(clean),
    keyMode: mode,
  };
}

/**
 * Decrypts an AES-256-GCM envelope strictly on the server.
 * Returns null if tampered, corrupted, or encrypted under a rotated key.
 */
export function decryptSecretValue(
  envelope: string,
  aadKeyId: string
): string | null {
  if (!envelope || typeof envelope !== 'string') return null;
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) return null;

  try {
    const { key } = deriveActiveAesKey();
    const iv = Buffer.from(parts[1], 'base64url');
    const authTag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, {
      authTagLength: AUTH_TAG_BYTES,
    });
    decipher.setAAD(Buffer.from(`slot:${aadKeyId}`, 'utf8'));
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}
