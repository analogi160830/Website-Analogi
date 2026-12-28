/// <reference types="node" />
import 'dotenv/config';
import { isTransactionOfClient } from './src/utils/transactions.ts';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import type {
  ActivityLogItem,
  AddOnItem,
  BookingRequest,
  ChatbotDoubtLog,
  ChatbotFaqItem,
  ClientBooking,
  ClientEmailStage,
  DriveConfigSettings,
  MessageTemplates,
  PackagePlan,
  PhotographerProfiles,
  SystemNotification,
  Transaction
} from './src/types/index.ts';
import { INITIAL_ADDONS, INITIAL_PACKAGES } from './src/services/mockData.ts';
import { dispatchClientEmail } from './src/services/clientEmailTemplates.ts';
import { BRAND } from './src/config/brand.ts';
import { DEFAULT_CHATBOT_FAQS, evaluateFaqConfidence } from './src/services/chatbotEngine.ts';

interface PersistedBestariState {
  clients: ClientBooking[];
  requests: BookingRequest[];
  transactions: Transaction[];
  packages: PackagePlan[];
  addons: AddOnItem[];
  logs: ActivityLogItem[];
  notifications: SystemNotification[];
  selectedYear: number;
  photographers: string[];
  photographerProfiles?: PhotographerProfiles;
  messageTemplates: MessageTemplates;
  driveConfig: DriveConfigSettings;
  updatedAt: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'bestari-data')
  : path.join(__dirname, 'data');
const DB_FILE_PATH = path.join(DATA_DIR, 'analogi-db.json');
const PENDING_PUBLIC_REQUESTS_PATH = path.join(DATA_DIR, 'pending-public-requests.json');

// Server-only credentials (never bundled into client JavaScript)
// Kredensial WAJIB diisi lewat environment variable (Vercel → Settings → Environment Variables).
// Tidak ada password bawaan di kode: bila kosong, login terkait otomatis dinonaktifkan.
const ADMIN_USERNAME = process.env.ADMIN_USERNAME?.trim() || '';
const ADMIN_PASSWORD_EXPECTED = process.env.ADMIN_PASSWORD || '';
const FG_ACCESS_PIN = process.env.FG_ACCESS_PIN?.trim() || '';
const ADMIN_PASSWORD_LOGIN_ENABLED = Boolean(ADMIN_USERNAME && ADMIN_PASSWORD_EXPECTED.length >= 8);
const FG_LOGIN_ENABLED = FG_ACCESS_PIN.length >= 6;

// Signed HttpOnly cookie secret (ephemeral random fallback if SESSION_SECRET is unset)
const SESSION_SIGNING_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const ADMIN_COOKIE_NAME = 'bestari_admin_session';
const PORTAL_COOKIE_NAME = 'bestari_portal_session';
const FG_COOKIE_NAME = 'bestari_fg_session';

// Simple in-memory rate limiter for authentication endpoints
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(ipKey: string, maxAttempts = 15, windowMs = 5 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ipKey);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ipKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(payloadObj: Record<string, unknown>, ttlMs: number): string {
  const payload = Buffer.from(
    JSON.stringify({ ...payloadObj, exp: Date.now() + ttlMs }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken<T extends Record<string, unknown>>(token: string | undefined): T | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');

  if (!timingSafeTextEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as T & {
      exp?: number;
    };
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: express.Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function buildCookieString(
  req: express.Request,
  name: string,
  value: string,
  maxAgeSeconds: number
): string {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
    isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax'
  ];
  return attrs.join('; ');
}

function getAuthenticatedAdmin(req: express.Request): { role: string; user: string } | null {
  const cookies = parseCookies(req);
  const decoded = verifyToken<{ role?: string; user?: string }>(cookies[ADMIN_COOKIE_NAME]);
  if (!decoded || decoded.role !== 'admin') return null;
  return { role: 'admin', user: String(decoded.user || ADMIN_USERNAME) };
}

function getAuthenticatedPortalClient(req: express.Request): { clientId: string } | null {
  const cookies = parseCookies(req);
  const decoded = verifyToken<{ role?: string; clientId?: string }>(cookies[PORTAL_COOKIE_NAME]);
  if (!decoded || decoded.role !== 'portal' || !decoded.clientId) return null;
  return { clientId: String(decoded.clientId) };
}

function getAuthenticatedFg(req: express.Request): { role: string } | null {
  const cookies = parseCookies(req);
  const decoded = verifyToken<{ role?: string }>(cookies[FG_COOKIE_NAME]);
  if (!decoded || decoded.role !== 'fg') return null;
  return { role: 'fg' };
}

// Admin yang login dengan Google lewat Supabase mengirim access token (Bearer).
// Token diverifikasi langsung ke Supabase Auth, lalu emailnya dicocokkan dengan VITE_ADMIN_EMAIL.
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_ANON_KEY = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
const ADMIN_GOOGLE_EMAIL = (process.env.VITE_ADMIN_EMAIL || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const verifiedBearerCache = new Map<string, number>();

async function isSupabaseAdminBearer(req: express.Request): Promise<boolean> {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || !SUPABASE_URL || !SUPABASE_ANON_KEY || !ADMIN_GOOGLE_EMAIL) return false;
  const cachedUntil = verifiedBearerCache.get(token);
  if (cachedUntil && cachedUntil > Date.now()) return true;
  try {
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }
    });
    if (!resp.ok) return false;
    const user = (await resp.json()) as { email?: string };
    const ok = (user.email || '').trim().toLowerCase() === ADMIN_GOOGLE_EMAIL;
    if (ok) {
      if (verifiedBearerCache.size > 200) verifiedBearerCache.clear();
      verifiedBearerCache.set(token, Date.now() + 5 * 60 * 1000);
    }
    return ok;
  } catch {
    return false;
  }
}

const SUPABASE_SERVICE_ROLE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  ''
).trim();
const CHATBOT_STORE_PATH = path.join(DATA_DIR, 'chatbot-store.json');

interface PersistedChatbotStore {
  customFaqs: ChatbotFaqItem[];
  doubtLogs: ChatbotDoubtLog[];
}

async function readChatbotStore(): Promise<PersistedChatbotStore> {
  try {
    const raw = await fs.readFile(CHATBOT_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedChatbotStore>;
    return {
      customFaqs: Array.isArray(parsed.customFaqs) ? parsed.customFaqs : [],
      doubtLogs: Array.isArray(parsed.doubtLogs) ? parsed.doubtLogs : []
    };
  } catch {
    return { customFaqs: [], doubtLogs: [] };
  }
}

async function writeChatbotStore(store: PersistedChatbotStore): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(CHATBOT_STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
}

async function verifySupabaseUserEmail(accessToken: string): Promise<string | null> {
  if (!accessToken || !SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  try {
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}` }
    });
    if (!resp.ok) return null;
    const user = (await resp.json()) as { email?: string; email_confirmed_at?: string };
    const email = (user.email || '').trim().toLowerCase();
    return email || null;
  } catch {
    return null;
  }
}

const portalFailTracker = new Map<string, { fails: number; lockUntil: number; lastFailAt: number }>();

function checkPortalCooldown(keys: string[]): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  let maxWait = 0;
  for (const key of keys) {
    const entry = portalFailTracker.get(key);
    if (entry && entry.lockUntil > now) {
      maxWait = Math.max(maxWait, Math.ceil((entry.lockUntil - now) / 1000));
    }
  }
  return maxWait > 0 ? { allowed: false, retryAfterSeconds: maxWait } : { allowed: true, retryAfterSeconds: 0 };
}

function recordPortalFailure(keys: string[]): void {
  const now = Date.now();
  for (const key of keys) {
    const prev = portalFailTracker.get(key);
    const expired = !prev || now - prev.lastFailAt > 15 * 60 * 1000;
    const fails = expired ? 1 : prev.fails + 1;
    let lockUntil = prev?.lockUntil || 0;
    if (fails >= 8) lockUntil = now + 10 * 60 * 1000;
    else if (fails >= 5) lockUntil = now + 2 * 60 * 1000;
    portalFailTracker.set(key, { fails, lockUntil, lastFailAt: now });
  }
}

function clearPortalFailures(keys: string[]): void {
  keys.forEach(k => portalFailTracker.delete(k));
}

const chatbotAiQuota = new Map<string, { count: number; resetAt: number }>();
const CHATBOT_MAX_AI_PER_SESSION = 5;
const CHATBOT_QUOTA_WINDOW_MS = 4 * 60 * 60 * 1000;

function getChatbotQuotaRemaining(sessionKey: string): number {
  const now = Date.now();
  const entry = chatbotAiQuota.get(sessionKey);
  if (!entry || entry.resetAt <= now) return CHATBOT_MAX_AI_PER_SESSION;
  return Math.max(0, CHATBOT_MAX_AI_PER_SESSION - entry.count);
}

function consumeChatbotQuota(sessionKey: string): number {
  const now = Date.now();
  const entry = chatbotAiQuota.get(sessionKey);
  if (!entry || entry.resetAt <= now) {
    chatbotAiQuota.set(sessionKey, { count: 1, resetAt: now + CHATBOT_QUOTA_WINDOW_MS });
    return CHATBOT_MAX_AI_PER_SESSION - 1;
  }
  entry.count += 1;
  return Math.max(0, CHATBOT_MAX_AI_PER_SESSION - entry.count);
}

function sanitizeClientForPortal(client: ClientBooking): ClientBooking {
  const hydratedEmail = (client.email || client.fg_workflow?._client_email || '').trim().toLowerCase();
  const hydratedSessions =
    !client.sessions && Array.isArray(client.fg_workflow?._sessions) && client.fg_workflow._sessions.length > 0
      ? client.fg_workflow._sessions
      : client.sessions;
  return {
    ...client,
    ...(hydratedEmail ? { email: hydratedEmail } : {}),
    ...(hydratedSessions ? { sessions: hydratedSessions } : {}),
    portal_pin_display: ''
  };
}

function buildSupabaseServerHeaders(key: string): Record<string, string> {
  const isNewFormat = key.startsWith('sb_secret_') || key.startsWith('sb_publishable_');
  return isNewFormat
    ? { apikey: key }
    : { apikey: key, Authorization: `Bearer ${key}` };
}

async function loadServerClientsAndMeta(): Promise<{
  clients: ClientBooking[];
  transactions: Transaction[];
  addons: AddOnItem[];
}> {
  if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const headers = buildSupabaseServerHeaders(SUPABASE_SERVICE_ROLE_KEY);
      const [cRes, tRes, aRes] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/clients?select=*`, { headers }),
        fetch(`${SUPABASE_URL}/rest/v1/transactions?select=*`, { headers }),
        fetch(`${SUPABASE_URL}/rest/v1/addons?select=*`, { headers })
      ]);
      if (cRes.ok) {
        const clients = ((await cRes.json()) as ClientBooking[]).map(c => ({
          ...c,
          ...(c.email || c.fg_workflow?._client_email
            ? { email: (c.email || c.fg_workflow?._client_email || '').trim().toLowerCase() }
            : {}),
          ...(!c.sessions && Array.isArray(c.fg_workflow?._sessions) && c.fg_workflow._sessions.length > 0
            ? { sessions: c.fg_workflow._sessions }
            : {})
        }));
        const transactions = tRes.ok ? ((await tRes.json()) as Transaction[]) : [];
        const addons = aRes.ok ? ((await aRes.json()) as AddOnItem[]) : INITIAL_ADDONS;
        return { clients, transactions, addons };
      }
    } catch {
      // Fallback to local server DB file below
    }
  }
  const state = await readServerState();
  return {
    clients: state?.clients || [],
    transactions: state?.transactions || [],
    addons: state?.addons || INITIAL_ADDONS
  };
}

