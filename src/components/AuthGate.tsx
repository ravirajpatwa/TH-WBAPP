import React, { useState } from 'react';
import { signInWithPopup, signOut, User } from 'firebase/auth';
import { AlertCircle, Check, Copy, LogOut, RefreshCw } from 'lucide-react';
import {
  auth,
  clearGmailAccessToken,
  formatGoogleAuthError,
  googleProvider,
} from '../firebase';
import {
  Agent,
  AgentSelfSignupPayload,
  CurrencyCode,
  PortalSelection,
  UserProfile,
} from '../types';
import {
  ChristmasFairyLights,
  ChristmasGreetingCue,
  ChristmasSnowfall,
} from './ChristmasEffects';
import { useChristmasSeason } from '../utils/christmasSeason';
import loginHandloomImg from '../assets/images/login_handloom_editorial_1798630554995.jpg';

export interface WhatsAppAuthResult {
  token: string;
  expiresAtIso: string;
  portal: PortalSelection;
  phone: string;
  partyId?: string;
  partyCode?: string;
  authProvider?: 'mojoauth';
  user: {
    uid: string;
    email: string;
    displayName: string;
    emailVerified: boolean;
    phoneNumber?: string;
  };
  profile: UserProfile;
}

interface AuthGateProps {
  onAuthComplete: (
    user: User,
    requestedPortal?: PortalSelection,
    companyName?: string,
    currency?: CurrencyCode,
    agentSignup?: AgentSelfSignupPayload
  ) => Promise<void>;
  onWhatsAppAuthComplete?: (result: WhatsAppAuthResult) => Promise<void>;
  onWorkforceCodeLookup?: (staffCode: string, passcode: string) => Promise<void>;
  externalError?: string | null;
  initialPortal?: PortalSelection;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onAuthComplete,
  externalError,
}) => {
  const isChristmasSeason = useChristmasSeason();
  const [authAction, setAuthAction] = useState<'signin' | 'signup'>('signin');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(externalError || null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  async function handleGoogleAuth() {
    setError(null);
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      clearGmailAccessToken();

      if (!user.emailVerified) {
        await signOut(auth);
        setError('Your Google email must be verified to continue.');
        setLoading(false);
        return;
      }

      await onAuthComplete(user);
    } catch (err) {
      const formatted = formatGoogleAuthError(err);
      if (formatted) {
        setError(formatted);
      }
    } finally {
      setLoading(false);
    }
  }

  const activeError = error || externalError;

  return (
    <div className="relative min-h-screen w-full bg-[#F7F8FA] text-[#141923] lg:grid lg:grid-cols-12 overflow-x-clip">
      {isChristmasSeason && (
        <>
          <ChristmasFairyLights placement="top" />
          <ChristmasSnowfall variant="viewport" />
        </>
      )}

      {/* Left Editorial Handloom Canvas — Flat Primary Ink + Real Photography Scrim (No Gradients/Orbs) */}
      <aside className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between bg-[#141923] text-white overflow-hidden">
        <div className="absolute inset-0 bg-[#141923]" aria-hidden="true">
          {!heroImgFailed && (
            <img
              src={loginHandloomImg}
              alt="Deep indigo and ivory cotton warp threads stretched across a handloom beam in morning light"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover object-center opacity-50"
            />
          )}
          <div className="absolute inset-0 bg-[#141923]/55" />
        </div>

        <div className="relative z-10 px-12 xl:px-16 pt-12 flex items-center justify-between gap-6">
          <div className="flex items-baseline gap-2.5 whitespace-nowrap">
            <span className="font-display text-[18px] font-semibold tracking-[-0.02em] text-white">
              Thakur Handloom
            </span>
            <span className="text-white/40" aria-hidden="true">
              /
            </span>
            <span className="text-[12px] font-medium text-white/75">
              OrderBook
            </span>
          </div>
          {isChristmasSeason && <ChristmasGreetingCue variant="login" />}
        </div>

        <div className="relative z-10 px-12 xl:px-16 pb-14 pt-16 max-w-xl space-y-4">
          <div className="w-10 h-[2px] bg-[#B81D38]" aria-hidden="true" />
          <h2 className="font-display text-[length:var(--text-display)] font-semibold text-white leading-[1.12] tracking-[-0.025em] text-balance">
            From loom beam to bale dispatch, every order accounted for.
          </h2>
          <p className="text-[14px] text-white/80 leading-relaxed max-w-md">
            Sales orders, itemwise waiting queues, packing slips, and bale
            dispatches tracked in one ledger.
          </p>
        </div>
      </aside>

      {/* Right Simple Google Sign-In / Sign-Up Workspace — Unboxed on Neutral Canvas */}
      <main className="relative z-20 lg:col-span-6 xl:col-span-5 flex flex-col min-h-screen bg-[#F7F8FA]">
        <div
          className={`h-[2px] w-full shrink-0 ${
            isChristmasSeason ? 'christmas-crown-bar' : 'bg-[#B81D38]'
          }`}
          aria-hidden="true"
        />

        <div className="flex-1 flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-12">
          <div className="w-full max-w-[380px] mx-auto space-y-8">
            {/* Mobile Brand Lockup */}
            <div className="lg:hidden space-y-1.5">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[#141923]">
                  Thakur Handloom
                </span>
                <span className="text-[#596273]/50" aria-hidden="true">
                  /
                </span>
                <span className="text-[12px] font-medium text-[#596273]">
                  OrderBook
                </span>
              </div>
              {isChristmasSeason && <ChristmasGreetingCue variant="login" />}
            </div>

            {/* Heading & Clear Context */}
            <header className="space-y-2.5">
              <h1 className="font-display text-[length:var(--text-display)] font-semibold tracking-[-0.025em] text-[#141923] leading-[1.12]">
                {authAction === 'signin'
                  ? 'Sign in to OrderBook'
                  : 'Create your account'}
              </h1>
              <p className="text-[14px] text-[#596273] leading-relaxed">
                {authAction === 'signin'
                  ? 'Continue with your verified Google account to open your workspace.'
                  : 'Sign up with Google to register your workspace access.'}
              </p>
            </header>

            {/* Minimal Underline Tab Switch (No Card Wrapper) */}
            <div
              role="tablist"
              aria-label="Account mode"
              className="flex items-center gap-6 border-b border-[#141923]/12"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authAction === 'signin'}
                onClick={() => {
                  setAuthAction('signin');
                  setError(null);
                }}
                className={`relative min-h-[40px] pb-2.5 text-[14px] font-semibold transition-opacity duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#B81D38] focus-visible:outline-offset-2 ${
                  authAction === 'signin'
                    ? 'text-[#141923]'
                    : 'text-[#596273] hover:text-[#141923]'
                }`}
              >
                Sign in
                {authAction === 'signin' && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-[-1px] inset-x-0 h-[2px] bg-[#B81D38]"
                  />
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authAction === 'signup'}
                onClick={() => {
                  setAuthAction('signup');
                  setError(null);
                }}
                className={`relative min-h-[40px] pb-2.5 text-[14px] font-semibold transition-opacity duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#B81D38] focus-visible:outline-offset-2 ${
                  authAction === 'signup'
                    ? 'text-[#141923]'
                    : 'text-[#596273] hover:text-[#141923]'
                }`}
              >
                Sign up
                {authAction === 'signup' && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-[-1px] inset-x-0 h-[2px] bg-[#B81D38]"
                  />
                )}
              </button>
            </div>

            {/* Real Error State */}
            {activeError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 py-3 px-3.5 bg-[#B81D38]/[0.06] border border-[#B81D38]/25 rounded-[6px] text-[12px] text-[#141923] leading-relaxed"
              >
                <AlertCircle
                  className="w-4 h-4 text-[#B81D38] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{activeError}</span>
              </div>
            )}

            {/* Primary CTA — Single Deliberate Accent Action */}
            <div className="space-y-4">
              <button
                type="button"
                disabled={loading}
                aria-busy={loading}
                onClick={handleGoogleAuth}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-3 py-3 px-5 rounded-[6px] bg-[#B81D38] hover:bg-[#96152C] active:scale-[0.985] disabled:opacity-55 disabled:cursor-not-allowed text-white text-[14px] font-semibold transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141923]"
              >
                <span className="w-5 h-5 rounded-full bg-white inline-flex items-center justify-center shrink-0">
                  <svg
                    className="w-3.5 h-3.5"
                    viewBox="0 0 48 48"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </span>
                <span>
                  {loading
                    ? authAction === 'signin'
                      ? 'Opening Google sign-in...'
                      : 'Creating account...'
                    : authAction === 'signin'
                    ? 'Sign in with Google'
                    : 'Sign up with Google'}
                </span>
              </button>

              {loading && (
                <div
                  aria-live="polite"
                  className="space-y-2 pt-1"
                >
                  <div className="skeleton-block h-2.5 w-3/4" />
                  <div className="skeleton-block h-2.5 w-1/2" />
                </div>
              )}
            </div>
          </div>
        </div>

        <footer className="px-6 sm:px-12 lg:px-16 py-6 border-t border-[#141923]/10 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#596273]">
          <div>
            {authAction === 'signin' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthAction('signup');
                    setError(null);
                  }}
                  className="text-[#141923] hover:text-[#B81D38] underline underline-offset-2 font-semibold cursor-pointer"
                >
                  Sign up
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthAction('signin');
                    setError(null);
                  }}
                  className="text-[#141923] hover:text-[#B81D38] underline underline-offset-2 font-semibold cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
          <span className="whitespace-nowrap">Thakur Handloom</span>
        </footer>
      </main>
    </div>
  );
};

