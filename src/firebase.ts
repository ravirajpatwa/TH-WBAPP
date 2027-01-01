import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = firestoreDatabaseId
  ? getFirestore(app, firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  void testConnection();
}

export const SCOPES = ['https://www.googleapis.com/auth/gmail.send'] as const;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const googleGmailProvider = new GoogleAuthProvider();
SCOPES.forEach((scope) => googleGmailProvider.addScope(scope));
googleGmailProvider.setCustomParameters({ prompt: 'select_account' });

// Strict in-memory cache for Google Workspace OAuth access token (never stored in localStorage/sessionStorage)
let cachedGmailAccessToken: string | null = null;
let cachedGmailTokenEmail: string | null = null;

export function setGmailAccessToken(
  token: string | null,
  email?: string | null
): void {
  cachedGmailAccessToken = token && token.trim() ? token.trim() : null;
  cachedGmailTokenEmail =
    cachedGmailAccessToken && email ? email.trim().toLowerCase() : null;
}

export function getGmailAccessToken(expectedEmail?: string | null): string | null {
  if (!cachedGmailAccessToken) return null;
  if (
    expectedEmail &&
    cachedGmailTokenEmail &&
    expectedEmail.trim().toLowerCase() !== cachedGmailTokenEmail
  ) {
    return null;
  }
  return cachedGmailAccessToken;
}

export function clearGmailAccessToken(): void {
  cachedGmailAccessToken = null;
  cachedGmailTokenEmail = null;
}

/**
 * Prompts the signed-in user to grant Gmail send permission via popup
 * and caches the resulting OAuth access token strictly in memory.
 */
export async function requestGmailSendAccessToken(
  loginHintEmail?: string | null
): Promise<{ accessToken: string; email: string }> {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));
  const customParams: Record<string, string> = { prompt: 'select_account' };
  if (loginHintEmail && loginHintEmail.trim()) {
    customParams.login_hint = loginHintEmail.trim().toLowerCase();
  }
  provider.setCustomParameters(customParams);

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  const email = (result.user.email || loginHintEmail || '').trim().toLowerCase();

  if (!accessToken) {
    throw new Error(
      'Google did not return Gmail send permission. Please try again and allow email sending.'
    );
  }

  setGmailAccessToken(accessToken, email);
  return { accessToken, email };
}

export function formatGoogleAuthError(err: unknown): string | null {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('popup-closed-by-user') ||
    lower.includes('cancelled-popup-request')
  ) {
    return null;
  }

  if (lower.includes('popup-blocked')) {
    return 'Google sign-in pop-up was blocked by your browser. Please allow pop-ups for this site and try again.';
  }

  if (
    lower.includes('access_denied') ||
    lower.includes('403') ||
    lower.includes('verification') ||
    lower.includes('testing')
  ) {
    return 'Google blocked sign-in (Error 403: access_denied) because the Google Cloud OAuth consent screen for project athletic-abbey-05gvv is in Testing mode. Ask the app administrator to add your Gmail under Google Cloud Console → Google Auth Platform → Audience → Test users, or publish the OAuth consent screen to Production.';
  }

  return raw || 'Google sign-in was cancelled or failed. Please try again.';
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Database Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