async function loadPortalGalleryForClient(clientId: string): Promise<Array<{ id: string; name: string; folder?: 'jpg' | 'edited'; sessionNo?: number; sessionLabel?: string }>> {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return [];
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/portal_cards?client_id=eq.${encodeURIComponent(clientId)}&select=gallery_files&limit=1`,
      { headers: buildSupabaseServerHeaders(SUPABASE_SERVICE_ROLE_KEY) }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ gallery_files?: Array<{ id: string; name: string; folder?: 'jpg' | 'edited'; sessionNo?: number; sessionLabel?: string }> }>;
    return Array.isArray(rows[0]?.gallery_files) ? rows[0].gallery_files : [];
  } catch {
    return [];
  }
}

function requireAdminSession(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (getAuthenticatedAdmin(req)) {
    next();
    return;
  }
  void isSupabaseAdminBearer(req).then(ok => {
    if (ok) {
      next();
      return;
    }
    res.status(401).json({
      ok: false,
      error: 'Admin session is invalid or has expired. Please log in again.'
    });
  });
}

let writeQueue: Promise<void> = Promise.resolve();

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readServerState(): Promise<PersistedBestariState | null> {
  try {
    const raw = await fs.readFile(DB_FILE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as PersistedBestariState;
    if (!parsed || !Array.isArray(parsed.clients)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function readPendingPublicRequests(): Promise<BookingRequest[]> {
  try {
    const raw = await fs.readFile(PENDING_PUBLIC_REQUESTS_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BookingRequest[]) : [];
  } catch {
    return [];
  }
}

async function writePendingPublicRequests(items: BookingRequest[]): Promise<void> {
  await ensureDataDir();
  if (items.length === 0) {
    await fs.unlink(PENDING_PUBLIC_REQUESTS_PATH).catch(() => {});
    return;
  }
  const tmpPath = `${PENDING_PUBLIC_REQUESTS_PATH}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(items, null, 2), 'utf-8');
  await fs.rename(tmpPath, PENDING_PUBLIC_REQUESTS_PATH);
}

