import React, { useEffect, useRef } from 'react';
import {
  isValidTawkPropertyId,
  isValidTawkWidgetId,
  sanitizeTawkTags,
  type PublicTawkIntegrationSettings,
  type TawkIntegrationSettings,
} from '../types';

export type TawkSurface = 'client_portal' | 'public_order_form' | 'none';

export interface TawkVisitorIdentity {
  name?: string;
  email?: string;
  role?: string;
  partyName?: string;
  city?: string;
  gstin?: string;
  tags?: string[];
}

export interface TawkSupportContext {
  entityType: 'order' | 'packing_slip' | 'ticket' | 'order_form' | 'general';
  reference?: string;
  partyName?: string;
  status?: string;
  summary?: string;
  category?: string;
  department?: string;
  priority?: string;
  orderRef?: string;
}

export interface TawkTicketRaisedPayload {
  ticketNumber: string;
  partyName: string;
  category: string;
  department: string;
  priority: string;
  subject: string;
  orderRef?: string;
  contactPhone?: string;
  attachmentsCount?: number;
  autoOpenChat?: boolean;
}

interface TawkApiShape {
  visitor?: {
    name?: string;
    email?: string;
  };
  onLoad?: () => void;
  onStatusChange?: (status: string) => void;
  setAttributes?: (
    attributes: Record<string, string>,
    callback?: (error?: unknown) => void
  ) => void;
  addTags?: (tags: string[], callback?: (error?: unknown) => void) => void;
  addEvent?: (
    eventName: string,
    metadata?: Record<string, string>,
    callback?: (error?: unknown) => void
  ) => void;
  hideWidget?: () => void;
  showWidget?: () => void;
  maximize?: () => void;
  minimize?: () => void;
  toggle?: () => void;
  getStatus?: () => string;
}

declare global {
  interface Window {
    Tawk_API?: TawkApiShape;
    Tawk_LoadStart?: Date;
    __orderbookTawkLoadedPair?: string;
    __orderbookTawkReady?: boolean;
    __orderbookTawkActive?: boolean;
    __orderbookTawkPendingActions?: Array<() => void>;
  }
}

const TAWK_SCRIPT_DOM_ID = 'orderbook-tawk-embed-script';

function clampAttr(val?: string | null, max = 120): string {
  return String(val || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, max);
}

function enqueueOrRunTawkAction(fn: () => void) {
  if (typeof window === 'undefined') return;
  if (window.__orderbookTawkReady && window.Tawk_API) {
    try {
      fn();
    } catch {
      // Never throw UI errors from third-party widget callbacks
    }
    return;
  }
  window.__orderbookTawkPendingActions = window.__orderbookTawkPendingActions || [];
  window.__orderbookTawkPendingActions.push(fn);
}

function flushPendingTawkActions() {
  if (typeof window === 'undefined') return;
  const queue = window.__orderbookTawkPendingActions || [];
  window.__orderbookTawkPendingActions = [];
  for (const fn of queue) {
    try {
      fn();
    } catch {
      // Ignore individual callback failures
    }
  }
}

