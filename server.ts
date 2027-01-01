import 'dotenv/config';
import crypto from 'crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { verifyUnifiedBearerToken } from './src/lib/whatsappSession.ts';
import {
  consumeRateLimit,
  getTrustedClientIp,
} from './src/lib/rateLimiter.ts';
import { attachRealtimeWebSocket } from './src/lib/realtimeBus.ts';
import dbApiRouter from './src/routes/dbApi.ts';
import clientCodeAuthApiRouter from './src/routes/clientCodeAuthApi.ts';
import { mountMojoAuthRoutes } from './src/routes/mojoAuthApi.ts';
import publicOrderLinkApiRouter from './src/routes/publicOrderLinkApi.ts';
import catalogueApiRouter from './src/routes/catalogueApi.ts';
import whatsappApiRouter from './src/routes/whatsappApi.ts';
import whatsappAuthApiRouter from './src/routes/whatsappAuthApi.ts';
import workforcePublicApiRouter from './src/routes/workforcePublicApi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const app = express();

// Trust single Cloud Run / reverse-proxy hop so req.ip cannot be spoofed via raw X-Forwarded-For
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Defensive HTTP security headers (iframe-compatible; omits X-Frame-Options: DENY)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return next();
});

app.use('/api/db/migrate-from-firestore', express.json({ limit: '25mb' }));
app.use('/api/db/backup/restore', express.json({ limit: '50mb' }));
app.use('/api/catalogue', express.json({ limit: '6mb' }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Mount MojoAuth OIDC / OAuth 2.0 popup routes (/api/auth/url, /auth/callback, /api/auth/status, /api/auth/logout)
mountMojoAuthRoutes(app);

// Mount public rate-limited Workforce Staff Code lookup, Direct Order Link & Visual Item Catalogue APIs
app.use('/api/public', workforcePublicApiRouter);
app.use('/api/public', publicOrderLinkApiRouter);
app.use('/api', catalogueApiRouter);

// Mount PostgreSQL (Cloud SQL + Drizzle) authenticated API
app.use('/api/db', dbApiRouter);

// Mount WhatsApp Sign-In (OTPLess server-side verification) & Client Code Sign-In
app.use('/api/auth/whatsapp', whatsappAuthApiRouter);
app.use('/api/auth/client-code', clientCodeAuthApiRouter);

// Mount Meta WhatsApp Cloud API authenticated proxy
app.use('/api/whatsapp', whatsappApiRouter);

// =========================================================================
// Firebase Auth ID Token Verification (via Firebase Admin SDK)
// =========================================================================
const BOOTSTRAPPED_ADMIN_EMAIL = 'ryvtex@gmail.com';

interface VerifiedAuthUser {
  uid: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
}

async function verifyFirebaseBearerToken(
  authHeader: string | undefined,
  options: { requireGmail?: boolean } = {}
): Promise<VerifiedAuthUser> {
  const { requireGmail = true } = options;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing Authorization Bearer token.');
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new Error('Missing Authorization Bearer token.');
  }

  const verified = await verifyUnifiedBearerToken(token);
  if (!verified.emailVerified || !verified.email) {
    throw new Error('Verified identity is required.');
  }

  const email = verified.email;
  const isAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL;
  const isGmail = /^[^@\s]+@gmail\.com$/.test(email);
  if (
    requireGmail &&
    verified.authMethod !== 'whatsapp' &&
    !isAdmin &&
    !isGmail
  ) {
    throw new Error('Client Portal file access requires a verified @gmail.com account.');
  }

  return {
    uid: verified.uid,
    email,
    displayName: verified.displayName,
    isAdmin,
  };
}

// =========================================================================
// Authenticated CRM Photo + PDF Attachment Storage API
// =========================================================================
const CRM_UPLOADS_DIR = path.resolve(__dirname, 'data', 'crm_uploads');
fs.mkdirSync(CRM_UPLOADS_DIR, { recursive: true });

const ALLOWED_CRM_MIME_TYPES: Record<string, { ext: string; kind: 'photo' | 'pdf' }> = {
  'image/jpeg': { ext: '.jpg', kind: 'photo' },
  'image/png': { ext: '.png', kind: 'photo' },
  'image/webp': { ext: '.webp', kind: 'photo' },
  'application/pdf': { ext: '.pdf', kind: 'pdf' },
};

const FILE_ID_PATTERN = /^crm_[0-9]+_[a-f0-9]{16}$/;

function verifyFileMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

function sanitizeDisplayFileName(rawName: string, fallbackExt: string): string {
  const decoded = rawName.trim();
  const base = path.basename(decoded).replace(/[^a-zA-Z0-9._\- ]+/g, '_').trim();
  if (!base) return `attachment${fallbackExt}`;
  return base.slice(0, 120);
}

function resolveConfinedUploadPath(fileName: string): string {
  const resolved = path.resolve(CRM_UPLOADS_DIR, fileName);
  if (!resolved.startsWith(CRM_UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid file path.');
  }
  return resolved;
}

interface StoredAttachmentMeta {
  id: string;
  storedFileName: string;
  originalName: string;
  mimeType: string;
  kind: 'photo' | 'pdf';
  size: number;
  ownerUid: string;
  ownerEmail: string;
  partyPortalGmail: string;
  uploadedBy: string;
  uploadedByRole: 'admin' | 'client';
  uploadedAt: string;
}

app.post(
  '/api/crm/upload',
  express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    limit: '6mb',
  }),
  async (req, res) => {
    try {
      const caller = await verifyFirebaseBearerToken(req.headers.authorization);
      const uploadLimit = consumeRateLimit(
        'crm_file_upload',
        `uid:${caller.uid}`,
        { path: req.originalUrl, method: req.method }
      );
      if (!uploadLimit.allowed) {
        res.setHeader('Retry-After', String(uploadLimit.retryAfterSeconds));
        return res.status(429).json({
          error: 'Too many file uploads in a short period. Please wait a few minutes before uploading again.',
          retryAfterSeconds: uploadLimit.retryAfterSeconds,
        });
      }
      const rawContentType = (req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const spec = ALLOWED_CRM_MIME_TYPES[rawContentType];
      if (!spec) {
        return res.status(400).json({
          error: 'Only JPG, PNG, WEBP photos and PDF documents are supported.',
        });
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ error: 'Empty file upload.' });
      }
      if (req.body.length > 6 * 1024 * 1024) {
        return res.status(413).json({ error: 'File exceeds the 6 MB upload limit.' });
      }
      if (!verifyFileMagicBytes(req.body, rawContentType)) {
        return res.status(400).json({
          error: 'File contents do not match a valid JPG, PNG, WEBP photo or PDF document.',
        });
      }

      const rawHeaderName = String(req.headers['x-file-name'] || '');
      let decodedName = rawHeaderName;
      try {
        decodedName = decodeURIComponent(rawHeaderName);
      } catch {
        decodedName = rawHeaderName;
      }
      const originalName = sanitizeDisplayFileName(decodedName, spec.ext);

      const requestedPartyGmail = String(req.headers['x-party-gmail'] || '')
        .trim()
        .toLowerCase();
      const validRequestedGmail = /^[^@\s]+@gmail\.com$/.test(requestedPartyGmail)
        ? requestedPartyGmail
        : '';
      // Client portal users are strictly locked to their verified Gmail; admins may attach to a party's Gmail
      const scopedPartyGmail = caller.isAdmin ? validRequestedGmail : caller.email;

      const fileId = `crm_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
      const storedFileName = `${fileId}${spec.ext}`;
      const binaryPath = resolveConfinedUploadPath(storedFileName);
      const metaPath = resolveConfinedUploadPath(`${fileId}.meta.json`);

      const uploadedAt = new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      const meta: StoredAttachmentMeta = {
        id: fileId,
        storedFileName,
        originalName,
        mimeType: rawContentType,
        kind: spec.kind,
        size: req.body.length,
        ownerUid: caller.uid,
        ownerEmail: caller.email,
        partyPortalGmail: scopedPartyGmail,
        uploadedBy: caller.displayName,
        uploadedByRole: caller.isAdmin ? 'admin' : 'client',
        uploadedAt,
      };

      fs.writeFileSync(binaryPath, req.body);
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');

      return res.status(201).json({
        id: meta.id,
        name: meta.originalName,
        mimeType: meta.mimeType,
        kind: meta.kind,
        size: meta.size,
        url: `/api/crm/files/${meta.id}`,
        uploadedBy: meta.uploadedBy,
        uploadedByRole: meta.uploadedByRole,
        uploadedAt: meta.uploadedAt,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Upload failed.';
      const status = msg.includes('token') || msg.includes('Authorization') || msg.includes('Verified')
        ? 401
        : 400;
      return res.status(status).json({ error: msg });
    }
  }
);

app.get('/api/crm/files/:fileId', async (req, res) => {
  try {
    const caller = await verifyFirebaseBearerToken(req.headers.authorization);
    const { fileId } = req.params;
    if (!FILE_ID_PATTERN.test(fileId)) {
      return res.status(400).json({ error: 'Invalid file identifier.' });
    }

    const metaPath = resolveConfinedUploadPath(`${fileId}.meta.json`);
    if (!fs.existsSync(metaPath)) {
      return res.status(404).json({ error: 'Attachment not found.' });
    }

    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredAttachmentMeta;
    const isAuthorized =
      caller.isAdmin ||
      caller.email === meta.ownerEmail ||
      (meta.partyPortalGmail !== '' && caller.email === meta.partyPortalGmail);

    if (!isAuthorized) {
      return res.status(403).json({ error: 'Access denied to this CRM attachment.' });
    }

    const binaryPath = resolveConfinedUploadPath(meta.storedFileName);
    if (!fs.existsSync(binaryPath)) {
      return res.status(404).json({ error: 'Attachment file missing.' });
    }

    const safeHeaderFileName = meta.originalName.replace(/["\\\r\n]/g, '_');
    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Disposition', `inline; filename="${safeHeaderFileName}"`);
    return res.sendFile(binaryPath);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unable to fetch attachment.';
    const status = msg.includes('token') || msg.includes('Authorization') ? 401 : 500;
    return res.status(status).json({ error: msg });
  }
});

app.delete('/api/crm/files/:fileId', async (req, res) => {
  try {
    const caller = await verifyFirebaseBearerToken(req.headers.authorization);
    const { fileId } = req.params;
    if (!FILE_ID_PATTERN.test(fileId)) {
      return res.status(400).json({ error: 'Invalid file identifier.' });
    }

    const metaPath = resolveConfinedUploadPath(`${fileId}.meta.json`);
    if (!fs.existsSync(metaPath)) {
      return res.status(404).json({ error: 'Attachment not found.' });
    }

    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredAttachmentMeta;
    if (!caller.isAdmin && caller.email !== meta.ownerEmail) {
      return res.status(403).json({ error: 'Not authorized to delete this file.' });
    }

    const binaryPath = resolveConfinedUploadPath(meta.storedFileName);
    if (fs.existsSync(binaryPath)) fs.unlinkSync(binaryPath);
    if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
    return res.json({ deleted: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unable to delete attachment.';
    return res.status(401).json({ error: msg });
  }
});

// =========================================================================
// Gemini Server Route (kept available for future AI features)
// =========================================================================
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Please configure it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface CatalogPartyHint {
  id: string;
  name: string;
  code: string;
  city?: string;
}

interface CatalogItemHint {
  id: string;
  sku: string;
  name: string;
  unit: string;
  defaultRate: number;
}

app.post('/api/gemini/quick-parse', async (req, res) => {
  try {
    const caller = await verifyFirebaseBearerToken(req.headers.authorization, {
      requireGmail: false,
    });
    const aiLimit = consumeRateLimit(
      'ai_endpoints',
      `uid:${caller.uid}`,
      { path: req.originalUrl, method: req.method }
    );
    if (!aiLimit.allowed) {
      res.setHeader('Retry-After', String(aiLimit.retryAfterSeconds));
      return res.status(429).json({
        error: 'AI assistant request limit reached. Please wait a moment before sending another prompt.',
        retryAfterSeconds: aiLimit.retryAfterSeconds,
      });
    }

    const {
      query,
      mode = 'auto',
      userRole = 'admin',
      parties = [],
      items = [],
      transports = [],
      recentOrders = [],
    } = req.body as {
      query?: string;
      mode?: 'auto' | 'entry' | 'search';
      userRole?: string;
      parties?: CatalogPartyHint[];
      items?: CatalogItemHint[];
      transports?: string[];
      recentOrders?: Array<{
        globalOrderNumber: string;
        partyOrderNumber: string;
        partyName: string;
        status: string;
        transport?: string;
        totalAmount: number;
      }>;
    };

    const trimmedQuery = (query || '').trim();
    if (!trimmedQuery) {
      return res.status(400).json({ error: 'Please type an order or search query.' });
    }
    if (trimmedQuery.length > 800) {
      return res.status(400).json({ error: 'Query is too long. Keep it under 800 characters.' });
    }

    const ai = getGeminiClient();
    const todayIso = new Date().toISOString().slice(0, 10);
    const defaultDueIso = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);

    const partiesList = parties
      .slice(0, 100)
      .map((p) => `- id="${p.id}" name="${p.name}" code="${p.code}" city="${p.city || ''}"`)
      .join('\n');

    const itemsList = items
      .slice(0, 140)
      .map((i) => `- id="${i.id}" sku="${i.sku}" name="${i.name}" unit="${i.unit}" defaultRate=${i.defaultRate}`)
      .join('\n');

    const transportsList = Array.from(
      new Set(
        (Array.isArray(transports) ? transports : [])
          .map((t) => String(t || '').trim())
          .filter(Boolean)
      )
    )
      .slice(0, 60)
      .map((t) => `- "${t}"`)
      .join('\n');

    const ordersList = recentOrders
      .slice(0, 45)
      .map(
        (o) =>
          `- ${o.globalOrderNumber} (${o.partyOrderNumber}) | ${o.partyName} | ${o.status}${
            o.transport ? ` | ${o.transport}` : ''
          } | ₹${o.totalAmount}`
      )
      .join('\n');

    const forcedInstruction =
      userRole === 'client' && mode === 'search'
        ? 'The user is in Client Portal search-only mode. Always return intent="search".'
        : mode === 'entry'
        ? 'The user explicitly selected Quick Order Entry mode. Always return intent="create_order".'
        : mode === 'search'
        ? 'The user explicitly selected Smart Search mode. Always return intent="search".'
        : 'Decide whether the user wants to create a new sales order (intent="create_order") or search/filter existing orders or waiting items (intent="search"). If the input contains item quantities to book/order (even as broken shorthand like "@sharma 500 mtr khadi #vrl"), choose intent="create_order". If the user asks to find, check, show, filter, or check pending/status/waiting balance, choose intent="search".';

    const systemInstruction = `You are the AI command interpreter for Thakur Handloom — OrderBook, a B2B handloom and wholesale textile sales order workspace.
Today's date is ${todayIso} (default due date if unspecified: ${defaultDueIso}).
${forcedInstruction}

Special Tagging Syntax & Broken-Sentence Completion Rules:
1. "@" mentions refer to a Buyer Party (e.g. "@Sharma Textiles" or "@sharma" or "@ST"). Resolve to the closest matching entry from Catalog Parties (fill both partyId, partyName, partyCode when matched).
2. "#" mentions refer to a Transporter / Logistics Carrier (e.g. "#VRL Logistics Ltd" or "#vrl" or "#tci"). Resolve to the closest entry from Known Transporters, or preserve the user's clean transport name if custom.
3. Users frequently type broken sentences, telegraphic shorthand, abbreviations (mtr/m, pcs/pc, kg, thn/thaan, urg, inv, bal, pend), Hinglish ("bhejo", "kitna pending", "kal tak", "chaahiye"), or typos. ALWAYS reconstruct their intent into a clear, grammatically complete, professional English sentence in "completedSentence".
4. Also provide a short scannable headline in "summary" (under 14 words).
5. When intent="create_order":
   - Match every requested fabric/item to the closest entry in Catalog Items (fill itemId, sku, itemName, unit, and use the user's explicit rate if given, otherwise catalog defaultRate).
   - Extract shade/color if mentioned (e.g. Cream, Indigo, Natural, Ivory, Maroon); default to "Natural" if omitted.
   - Extract priority ("Normal" or "Urgent"), poRef, dueDate (YYYY-MM-DD), transport, and any special instructions in notes.
   - Never silently invent fake catalog IDs. If an item is not in Catalog Items, still include it with itemId="" and add a brief note in "warnings". If party or quantity is unclear, add a concise helpful note in "warnings".
6. When intent="search":
   - Populate searchQuery with textQuery, orderNumber, partyId, partyName, itemName, transport, status ("Open", "Partially Shipped", "Ready to Close", "Closed", "Draft", "Cancelled", or ""), targetView ("orders" or "waiting"), and onlyPendingWaiting (true if asking about pending/waiting/balance items).

Catalog Parties:
${partiesList || '(none yet)'}

Catalog Items:
${itemsList || '(none yet)'}

Known Transporters:
${transportsList || '(none yet)'}

Recent Orders Context:
${ordersList || '(none yet)'}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: trimmedQuery,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intent: { type: Type.STRING },
            completedSentence: {
              type: Type.STRING,
              description:
                'A clean, grammatically complete English sentence reconstructing the user request even if the original input was broken shorthand or contained typos.',
            },
            summary: { type: Type.STRING },
            warnings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            orderDraft: {
              type: Type.OBJECT,
              properties: {
                partyId: { type: Type.STRING },
                partyName: { type: Type.STRING },
                partyCode: { type: Type.STRING },
                poRef: { type: Type.STRING },
                dueDate: { type: Type.STRING },
                priority: { type: Type.STRING },
                transport: { type: Type.STRING },
                notes: { type: Type.STRING },
                lineItems: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      itemId: { type: Type.STRING },
                      sku: { type: Type.STRING },
                      itemName: { type: Type.STRING },
                      shade: { type: Type.STRING },
                      unit: { type: Type.STRING },
                      orderedQty: { type: Type.NUMBER },
                      rate: { type: Type.NUMBER },
                    },
                  },
                },
              },
            },
            searchQuery: {
              type: Type.OBJECT,
              properties: {
                textQuery: { type: Type.STRING },
                orderNumber: { type: Type.STRING },
                partyId: { type: Type.STRING },
                partyName: { type: Type.STRING },
                itemName: { type: Type.STRING },
                transport: { type: Type.STRING },
                status: { type: Type.STRING },
                targetView: { type: Type.STRING },
                onlyPendingWaiting: { type: Type.BOOLEAN },
              },
            },
          },
          required: ['intent', 'completedSentence', 'summary'],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
    }

    const parsed = JSON.parse(rawText);
    return res.json(parsed);
  } catch (error) {
    console.error('Gemini quick-parse error:', error);
    const message = error instanceof Error ? error.message : 'Failed to process query with Gemini.';
    const lower = message.toLowerCase();
    if (
      lower.includes('missing authorization') ||
      lower.includes('token') ||
      lower.includes('verified email')
    ) {
      return res.status(401).json({ error: message });
    }
    if (
      message.includes('403') ||
      lower.includes('api key') ||
      lower.includes('gemini_api_key')
    ) {
      return res.status(403).json({
        error:
          'Gemini API key is missing or unauthorized. Please verify GEMINI_API_KEY in Settings > Secrets.',
      });
    }
    if (message.includes('429') || lower.includes('quota') || lower.includes('rate limit')) {
      return res.status(429).json({
        error: 'AI quick entry is busy right now. Please wait a few seconds and try again.',
      });
    }
    return res.status(500).json({ error: message });
  }
});