function writeServerState(nextState: PersistedBestariState): Promise<PersistedBestariState> {
  const payload: PersistedBestariState = {
    ...nextState,
    updatedAt: new Date().toISOString()
  };

  writeQueue = writeQueue.then(async () => {
    await ensureDataDir();
    const tmpPath = `${DB_FILE_PATH}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
    await fs.rename(tmpPath, DB_FILE_PATH);
  });

  return writeQueue.then(() => payload);
}

interface AiProviderConfig {
  provider: 'DeepSeek' | 'OpenRouter' | 'Groq' | 'Custom AI' | 'Gemini';
  apiKey: string;
  model: string;
  baseUrl?: string;
}

function resolveAiProviderConfig(): AiProviderConfig | null {
  const deepseekKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (deepseekKey) {
    return {
      provider: 'DeepSeek',
      apiKey: deepseekKey,
      model: process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash',
      baseUrl: 'https://api.deepseek.com/chat/completions'
    };
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    return {
      provider: 'OpenRouter',
      apiKey: openRouterKey,
      model: process.env.OPENROUTER_MODEL?.trim() || 'openrouter/free',
      baseUrl: 'https://openrouter.ai/api/v1/chat/completions'
    };
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    return {
      provider: 'Groq',
      apiKey: groqKey,
      model: process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile',
      baseUrl: 'https://api.groq.com/openai/v1/chat/completions'
    };
  }

  const customKey = process.env.AI_API_KEY?.trim();
  const customUrl = process.env.AI_BASE_URL?.trim();
  if (customKey && customUrl) {
    return {
      provider: 'Custom AI',
      apiKey: customKey,
      model: process.env.AI_MODEL?.trim() || 'deepseek-flash',
      baseUrl: customUrl
    };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey && geminiKey !== 'MY_GEMINI_API_KEY') {
    return {
      provider: 'Gemini',
      apiKey: geminiKey,
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen'
    };
  }

  return null;
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash'
];

async function callOpenAiCompatibleChat(
  cfg: AiProviderConfig,
  systemInstruction: string,
  userPrompt: string
): Promise<{ text: string; resolvedModel: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${cfg.apiKey}`
  };
  if (cfg.provider === 'OpenRouter') {
    headers['HTTP-Referer'] = 'https://website-analogi.vercel.app';
    headers['X-Title'] = 'Analogi Pict Analytics';
  }

  const res = await fetch(cfg.baseUrl!, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.4,
      max_tokens: 1200,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  const payload = (await res.json().catch(() => null)) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string } | string;
  } | null;

  if (!res.ok) {
    const errMsg =
      typeof payload?.error === 'string'
        ? payload.error
        : payload?.error?.message || `${cfg.provider} API gagal merespons (HTTP ${res.status}).`;
    throw new Error(`[${res.status}] ${errMsg}`);
  }

  const content = (payload?.choices?.[0]?.message?.content || '').trim();
  // Bersihkan blok <think>...</think> bila model reasoning mengirimkannya
  const cleaned = content.replace(/<think>[\s\S]*?<\/think>\s*/gi, '').trim();
  return {
    text: cleaned,
    resolvedModel: payload?.model || cfg.model
  };
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;


  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  // Defensive security headers (compatible with AI Studio preview iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });

  // 1. Health & Phase 2 Capabilities
  app.get('/api/health', (_req, res) => {
    const aiCfg = resolveAiProviderConfig();
    res.json({
      ok: true,
      phase: 2,
      aiConfigured: Boolean(aiCfg),
      aiProvider: aiCfg?.provider || null,
      geminiConfigured: Boolean(aiCfg),
      timestamp: new Date().toISOString()
    });
  });

  // 2. Admin Authentication (Server-Side Verification + Signed HttpOnly Session Cookie)
  app.get('/api/admin/session', (req, res) => {
    const admin = getAuthenticatedAdmin(req);
    if (!admin) {
      res.json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      operator: { id: 'ADM-001', name: 'Analogi Admin', role: 'Admin' }
    });
  });

  app.post('/api/admin/login', (req, res) => {
    const ipKey = `admin:${req.ip || 'unknown'}`;
    if (!checkAuthRateLimit(ipKey)) {
      res.status(429).json({
        ok: false,
        error: 'Too many login attempts. Please wait a few minutes and try again.'
      });
      return;
    }

    if (!ADMIN_PASSWORD_LOGIN_ENABLED) {
      res.status(503).json({
        ok: false,
        error: 'Password login is disabled. Set ADMIN_USERNAME and ADMIN_PASSWORD (min. 8 characters) in the environment variables, or sign in with Google.'
      });
      return;
    }
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (
      timingSafeTextEqual(username, ADMIN_USERNAME) &&
      timingSafeTextEqual(password, ADMIN_PASSWORD_EXPECTED)
    ) {
      loginAttempts.delete(ipKey);
      const token = signToken({ role: 'admin', user: ADMIN_USERNAME }, 12 * 60 * 60 * 1000);
      res.setHeader('Set-Cookie', buildCookieString(req, ADMIN_COOKIE_NAME, token, 12 * 60 * 60));
      res.json({ ok: true, operator: { id: 'ADM-001', name: 'Analogi Admin', role: 'Admin' } });
      return;
    }

    res.status(401).json({
      ok: false,
      error: 'Incorrect username or password. Database access denied.'
    });
  });

  app.get('/api/fg/board-key', requireAdminSession, (_req, res) => {
    if (!FG_LOGIN_ENABLED) {
      res.status(503).json({ ok: false, error: 'FG_ACCESS_PIN is not configured.' });
      return;
    }
    const boardHash = crypto
      .createHash('sha256')
      .update(`fg:${FG_ACCESS_PIN}`)
      .digest('hex');
    res.json({ ok: true, boardHash });
  });

  app.post('/api/admin/logout', (req, res) => {
    res.setHeader('Set-Cookie', buildCookieString(req, ADMIN_COOKIE_NAME, '', 0));
    res.json({ ok: true });
  });

  // 2b. Perpanjang token Google Drive/Calendar tanpa login ulang (lebih dari 1 jam)
  app.post('/api/google/refresh', requireAdminSession, async (req, res) => {
    try {
      const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
      const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
      if (!clientId || !clientSecret) {
        res.status(503).json({
          ok: false,
          error: 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set in the Vercel Environment Variables.'
        });
        return;
      }
      const refreshToken = String(req.body?.refresh_token || '').trim();
      if (!refreshToken) {
        res.status(400).json({ ok: false, error: 'refresh_token not found.' });
        return;
      }
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token'
        })
      });
      const tokenData = (await tokenRes.json().catch(() => null)) as {
        access_token?: string;
        expires_in?: number;
        error?: string;
        error_description?: string;
      } | null;
      if (!tokenRes.ok || !tokenData?.access_token) {
        res.status(401).json({
          ok: false,
          error: tokenData?.error_description || tokenData?.error || 'Failed to refresh the Google token.'
        });
        return;
      }
      res.json({ ok: true, access_token: tokenData.access_token, expires_in: Number(tokenData.expires_in) || 3600 });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to refresh the Google token.' })
    }
  });

  // 3. Shared Database State Hydration & Sync (Protected by Admin Session)
  app.get('/api/state', requireAdminSession, async (_req, res) => {
    try {
      const state = await readServerState();
      const pendingPublic = await readPendingPublicRequests();
      if (!state) {
        res.json({ initialized: false, state: null, pendingPublicRequests: pendingPublic });
        return;
      }

      if (pendingPublic.length > 0) {
        const existingIds = new Set(state.requests.map(r => r.id));
        const newPending = pendingPublic.filter(r => !existingIds.has(r.id));
        if (newPending.length > 0) {
          const mergedNotifs: SystemNotification[] = [
            ...newPending.map(r => ({
              id: `notif-pub-${r.id}`,
              type: 'booking_request' as const,
              title: `New Booking Request · ${r.client_name}`,
              message: `${r.client_name} (${r.campus}) requested package ${r.package_name} via the Public Form.`,
              timestamp: r.created_at,
              read: false
            })),
            ...state.notifications
          ].slice(0, 100);

          const updated = await writeServerState({
            ...state,
            requests: [...newPending, ...state.requests],
            notifications: mergedNotifs
          });
          await writePendingPublicRequests([]);
          res.json({ initialized: true, state: updated });
          return;
        }
        await writePendingPublicRequests([]);
      }

      res.json({ initialized: true, state });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to read the server database.'
      });
    }
  });

  app.put('/api/state', requireAdminSession, async (req, res) => {
    try {
      const body = req.body as Partial<PersistedBestariState>;
      if (!body || !Array.isArray(body.clients) || !Array.isArray(body.packages)) {
        res.status(400).json({ error: 'Invalid state payload.' });
        return;
      }

      const pendingPublic = await readPendingPublicRequests();
      const incomingRequests = Array.isArray(body.requests) ? body.requests : [];
      const existingReqIds = new Set(incomingRequests.map(r => r.id));
      const mergedRequests = [
        ...pendingPublic.filter(r => !existingReqIds.has(r.id)),
        ...incomingRequests
      ];

      const saved = await writeServerState({
        clients: body.clients,
        requests: mergedRequests,
        transactions: Array.isArray(body.transactions) ? body.transactions : [],
        packages: body.packages,
        addons: Array.isArray(body.addons) ? body.addons : [],
        logs: Array.isArray(body.logs) ? body.logs : [],
        notifications: Array.isArray(body.notifications) ? body.notifications : [],
        selectedYear: typeof body.selectedYear === 'number' ? body.selectedYear : 2027,
        photographers: Array.isArray(body.photographers) ? body.photographers : [],
        photographerProfiles:
          body.photographerProfiles && typeof body.photographerProfiles === 'object'
            ? (body.photographerProfiles as PhotographerProfiles)
            : {},
        messageTemplates: body.messageTemplates as MessageTemplates,
        driveConfig: body.driveConfig as DriveConfigSettings,
        updatedAt: new Date().toISOString()
      });

      if (pendingPublic.length > 0) {
        await writePendingPublicRequests([]);
      }

      res.json({ ok: true, updatedAt: saved.updatedAt });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save the server database.'
      });
    }
  });

  // 3B. Public Reservation Catalog & Booking Submission (Zero PII exposed)
  app.get('/api/public/catalog', async (_req, res) => {
    try {
      const state = await readServerState();
      const packages = (state?.packages?.length ? state.packages : INITIAL_PACKAGES).filter(
        p => p.is_active
      );
      const addons = state?.addons?.length ? state.addons : INITIAL_ADDONS;
      const selectedYear = state?.selectedYear || 2027;
      const adminWa = String(state?.messageTemplates?.admin_whatsapp || '').replace(/\D/g, '');
      res.json({
        ok: true,
        selectedYear,
        packages,
        addons,
        ...(/^08[0-9]{8,11}$/.test(adminWa) ? { admin_whatsapp: adminWa } : {})
      });
    } catch {
      res.json({
        ok: true,
        selectedYear: 2027,
        packages: INITIAL_PACKAGES.filter(p => p.is_active),
        addons: INITIAL_ADDONS
      });
    }
  });

  app.post('/api/public/booking', async (req, res) => {
    try {
      const ipKey = `public-booking:${req.ip || 'unknown'}`;
      if (!checkAuthRateLimit(ipKey, 12, 10 * 60 * 1000)) {
        res.status(429).json({
          error: 'Terlalu banyak pengiriman form dalam waktu singkat. Coba lagi beberapa menit lagi.'
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const clientName = typeof body.client_name === 'string' ? body.client_name.trim() : '';
      const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const normalizedPhoneDigits = rawPhone.replace(/\D/g, '');
      const instagram = typeof body.instagram === 'string' ? body.instagram.trim() : '';
      const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';
      const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) ? emailRaw : '';
      const campus = typeof body.campus === 'string' ? body.campus.trim() : '';
      const region = body.region === 'surabaya' ? 'surabaya' : 'malang';
      const packageId = typeof body.package_id === 'string' ? body.package_id.trim() : '';
      const photoDate = typeof body.photo_date === 'string' ? body.photo_date.trim() : '';
      const sessionTime = typeof body.session_time === 'string' ? body.session_time.trim() : '';
      const photoLocation = typeof body.photo_location === 'string' ? body.photo_location.trim() : '';
      const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
      // Booking multi-sesi: beberapa request dari satu pengiriman formulir berbagi group_id.
      const groupId =
        typeof body.booking_group_id === 'string' && /^grp-[A-Za-z0-9-]{4,60}$/.test(body.booking_group_id)
          ? body.booking_group_id
          : '';
      const sessionNo = Number.isInteger(body.session_no) ? Number(body.session_no) : 0;
      const sessionTotal = Number.isInteger(body.session_total) ? Number(body.session_total) : 0;
      const validSessionInfo =
        groupId !== '' && sessionTotal >= 2 && sessionTotal <= 5 && sessionNo >= 1 && sessionNo <= sessionTotal;
      const requestedAddons = Array.isArray(body.selected_addons)
        ? (body.selected_addons as unknown[]).filter((a): a is string => typeof a === 'string')
        : [];

      if (clientName.length < 2) {
        res.status(400).json({ error: 'Nama lengkap wajib diisi (minimal 2 huruf).' });
        return;
      }
      if (normalizedPhoneDigits.length < 8) {
        res.status(400).json({ error: 'Nomor WhatsApp tidak valid.' });
        return;
      }
      if (campus.length < 2) {
        res.status(400).json({ error: 'Nama kampus wajib diisi.' });
        return;
      }

      const state = await readServerState();
      const catalogPackages = (state?.packages?.length ? state.packages : INITIAL_PACKAGES).filter(
        p => p.is_active
      );
      const catalogAddons = state?.addons?.length ? state.addons : INITIAL_ADDONS;

      const selectedPkg = catalogPackages.find(p => p.id === packageId && p.region === region);
      if (!selectedPkg) {
        res.status(400).json({ error: 'Paket yang dipilih tidak valid atau tidak tersedia untuk area ini.' });
        return;
      }

      // Compute price strictly server-side
      const validAddons = catalogAddons.filter(a => requestedAddons.includes(a.name));
      const addonsTotal = validAddons.reduce((sum, a) => sum + a.price, 0);
      const totalPrice = selectedPkg.price + addonsTotal;

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

      const hasDuplicate = Boolean(
        state &&
          (state.clients.some(
            c =>
              c.phone.replace(/\D/g, '') === normalizedPhoneDigits ||
              c.client_name.toLowerCase() === clientName.toLowerCase()
          ) ||
            state.requests.some(
              r =>
                r.phone.replace(/\D/g, '') === normalizedPhoneDigits &&
                // sesi lain dari pengiriman yang sama bukan duplikat
                !(validSessionInfo && r.group_id === groupId)
            ))
      );

      const newRequest: BookingRequest = {
        id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        client_name: clientName,
        phone: rawPhone,
        instagram: instagram || undefined,
        email: email || undefined,
        campus,
        region,
        package_id: selectedPkg.id,
        package_name: selectedPkg.name,
        package_price: selectedPkg.price,
        total_price: totalPrice,
        selected_addons: validAddons.map(a => a.name),
        photo_date: photoDate || undefined,
        session_time: sessionTime || undefined,
        photo_location: photoLocation || undefined,
        notes: notes || undefined,
        status: 'new',
        created_at: now.toISOString(),
        expires_at: expiresAt.toISOString(),
        dp_verified: false,
        warning_duplicate: hasDuplicate,
        ...(validSessionInfo ? { group_id: groupId, session_no: sessionNo, session_total: sessionTotal } : {})
      };

      if (state) {
        const newNotif: SystemNotification = {
          id: `notif-pub-${Date.now()}`,
          type: 'booking_request',
          title: `New Booking Request · ${clientName}`,
          message: `${clientName} (${campus}) submitted a reservation for package ${selectedPkg.name} via the Public Form.`,
          timestamp: now.toISOString(),
          read: false
        };
        const newLog: ActivityLogItem = {
          id: `log-pub-${Date.now()}`,
          timestamp: now.toISOString(),
          action: 'Public Reservation Received',
          actor: 'Public Reservation Form',
          admin_user_id: 'PUBLIC-FORM',
          event_type: 'booking',
          details: `${clientName} (${campus}, ${region}) requested package ${selectedPkg.name}.`,
          client_name: clientName
        };
        await writeServerState({
          ...state,
          requests: [newRequest, ...state.requests],
          notifications: [newNotif, ...state.notifications].slice(0, 100),
          logs: [newLog, ...state.logs].slice(0, 300)
        });
      } else {
        const pending = await readPendingPublicRequests();
        await writePendingPublicRequests([newRequest, ...pending]);
      }

      res.status(201).json({ ok: true, request: newRequest });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Form reservasi gagal dikirim.'
      });
    }
  });

  // 4. Client Portal Login (Multi-device ID + PIN verification + Scoped Portal Session Cookie)
  app.post('/api/portal/login', async (req, res) => {
    try {
      const ipKey = `portal:${req.ip || 'unknown'}`;
      if (!checkAuthRateLimit(ipKey, 20, 5 * 60 * 1000)) {
        res.status(429).json({
          error: 'Terlalu banyak percobaan PIN. Tunggu beberapa menit ya.'
        });
        return;
      }

      const query =
        typeof req.body?.clientIdQuery === 'string' ? req.body.clientIdQuery.trim().toLowerCase() : '';
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

      if (!query || !pin) {
        res.status(400).json({ error: 'Masukkan ID Klien dan PIN akses dulu ya.' });
        return;
      }

      const state = await readServerState();
      if (!state) {
        res.status(404).json({ error: 'Server database has not been initialized.' });
        return;
      }

      const matched = state.clients.find(c => {
        const matchesId =
          c.client_id_display.toLowerCase() === query || c.order_id.toLowerCase() === query;
        const matchesPin = c.portal_pin_display === pin;
        return matchesId && matchesPin;
      });

      if (!matched) {
        res.status(401).json({
          error:
            'ID Klien atau PIN salah. Pastikan ID (contoh 001 / AP001-120127) dan PIN 5 angka sudah benar.'
        });
        return;
      }

      loginAttempts.delete(ipKey);
      const portalToken = signToken(
        { role: 'portal', clientId: matched.id },
        4 * 60 * 60 * 1000
      );
      res.setHeader(
        'Set-Cookie',
        buildCookieString(req, PORTAL_COOKIE_NAME, portalToken, 4 * 60 * 60)
      );
      const clientTransactions = state.transactions.filter(
        t => isTransactionOfClient(t, matched)
      );

      res.json({
        ok: true,
        client: matched,
        transactions: clientTransactions,
        addons: state.addons
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memeriksa akses portal.'
      });
    }
  });

  // 4b. Client Portal Google Login (verifies Supabase user email against client bookings)
  app.post('/api/portal/google-login', async (req, res) => {
    try {
      const ip = req.ip || 'unknown';
      const rateKeys = [`portal-google:${ip}`];
      const cooldown = checkPortalCooldown(rateKeys);
      if (!cooldown.allowed) {
        res.status(429).json({
          error: `Terlalu banyak percobaan masuk dengan Google. Tunggu ${cooldown.retryAfterSeconds} detik.`,
          retryAfterSeconds: cooldown.retryAfterSeconds
        });
        return;
      }

      const supabaseAccessToken =
        typeof req.body?.supabaseAccessToken === 'string' ? req.body.supabaseAccessToken.trim() : '';
      const selectedClientId =
        typeof req.body?.selectedClientId === 'string' ? req.body.selectedClientId.trim() : '';

      if (!supabaseAccessToken) {
        res.status(400).json({ error: 'Token sesi Google tidak ada.' });
        return;
      }

      const verifiedEmail = await verifySupabaseUserEmail(supabaseAccessToken);
      if (!verifiedEmail) {
        recordPortalFailure(rateKeys);
        res.status(401).json({
          error: 'Sesi Google tidak valid atau kedaluwarsa. Silakan masuk dengan Google lagi.'
        });
        return;
      }

      const { clients, transactions, addons } = await loadServerClientsAndMeta();
      const matchedClients = clients.filter(c => {
        if (c.status === 'cancelled') return false;
        const cEmail = (c.email || c.fg_workflow?._client_email || '').trim().toLowerCase();
        return Boolean(cEmail && cEmail === verifiedEmail);
      });

      if (matchedClients.length === 0) {
        res.status(404).json({
          ok: false,
          code: 'NO_BOOKING_FOR_EMAIL',
          email: verifiedEmail,
          error: `Email ${verifiedEmail} belum terhubung dengan booking mana pun. Masuk dengan ID Klien + PIN atau hubungi Admin lewat WhatsApp.`
        });
        return;
      }

      if (matchedClients.length > 1 && !selectedClientId) {
        clearPortalFailures(rateKeys);
        res.json({
          ok: true,
          requiresSelection: true,
          email: verifiedEmail,
          bookings: matchedClients.map(c => ({
            id: c.id,
            order_id: c.order_id,
            client_id_display: c.client_id_display,
            client_name: c.client_name,
            campus: c.campus,
            photo_date: c.photo_date,
            package_name: c.package_name,
            status: c.status
          }))
        });
        return;
      }

      const chosen = selectedClientId
        ? matchedClients.find(c => c.id === selectedClientId)
        : matchedClients[0];

      if (!chosen) {
        res.status(403).json({
          error: 'Booking yang dipilih bukan milik akun Google ini.'
        });
        return;
      }

      clearPortalFailures(rateKeys);
      const portalToken = signToken(
        { role: 'portal', clientId: chosen.id, authMethod: 'google', email: verifiedEmail },
        4 * 60 * 60 * 1000
      );
      res.setHeader(
        'Set-Cookie',
        buildCookieString(req, PORTAL_COOKIE_NAME, portalToken, 4 * 60 * 60)
      );
      const clientTransactions = transactions.filter(t => isTransactionOfClient(t, chosen));
      const galleryFiles = await loadPortalGalleryForClient(chosen.id);

      res.json({
        ok: true,
        client: sanitizeClientForPortal(chosen),
        transactions: clientTransactions,
        addons,
        galleryFiles
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memproses masuk dengan Google.'
      });
    }
  });

  // 4c. Restore active 4h HttpOnly portal session without storing raw PIN in browser
  app.get('/api/portal/session', async (req, res) => {
    try {
      const session = getAuthenticatedPortalClient(req);
      if (!session?.clientId) {
        res.json({ ok: false, authenticated: false });
        return;
      }
      const { clients, transactions, addons } = await loadServerClientsAndMeta();
      const matched = clients.find(c => c.id === session.clientId && c.status !== 'cancelled');
      if (!matched) {
        res.json({ ok: false, authenticated: false });
        return;
      }
      const clientTransactions = transactions.filter(t => isTransactionOfClient(t, matched));
      const galleryFiles = await loadPortalGalleryForClient(matched.id);
      res.json({
        ok: true,
        authenticated: true,
        client: sanitizeClientForPortal(matched),
        transactions: clientTransactions,
        addons,
        galleryFiles
      });
    } catch {
      res.json({ ok: false, authenticated: false });
    }
  });

  app.post('/api/portal/logout', (req, res) => {
    res.setHeader('Set-Cookie', buildCookieString(req, PORTAL_COOKIE_NAME, '', 0));
    res.json({ ok: true });
  });

  // 4d. Admin 4-stage automated / manual client email dispatcher
  app.post('/api/admin/send-client-email', requireAdminSession, async (req, res) => {
    try {
      const stage = req.body?.stage as ClientEmailStage | undefined;
      const clientPayload = req.body?.client as ClientBooking | undefined;
      const adminWhatsapp =
        typeof req.body?.adminWhatsapp === 'string' ? req.body.adminWhatsapp : undefined;
      const portalUrl = typeof req.body?.portalUrl === 'string' ? req.body.portalUrl : undefined;

      const validStages: ClientEmailStage[] = [
        'booking_confirmed',
        'pelunasan',
        'foto_siap',
        'progres_edit',
        'edit_selesai'
      ];
      if (!stage || !validStages.includes(stage) || !clientPayload?.id) {
        res.status(400).json({ error: 'Invalid email stage or missing client payload.' });
        return;
      }

      const log = await dispatchClientEmail({
        stage,
        client: clientPayload,
        adminWhatsapp,
        portalUrl
      });

      res.json({ ok: log.status === 'sent' || log.status === 'skipped', log });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to send client email.'
      });
    }
  });

  // 4e. Hybrid Client Portal Chatbot (Layer 1: 0-token FAQ -> Layer 2: Gemini 5/session -> Layer 3: Doubt log & WA)
  app.get('/api/portal/faqs', async (_req, res) => {
    try {
      const store = await readChatbotStore();
      res.json({
        ok: true,
        faqs: [...store.customFaqs, ...DEFAULT_CHATBOT_FAQS]
      });
    } catch {
      res.json({ ok: true, faqs: DEFAULT_CHATBOT_FAQS });
    }
  });

  app.post('/api/portal/chat', async (req, res) => {
    try {
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      const clientSessionId =
        typeof req.body?.sessionId === 'string' && req.body.sessionId.trim()
          ? req.body.sessionId.trim().slice(0, 64)
          : '';
      const clientContext =
        req.body?.clientContext && typeof req.body.clientContext === 'object'
          ? (req.body.clientContext as Record<string, unknown>)
          : undefined;

      if (!question || question.length < 2) {
        res.status(400).json({ error: 'Tulis pertanyaannya dulu ya.' });
        return;
      }

      const sessionKey = `${req.ip || 'ip'}:${clientSessionId || 'anon'}`;
      const store = await readChatbotStore();
      const evalResult = evaluateFaqConfidence(question, store.customFaqs);

      // Layer 1: High-confidence FAQ hit (0 AI tokens)
      if (evalResult.matched && evalResult.topFaq) {
        res.json({
          ok: true,
          source: 'faq',
          score: evalResult.topScore,
          answer: evalResult.topFaq.answer,
          faqId: evalResult.topFaq.id,
          aiRemaining: getChatbotQuotaRemaining(sessionKey)
        });
        return;
      }

      // Layer 2: Gemini Flash-Lite fallback (quota 5 / 4h session)
      let aiAnswer = '';
      let aiRemaining = getChatbotQuotaRemaining(sessionKey);
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (apiKey && aiRemaining > 0) {
        try {
          const ai = new GoogleGenAI({ apiKey });
          const ctxText = clientContext
            ? `\nClient context: Name=${String(clientContext.client_name || '-')}, Order=${String(clientContext.order_id || '-')}, Status=${String(clientContext.status || '-')}, Date=${String(clientContext.photo_date || '-')}, Package=${String(clientContext.package_name || '-')}, Payment=${String(clientContext.payment_status || '-')}.`
            : '';
          const faqRef = [...store.customFaqs, ...DEFAULT_CHATBOT_FAQS]
            .slice(0, 12)
            .map(f => `- Q: ${f.question}\n  A: ${f.answer}`)
            .join('\n');

          const completion = await ai.models.generateContent({
            model: 'gemini-2.5-flash-lite',
            contents: `You are the friendly Client Portal assistant for Analogi Pict (graduation photography in Malang & Surabaya). Reply concisely in casual-polite Indonesian (use \"kamu\"), unless the client writes in English, then reply in English. Do not invent policies not listed below; if unsure, advise contacting Admin on WhatsApp.\n\nReference FAQs:\n${faqRef}${ctxText}\n\nClient question: ${question}`
          });
          const candidate = (completion.text || '').trim();
          if (candidate) {
            aiAnswer = candidate;
            aiRemaining = consumeChatbotQuota(sessionKey);
          }
        } catch {
          aiAnswer = '';
        }
      }

      // Layer 3: Record doubtful question in admin log for future FAQ promotion
      const normalized = evalResult.normalized || question.toLowerCase().trim();
      const existing = store.doubtLogs.find(l => l.normalized === normalized && !l.promoted_faq_id);
      if (!existing) {
        const logEntry: ChatbotDoubtLog = {
          id: `doubt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          question: question.slice(0, 300),
          normalized,
          top_score: evalResult.topScore,
          second_score: evalResult.secondScore,
          matched_faq_id: evalResult.topFaq?.id,
          reason: evalResult.reason || 'low_score',
          ai_answered: Boolean(aiAnswer),
          client_order_id: typeof clientContext?.order_id === 'string' ? clientContext.order_id : undefined,
          created_at: new Date().toISOString()
        };
        store.doubtLogs = [logEntry, ...store.doubtLogs].slice(0, 200);
        await writeChatbotStore(store).catch(() => {});
      }

      if (aiAnswer) {
        res.json({
          ok: true,
          source: 'ai',
          score: evalResult.topScore,
          answer: aiAnswer,
          aiRemaining
        });
        return;
      }

      res.json({
        ok: true,
        source: 'fallback',
        score: evalResult.topScore,
        answer:
          aiRemaining <= 0
            ? 'Jatah jawaban AI untuk sesi ini sudah habis. Silakan ketuk tombol WhatsApp Admin di bawah supaya tim kami bisa langsung membantu.'
            : 'Belum ada jawaban FAQ yang pas untuk pertanyaan itu. Silakan ketuk tombol WhatsApp Admin di bawah, tim kami akan segera membantu.',
        aiRemaining
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memproses pesan chat.'
      });
    }
  });

  app.get('/api/admin/chatbot-logs', requireAdminSession, async (_req, res) => {
    try {
      const store = await readChatbotStore();
      res.json({ ok: true, doubtLogs: store.doubtLogs, customFaqs: store.customFaqs });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load chatbot logs.'
      });
    }
  });

  app.post('/api/admin/chatbot-promote-faq', requireAdminSession, async (req, res) => {
    try {
      const logId = typeof req.body?.logId === 'string' ? req.body.logId.trim() : '';
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
      const keywordsRaw = req.body?.keywords;
      const keywords: string[] = Array.isArray(keywordsRaw)
        ? keywordsRaw.map(k => String(k).trim().toLowerCase()).filter(Boolean)
        : typeof keywordsRaw === 'string'
        ? keywordsRaw.split(',').map(k => k.trim().toLowerCase()).filter(Boolean)
        : [];

      if (!question || !answer) {
        res.status(400).json({ error: 'Question and answer are required.' });
        return;
      }

      const store = await readChatbotStore();
      const newFaq: ChatbotFaqItem = {
        id: `faq-custom-${Date.now()}`,
        question,
        answer,
        keywords:
          keywords.length > 0
            ? keywords
            : question
                .toLowerCase()
                .split(/\s+/)
                .filter((w: string) => w.length >= 3)
                .slice(0, 8),
        category: 'Custom FAQ',
        is_custom: true,
        created_at: new Date().toISOString()
      };
      store.customFaqs = [newFaq, ...store.customFaqs];
      if (logId) {
        store.doubtLogs = store.doubtLogs.map(l =>
          l.id === logId ? { ...l, promoted_faq_id: newFaq.id } : l
        );
      }
      await writeChatbotStore(store);
      res.json({ ok: true, faq: newFaq, doubtLogs: store.doubtLogs, customFaqs: store.customFaqs });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save custom FAQ.'
      });
    }
  });

  app.delete('/api/admin/chatbot-logs/:id', requireAdminSession, async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const store = await readChatbotStore();
      store.doubtLogs = store.doubtLogs.filter(l => l.id !== id);
      await writeChatbotStore(store);
      res.json({ ok: true, doubtLogs: store.doubtLogs });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete log entry.'
      });
    }
  });

  // 5. Client Portal Actions (Protected by Scoped Portal Cookie OR Admin Cookie)

  // =====================================================================
  // Bukti pelunasan dari Portal Klien + pengecekan awal oleh AI.
  // AI tidak mengubah status: klien tetap dianggap lunas, admin hanya diberi
  // tanda bila bukti terlihat janggal. Tidak memakai service_role key.
  // =====================================================================
  const supabaseAnonHeaders = (): Record<string, string> => ({
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json'
  });
  const supabaseReady = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

  async function supabaseRpc<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
    const resp = await withTimeout(
      fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: supabaseAnonHeaders(),
        body: JSON.stringify(args)
      }),
      10000,
      `Supabase ${fn}`
    );
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`Supabase ${fn} gagal (HTTP ${resp.status}) ${text.slice(0, 160)}`);
    }
    return (await resp.json()) as T;
  }

  interface ProofAiResult {
    status: 'ok' | 'flag' | 'unchecked';
    notes: string;
    amount: number | null;
  }

  const withTimeout = <T,>(p: Promise<T>, ms: number, label: string): Promise<T> =>
    Promise.race([
      p,
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${label} timeout`)), ms))
    ]);

  async function checkProofWithAi(
    base64: string,
    mimeType: string,
    amountDue: number,
    duplicateElsewhere: boolean
  ): Promise<ProofAiResult> {
    const issues: string[] = [];
    if (duplicateElsewhere) issues.push('Gambar yang sama pernah dipakai klien lain.');

    const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!geminiKey || geminiKey === 'MY_GEMINI_API_KEY') {
      return {
        status: issues.length ? 'flag' : 'unchecked',
        notes: issues.length ? issues.join(' ') : 'AI belum aktif (GEMINI_API_KEY kosong), bukti tidak dicek otomatis.',
        amount: null
      };
    }

    const expectedAccount = BRAND.bank.isPlaceholder ? '' : BRAND.bank.accountNumber.replace(/\D/g, '');
    const prompt = [
      'Kamu membaca foto/screenshot bukti transfer bank Indonesia.',
      'Balas HANYA JSON tanpa teks lain dengan kunci:',
      '{"is_transfer_receipt": boolean, "status_success": boolean, "amount": number|null, "recipient_name": string|null, "recipient_account": string|null, "transfer_date": "YYYY-MM-DD"|null, "looks_edited": boolean, "reason": string}',
      'amount dalam rupiah tanpa titik. recipient_account hanya angka yang terlihat (boleh sebagian tersamar).',
      'looks_edited = true bila ada tanda angka atau teks ditempel/diedit.'
    ].join('\n');

    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      let raw = '';
      // Maksimal 2 model, masing-masing 9 detik: bukti tetap tersimpan walau AI lambat
      const startedAt = Date.now();
      for (const model of Array.from(new Set(['gemini-3.5-flash-lite', ...GEMINI_FALLBACK_MODELS])).slice(0, 2)) {
        if (Date.now() - startedAt > 12000) break;
        try {
          const response = await withTimeout(ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [{ text: prompt }, { inlineData: { mimeType, data: base64 } }]
              }
            ],
            config: { temperature: 0, maxOutputTokens: 300, responseMimeType: 'application/json' }
          }), 9000, 'Gemini');
          raw = (response.text || '').trim();
          if (raw) break;
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) break;
        }
      }
      if (!raw) {
        return {
          status: issues.length ? 'flag' : 'unchecked',
          notes: [...issues, 'AI tidak menjawab tepat waktu, bukti belum dicek otomatis.'].join(' '),
          amount: null
        };
      }
      const parsed = JSON.parse(raw.replace(/^```(?:json)?|```$/g, '').trim()) as {
        is_transfer_receipt?: boolean;
        status_success?: boolean;
        amount?: number | null;
        recipient_name?: string | null;
        recipient_account?: string | null;
        transfer_date?: string | null;
        looks_edited?: boolean;
        reason?: string;
      };
      const amount = typeof parsed.amount === 'number' && Number.isFinite(parsed.amount) ? parsed.amount : null;

      if (parsed.is_transfer_receipt === false) issues.push('Gambar tidak terlihat seperti bukti transfer.');
      if (parsed.status_success === false) issues.push('Transfer tidak terlihat berhasil.');
      if (amount === null) issues.push('Nominal tidak terbaca.');
      else if (amountDue > 0 && amount + 1000 < amountDue) {
        issues.push(`Nominal Rp${amount.toLocaleString('id-ID')} kurang dari sisa tagihan Rp${amountDue.toLocaleString('id-ID')}.`);
      }
      const acct = (parsed.recipient_account || '').replace(/\D/g, '');
      if (expectedAccount && acct.length >= 4 && !expectedAccount.endsWith(acct.slice(-4))) {
        issues.push('Nomor rekening tujuan tidak cocok dengan rekening studio.');
      }
      if (parsed.transfer_date) {
        const d = Date.parse(`${parsed.transfer_date}T00:00:00+07:00`);
        const ageDays = (Date.now() - d) / 86400000;
        if (Number.isFinite(ageDays) && (ageDays > 14 || ageDays < -1)) {
          issues.push(`Tanggal transfer (${parsed.transfer_date}) tidak wajar.`);
        }
      }
      if (parsed.looks_edited) issues.push('Ada tanda gambar diedit.');

      return {
        status: issues.length ? 'flag' : 'ok',
        notes: issues.length
          ? issues.join(' ')
          : `Cocok: Rp${(amount || 0).toLocaleString('id-ID')}${parsed.recipient_name ? ` ke ${parsed.recipient_name}` : ''}${parsed.transfer_date ? ` (${parsed.transfer_date})` : ''}.`,
        amount
      };
    } catch {
      return {
        status: issues.length ? 'flag' : 'unchecked',
        notes: [...issues, 'Gagal membaca bukti dengan AI.'].join(' '),
        amount: null
      };
    }
  }

  const proofRateLimit = new Map<string, number[]>();

  app.post('/api/portal/payment-proof', async (req, res) => {
    try {
      const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId.trim() : '';
      const cardHash = typeof req.body?.cardHash === 'string' ? req.body.cardHash.trim() : '';
      const dataUrl = typeof req.body?.image === 'string' ? req.body.image : '';
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!clientId || !match) {
        res.status(400).json({ error: 'Foto bukti transfer belum dipilih atau formatnya tidak didukung (JPG/PNG).' });
        return;
      }
      if (dataUrl.length > 2_400_000) {
        res.status(413).json({ error: 'Ukuran foto terlalu besar. Coba foto ulang atau kirim screenshot.' });
        return;
      }

      const ipKey = `proof:${req.ip || 'unknown'}`;
      const recent = (proofRateLimit.get(ipKey) || []).filter(t => Date.now() - t < 60 * 60 * 1000);
      if (recent.length >= 8) {
        res.status(429).json({ error: 'Terlalu banyak unggahan. Coba lagi nanti atau hubungi admin.' });
        return;
      }
      proofRateLimit.set(ipKey, [...recent, Date.now()]);

      const mimeType = match[1];
      const base64 = match[2];
      const sha256 = crypto.createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex');
      const nowIso = new Date().toISOString();
      const proofId = `proof-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

      if (supabaseReady()) {
        if (!/^[a-f0-9]{64}$/.test(cardHash)) {
          res.status(401).json({ error: 'Sesi portal tidak valid. Silakan masuk ulang dengan ID dan PIN.' });
          return;
        }
        const card = await supabaseRpc<{ client_id?: string; total_price?: number; package_price?: number; paid_amount?: number } | null>(
          'get_portal_card',
          { p_card_hash: cardHash }
        );
        if (!card || card.client_id !== clientId) {
          res.status(401).json({ error: 'Sesi portal tidak valid. Silakan masuk ulang dengan ID dan PIN.' });
          return;
        }
        const amountDue = Math.max(0, Number(card.total_price || card.package_price || 0) - Number(card.paid_amount || 0));
        const duplicate = Boolean(
          await supabaseRpc<boolean>('payment_proof_seen', { p_sha256: sha256, p_client_id: clientId }).catch(() => false)
        );
        const ai = await checkProofWithAi(base64, mimeType, amountDue, duplicate);

        const insertProof = await fetch(`${SUPABASE_URL}/rest/v1/payment_proofs`, {
          method: 'POST',
          headers: { ...supabaseAnonHeaders(), Prefer: 'return=minimal' },
          body: JSON.stringify({
            id: proofId,
            card_hash: cardHash,
            client_id: clientId,
            image_data: dataUrl,
            image_sha256: sha256,
            amount_due: amountDue,
            ai_status: ai.status,
            ai_notes: ai.notes.slice(0, 600),
            ai_amount: ai.amount,
            created_at: nowIso
          })
        });
        if (!insertProof.ok) {
          const text = await insertProof.text().catch(() => '');
          if (/payment_proofs|relation|schema cache/i.test(text)) {
            res.status(503).json({ error: 'Fitur bukti transfer belum diaktifkan admin. Silakan kirim bukti lewat WhatsApp admin.' });
            return;
          }
          throw new Error(`Gagal menyimpan bukti (HTTP ${insertProof.status}).`);
        }

        const insertSub = await fetch(`${SUPABASE_URL}/rest/v1/portal_submissions`, {
          method: 'POST',
          headers: { ...supabaseAnonHeaders(), Prefer: 'return=minimal' },
          body: JSON.stringify({
            id: `psub-${proofId}`,
            card_hash: cardHash,
            client_id: clientId,
            action: 'submit_payment_proof',
            comment: JSON.stringify({
              proof_id: proofId,
              ai_status: ai.status,
              ai_notes: ai.notes.slice(0, 600),
              ai_amount: ai.amount,
              amount_due: amountDue
            }),
            created_at: nowIso
          })
        });
        if (!insertSub.ok) {
          const text = await insertSub.text().catch(() => '');
          throw new Error(`Bukti tersimpan tetapi notifikasi ke admin gagal (HTTP ${insertSub.status}) ${text.slice(0, 120)}`);
        }

        res.json({ ok: true, submittedAt: nowIso, aiStatus: ai.status });
        return;
      }

      // Mode lokal (tanpa Supabase): simpan langsung ke database server
      const admin = getAuthenticatedAdmin(req);
      const portalSession = getAuthenticatedPortalClient(req);
      if (!admin && !(portalSession && portalSession.clientId === clientId)) {
        res.status(401).json({ error: 'Sesi portal tidak valid. Silakan masuk ulang dengan ID dan PIN.' });
        return;
      }
      const state = await readServerState();
      const idx = state ? state.clients.findIndex(c => c.id === clientId) : -1;
      if (!state || idx === -1) {
        res.status(404).json({ error: 'Data klien tidak ditemukan.' });
        return;
      }
      const current = state.clients[idx];
      const amountDue = Math.max(0, Number(current.total_price || current.package_price || 0) - Number(current.paid_amount || 0));
      const duplicate = state.clients.some(
        c => c.id !== clientId && (c.fg_workflow as { payment_proof?: { sha256?: string } } | undefined)?.payment_proof?.sha256 === sha256
      );
      const ai = await checkProofWithAi(base64, mimeType, amountDue, duplicate);
      const totalDue = Number(current.total_price || current.package_price || 0);
      const nextClients = [...state.clients];
      nextClients[idx] = {
        ...current,
        payment_status: 'PAID',
        paid_amount: Math.max(Number(current.paid_amount || 0), totalDue),
        fg_workflow: {
          ...(current.fg_workflow || {}),
          payment_proof: {
            proof_id: proofId,
            submitted_at: nowIso,
            ai_status: ai.status,
            ai_notes: ai.notes,
            ai_amount: ai.amount,
            amount_due: amountDue,
            sha256,
            image_data: dataUrl
          }
        } as ClientBooking['fg_workflow'],
        updated_at: nowIso
      };
      const nextTransactions =
        amountDue > 0
          ? [
              {
                id: `tx-proof-psub-${proofId}`,
                date: nowIso.split('T')[0],
                client_id: current.id,
                client_name: current.client_name,
                order_id: current.order_id,
                type: 'Final Payment' as const,
                amount: amountDue,
                payment_method: 'Transfer receipt (Client Portal)',
                status: 'verified' as const,
                admin_notes: `Uploaded by the client in the Client Portal. AI check: ${ai.notes}`,
                created_at: nowIso
              },
              ...state.transactions
            ]
          : state.transactions;
      await writeServerState({ ...state, clients: nextClients, transactions: nextTransactions });
      res.json({ ok: true, submittedAt: nowIso, aiStatus: ai.status });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal mengunggah bukti transfer.'
      });
    }
  });

  // =====================================================================
  // Pengingat pelunasan H-1 jam 12.00 WIB (Vercel Cron, 05:00 UTC).
  // Vercel mengirim header "Authorization: Bearer <CRON_SECRET>".
  // =====================================================================
  app.get('/api/cron/payment-reminder', async (req, res) => {
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    const auth = String(req.headers.authorization || '');
    if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!supabaseReady()) {
      res.status(503).json({ error: 'Supabase belum dikonfigurasi.' });
      return;
    }
    try {
      const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
      const tomorrow = new Date(Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth(), wibNow.getUTCDate() + 1));
      const photoDate =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : tomorrow.toISOString().slice(0, 10);

      const targets = await supabaseRpc<Array<Record<string, unknown>> | null>('get_payment_reminder_targets', {
        p_secret: cronSecret,
        p_photo_date: photoDate
      });
      if (targets === null) {
        res.status(500).json({ error: 'Kode rahasia cron di Supabase (app_secrets) belum diisi atau tidak sama dengan CRON_SECRET.' });
        return;
      }

      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      const siteUrl = (process.env.PUBLIC_SITE_URL || (host ? `https://${host}` : '')).replace(/\/$/, '');
      const results: Array<{ id: string; status: string; error?: string }> = [];
      for (const t of targets) {
        const client = { ...(t as unknown as ClientBooking), email: String(t.email || '') } as ClientBooking;
        const log = await dispatchClientEmail({
          stage: 'pelunasan',
          client,
          portalUrl: siteUrl ? `${siteUrl}/?portal=1` : undefined
        });
        await supabaseRpc('mark_payment_reminder', {
          p_secret: cronSecret,
          p_client_id: client.id,
          p_log: log
        }).catch(() => null);
        results.push({ id: client.id, status: log.status, error: log.error });
      }
      res.json({ ok: true, photoDate, sent: results.filter(r => r.status === 'sent').length, results });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Cron pengingat pelunasan gagal.' });
    }
  });

  app.post('/api/portal/action', async (req, res) => {
    try {
      const clientId = typeof req.body?.clientId === 'string' ? req.body.clientId : '';
      const action = typeof req.body?.action === 'string' ? req.body.action : '';

      const admin = getAuthenticatedAdmin(req);
      const portalSession = getAuthenticatedPortalClient(req);
      const isAuthorizedForClient =
        Boolean(admin) || Boolean(portalSession && portalSession.clientId === clientId);

      if (!isAuthorizedForClient) {
        res.status(401).json({
          error: 'Sesi portal tidak valid. Silakan masuk ulang dengan ID Klien dan PIN.'
        });
        return;
      }

      const state = await readServerState();
      if (!state) {
        res.status(404).json({ error: 'Server database is not ready yet.' });
        return;
      }

      const idx = state.clients.findIndex(c => c.id === clientId);
      if (idx === -1) {
        res.status(404).json({ error: 'Client data not found.' });
        return;
      }

      const current = state.clients[idx];
      const nowIso = new Date().toISOString();
      const todayStr = nowIso.split('T')[0];
      let updated: ClientBooking = { ...current, updated_at: nowIso };
      let notifTitle = '';
      let notifMsg = '';
      let notifType: SystemNotification['type'] = 'selection_submitted';
      let logAction = 'Portal Client Action';
      let logDetails = '';

      if (action === 'start_selection') {
        const deadline = new Date();
        deadline.setDate(deadline.getDate() + 5);
        updated = {
          ...updated,
          status: 'selection_pending',
          file_uploaded: true,
          selection_deadline: deadline.toISOString().split('T')[0]
        };
        logAction = 'Photo Selection Opened';
        logDetails = `${current.client_name} opened the photo selection stage in the Client Portal.`;
      } else if (action === 'submit_selection') {
        const selectedIds = Array.isArray(req.body?.selectedIds)
          ? (req.body.selectedIds as unknown[]).filter((x): x is string => typeof x === 'string')
          : [];
        const editingDeadline = new Date();
        editingDeadline.setDate(editingDeadline.getDate() + 10);
        // Revisi list: tanggal setor & deadline editing lama dipertahankan, status RAW diulang.
        const wasPreviouslySubmitted = Boolean(
          current.selection_submitted_at ||
            (Array.isArray(current.selected_photo_ids) && current.selected_photo_ids.length > 0)
        );
        const currentWf = (current.fg_workflow && typeof current.fg_workflow === 'object'
          ? { ...(current.fg_workflow as Record<string, unknown>) }
          : {}) as Record<string, unknown>;
        delete currentWf.raw;
        delete currentWf.raw_sessions;
        if (wasPreviouslySubmitted) {
          const prevRev = typeof currentWf.selection_revision === 'number' ? currentWf.selection_revision : 0;
          currentWf.selection_revision = prevRev + 1;
        }
        updated = {
          ...updated,
          selection_submitted: true,
          status: 'editing',
          selected_photos_count: selectedIds.length,
          selected_photo_ids: selectedIds,
          selection_submitted_at: current.selection_submitted_at || todayStr,
          editing_deadline: current.editing_deadline || editingDeadline.toISOString().split('T')[0],
          fg_workflow: (Object.keys(currentWf).length > 0 ? currentWf : undefined) as ClientBooking['fg_workflow']
        };
        notifType = 'selection_submitted';
        notifTitle = `Photo Selection Submitted · ${current.client_name}`;
        notifMsg = `${current.client_name} (${current.order_id}) submitted ${selectedIds.length} selected photos for editing (SLA D+10).`;
        logAction = wasPreviouslySubmitted ? 'Client Submitted a Revised Photo Selection' : 'Client Submitted Photo Selection';
        logDetails = `${current.client_name} selected ${selectedIds.length} photos & entered the 05 Editing queue.`;
      } else if (action === 'complete_final') {
        updated = { ...updated, status: 'completed' };
        logAction = 'Final Delivery Completed by Client';
        logDetails = `${current.client_name} finished downloading and moved to stage 07 Completed.`;
      } else if (action === 'submit_feedback') {
        const rating =
          typeof req.body?.rating === 'number' && req.body.rating >= 1 && req.body.rating <= 5
            ? req.body.rating
            : undefined;
        const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
        updated = {
          ...updated,
          status: 'completed',
          ...(rating !== undefined ? { feedback_rating: rating } : {}),
          feedback_comment: comment,
          feedback_skipped: false
        };
        notifType = 'feedback_submitted';
        notifTitle = `New Review · ${current.client_name}`;
        notifMsg = `${current.client_name} left a review${rating ? ` (${rating}★)` : ''} via the Client Portal.`;
        logAction = 'Client Review Received';
        logDetails = `${current.client_name} submitted a review${rating ? ` ${rating} stars` : ''}.`;
      } else if (action === 'submit_fg_rating') {
        const rating =
          typeof req.body?.rating === 'number' && req.body.rating >= 1 && req.body.rating <= 5
            ? Math.round(req.body.rating)
            : undefined;
        const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 600) : '';
        if (rating === undefined) {
          res.status(400).json({ error: 'Nilai harus 1 sampai 5 bintang.' });
          return;
        }
        updated = {
          ...updated,
          fg_workflow: {
            ...(current.fg_workflow || {}),
            fg_rating: rating,
            fg_rating_comment: comment,
            fg_rating_at: nowIso
          }
        };
        logAction = 'Photographer Rating Submitted';
        logDetails = `${current.client_name} rated photographer ${rating}/5 stars from Stage 03.`;
      } else if (action === 'skip_feedback') {
        updated = {
          ...updated,
          status: 'completed',
          feedback_skipped: true
        };
        logAction = 'Client Skipped Review';
        logDetails = `${current.client_name} finished the session without leaving a rating.`;
      } else if (action === 'request_edit') {
        const rawComment = typeof req.body?.comment === 'string' ? req.body.comment.slice(0, 2000) : '';
        let parsed: { reason?: string; proposed?: Record<string, unknown> } = {};
        try {
          parsed = rawComment ? JSON.parse(rawComment) : {};
        } catch {
          parsed = { reason: rawComment };
        }
        const proposed = (parsed.proposed || {}) as ClientBooking['fg_workflow'] extends infer _
          ? Record<string, string | undefined>
          : never;
        const changeReq = {
          id: `creq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          status: 'pending' as const,
          requested_at: nowIso,
          reason: (parsed.reason || '').trim() || undefined,
          proposed,
          previous: {
            photo_date: current.photo_date,
            session_time: current.session_time,
            campus: current.campus,
            photo_location: current.photo_location,
            package_name: current.package_name,
            notes: current.notes
          }
        };
        updated = {
          ...updated,
          fg_workflow: {
            ...(current.fg_workflow || {}),
            change_request: changeReq
          }
        };
        notifType = 'upcoming_session';
        notifTitle = `Change Request · ${current.client_name}`;
        notifMsg = `${current.client_name} requested a schedule/details change via the Client Portal. Please review and approve or decline.`;
        logAction = 'Client Change Request';
        logDetails = `${current.client_name} requested a details change via the Client Portal${
          changeReq.reason ? ` (${changeReq.reason})` : ''
        }. Waiting for admin review.`;
      } else {
        res.status(400).json({ error: 'Unknown portal action.' });
        return;
      }

      const nextClients = [...state.clients];
      nextClients[idx] = updated;

      const newLog: ActivityLogItem = {
        id: `log-${Date.now()}`,
        timestamp: nowIso,
        action: logAction,
        actor: 'Client Portal',
        admin_user_id: `CLIENT-${current.client_id_display}`,
        event_type: 'portal_action',
        from_status: current.status,
        to_status: updated.status,
        details: logDetails,
        order_id: current.order_id,
        client_id: current.id,
        client_name: current.client_name
      };

      const nextLogs: ActivityLogItem[] = [newLog, ...state.logs].slice(0, 300);

      const nextNotifications = notifTitle
        ? [
            {
              id: `notif-${Date.now()}`,
              type: notifType,
              title: notifTitle,
              message: notifMsg,
              timestamp: nowIso,
              read: false,
              order_id: current.order_id,
              client_id: current.id
            },
            ...state.notifications
          ].slice(0, 100)
        : state.notifications;

      await writeServerState({
        ...state,
        clients: nextClients,
        logs: nextLogs,
        notifications: nextNotifications
      });

      res.json({ ok: true, client: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal memproses aksi di Portal Klien.'
      });
    }
  });

  // 5B. Photographer (FG) Field Portal (PIN Auth + Non-Financial Schedule Feed + Field Milestone Sync)
  app.get('/api/fg/session', (req, res) => {
    const isAuthed = Boolean(getAuthenticatedFg(req) || getAuthenticatedAdmin(req));
    res.json({ authenticated: isAuthed });
  });

  app.post('/api/fg/login', (req, res) => {
    const ipKey = `fg:${req.ip || 'unknown'}`;
    if (!checkAuthRateLimit(ipKey, 15, 5 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        error: 'Too many access code attempts. Please wait a few minutes.'
      });
      return;
    }

    if (!FG_LOGIN_ENABLED) {
      res.status(503).json({
        ok: false,
        error: 'Photographer portal is not configured yet. Set FG_ACCESS_PIN (min. 6 characters) in the environment variables.'
      });
      return;
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (timingSafeTextEqual(pin, FG_ACCESS_PIN)) {
      loginAttempts.delete(ipKey);
      const token = signToken({ role: 'fg' }, 12 * 60 * 60 * 1000);
      res.setHeader('Set-Cookie', buildCookieString(req, FG_COOKIE_NAME, token, 12 * 60 * 60));
      res.json({ ok: true });
      return;
    }

    res.status(401).json({ ok: false, error: 'Incorrect photographer team access code.' });
  });

  app.post('/api/fg/logout', (req, res) => {
    res.setHeader('Set-Cookie', buildCookieString(req, FG_COOKIE_NAME, '', 0));
    res.json({ ok: true });
  });

  app.get('/api/fg/schedule', async (req, res) => {
    if (!getAuthenticatedFg(req) && !getAuthenticatedAdmin(req)) {
      res.status(401).json({ error: 'Please enter the Photographer Team Access Code first.' });
      return;
    }

    try {
      const state = await readServerState();
      if (!state) {
        res.status(404).json({ error: 'Schedule database is not available yet. Please contact Admin.' });
        return;
      }

      const resolveAddonNames = (ids?: string[]) =>
        (Array.isArray(ids) ? ids : []).map(
          id => (state.addons || []).find(a => a.id === id)?.name || id
        );

      const sessions = state.clients
        .filter(c => c.status !== 'cancelled')
        .flatMap(c => {
          const multi = Array.isArray(c.sessions) && c.sessions.length > 1 ? c.sessions : null;
          if (multi) {
            const allSelected = Array.isArray(c.selected_photo_ids) ? c.selected_photo_ids : [];
            const photoMap = c.fg_workflow?.selected_photo_sessions || {};
            const hasMap = Object.keys(photoMap).length > 0;
            return multi.map(sess => {
              const sessionCodes = hasMap
                ? allSelected.filter(code => photoMap[code] === sess.session_no)
                : allSelected;
              const sessionRaw =
                c.fg_workflow?.raw_sessions?.[sess.id] ||
                (sessionCodes.length > 0 ? c.fg_workflow?.raw : undefined);
              return {
                id: `${c.id}::${sess.id}`,
                order_id: c.order_id,
                client_name: c.client_name,
                booking_year: c.booking_year,
                region_id: c.region_id,
                campus: c.campus,
                photo_location: sess.photo_location || c.photo_location,
                photo_date: c.photo_date,
                session_time: sess.session_time || c.session_time,
                package_name: `${sess.package_name} (Sesi ${sess.session_no}/${multi.length})`,
                edit_quota: sess.edit_quota,
                photographer: (sess.photographer || '').trim() || 'Unassigned',
                status: c.status,
                notes: [sess.notes, c.notes].filter(Boolean).join(' · ') || undefined,
                drive_folder_url: c.drive_folder_url,
                drive_jpg_folder_url: sess.drive_jpg_subfolder_url || c.drive_jpg_folder_url,
                drive_edited_folder_url: c.drive_edited_folder_url,
                selected_photo_ids: sessionCodes,
                editing_deadline: c.editing_deadline,
                fg_detail: {
                  phone: c.phone,
                  instagram: c.instagram,
                  addons: resolveAddonNames(
                    Array.isArray(sess.selected_addons) && sess.selected_addons.length > 0
                      ? sess.selected_addons
                      : c.selected_addons
                  ),
                  drive_raw_folder_url: sess.drive_raw_subfolder_url || c.drive_raw_folder_url,
                  selection_submitted_at: c.selection_submitted_at,
                  selected_photos_count: sessionCodes.length,
                  raw: sessionRaw
                }
              };
            });
          }
          const rawFg = (c.photographer || '').trim();
          const splitFgs =
            rawFg && /[&+]/.test(rawFg)
              ? rawFg
                  .split(/\s*[&+]\s*/)
                  .map(n => n.trim())
                  .filter(Boolean)
              : [];
          if (splitFgs.length > 1) {
            return splitFgs.map((fgName, idx) => ({
              id: `${c.id}::fg${idx + 1}`,
              order_id: c.order_id,
              client_name: c.client_name,
              booking_year: c.booking_year,
              region_id: c.region_id,
              campus: c.campus,
              photo_location: c.photo_location,
              photo_date: c.photo_date,
              session_time: c.session_time,
              package_name: c.package_name,
              edit_quota: c.edit_quota,
              photographer: fgName,
              status: c.status,
              notes: c.notes,
              drive_folder_url: c.drive_folder_url,
              drive_jpg_folder_url: c.drive_jpg_folder_url,
              drive_edited_folder_url: c.drive_edited_folder_url,
              selected_photo_ids: c.selected_photo_ids || [],
              editing_deadline: c.editing_deadline,
              fg_detail: {
                phone: c.phone,
                instagram: c.instagram,
                addons: resolveAddonNames(c.selected_addons),
                drive_raw_folder_url: c.drive_raw_folder_url,
                selection_submitted_at: c.selection_submitted_at,
                selected_photos_count: c.selected_photos_count,
                raw: c.fg_workflow?.raw
              }
            }));
          }
          return [
            {
              id: c.id,
              order_id: c.order_id,
              client_name: c.client_name,
              booking_year: c.booking_year,
              region_id: c.region_id,
              campus: c.campus,
              photo_location: c.photo_location,
              photo_date: c.photo_date,
              session_time: c.session_time,
              package_name: c.package_name,
              edit_quota: c.edit_quota,
              photographer: c.photographer,
              status: c.status,
              notes: c.notes,
              drive_folder_url: c.drive_folder_url,
              drive_jpg_folder_url: c.drive_jpg_folder_url,
              drive_edited_folder_url: c.drive_edited_folder_url,
              selected_photo_ids: c.selected_photo_ids || [],
              editing_deadline: c.editing_deadline,
              fg_detail: {
                phone: c.phone,
                instagram: c.instagram,
                addons: resolveAddonNames(c.selected_addons),
                drive_raw_folder_url: c.drive_raw_folder_url,
                selection_submitted_at: c.selection_submitted_at,
                selected_photos_count: c.selected_photos_count,
                raw: c.fg_workflow?.raw
              }
            }
          ];
        });

      const findEmail = (name: string): string => {
        const profiles = state.photographerProfiles || {};
        const direct = profiles[name]?.email?.trim();
        if (direct) return direct;
        const target = name.trim().toLowerCase();
        for (const [k, v] of Object.entries(profiles)) {
          if (k.trim().toLowerCase() === target && v?.email?.trim()) return v.email.trim();
        }
        return '';
      };

      const photographersWithEmail = (state.photographers || []).map(fg => {
        const email = findEmail(fg);
        return email ? `${fg} (${email})` : fg;
      });

      res.json({
        ok: true,
        selectedYear: state.selectedYear,
        photographers: photographersWithEmail,
        sessions
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load the photographer schedule.'
      });
    }
  });

  app.post('/api/fg/status', async (req, res) => {
    if (!getAuthenticatedFg(req) && !getAuthenticatedAdmin(req)) {
      res.status(401).json({ error: 'Photographer team session is invalid.' });
      return;
    }

    try {
      const rawClientId = typeof req.body?.clientId === 'string' ? req.body.clientId : '';
      const [clientId, sessionId] = rawClientId.split('::');
      const action = typeof req.body?.action === 'string' ? req.body.action : '';
      const fgName = typeof req.body?.fgName === 'string' ? req.body.fgName.trim() : 'Photographer Team';

      const state = await readServerState();
      if (!state) {
        res.status(404).json({ error: 'Database is not ready yet.' });
        return;
      }

      const idx = state.clients.findIndex(c => c.id === clientId);
      if (idx === -1) {
        res.status(404).json({ error: 'Session schedule not found.' });
        return;
      }

      const current = state.clients[idx];
      const nowIso = new Date().toISOString();
      let updated: ClientBooking = { ...current, updated_at: nowIso };
      let logAction = '';
      let logDetails = '';
      let notifTitle = '';
      let notifMsg = '';

      if (action === 'mark_photo_session' && current.status === 'confirmed') {
        updated = { ...updated, status: 'photo_session' };
        logAction = 'Photographer Started Photo Session';
        logDetails = `${fgName || current.photographer} marked the photo session ${current.client_name} started.`;
        notifTitle = `Photo Session Started · ${current.client_name}`;
        notifMsg = `${fgName || current.photographer} started the photo shoot at ${current.campus}.`;
      } else if (
        action === 'mark_jpg_uploaded' &&
        (current.status === 'confirmed' || current.status === 'photo_session' || Boolean(sessionId))
      ) {
        const nextSessions =
          sessionId && Array.isArray(current.sessions)
            ? current.sessions.map(s => (s.id === sessionId ? { ...s, file_uploaded: true } : s))
            : current.sessions;
        updated = {
          ...updated,
          sessions: nextSessions,
          status:
            current.status === 'confirmed' || current.status === 'photo_session'
              ? 'file_uploaded'
              : current.status,
          file_uploaded: true
        };
        logAction = 'Photographer Finished Uploading Raw JPGs';
        logDetails = `${fgName || current.photographer} uploaded raw JPG files for ${current.client_name}.`;
        notifTitle = `Raw JPGs Uploaded · ${current.client_name}`;
        notifMsg = `${fgName || current.photographer} reported the JPG folder ${current.order_id} ready for selection.`;
      } else if (
        action === 'mark_raw_uploaded' &&
        (current.status === 'editing' || current.status === 'selection_submitted')
      ) {
        const prevRaw = current.fg_workflow?.raw;
        const nextRawSessions = sessionId
          ? {
              ...(current.fg_workflow?.raw_sessions || {}),
              [sessionId]: {
                status: current.fg_workflow?.raw_sessions?.[sessionId]?.status || 'waiting',
                expected: current.fg_workflow?.raw_sessions?.[sessionId]?.expected ?? 0,
                found: current.fg_workflow?.raw_sessions?.[sessionId]?.found || 0,
                missing: current.fg_workflow?.raw_sessions?.[sessionId]?.missing || [],
                ...(current.fg_workflow?.raw_sessions?.[sessionId] || {}),
                fg_reported_at: nowIso,
                fg_reported_by: fgName || current.photographer
              }
            }
          : current.fg_workflow?.raw_sessions;
        updated = {
          ...updated,
          fg_workflow: {
            ...(current.fg_workflow || {}),
            raw: {
              status: prevRaw?.status || 'waiting',
              expected: prevRaw?.expected ?? (current.selected_photo_ids?.length || 0),
              found: prevRaw?.found || 0,
              missing: prevRaw?.missing || (current.selected_photo_ids || []).slice(0, 100),
              ...prevRaw,
              fg_reported_at: nowIso,
              fg_reported_by: fgName || current.photographer
            },
            ...(nextRawSessions ? { raw_sessions: nextRawSessions } : {})
          }
        };
        logAction = 'Photographer Reported RAW Uploaded';
        logDetails = `${fgName || current.photographer} marked the chosen RAW files for ${current.client_name} as uploaded.`;
        notifTitle = `RAW Dilaporkan · ${current.client_name}`;
        notifMsg = `${fgName || current.photographer} reported the chosen RAW files for ${current.order_id} as uploaded.`;
      } else {
        res.status(400).json({ error: 'This field stage transition does not apply to the current session status.' });
        return;
      }

      const nextClients = [...state.clients];
      nextClients[idx] = updated;

      const newLog: ActivityLogItem = {
        id: `log-fg-${Date.now()}`,
        timestamp: nowIso,
        action: logAction,
        actor: fgName || 'Photographer Portal',
        admin_user_id: 'FG-PORTAL',
        event_type: 'state_transition',
        from_status: current.status,
        to_status: updated.status,
        details: logDetails,
        order_id: current.order_id,
        client_id: current.id,
        client_name: current.client_name
      };

      const nextNotifications = [
        {
          id: `notif-fg-${Date.now()}`,
          type: 'jpg_pending' as const,
          title: notifTitle,
          message: notifMsg,
          timestamp: nowIso,
          read: false,
          order_id: current.order_id,
          client_id: current.id
        },
        ...state.notifications
      ].slice(0, 100);

      await writeServerState({
        ...state,
        clients: nextClients,
        logs: [newLog, ...state.logs].slice(0, 300),
        notifications: nextNotifications
      });

      res.json({ ok: true, status: updated.status });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update the field session status.'
      });
    }
  });

  // 6. Server-Side AI Operational Insights (DeepSeek / OpenRouter Free / Groq Free / Gemini Free)
  app.post('/api/ai/insights', requireAdminSession, async (req, res) => {
    const aiCfg = resolveAiProviderConfig();
    if (!aiCfg) {
      res.status(503).json({
        error:
          'API Key AI belum dikonfigurasi. Tambahkan salah satu di Vercel Environment Variables: DEEPSEEK_API_KEY, OPENROUTER_API_KEY (gratis), GROQ_API_KEY (gratis), atau GEMINI_API_KEY (gratis), lalu Redeploy.'
      });
      return;
    }

    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const selectedYear = Number(body.selectedYear || new Date().getFullYear());
      const totalClients = Number(body.totalClients || 0);
      const totalRevenue = Number(body.totalRevenue || 0);
      const avgOrderValue = Number(body.avgOrderValue || 0);
      const completedCount = Number(body.completedCount || 0);
      const unassignedFgCount = Number(body.unassignedFgCount || 0);
      const editingOverdueCount = Number(body.editingOverdueCount || 0);
      const rawPendingCount = Number(body.rawPendingCount || 0);
      const outstandingCount = Number(body.outstandingCount || 0);
      const outstandingAmount = Number(body.outstandingAmount || 0);
      const ratedCount = Number(body.ratedCount || 0);
      const overallVendorAvg = Number(body.overallVendorAvg || 0);
      const monthlyBookings = Array.isArray(body.monthlyBookings)
        ? (body.monthlyBookings as Array<{ month?: string; count?: number }>)
        : [];
      const topPackages = Array.isArray(body.topPackages)
        ? (body.topPackages as Array<{ name?: string; count?: number }>)
        : [];
      const topCampuses = Array.isArray(body.topCampuses)
        ? (body.topCampuses as Array<{ name?: string; count?: number }>)
        : [];
      const leaderboard = Array.isArray(body.leaderboard)
        ? (body.leaderboard as Array<{
            name?: string;
            sessions?: number;
            completedUpload?: number;
            ratedCount?: number;
            avgRating?: number;
          }>)
        : [];
      const recentReviews = Array.isArray(body.recentReviews)
        ? (body.recentReviews as Array<{
            clientName?: string;
            campus?: string;
            photographer?: string;
            rating?: number;
            comment?: string;
          }>)
        : [];

      const systemInstruction =
        'Kamu adalah analis operasional & strategi bisnis senior untuk studio fotografi wisuda **Analogi Pict** (area Malang & Surabaya). Berikan rekapan performa yang tajam, jujur, konkret, dan saran aksi praktis berdasarkan angka yang diberikan dalam Bahasa Indonesia yang ringkas dan profesional. Wajib gunakan 4 bagian bernomor dengan judul tebal: **1. Rekapan Performa & Pendapatan**, **2. Kapasitas Kampus, Tren Bulanan & Tim Fotografer**, **3. Kepuasan Klien & Bottleneck Operasional (Editing/RAW/Pelunasan)**, **4. Saran Strategis & Prioritas Aksi Minggu Ini**. Jangan mengarang angka di luar data yang diberikan.';

      const prompt = `Analisis data operasional studio fotografi wisuda **Analogi Pict** untuk tahun ${selectedYear}:

RINGKASAN METRIK UTAMA:
- Total Klien Aktif: ${totalClients}
- Total Nilai Booking: Rp ${Math.round(totalRevenue).toLocaleString('id-ID')}
- Rata-rata Nilai Order (AOV): Rp ${Math.round(avgOrderValue).toLocaleString('id-ID')}
- Klien Tahap Final / Selesai: ${completedCount}
- Klien Belum Punya Fotografer (FG): ${unassignedFgCount}
- Antrean Editing Melewati SLA (Overdue): ${editingOverdueCount}
- Tugas Upload RAW Pilihan Belum Lengkap: ${rawPendingCount}
- Klien Belum Lunas (DP): ${outstandingCount} klien (Total Piutang: Rp ${Math.round(outstandingAmount).toLocaleString('id-ID')})
- Rating Keseluruhan Studio: ${ratedCount > 0 ? `${overallVendorAvg.toFixed(2)}/5.0 dari ${ratedCount} ulasan` : 'Belum ada rating'}

SEBARAN BOOKING PER BULAN:
${monthlyBookings.map(m => `- ${m.month || '-'}: ${Number(m.count || 0)} sesi`).join('\n') || '- Belum ada data bulanan'}

PAKET TERLARIS:
${topPackages.map(p => `- ${p.name || '-'}: ${Number(p.count || 0)} order`).join('\n') || '- Belum ada data'}

KAMPUS TERBANYAK:
${topCampuses.map(c => `- ${c.name || '-'}: ${Number(c.count || 0)} klien`).join('\n') || '- Belum ada data'}

PERFORMA TIM FOTOGRAFER:
${leaderboard.map(fg => `- ${fg.name || '-'}: ${Number(fg.sessions || 0)} sesi, ${Number(fg.completedUpload || 0)} galeri terunggah, rating ${Number(fg.ratedCount || 0) > 0 ? `${Number(fg.avgRating || 0).toFixed(1)}/5 (${Number(fg.ratedCount || 0)} ulasan)` : 'belum ada ulasan'}`).join('\n') || '- Belum ada data fotografer'}

ULASAN KLIEN TERBARU:
${recentReviews.map(r => `- ${r.clientName || 'Klien'} (${r.campus || '-'}, FG: ${r.photographer || '-'}) [${r.rating ?? '-'}★]: "${r.comment || '-'}"`).join('\n') || '- Belum ada komentar ulasan'}`;

      let report = '';
      let resolvedModel = aiCfg.model;

      if (aiCfg.provider === 'Gemini') {
        const ai = new GoogleGenAI({ apiKey: aiCfg.apiKey });
        const candidates = Array.from(new Set([aiCfg.model, ...GEMINI_FALLBACK_MODELS]));
        let lastErr: unknown = null;
        for (const candidate of candidates) {
          try {
            const response = await ai.models.generateContent({
              model: candidate,
              contents: prompt,
              config: { systemInstruction }
            });
            const text = (response.text || '').trim();
            if (text) {
              report = text;
              resolvedModel = candidate;
              lastErr = null;
              break;
            }
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message : '';
            // Jangan lanjut fallback bila API key salah atau ditolak
            if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
              throw err;
            }
          }
        }
        if (!report && lastErr) throw lastErr;
      } else {
        const result = await callOpenAiCompatibleChat(aiCfg, systemInstruction, prompt);
        report = result.text;
        resolvedModel = result.resolvedModel;
      }

      if (!report) {
        res.status(502).json({ error: `${aiCfg.provider} API tidak mengembalikan isi laporan.` });
        return;
      }

      res.json({
        ok: true,
        provider: aiCfg.provider,
        model: resolvedModel,
        generatedAt: new Date().toISOString(),
        report
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : `Terjadi kesalahan saat memanggil ${aiCfg.provider} API.`;
      const statusCode =
        message.includes('401') || message.includes('403') || message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : message.includes('400') || message.includes('API_KEY_INVALID')
          ? 400
          : 500;
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/ai-assistant', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        res.status(503).json({
          error: 'GEMINI_API_KEY belum diatur di Environment Variables.'
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const question = String(body.question || '').trim();
      if (!question) {
        res.status(400).json({ error: 'Pertanyaan tidak boleh kosong.' });
        return;
      }

      const selectedYear = Number(body.selectedYear || new Date().getFullYear());
      const pendingRequestsCount = Number(body.pendingRequestsCount || 0);
      const clientList = Array.isArray(body.clients)
        ? (body.clients as Array<Record<string, unknown>>).slice(0, 40)
        : [];

      const ai = new GoogleGenAI({ apiKey });

      const contextText =
        `Tahun aktif: ${selectedYear}\n` +
        `Booking requests menunggu: ${pendingRequestsCount}\n` +
        `Daftar klien (ringkas):\n` +
        (clientList
          .map(
            c =>
              `- ${c.name || '-'} | Order: ${c.order_id || '-'} | PIN: ${c.pin || '-'} | Tgl: ${
                c.date || '-'
              } (${c.time || '-'}) | Kampus: ${c.campus || '-'} | Paket: ${c.pkg || '-'} | FG: ${
                c.fg || '-'
              } | Status: ${c.status || '-'} | Bayar: ${c.payment || '-'}`
          )
          .join('\n') || '- Belum ada data klien');

      const systemInstruction =
        'Anda adalah Analogi AI Assistant, asisten operasional untuk admin studio fotografi wisuda Analogi Pict. Jawab dalam Bahasa Indonesia yang ramah, ringkas, dan akurat hanya berdasarkan data studio yang diberikan atau panduan penggunaan web Analogi Pict (Main Database untuk cek ID & PIN, Portal Klien untuk Edit Data / Ajukan Perubahan, Auto-Move Google Drive, Portal FG, Finance, Analytics & AI). Jangan mengarang data klien yang tidak ada di daftar.';

      const candidates = Array.from(
        new Set(['gemini-3.5-flash-lite', ...GEMINI_FALLBACK_MODELS])
      );
      let answer = '';
      let resolvedModel = candidates[0];
      let lastErr: unknown = null;

      for (const candidate of candidates) {
        try {
          const response = await ai.models.generateContent({
            model: candidate,
            contents: `DATA STUDIO:\n${contextText}\n\nPERTANYAAN ADMIN:\n${question}`,
            config: { systemInstruction }
          });
          const text = (response.text || '').trim();
          if (text) {
            answer = text;
            resolvedModel = candidate;
            lastErr = null;
            break;
          }
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : '';
          if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(msg)) {
            throw err;
          }
        }
      }

      if (!answer) {
        if (lastErr) throw lastErr;
        res.status(502).json({ error: 'Model tidak mengembalikan jawaban.' });
        return;
      }

      res.json({ ok: true, model: resolvedModel, answer });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal menghubungi Gemini AI Assistant.';
      res.status(500).json({ error: message });
    }
  });

  export default app;

if (!process.env.VERCEL) {
  (async () => {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa'
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.join(__dirname, 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Analogi Pict Phase 2 server listening on http://0.0.0.0:${PORT}`);
    });
  })().catch(err => {
    console.error('Failed to start Analogi Pict server:', err);
    process.exit(1);
  });
}