function sanitizeEventTag(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

/**
 * Programmatically attaches ERP document context (Order, Packing Slip, Ticket, or Order Form)
 * to the active Tawk.to visitor session and pops open the live chat drawer.
 * Returns false if Tawk.to is not currently active/configured on this surface.
 */
export function openTawkSupportWithContext(context?: TawkSupportContext): boolean {
  if (typeof window === 'undefined' || !window.__orderbookTawkActive) {
    return false;
  }

  enqueueOrRunTawkAction(() => {
    const api = window.Tawk_API;
    if (!api) return;

    if (context) {
      const eventNameMap: Record<TawkSupportContext['entityType'], string> = {
        order: 'sales-order-inquiry',
        packing_slip: 'packing-slip-inquiry',
        ticket: 'support-ticket-inquiry',
        order_form: 'public-order-form-help',
        general: 'portal-live-support',
      };
      const metadata: Record<string, string> = {};
      if (context.reference) metadata.reference = clampAttr(context.reference, 80);
      if (context.partyName) metadata.party = clampAttr(context.partyName, 100);
      if (context.status) metadata.status = clampAttr(context.status, 60);
      if (context.category) metadata.category = clampAttr(context.category, 80);
      if (context.department) metadata.department = clampAttr(context.department, 60);
      if (context.priority) metadata.priority = clampAttr(context.priority, 30);
      if (context.orderRef) metadata.orderRef = clampAttr(context.orderRef, 60);
      if (context.summary) metadata.summary = clampAttr(context.summary, 180);

      if (typeof api.addEvent === 'function') {
        api.addEvent(eventNameMap[context.entityType], metadata, () => {});
      }

      const tagsToAdd: string[] = [];
      const refTag = sanitizeEventTag(context.reference);
      if (refTag) tagsToAdd.push(refTag);
      if (context.entityType !== 'general') {
        tagsToAdd.push(sanitizeEventTag(context.entityType));
      }
      const orderTag = sanitizeEventTag(context.orderRef);
      if (orderTag) tagsToAdd.push(orderTag);
      if (tagsToAdd.length > 0 && typeof api.addTags === 'function') {
        api.addTags(tagsToAdd, () => {});
      }
    }

    if (typeof api.showWidget === 'function') {
      api.showWidget();
    }
    if (typeof api.maximize === 'function') {
      api.maximize();
    }
  });

  return true;
}

/**
 * Logs a newly raised CRM Support Ticket directly into the active Tawk.to visitor timeline
 * with structured ticket metadata & searchable tags, and optionally opens the live chat drawer.
 */
export function notifyTawkTicketRaised(payload: TawkTicketRaisedPayload): boolean {
  if (typeof window === 'undefined' || !window.__orderbookTawkActive) {
    return false;
  }

  enqueueOrRunTawkAction(() => {
    const api = window.Tawk_API;
    if (!api) return;

    const metadata: Record<string, string> = {
      ticket: clampAttr(payload.ticketNumber, 60),
      party: clampAttr(payload.partyName, 100),
      category: clampAttr(payload.category, 80),
      department: clampAttr(payload.department, 60),
      priority: clampAttr(payload.priority, 30),
      subject: clampAttr(payload.subject, 160),
    };
    if (payload.orderRef) {
      metadata.orderRef = clampAttr(payload.orderRef, 60);
    }
    if (payload.contactPhone) {
      metadata.phone = clampAttr(payload.contactPhone, 32);
    }
    if (payload.attachmentsCount && payload.attachmentsCount > 0) {
      metadata.attachments = `${payload.attachmentsCount} file(s)`;
    }

    if (typeof api.addEvent === 'function') {
      api.addEvent('crm-ticket-raised', metadata, () => {});
    }

    const tags = sanitizeTawkTags([
      'crm-ticket',
      sanitizeEventTag(payload.ticketNumber),
      `priority-${sanitizeEventTag(payload.priority)}`,
      sanitizeEventTag(payload.department),
      payload.orderRef ? sanitizeEventTag(payload.orderRef) : '',
    ]);
    if (tags.length > 0 && typeof api.addTags === 'function') {
      api.addTags(tags, () => {});
    }

    if (payload.autoOpenChat !== false) {
      if (typeof api.showWidget === 'function') {
        api.showWidget();
      }
      if (typeof api.maximize === 'function') {
        api.maximize();
      }
    }
  });

  return true;
}

export interface TawkWidgetControllerProps {
  config: TawkIntegrationSettings | PublicTawkIntegrationSettings | null;
  activeSurface: TawkSurface;
  visitor?: TawkVisitorIdentity;
}

export const TawkWidgetController: React.FC<TawkWidgetControllerProps> = ({
  config,
  activeSurface,
  visitor,
}) => {
  const lastIdentityKeyRef = useRef<string>('');

  const propertyId = String(config?.propertyId || '').trim();
  const widgetId = String(config?.widgetId || '').trim();

  const surfaceEligible =
    activeSurface === 'client_portal'
      ? Boolean(config?.enableClientPortals !== false)
      : activeSurface === 'public_order_form'
      ? Boolean(config?.enablePublicOrderForm !== false)
      : false;

  const shouldShow =
    Boolean(config?.enabled) &&
    surfaceEligible &&
    isValidTawkPropertyId(propertyId) &&
    isValidTawkWidgetId(widgetId);

  const autoIdentify = config?.autoIdentify !== false;
  const defaultTagsKey = sanitizeTawkTags(config?.defaultTags).join(',');

  // Lifecycle effect: inject/show when eligible, strictly hide on ineligible surfaces or sign-out
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    if (!shouldShow) {
      window.__orderbookTawkActive = false;
      if (window.Tawk_API && typeof window.Tawk_API.hideWidget === 'function') {
        try {
          window.Tawk_API.hideWidget();
        } catch {
          // Ignore teardown errors
        }
      }
      return;
    }

    window.__orderbookTawkActive = true;
    const pairKey = `${propertyId}/${widgetId}`;

    // Initialize Tawk_API before injecting script
    window.Tawk_API = window.Tawk_API || {};
    window.Tawk_LoadStart = window.Tawk_LoadStart || new Date();

    // Pre-populate visitor identity before script boot when auto-identify is enabled
    if (autoIdentify && visitor) {
      const preName = clampAttr(visitor.name || visitor.partyName, 100);
      const preEmail = clampAttr(visitor.email, 120);
      if (preName || preEmail) {
        window.Tawk_API.visitor = {
          ...(preName ? { name: preName } : {}),
          ...(preEmail ? { email: preEmail } : {}),
        };
      }
    }

    const previousOnLoad = window.Tawk_API.onLoad;
    window.Tawk_API.onLoad = () => {
      window.__orderbookTawkReady = true;
      if (typeof previousOnLoad === 'function') {
        try {
          previousOnLoad();
        } catch {
          // Ignore chained onLoad failure
        }
      }
      if (!window.__orderbookTawkActive) {
        window.Tawk_API?.hideWidget?.();
        return;
      }
      window.Tawk_API?.showWidget?.();
      flushPendingTawkActions();
    };

    const existingScript = document.getElementById(TAWK_SCRIPT_DOM_ID);
    if (!existingScript || window.__orderbookTawkLoadedPair !== pairKey) {
      // Strict allowlist verification before constructing the official Tawk.to embed URL
      if (!isValidTawkPropertyId(propertyId) || !isValidTawkWidgetId(widgetId)) {
        window.__orderbookTawkActive = false;
        return;
      }
      if (existingScript) {
        existingScript.remove();
        window.__orderbookTawkReady = false;
      }
      const script = document.createElement('script');
      script.id = TAWK_SCRIPT_DOM_ID;
      script.async = true;
      script.src = `https://embed.tawk.to/${encodeURIComponent(propertyId)}/${encodeURIComponent(widgetId)}`;
      script.charset = 'UTF-8';
      script.setAttribute('crossorigin', '*');
      document.head.appendChild(script);
      window.__orderbookTawkLoadedPair = pairKey;
    } else if (window.__orderbookTawkReady) {
      window.Tawk_API?.showWidget?.();
      flushPendingTawkActions();
    }

    return () => {
      // Hide cleanly when controller unmounts (e.g., user signs out or navigates away)
      window.__orderbookTawkActive = false;
      if (window.Tawk_API && typeof window.Tawk_API.hideWidget === 'function') {
        try {
          window.Tawk_API.hideWidget();
        } catch {
          // Ignore unmount errors
        }
      }
    };
  }, [shouldShow, propertyId, widgetId, autoIdentify]);

  // Identity & Tag Sync effect: updates Tawk.to attributes once profile/party resolves
  useEffect(() => {
    if (!shouldShow || !autoIdentify) return;

    const cleanName = clampAttr(visitor?.name || visitor?.partyName, 100);
    const cleanEmail = clampAttr(visitor?.email, 120);
    const cleanRole = clampAttr(visitor?.role, 60);
    const cleanParty = clampAttr(visitor?.partyName, 120);
    const cleanCity = clampAttr(visitor?.city, 80);
    const cleanGstin = clampAttr(visitor?.gstin, 32);

    const surfaceTag =
      activeSurface === 'public_order_form'
        ? 'public-order-form'
        : 'client-portal';
    const mergedTags = sanitizeTawkTags([
      surfaceTag,
      ...(config?.defaultTags || []),
      ...(visitor?.tags || []),
    ]);

    const fingerprint = JSON.stringify({
      cleanName,
      cleanEmail,
      cleanRole,
      cleanParty,
      cleanCity,
      cleanGstin,
      mergedTags,
    });
    if (fingerprint === lastIdentityKeyRef.current) return;
    lastIdentityKeyRef.current = fingerprint;

    enqueueOrRunTawkAction(() => {
      const api = window.Tawk_API;
      if (!api) return;

      const attributes: Record<string, string> = {};
      if (cleanName) attributes.name = cleanName;
      if (cleanEmail) attributes.email = cleanEmail;
      if (cleanRole) attributes.role = cleanRole;
      if (cleanParty) attributes.party = cleanParty;
      if (cleanCity) attributes.city = cleanCity;
      if (cleanGstin) attributes.gstin = cleanGstin;

      if (Object.keys(attributes).length > 0 && typeof api.setAttributes === 'function') {
        api.setAttributes(attributes, () => {});
      }
      if (mergedTags.length > 0 && typeof api.addTags === 'function') {
        api.addTags(mergedTags, () => {});
      }
    });
  }, [
    shouldShow,
    autoIdentify,
    activeSurface,
    defaultTagsKey,
    visitor?.name,
    visitor?.email,
    visitor?.role,
    visitor?.partyName,
    visitor?.city,
    visitor?.gstin,
    visitor?.tags?.join(','),
  ]);

  return null;
};
