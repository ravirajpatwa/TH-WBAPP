import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  MessageSquare,
  RotateCcw,
  Save,
  ShieldCheck,
  Wand2,
} from 'lucide-react';
import {
  DEFAULT_TAWK_INTEGRATION_SETTINGS,
  isValidTawkPropertyId,
  isValidTawkWidgetId,
  parseTawkSnippetOrUrl,
  sanitizeTawkTags,
  type TawkIntegrationSettings,
  type UpdateTawkIntegrationInput,
} from '../types';

export interface TawkIntegrationSettingsPanelProps {
  settings: TawkIntegrationSettings;
  onSave: (input: UpdateTawkIntegrationInput) => Promise<void>;
}

function formatUpdatedAt(iso?: string): string {
  if (!iso) return 'Not saved yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not saved yet';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export const TawkIntegrationSettingsPanel: React.FC<TawkIntegrationSettingsPanelProps> = ({
  settings,
  onSave,
}) => {
  const [enabled, setEnabled] = useState(settings.enabled);
  const [propertyId, setPropertyId] = useState(settings.propertyId);
  const [widgetId, setWidgetId] = useState(settings.widgetId);
  const [enableClientPortals, setEnableClientPortals] = useState(
    settings.enableClientPortals
  );
  const [enablePublicOrderForm, setEnablePublicOrderForm] = useState(
    settings.enablePublicOrderForm
  );
  const [autoIdentify, setAutoIdentify] = useState(settings.autoIdentify);
  const [tagsText, setTagsText] = useState((settings.defaultTags || []).join(', '));
  const [snippetInput, setSnippetInput] = useState('');
  const [snippetFeedback, setSnippetFeedback] = useState<{
    tone: 'ok' | 'err';
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    setEnabled(settings.enabled);
    setPropertyId(settings.propertyId);
    setWidgetId(settings.widgetId);
    setEnableClientPortals(settings.enableClientPortals);
    setEnablePublicOrderForm(settings.enablePublicOrderForm);
    setAutoIdentify(settings.autoIdentify);
    setTagsText((settings.defaultTags || []).join(', '));
  }, [settings]);

  const trimmedProperty = propertyId.trim();
  const trimmedWidget = widgetId.trim();
  const propertyValid = !trimmedProperty || isValidTawkPropertyId(trimmedProperty);
  const widgetValid = !trimmedWidget || isValidTawkWidgetId(trimmedWidget);
  const bothValid =
    isValidTawkPropertyId(trimmedProperty) && isValidTawkWidgetId(trimmedWidget);

  const parsedTags = useMemo(
    () =>
      sanitizeTawkTags(
        tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      ),
    [tagsText]
  );

  const isDirty = useMemo(() => {
    const savedTags = sanitizeTawkTags(settings.defaultTags || []).join(',');
    return (
      enabled !== settings.enabled ||
      trimmedProperty !== (settings.propertyId || '').trim() ||
      trimmedWidget !== (settings.widgetId || '').trim() ||
      enableClientPortals !== settings.enableClientPortals ||
      enablePublicOrderForm !== settings.enablePublicOrderForm ||
      autoIdentify !== settings.autoIdentify ||
      parsedTags.join(',') !== savedTags
    );
  }, [
    enabled,
    trimmedProperty,
    trimmedWidget,
    enableClientPortals,
    enablePublicOrderForm,
    autoIdentify,
    parsedTags,
    settings,
  ]);

  const directChatUrl = bothValid
    ? `https://tawk.to/chat/${trimmedProperty}/${trimmedWidget}`
    : '';
  const embedScriptUrl = bothValid
    ? `https://embed.tawk.to/${trimmedProperty}/${trimmedWidget}`
    : '';

  const handleExtractFromSnippet = (rawVal?: string) => {
    const source = rawVal !== undefined ? rawVal : snippetInput;
    const parsed = parseTawkSnippetOrUrl(source);
    if (!parsed) {
      setSnippetFeedback({
        tone: 'err',
        message:
          'Could not detect a valid Tawk.to Property ID and Widget ID. Paste the full Tawk.to script snippet or Direct Chat URL.',
      });
      return;
    }
    setPropertyId(parsed.propertyId);
    setWidgetId(parsed.widgetId);
    setErrorMsg(null);
    setSnippetFeedback({
      tone: 'ok',
      message: `Extracted Property ID (${parsed.propertyId}) and Widget ID (${parsed.widgetId}). Click Save Configuration to apply.`,
    });
  };

  const handleReset = () => {
    const base = settings || DEFAULT_TAWK_INTEGRATION_SETTINGS;
    setEnabled(base.enabled);
    setPropertyId(base.propertyId);
    setWidgetId(base.widgetId);
    setEnableClientPortals(base.enableClientPortals);
    setEnablePublicOrderForm(base.enablePublicOrderForm);
    setAutoIdentify(base.autoIdentify);
    setTagsText((base.defaultTags || []).join(', '));
    setSnippetInput('');
    setSnippetFeedback(null);
    setErrorMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(false);

    if (trimmedProperty && !isValidTawkPropertyId(trimmedProperty)) {
      setErrorMsg(
        'Property ID must be a 24-character hexadecimal string from your Tawk.to dashboard.'
      );
      return;
    }
    if (trimmedWidget && !isValidTawkWidgetId(trimmedWidget)) {
      setErrorMsg(
        'Widget ID must be 4 to 40 alphanumeric characters (for example, default or 1ka89d72i).'
      );
      return;
    }
    if (enabled && (!trimmedProperty || !trimmedWidget)) {
      setErrorMsg(
        'Enter both Property ID and Widget ID before enabling Tawk.to Live Support.'
      );
      return;
    }

    setSaving(true);
    try {
      await onSave({
        enabled,
        propertyId: trimmedProperty,
        widgetId: trimmedWidget,
        enableClientPortals,
        enablePublicOrderForm,
        autoIdentify,
        defaultTags: parsedTags,
      });
      setSavedNotice(true);
      setSnippetFeedback(null);
      window.setTimeout(() => setSavedNotice(false), 3500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to save Tawk.to configuration.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyEmbedUrl = () => {
    if (!embedScriptUrl) return;
    void navigator.clipboard?.writeText(embedScriptUrl).then(() => {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    });
  };

  const activeSurfacesSummary = useMemo(() => {
    if (!settings.enabled || !isValidTawkPropertyId(settings.propertyId) || !isValidTawkWidgetId(settings.widgetId)) {
      return 'Paused — not shown to external users';
    }
    const list: string[] = [];
    if (settings.enableClientPortals) list.push('Client Portals');
    if (settings.enablePublicOrderForm) list.push('Public Order Form');
    return list.length > 0 ? `Live on ${list.join(' · ')}` : 'Enabled, no surfaces selected';
  }, [settings]);

  const isLiveNow =
    settings.enabled &&
    isValidTawkPropertyId(settings.propertyId) &&
    isValidTawkWidgetId(settings.widgetId) &&
    (settings.enableClientPortals || settings.enablePublicOrderForm);

  return (
    <div className="space-y-6">
      {/* Top Status & Action Header */}
      <div className="bg-white border border-[#D8E0EE] rounded-lg p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-4 h-4 text-[#C8102E] shrink-0" />
            <h2 className="text-base font-semibold text-[#14204A]">
              Tawk.to Live Support Integration
            </h2>
          </div>
          <p className="text-xs text-[#5C6B8A] max-w-2xl leading-relaxed">
            Routes external Buyer, Agent, Vendor, and Public Order Form customer support exclusively
            into your Tawk.to dashboard while keeping internal team Inbox and BlackBerry Red Asterisk
            mentions active for office staff.
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            <span
              className={`font-semibold ${
                isLiveNow ? 'text-[#15803D]' : 'text-[#5C6B8A]'
              }`}
            >
              {activeSurfacesSummary}
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">
              ·
            </span>
            <span className="text-[#5C6B8A] font-mono tabular-nums text-[11px]">
              Updated {formatUpdatedAt(settings.updatedAt)}
            </span>
            {settings.updatedByName && (
              <>
                <span className="text-[#CBD5E1]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[#5C6B8A]">by {settings.updatedByName}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href="https://dashboard.tawk.to/"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
          >
            <span>Open Tawk.to Dashboard</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#5C6B8A]" />
          </a>
        </div>
      </div>

      {/* Main 2-Column Configuration Layout */}
      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Core Credentials & Surface Controls */}
        <div className="lg:col-span-8 bg-white border border-[#D8E0EE] rounded-lg divide-y divide-[#E6ECF5]">
          {/* Section 1: Master Switch */}
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-[#14204A]">
                Enable Tawk.to Live Support
              </h3>
              <p className="text-xs text-[#5C6B8A] mt-0.5">
                Activate the Tawk.to chat widget on enabled external surfaces immediately after saving.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              onClick={() => setEnabled((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E] focus-visible:ring-offset-2 ${
                enabled ? 'bg-[#16A34A]' : 'bg-[#CBD5E1]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                  enabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Section 2: Smart Paste Extractor */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <label
                  htmlFor="tawk-snippet-paste"
                  className="block text-xs font-semibold text-[#14204A]"
                >
                  Quick Paste Embed Code or Direct Chat Link
                </label>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                  Paste your Tawk.to script snippet or link and we will extract both IDs automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExtractFromSnippet()}
                disabled={!snippetInput.trim()}
                className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap shrink-0 disabled:opacity-45"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#1B2A5E]" />
                <span>Extract IDs</span>
              </button>
            </div>
            <textarea
              id="tawk-snippet-paste"
              rows={2}
              value={snippetInput}
              onChange={(e) => {
                const val = e.target.value;
                setSnippetInput(val);
                if (val.includes('tawk.to/')) {
                  handleExtractFromSnippet(val);
                } else {
                  setSnippetFeedback(null);
                }
              }}
              placeholder="Paste https://embed.tawk.to/... or your full <script> snippet here"
              className="w-full rounded-md border border-[#D8E0EE] bg-[#F8FAFD] px-3 py-2 font-mono text-xs text-[#14204A] placeholder:text-[#8A98B5] focus:bg-white focus:border-[#1B2A5E] focus:outline-none"
            />
            {snippetFeedback && (
              <p
                className={`text-xs ${
                  snippetFeedback.tone === 'ok' ? 'text-[#15803D]' : 'text-[#C8102E]'
                }`}
              >
                {snippetFeedback.message}
              </p>
            )}
          </div>

          {/* Section 3: Property ID & Widget ID */}
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="tawk-property-id"
                  className="block text-xs font-semibold text-[#14204A] mb-1.5"
                >
                  Property ID
                </label>
                <input
                  id="tawk-property-id"
                  type="text"
                  value={propertyId}
                  onChange={(e) => {
                    setPropertyId(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="24-character hex ID"
                  autoComplete="off"
                  spellCheck={false}
                  className={`w-full rounded-md border px-3 py-2 font-mono text-xs text-[#14204A] focus:outline-none ${
                    propertyValid
                      ? 'border-[#D8E0EE] focus:border-[#1B2A5E]'
                      : 'border-[#DC2626] bg-[#FEF2F2]'
                  }`}
                />
                {!propertyValid && (
                  <p className="mt-1 text-[11px] text-[#DC2626]">
                    Expected a 24-character hexadecimal Property ID.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="tawk-widget-id"
                  className="block text-xs font-semibold text-[#14204A] mb-1.5"
                >
                  Widget ID
                </label>
                <input
                  id="tawk-widget-id"
                  type="text"
                  value={widgetId}
                  onChange={(e) => {
                    setWidgetId(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="e.g. 1ka89d72i or default"
                  autoComplete="off"
                  spellCheck={false}
                  className={`w-full rounded-md border px-3 py-2 font-mono text-xs text-[#14204A] focus:outline-none ${
                    widgetValid
                      ? 'border-[#D8E0EE] focus:border-[#1B2A5E]'
                      : 'border-[#DC2626] bg-[#FEF2F2]'
                  }`}
                />
                {!widgetValid && (
                  <p className="mt-1 text-[11px] text-[#DC2626]">
                    Expected 4 to 40 alphanumeric characters.
                  </p>
                )}
              </div>
            </div>

            {bothValid && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#5C6B8A]">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                  <span className="font-mono text-[11px] text-[#14204A] truncate">
                    {embedScriptUrl}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyEmbedUrl}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1B2A5E] hover:text-[#C8102E] cursor-pointer whitespace-nowrap"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="w-3 h-3 text-[#15803D]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Embed URL</span>
                      </>
                    )}
                  </button>
                  <a
                    href={directChatUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1B2A5E] hover:text-[#C8102E] whitespace-nowrap"
                  >
                    <span>Test Direct Chat</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Section 4: Active Surfaces & Visitor Identity */}
          <div className="p-5 space-y-4">
            <h3 className="text-xs font-semibold text-[#14204A]">
              Surfaces & Visitor Identity
            </h3>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <span className="block text-xs font-medium text-[#14204A]">
                  Client Portals (Buyers, Agents & Vendors)
                </span>
                <span className="block text-[11px] text-[#5C6B8A] mt-0.5">
                  Replaces the built-in Inbox and Order/Packing Slip/Ticket reply inputs for external
                  portal accounts with context-aware Tawk.to Live Support.
                </span>
              </div>
              <input
                type="checkbox"
                checked={enableClientPortals}
                onChange={(e) => setEnableClientPortals(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#B8C4DC] text-[#1B2A5E] focus:ring-[#1B2A5E]"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <span className="block text-xs font-medium text-[#14204A]">
                  Public Shared Sales Order Form
                </span>
                <span className="block text-[11px] text-[#5C6B8A] mt-0.5">
                  Shows the Tawk.to widget on link-only Sales Order requirement forms, pre-tagged with
                  the party name so buyers can ask questions while ordering.
                </span>
              </div>
              <input
                type="checkbox"
                checked={enablePublicOrderForm}
                onChange={(e) => setEnablePublicOrderForm(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#B8C4DC] text-[#1B2A5E] focus:ring-[#1B2A5E]"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <span className="block text-xs font-medium text-[#14204A]">
                  Auto-Pass Signed-In User Name, Email, Role & Party Name
                </span>
                <span className="block text-[11px] text-[#5C6B8A] mt-0.5">
                  Populates Tawk.to visitor details automatically and logs Order / Packing Slip /
                  Ticket reference events when a user clicks Live Support inside a drawer.
                </span>
              </div>
              <input
                type="checkbox"
                checked={autoIdentify}
                onChange={(e) => setAutoIdentify(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#B8C4DC] text-[#1B2A5E] focus:ring-[#1B2A5E]"
              />
            </label>

            <div className="pt-1">
              <label
                htmlFor="tawk-default-tags"
                className="block text-xs font-medium text-[#14204A] mb-1"
              >
                Default Visitor Tags (optional, comma-separated)
              </label>
              <input
                id="tawk-default-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="erp-portal, sales-support"
                className="w-full rounded-md border border-[#D8E0EE] px-3 py-2 text-xs text-[#14204A] focus:border-[#1B2A5E] focus:outline-none"
              />
              {parsedTags.length > 0 && (
                <p className="mt-1 text-[11px] text-[#5C6B8A] font-mono">
                  Applied tags: {parsedTags.join(' · ')}
                </p>
              )}
            </div>
          </div>

          {/* Error & Footer Action Bar */}
          <div className="p-5 bg-[#FAFBFD] rounded-b-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-h-[20px]">
              {errorMsg && (
                <div className="flex items-center gap-1.5 text-xs text-[#C8102E]">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
              {savedNotice && !errorMsg && (
                <div className="flex items-center gap-1.5 text-xs text-[#15803D] font-medium">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Tawk.to Live Support settings saved and synced.</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleReset}
                disabled={!isDirty || saving}
                className="btn-secondary px-3.5 py-2 text-xs whitespace-nowrap disabled:opacity-45"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="submit"
                disabled={saving || (!isDirty && !errorMsg)}
                className="btn-primary px-4 py-2 text-xs whitespace-nowrap disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving…' : 'Save Configuration'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Concise Setup Reference & Role Scope Matrix */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-[#D8E0EE] rounded-lg p-5 space-y-3">
            <h3 className="text-xs font-semibold text-[#14204A]">
              Where Tawk.to Appears
            </h3>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-baseline justify-between gap-3 py-1.5 border-b border-[#EDF1F8]">
                <span className="text-[#14204A] font-medium">Buyer, Agent & Vendor Portals</span>
                <span className="text-[#15803D] font-medium shrink-0">Tawk.to Only</span>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-1.5 border-b border-[#EDF1F8]">
                <span className="text-[#14204A] font-medium">Public Shared Order Form</span>
                <span className="text-[#15803D] font-medium shrink-0">Tawk.to Only</span>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-1.5">
                <span className="text-[#14204A] font-medium">Mill Staff (Admin / Ops)</span>
                <span className="text-[#5C6B8A] shrink-0">Internal Inbox</span>
              </div>
            </div>
            <p className="text-[11px] text-[#5C6B8A] leading-relaxed pt-1">
              Staff accounts keep internal Operations Chat, department @channels, and BlackBerry Red
              Asterisk @tag alerts. Answer external buyer chats inside your Tawk.to web console or
              Tawk.to mobile app.
            </p>
          </div>

          <div className="bg-white border border-[#D8E0EE] rounded-lg p-5 space-y-2.5">
            <h3 className="text-xs font-semibold text-[#14204A]">
              Finding Your Tawk.to IDs
            </h3>
            <ol className="space-y-2 text-xs text-[#44537A] list-decimal list-inside leading-relaxed">
              <li>
                Open your <span className="font-medium text-[#14204A]">Tawk.to Dashboard</span> and
                go to <span className="font-medium text-[#14204A]">Administration → Channels → Chat Widget</span>.
              </li>
              <li>
                Copy either the <span className="font-medium text-[#14204A]">Direct Chat Link</span>{' '}
                or the full <span className="font-medium text-[#14204A]">Widget Code</span> snippet.
              </li>
              <li>
                Paste it into the Quick Paste box on the left and click{' '}
                <span className="font-medium text-[#14204A]">Save Configuration</span>.
              </li>
            </ol>
          </div>
        </div>
      </form>
    </div>
  );
};
