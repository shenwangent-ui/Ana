import express, { type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  sealTokenPayload,
  signClientSecret,
  signJwt,
  unsealTokenPayload,
  verifyClientSecret,
  verifyPkceS256,
} from './server/crypto.ts';

const PORT = Number(process.env.PORT || 3000);
const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TOKEN_TTL_SEC = 3600;

const firebaseAdminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(firebaseAdminApp);

interface CanonicalOAuthClient {
  id: string;
  ownerId: string;
  name: string;
  redirectUris: string[];
  allowedScopes: string[];
  isPublicPkce: boolean;
}

const SYSTEM_DEMO_CLIENTS: Record<string, CanonicalOAuthClient> = {
  vid_pulsepay_mobile: {
    id: 'vid_pulsepay_mobile',
    ownerId: 'system',
    name: 'PulsePay Mobile',
    redirectUris: ['pulsepay://auth/callback', '/simulator/callback'],
    allowedScopes: ['openid', 'profile', 'email', 'phone'],
    isPublicPkce: true,
  },
  vid_atelier_web: {
    id: 'vid_atelier_web',
    ownerId: 'system',
    name: 'Atelier Studio Web',
    redirectUris: ['/simulator/callback', 'https://atelier.example.com/callback'],
    allowedScopes: ['openid', 'profile', 'email'],
    isPublicPkce: true,
  },
};

const usedAuthCodes = new Set<string>();