interface PendingClientPortalProps {
  profile: UserProfile;
  onRefresh: () => void;
  onSignOut: () => void;
}

export const PendingClientActivation: React.FC<PendingClientPortalProps> = ({
  profile,
  onRefresh,
  onSignOut,
}) => {
  const [copied, setCopied] = useState(false);

  function copyGmail() {
    navigator.clipboard?.writeText(profile.email);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#141923] flex items-center justify-center px-6 py-12">
      <div className="max-w-md w-full space-y-6">
        <div className="w-10 h-[2px] bg-[#B81D38]" aria-hidden="true" />
        <div className="space-y-2">
          <div className="text-[12px] text-[#596273]">
            Thakur Handloom / OrderBook
          </div>
          <h1 className="font-display text-[length:var(--text-display)] font-semibold text-[#141923] tracking-[-0.025em] leading-[1.15]">
            Awaiting Account Activation
          </h1>
          <p className="text-[14px] text-[#596273] leading-relaxed">
            Share this email with your Admin to link your workspace access.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 py-3 border-y border-[#141923]/12">
          <span className="font-mono text-[12px] text-[#141923] truncate">
            {profile.email}
          </span>
          <button
            type="button"
            onClick={copyGmail}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#B81D38] hover:text-[#141923] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {copied ? 'Copied' : 'Copy email'}
          </button>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onRefresh}
            className="btn-primary min-h-[44px] px-5 py-2.5 text-[14px]"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Check Again
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="btn-secondary min-h-[44px] px-4 py-2.5 text-[14px]"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};

interface AgentStatusGateProps {
  profile: UserProfile;
  agent: Agent;
  onRefresh: () => void;
  onSignOut: () => void;
}

export const AgentStatusGate: React.FC<AgentStatusGateProps> = ({
  profile,
  agent,
  onRefresh,
  onSignOut,
}) => {
  const [copied, setCopied] = useState(false);
  const isSuspended =
    agent.approvalStatus === 'Suspended' || !agent.portalEnabled;
  const isPending = agent.approvalStatus === 'Pending';

  function copyGmail() {
    navigator.clipboard?.writeText(profile.email);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#141923] flex items-center justify-center px-6 py-12">
      <div className="max-w-md w-full space-y-6">
        <div className="w-10 h-[2px] bg-[#B81D38]" aria-hidden="true" />
        <div className="space-y-2">
          <div className="font-mono text-[12px] text-[#B81D38]">
            {agent.code} · {agent.name}
          </div>
          <h1 className="font-display text-[length:var(--text-display)] font-semibold text-[#141923] tracking-[-0.025em] leading-[1.15]">
            {isPending
              ? 'Registration Pending Approval'
              : 'Account Access Suspended'}
          </h1>
          <p className="text-[14px] text-[#596273] leading-relaxed">
            {isPending
              ? 'Your signup request is waiting for Admin approval.'
              : isSuspended
              ? 'Your account access is currently disabled. Contact Admin to reactivate it.'
              : 'Your account is awaiting activation.'}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 py-3 border-y border-[#141923]/12">
          <span className="font-mono text-[12px] text-[#141923] truncate">
            {profile.email}
          </span>
          <button
            type="button"
            onClick={copyGmail}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#B81D38] hover:text-[#141923] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {copied ? 'Copied' : 'Copy email'}
          </button>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onRefresh}
            className="btn-primary min-h-[44px] px-5 py-2.5 text-[14px]"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Check Status
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="btn-secondary min-h-[44px] px-4 py-2.5 text-[14px]"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