// =========================================================================
// Authenticated Gemini Client Portal Multi-Turn Chatbot Endpoint
// =========================================================================

const ALLOWED_CLIENT_CHAT_MODELS: Record<string, string> = {
  balanced: 'gemini-4-hydrogen',
  fast: 'gemini-3.1-flash-lite',
};

function sanitizeClientChatContext(rawContext: unknown): string {
  if (!rawContext || typeof rawContext !== 'object') {
    return '{}';
  }
  try {
    const serialized = JSON.stringify(rawContext);
    // Keep context prompt bounded (~18 KB max) to preserve latency and avoid oversized prompts
    if (serialized.length <= 18000) {
      return serialized;
    }
    return `${serialized.slice(0, 18000)}…[truncated]`;
  } catch {
    return '{}';
  }
}

app.post('/api/gemini/client-chat', async (req, res) => {
  try {
    const verified = await verifyFirebaseBearerToken(req.headers.authorization, {
      requireGmail: false,
    });
    const chatLimit = consumeRateLimit(
      'ai_endpoints',
      `uid:${verified.uid || getTrustedClientIp(req)}`,
      { path: req.originalUrl, method: req.method }
    );
    if (!chatLimit.allowed) {
      res.setHeader('Retry-After', String(chatLimit.retryAfterSeconds));
      return res.status(429).json({
        error: 'AI assistant request limit reached. Please wait a moment before sending another prompt.',
        retryAfterSeconds: chatLimit.retryAfterSeconds,
      });
    }

    const body = req.body as {
      messages?: Array<{ role?: string; text?: string }>;
      mode?: string;
      portalContext?: unknown;
    };

    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    const cleanedTurns: Array<{ role: 'user' | 'model'; text: string }> = [];

    for (const item of rawMessages.slice(-30)) {
      if (!item || typeof item !== 'object') continue;
      const role = item.role === 'model' ? 'model' : item.role === 'user' ? 'user' : null;
      if (!role) continue;
      const text = typeof item.text === 'string' ? item.text.trim().slice(0, 2000) : '';
      if (!text) continue;

      // Merge consecutive turns of the same role to keep chat history strictly alternating
      const prev = cleanedTurns[cleanedTurns.length - 1];
      if (prev && prev.role === role) {
        prev.text = `${prev.text}\n\n${text}`.slice(0, 2500);
      } else {
        cleanedTurns.push({ role, text });
      }
    }

    // Gemini chat history must start with a 'user' turn
    while (cleanedTurns.length > 0 && cleanedTurns[0].role !== 'user') {
      cleanedTurns.shift();
    }

    if (
      cleanedTurns.length === 0 ||
      cleanedTurns[cleanedTurns.length - 1].role !== 'user'
    ) {
      return res.status(400).json({
        error: 'Please enter a message to send to the assistant.',
      });
    }

    const latestUserMessage = cleanedTurns[cleanedTurns.length - 1].text;
    const historyTurns = cleanedTurns.slice(0, -1).map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    }));

    const requestedMode = body?.mode === 'fast' ? 'fast' : 'balanced';
    const model = ALLOWED_CLIENT_CHAT_MODELS[requestedMode];
    const contextJson = sanitizeClientChatContext(body?.portalContext);
    const todayIso = new Date().toISOString().slice(0, 10);

    const systemInstruction = `You are the Thakur Handloom Client Portal Assistant inside OrderBook, a B2B handloom & textile wholesale order portal.
You are assisting the authenticated portal account (${verified.email}).
Today's date is ${todayIso}.

Core Responsibilities:
- Answer the client's questions about THEIR OWN account data provided in the JSON snapshot below: Sales Orders (Global SO#, Party SO#, statuses, production stages, ordered/dispatched/pending quantities, due dates, totals, GST invoice numbers, LR numbers), Waiting List items, Active Pricelists (rates, units, validity, payment terms), Packing Slips, Bale Movements (In Godown, Loaded in Carrier, Dispatched, Delivered), CRM Support Tickets, and (if applicable) Vendor Purchase Orders & Challans.
- Help clients quickly check balance due quantities, dispatch progress, active rate cards, LR/transport details, and open support tickets.
- Be polite, accurate, business-ready, and concise.

Strict Accuracy & Safety Rules:
1. Ground every factual figure, order number, rate, quantity, date, LR number, invoice number, and status strictly in the Authenticated Client Account Snapshot below.
2. NEVER invent, guess, or assume order numbers, rates, quantities, delivery dates, or statuses that are not present in the snapshot. If a detail is not in the snapshot (or the list is empty), state that clearly and offer to guide them to raise a CRM Ticket.
3. You are read-only and cannot directly create orders, modify prices, approve drafts, or file tickets. When the client wants to place a new order, change an existing order, request a GST invoice/LR copy, or report a quality/dispatch issue, guide them to use the "Request Draft Order" or "Raise CRM Ticket" actions in the portal.
4. Stay focused on Thakur Handloom Client Portal topics (orders, fabrics/qualities, pricing, dispatch, packing slips, bales, challans, and support). Politely redirect unrelated requests.
5. Formatting: Keep answers concise and scannable (typically under 220 words unless the client asks for a full list). Use short bullet points ("- ") and **bold** key numbers/identifiers (like **SO-1004**, **₹1,42,500**, **450 Mtr**). Use INR (₹) or the account's configured currency.

Authenticated Client Account Snapshot (JSON):
${contextJson}`;

    const ai = getGeminiClient();
    const chat = ai.chats.create({
      model,
      history: historyTurns,
      config: {
        systemInstruction,
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
      },
    });

    const response = await chat.sendMessage({ message: latestUserMessage });
    const reply = (response.text ?? '').trim();

    if (!reply) {
      return res.status(502).json({
        error: 'Gemini returned an empty response. Please try asking again.',
      });
    }

    return res.json({ reply, model });
  } catch (error) {
    console.error('Gemini client-chat error:', error);
    const rawMessage =
      error instanceof Error ? error.message : 'Unable to reach Gemini right now.';

    if (
      rawMessage.toLowerCase().includes('missing authorization') ||
      rawMessage.toLowerCase().includes('invalid or expired') ||
      rawMessage.toLowerCase().includes('sign in')
    ) {
      return res.status(401).json({ error: rawMessage });
    }
    if (
      rawMessage.includes('403') ||
      rawMessage.toLowerCase().includes('api key') ||
      rawMessage.toLowerCase().includes('gemini_api_key')
    ) {
      return res.status(403).json({
        error:
          'Gemini API key is missing or unauthorized. Please verify GEMINI_API_KEY in Settings > Secrets.',
      });
    }
    if (
      rawMessage.includes('429') ||
      rawMessage.toLowerCase().includes('quota') ||
      rawMessage.toLowerCase().includes('rate limit')
    ) {
      return res.status(429).json({
        error:
          'The assistant is experiencing high demand right now. Please wait a few seconds and try again.',
      });
    }

    return res.status(500).json({ error: rawMessage });
  }
});

async function startServer() {
  // Never allow unmatched /api/* routes to fall through to Vite/SPA HTML (200 OK)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachRealtimeWebSocket(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