function getIssuer(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host =
    (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() ||
    req.get('host') ||
    `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function isValidRedirectUri(uri: string): boolean {
  const trimmed = uri.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    if (/^[a-z][a-z0-9+.-]*:$/.test(parsed.protocol) && parsed.protocol !== 'http:') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isSameOrAiStudioCounterpartOrigin(originA: string, originB: string): boolean {
  if (!originA || !originB) return false;
  if (originA === originB) return true;
  try {
    const a = new URL(originA);
    const b = new URL(originB);
    if (a.protocol !== b.protocol || a.port !== b.port) return false;
    const normA = a.hostname.replace(/^ais-(dev|pre)-/, 'ais-app-');
    const normB = b.hostname.replace(/^ais-(dev|pre)-/, 'ais-app-');
    return normA !== a.hostname && normA === normB;
  } catch {
    return false;
  }
}

function matchesRegisteredRedirectUri(requestedUri: string, registeredUris: string[], req: Request): boolean {
  const issuer = getIssuer(req);
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  let requestedPath = '';
  let requestedOrigin = '';
  try {
    if (!requestedUri.startsWith('/')) {
      const parsed = new URL(requestedUri);
      requestedPath = parsed.pathname + parsed.search;
      requestedOrigin = parsed.origin;
    }
  } catch {
    // custom scheme or non-URL string
  }

  for (const reg of registeredUris) {
    if (reg === requestedUri) return true;
    if (reg.startsWith('/')) {
      if (`${issuer}${reg}` === requestedUri) return true;
      if (originHeader && `${originHeader}${reg}` === requestedUri) return true;
      if (
        requestedPath === reg &&
        requestedOrigin &&
        (isSameOrAiStudioCounterpartOrigin(requestedOrigin, issuer) ||
          isSameOrAiStudioCounterpartOrigin(requestedOrigin, originHeader))
      ) {
        return true;
      }
    }
    if (requestedUri.startsWith('/')) {
      if (`${issuer}${requestedUri}` === reg) return true;
      if (originHeader && `${originHeader}${requestedUri}` === reg) return true;
    }
    if (!reg.startsWith('/') && !requestedUri.startsWith('/')) {
      try {
        const parsedReg = new URL(reg);
        if (
          parsedReg.pathname + parsedReg.search === requestedPath &&
          isSameOrAiStudioCounterpartOrigin(parsedReg.origin, requestedOrigin)
        ) {
          return true;
        }
      } catch {
        // ignore custom scheme
      }
    }
  }
  return false;
}

interface FirestoreDocument {
  fields?: Record<
    string,
    {
      stringValue?: string;
      booleanValue?: boolean;
      arrayValue?: { values?: Array<{ stringValue?: string }> };
    }
  >;
}

async function fetchCanonicalClient(clientId: string): Promise<CanonicalOAuthClient | null> {
  if (SYSTEM_DEMO_CLIENTS[clientId]) {
    return SYSTEM_DEMO_CLIENTS[clientId];
  }
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(clientId)) {
    return null;
  }

  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/oauth_clients/${encodeURIComponent(clientId)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const doc = (await resp.json()) as FirestoreDocument;
    const f = doc.fields;
    if (!f) return null;

    const redirectUris = (f.redirectUris?.arrayValue?.values || [])
      .map((v) => v.stringValue || '')
      .filter(Boolean);
    const allowedScopes = (f.allowedScopes?.arrayValue?.values || [])
      .map((v) => v.stringValue || '')
      .filter(Boolean);

    return {
      id: f.id?.stringValue || clientId,
      ownerId: f.ownerId?.stringValue || '',
      name: f.name?.stringValue || 'App',
      redirectUris,
      allowedScopes: allowedScopes.length > 0 ? allowedScopes : ['openid', 'profile', 'email'],
      isPublicPkce: f.isPublicPkce?.booleanValue ?? true,
    };
  } catch {
    return null;
  }
}

function setOAuthCorsHeaders(req: Request, res: Response): void {
  const origin = req.headers.origin;
  if (!origin) return;
  try {
    const originUrl = new URL(origin);
    const expectedHost = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host');
    if (originUrl.host === expectedHost || originUrl.hostname.endsWith('.run.app')) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
  } catch {
    // ignore invalid origin
  }
}

interface SealedAuthCodePayload extends Record<string, unknown> {
  jti: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  nonce: string;
  claims: Record<string, unknown>;
  exp: number;
}

interface SealedAccessTokenPayload extends Record<string, unknown> {
  sub: string;
  clientId: string;
  scope: string;
  claims: Record<string, unknown>;
  exp: number;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false, limit: '256kb' }));

  // OIDC Discovery Endpoint
  app.get('/.well-known/openid-configuration', (req, res) => {
    const issuer = getIssuer(req);
    res.json({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/api/oauth/token`,
      userinfo_endpoint: `${issuer}/api/oauth/userinfo`,
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['HS256'],
      scopes_supported: ['openid', 'profile', 'email', 'phone'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic', 'none'],
      code_challenge_methods_supported: ['S256'],
    });
  });

  // Issue stateless HMAC client secret for a user-owned Firestore client
  app.post('/api/clients/issue-secret', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    const idToken = authHeader.slice(7).trim();
    const { clientId } = req.body ?? {};
    if (typeof clientId !== 'string' || !clientId) {
      res.status(400).json({ error: 'invalid_client_id' });
      return;
    }

    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      const client = await fetchCanonicalClient(clientId);
      if (!client || client.ownerId !== decoded.uid) {
        res.status(403).json({ error: 'forbidden', message: 'ไม่มีสิทธิ์ออก Secret ให้แพลตฟอร์มนี้' });
        return;
      }
      res.json({ clientSecret: signClientSecret(clientId) });
    } catch {
      res.status(401).json({ error: 'invalid_token' });
    }
  });

  // OAuth 2.0: Issue Authorization Code upon One-Tap Consent (verified via Firebase ID Token)
  app.post('/api/oauth/consent', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'login_required', message: 'กรุณาเข้าสู่ระบบก่อนอนุญาตการเชื่อมต่อ' });
      return;
    }

    const idToken = authHeader.slice(7).trim();
    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(idToken);
    } catch {
      res.status(401).json({ error: 'invalid_token', message: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง' });
      return;
    }

    const { clientId, redirectUri, scope, state, codeChallenge, codeChallengeMethod, nonce, profile } = req.body ?? {};
    if (typeof clientId !== 'string' || typeof redirectUri !== 'string') {
      res.status(400).json({ error: 'invalid_request', message: 'ข้อมูลคำขอ OAuth ไม่ครบถ้วน' });
      return;
    }

    const client = await fetchCanonicalClient(clientId);
    if (!client) {
      res.status(404).json({ error: 'unknown_client', message: 'ไม่พบแอปพลิเคชันนี้ในระบบ VeloID' });
      return;
    }

    if (!matchesRegisteredRedirectUri(redirectUri, client.redirectUris, req) || !isValidRedirectUri(redirectUri)) {
      res.status(400).json({
        error: 'invalid_redirect_uri',
        message: 'redirect_uri ไม่ตรงกับที่ลงทะเบียนไว้ในระบบ',
      });
      return;
    }

    const allowedScopes = new Set(client.allowedScopes);
    const requestedScopes =
      typeof scope === 'string' && scope.trim().length > 0
        ? scope
            .trim()
            .split(/\s+/)
            .filter((s) => allowedScopes.has(s))
        : Array.from(allowedScopes);

    if (!requestedScopes.includes('openid')) {
      requestedScopes.unshift('openid');
    }

    const scopeSet = new Set(requestedScopes);
    const safeProfile = profile && typeof profile === 'object' ? (profile as Record<string, unknown>) : {};
    const claims: Record<string, unknown> = {
      iss: getIssuer(req),
      sub: decoded.uid,
      aud: client.id,
    };
    if (typeof nonce === 'string' && nonce) claims.nonce = nonce.slice(0, 128);
    if (scopeSet.has('profile')) {
      claims.name = typeof safeProfile.displayName === 'string' ? safeProfile.displayName.slice(0, 80) : decoded.name || 'VeloID User';
      claims.preferred_username =
        typeof safeProfile.username === 'string'
          ? safeProfile.username.slice(0, 40)
          : (decoded.email || 'user').split('@')[0];
      claims.picture = typeof safeProfile.avatarUrl === 'string' ? safeProfile.avatarUrl.slice(0, 400) : decoded.picture || '';
      claims.bio = typeof safeProfile.bio === 'string' ? safeProfile.bio.slice(0, 200) : '';
    }
    if (scopeSet.has('email')) {
      claims.email = decoded.email || (typeof safeProfile.email === 'string' ? safeProfile.email.slice(0, 160) : '');
      claims.email_verified = decoded.email_verified ?? true;
    }
    if (scopeSet.has('phone')) {
      claims.phone_number = typeof safeProfile.phone === 'string' ? safeProfile.phone.slice(0, 32) : '';
    }

    const jti = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const code = sealTokenPayload('vcode_', {
      jti,
      clientId: client.id,
      redirectUri,
      scope: requestedScopes.join(' '),
      codeChallenge: typeof codeChallenge === 'string' ? codeChallenge.slice(0, 128) : '',
      codeChallengeMethod: codeChallengeMethod === 'S256' ? 'S256' : '',
      nonce: typeof nonce === 'string' ? nonce.slice(0, 128) : '',
      claims,
      exp: Date.now() + AUTH_CODE_TTL_MS,
    });

    const separator = redirectUri.includes('?') ? '&' : '?';
    const params = new URLSearchParams({ code });
    if (typeof state === 'string' && state.length > 0) {
      params.set('state', state);
    }
    const redirectTo = `${redirectUri}${separator}${params.toString()}`;
    const isAppDeepLink =
      !redirectUri.startsWith('http://') && !redirectUri.startsWith('https://') && !redirectUri.startsWith('/');

    res.json({
      redirectTo,
      code,
      state: typeof state === 'string' ? state : '',
      isAppDeepLink,
      grantedScope: requestedScopes.join(' '),
    });
  });

  // OAuth 2.0 Token Exchange Endpoint
  app.options('/api/oauth/token', (req, res) => {
    setOAuthCorsHeaders(req, res);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.status(204).end();
  });

  app.post('/api/oauth/token', async (req, res) => {
    setOAuthCorsHeaders(req, res);
    const body = req.body ?? {};
    const grantType = body.grant_type;
    const code = body.code;
    const redirectUri = body.redirect_uri;
    const codeVerifier = body.code_verifier;

    let clientId = typeof body.client_id === 'string' ? body.client_id : '';
    let clientSecret = typeof body.client_secret === 'string' ? body.client_secret : '';

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Basic ')) {
      try {
        const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
        const idx = decoded.indexOf(':');
        if (idx > 0) {
          clientId = decodeURIComponent(decoded.slice(0, idx));
          clientSecret = decodeURIComponent(decoded.slice(idx + 1));
        }
      } catch {
        // ignore invalid header
      }
    }

    if (grantType !== 'authorization_code' || typeof code !== 'string' || !clientId) {
      res.status(400).json({ error: 'invalid_request', error_description: 'Missing grant_type, code, or client_id' });
      return;
    }

    const client = await fetchCanonicalClient(clientId);
    if (!client) {
      res.status(401).json({ error: 'invalid_client' });
      return;
    }

    const codePayload = unsealTokenPayload<SealedAuthCodePayload>('vcode_', code);
    if (
      !codePayload ||
      codePayload.clientId !== client.id ||
      codePayload.exp < Date.now() ||
      usedAuthCodes.has(codePayload.jti)
    ) {
      res.status(400).json({ error: 'invalid_grant', error_description: 'Authorization code is invalid or expired' });
      return;
    }

    if (typeof redirectUri === 'string' && redirectUri !== codePayload.redirectUri) {
      res.status(400).json({ error: 'invalid_grant', error_description: 'redirect_uri mismatch' });
      return;
    }

    if (codePayload.codeChallenge) {
      if (typeof codeVerifier !== 'string' || !verifyPkceS256(codeVerifier, codePayload.codeChallenge)) {
        res.status(400).json({ error: 'invalid_grant', error_description: 'PKCE code_verifier check failed' });
        return;
      }
    } else if (!client.isPublicPkce) {
      if (!clientSecret || !verifyClientSecret(client.id, clientSecret)) {
        res.status(401).json({ error: 'invalid_client', error_description: 'Invalid client_secret' });
        return;
      }
    }

    usedAuthCodes.add(codePayload.jti);

    const accessToken = sealTokenPayload('vat_', {
      sub: String(codePayload.claims.sub || ''),
      clientId: client.id,
      scope: codePayload.scope,
      claims: codePayload.claims,
      exp: Date.now() + ACCESS_TOKEN_TTL_SEC * 1000,
    });

    const idToken = signJwt(codePayload.claims, ACCESS_TOKEN_TTL_SEC);

    res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SEC,
      scope: codePayload.scope,
      id_token: idToken,
      user: codePayload.claims,
    });
  });

  // OIDC UserInfo Endpoint
  app.options('/api/oauth/userinfo', (req, res) => {
    setOAuthCorsHeaders(req, res);
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization');
    res.status(204).end();
  });

  app.get('/api/oauth/userinfo', (req, res) => {
    setOAuthCorsHeaders(req, res);
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'invalid_token' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const payload = unsealTokenPayload<SealedAccessTokenPayload>('vat_', token);
    if (!payload || payload.exp < Date.now()) {
      res.status(401).json({ error: 'invalid_token' });
      return;
    }

    res.json(payload.claims);
  });

  // Alias /oauth/authorize -> SPA /authorize preserving query string
  app.get('/oauth/authorize', (req, res) => {
    const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    res.redirect(`/authorize${qs}`);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VeloID Identity Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
