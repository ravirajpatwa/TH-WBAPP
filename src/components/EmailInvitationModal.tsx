import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Mail, Send, X } from 'lucide-react';
import {
  clearGmailAccessToken,
  formatGoogleAuthError,
  getGmailAccessToken,
  requestGmailSendAccessToken,
} from '../firebase';
import {
  buildDefaultInvitationNote,
  buildDefaultInvitationSubject,
  EmailInvitationDraft,
  GmailAuthExpiredError,
  sendInvitationEmailViaGmail,
} from '../services/emailInviteService';

interface EmailInvitationModalProps {
  draft: EmailInvitationDraft | null;
  onClose: () => void;
  onSent: (info: {
    draft: EmailInvitationDraft;
    subject: string;
    messageId: string;
  }) => void;
}

export const EmailInvitationModal: React.FC<EmailInvitationModalProps> = ({
  draft,
  onClose,
  onSent,
}) => {
  const [subject, setSubject] = useState('');
  const [personalNote, setPersonalNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasToken, setHasToken] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setSubject(buildDefaultInvitationSubject(draft));
    setPersonalNote(buildDefaultInvitationNote(draft));
    setError(null);
    setSending(false);
    setHasToken(Boolean(getGmailAccessToken(draft.invitedByEmail)));
  }, [draft]);

  useEffect(() => {
    if (!draft) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [draft, sending, onClose]);

  if (!draft) return null;

  async function handleConfirmSend(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;

    const cleanSubject = subject.trim();
    if (!cleanSubject) {
      setError('Please enter an email subject before sending.');
      return;
    }

    setSending(true);
    setError(null);

    try {
      let token = getGmailAccessToken(draft.invitedByEmail);
      if (!token) {
        const authResult = await requestGmailSendAccessToken(draft.invitedByEmail);
        token = authResult.accessToken;
        setHasToken(true);
      }

      const result = await sendInvitationEmailViaGmail({
        accessToken: token,
        draft,
        subject: cleanSubject,
        personalNote: personalNote.trim(),
      });

      onSent({
        draft,
        subject: cleanSubject,
        messageId: result.messageId,
      });
      onClose();
    } catch (err) {
      if (err instanceof GmailAuthExpiredError) {
        clearGmailAccessToken();
        setHasToken(false);
        setError(err.message);
      } else {
        const formatted = formatGoogleAuthError(err);
        if (formatted) {
          setError(formatted);
        }
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-invite-modal-title"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0E1738]/55 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-[#D8E0EE] shadow-[0_24px_60px_-14px_rgba(20,32,74,0.34)] overflow-hidden">
        <div className="h-[3px] w-full trairanga-bar" aria-hidden="true" />

        {/* Header */}
        <div className="bg-[#1B2A5E] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#14204A] border border-white/15 flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4 text-[#FF8A9D]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="email-invite-modal-title"
                className="font-display text-sm font-bold text-white truncate"
              >
                Send Portal Invitation Email?
              </h2>
              <p className="text-[11px] text-[#C5D2EC] truncate">
                Confirm sending via your Gmail account ({draft.invitedByEmail})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            aria-label="Close invitation dialog"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#C5D2EC] hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleConfirmSend} className="p-5 space-y-4">
          {/* Recipient Summary */}
          <div className="rounded-xl bg-[#F4F6FA] border border-[#D8E0EE] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#5C6B8A] font-medium">To</span>
              <span className="font-mono font-semibold text-[#14204A] truncate">
                {draft.recipientEmail}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#5C6B8A] font-medium">Recipient</span>
              <span className="font-semibold text-[#14204A] truncate">
                {draft.recipientName}
                {draft.code ? ` · ${draft.code}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#5C6B8A] font-medium">Access Assigned</span>
              <span className="font-semibold text-[#A51931] truncate">
                {draft.roleLabel} · {draft.portalLabel}
              </span>
            </div>
          </div>

          {/* Subject */}
          <div className="space-y-1">
            <label
              htmlFor="invite-email-subject"
              className="block text-xs font-semibold text-[#2D3B63]"
            >
              Subject
            </label>
            <input
              id="invite-email-subject"
              type="text"
              required
              maxLength={180}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-white border border-[#D8E0EE] text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
            />
          </div>

          {/* Personal Note */}
          <div className="space-y-1">
            <label
              htmlFor="invite-email-note"
              className="block text-xs font-semibold text-[#2D3B63]"
            >
              Invitation Message
            </label>
            <textarea
              id="invite-email-note"
              rows={3}
              maxLength={800}
              value={personalNote}
              onChange={(e) => setPersonalNote(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-white border border-[#D8E0EE] text-[#14204A] leading-relaxed focus:outline-none focus:border-[#1B2A5E] resize-none"
            />
            <p className="text-[11px] text-[#5C6B8A] leading-relaxed">
              Includes the sign-in link (<span className="font-mono">{draft.appUrl}</span>),{' '}
              <strong className="text-[#14204A]">{draft.portalDropdownName}</strong> portal
              instructions, and their registered login email.
            </p>
          </div>

          {/* Gmail Token Status Notice */}
          <div className="flex items-center gap-2 text-[11px] text-[#44537A]">
            <CheckCircle2
              className={`w-3.5 h-3.5 shrink-0 ${
                hasToken ? 'text-[#047857]' : 'text-[#5C6B8A]'
              }`}
              aria-hidden="true"
            />
            <span>
              {hasToken
                ? 'Gmail send permission is active for this session.'
                : 'Clicking send will ask you to confirm Gmail send access with Google.'}
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-[#FDF2F4] border border-[#F5C2CB] text-xs text-[#A51931] leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Explicit Confirmation Footer */}
          <div className="pt-2 border-t border-[#E8EEF7] flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              className="btn-secondary px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
            >
              Skip for Now
            </button>

            {hasToken ? (
              <button
                type="submit"
                disabled={sending}
                className="btn-primary px-4 py-2 text-xs whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{sending ? 'Sending...' : 'Confirm & Send Invitation'}</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] bg-white hover:bg-[#F2F5FB] border border-[#B6C5DF] text-[#14204A] text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <svg
                  className="w-4 h-4 shrink-0"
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
                <span>
                  {sending ? 'Connecting Gmail...' : 'Sign in with Google & Send'}
                </span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
