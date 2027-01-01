/**
 * Client-side real-time Inbox alert utilities:
 * - Synthesized two-tone Web Audio notification chime (zero external assets)
 * - Native browser Web Notifications API helper with click-to-focus
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

/**
 * Plays a gentle two-tone chime (C6 -> E6) using the browser's Web Audio API.
 * Gracefully no-ops if blocked by browser autoplay policies before first user gesture.
 */
export function playInboxNotificationChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const trigger = () => {
    try {
      const now = ctx.currentTime;
      const notes = [
        { freq: 880, start: now, duration: 0.11, peak: 0.08 },
        { freq: 1174.66, start: now + 0.095, duration: 0.16, peak: 0.09 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, n.start);
        gain.gain.setValueAtTime(0.0001, n.start);
        gain.gain.exponentialRampToValueAtTime(n.peak, n.start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, n.start + n.duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(n.start);
        osc.stop(n.start + n.duration + 0.02);
      }
    } catch {
      // Ignore audio errors on restricted devices
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(trigger)
      .catch(() => {
        // Autoplay not unlocked yet
      });
  } else {
    trigger();
  }
}

export type BrowserNotificationState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotificationState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export interface BrowserInboxNotificationOptions {
  title: string;
  body: string;
  tag: string;
  onClick?: () => void;
}

/**
 * Fires a native desktop/browser notification when permission is granted.
 * Clicking the popup focuses the app tab and opens the matching conversation.
 */
export function showBrowserInboxNotification(
  options: BrowserInboxNotificationOptions
): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;

  try {
    const notif = new Notification(options.title, {
      body: options.body,
      tag: options.tag,
      silent: true, // We play our own chime when unmuted
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus restrictions
      }
      options.onClick?.();
      notif.close();
    };
    window.setTimeout(() => {
      try {
        notif.close();
      } catch {
        // ignore
      }
    }, 8000);
  } catch {
    // Ignore browser notification restrictions inside sandboxed iframes
  }
}

/**
 * Distinct high-priority BlackBerry-style ascending double-ping chime for @tags / mentions.
 */
export function playMentionAlertChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const trigger = () => {
    try {
      const now = ctx.currentTime;
      const notes = [
        { freq: 1046.5, start: now, duration: 0.09, peak: 0.1 },        // C6
        { freq: 1318.51, start: now + 0.085, duration: 0.1, peak: 0.1 }, // E6
        { freq: 1567.98, start: now + 0.175, duration: 0.18, peak: 0.11 }, // G6
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, n.start);
        gain.gain.setValueAtTime(0.0001, n.start);
        gain.gain.exponentialRampToValueAtTime(n.peak, n.start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, n.start + n.duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(n.start);
        osc.stop(n.start + n.duration + 0.02);
      }
    } catch {
      // Ignore audio errors on restricted devices
    }
  };

  if (ctx.state === 'suspended') {
    void ctx.resume().then(trigger).catch(() => {});
  } else {
    trigger();
  }
}

/**
 * Soft warm reply chime for normal replies and assignments (distinct from @tag ping).
 */
export function playReplyNotificationChime(): void {
  playInboxNotificationChime();
}

let capturedOriginalTitle: string | null = null;
let capturedOriginalFaviconHref: string | null = null;

const BLACKBERRY_ASTERISK_FAVICON_DATA_URL =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
      `<rect width="64" height="64" rx="14" fill="#14204A"/>` +
      `<circle cx="46" cy="18" r="14" fill="#FFFFFF"/>` +
      `<g transform="translate(46 18)" stroke="#DC143C" stroke-width="4.4" stroke-linecap="round">` +
      `<line x1="0" y1="-9" x2="0" y2="9"/>` +
      `<line x1="-7.8" y1="-4.5" x2="7.8" y2="4.5"/>` +
      `<line x1="-7.8" y1="4.5" x2="7.8" y2="-4.5"/>` +
      `</g>` +
      `<text x="12" y="47" font-family="system-ui,sans-serif" font-size="24" font-weight="800" fill="#FFFFFF">TH</text>` +
      `</svg>`
  );

/**
 * Updates the browser tab title and favicon with the iconic BlackBerry Red Asterisk (*)
 * whenever unread alerts exist, and cleanly restores the original title & icon at 0 unread.
 */
export function syncBlackberryTabIndicator(options: {
  unreadCount: number;
  hasUnreadMention: boolean;
  dndActive?: boolean;
}): void {
  if (typeof document === 'undefined') return;

  if (capturedOriginalTitle === null) {
    capturedOriginalTitle = document.title || 'Thakur Handloom Orderbook';
  }

  let linkEl = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (capturedOriginalFaviconHref === null) {
    capturedOriginalFaviconHref = linkEl?.getAttribute('href') || '';
  }

  const count = Math.max(0, Math.floor(options.unreadCount || 0));
  const showSplat = count > 0 && !options.dndActive;

  if (showSplat) {
    const prefix = options.hasUnreadMention ? `* (${count}) @ ` : `* (${count}) `;
    document.title = `${prefix}${capturedOriginalTitle}`;
    if (!linkEl) {
      linkEl = document.createElement('link');
      linkEl.rel = 'icon';
      document.head.appendChild(linkEl);
    }
    if (linkEl.href !== BLACKBERRY_ASTERISK_FAVICON_DATA_URL) {
      linkEl.href = BLACKBERRY_ASTERISK_FAVICON_DATA_URL;
    }
  } else {
    if (document.title !== capturedOriginalTitle) {
      document.title = capturedOriginalTitle;
    }
    if (linkEl && capturedOriginalFaviconHref && linkEl.href !== capturedOriginalFaviconHref) {
      linkEl.href = capturedOriginalFaviconHref;
    }
  }
}
