import { type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { PRESET_AVATARS, type ConnectedApp, type OAuthClient, type UserProfile } from '../types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

export const SYSTEM_DEMO_CLIENTS: OAuthClient[] = [
  {
    id: 'vid_pulsepay_mobile',
    ownerUserId: null,
    name: 'PulsePay Mobile',
    description: 'แอปพลิเคชันกระเป๋าเงินดิจิทัลและการชำระเงิน (จำลอง Deep Link)',
    platformType: 'mobile',
    appScheme: 'pulsepay://auth/callback',
    redirectUris: ['pulsepay://auth/callback', '/simulator/callback'],
    allowedScopes: ['openid', 'profile', 'email', 'phone'],
    accentColor: '#2563EB',
    isPublicPkce: true,
    isSystemDemo: true,
    isVerified: true,
    createdAt: 1764892800000,
  },
  {
    id: 'vid_atelier_web',
    ownerUserId: null,
    name: 'Atelier Studio Web',
    description: 'เว็บไซต์แพลตฟอร์มคอมเมิร์ซและสมาชิก (จำลอง Web Callback)',
    platformType: 'web',
    appScheme: '',
    redirectUris: ['/simulator/callback', 'https://atelier.example.com/callback'],
    allowedScopes: ['openid', 'profile', 'email'],
    accentColor: '#0F172A',
    isPublicPkce: true,
    isSystemDemo: true,
    isVerified: true,
    createdAt: 1764892801000,
  },
];

function timestampToMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return Date.now();
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40);
  return cleaned || 'user';
}

export async function ensureUserProfileInFirestore(firebaseUser: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const path = `users/${firebaseUser.uid}`;
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: String(data.uid || firebaseUser.uid),
        email: String(data.email || firebaseUser.email || ''),
        username: String(data.username || 'user'),
        displayName: String(data.displayName || firebaseUser.displayName || 'ผู้ใช้งาน VeloID'),
        phone: String(data.phone || ''),
        avatarUrl: String(data.avatarUrl || PRESET_AVATARS[0].url),
        bio: String(data.bio || ''),
        createdAt: timestampToMs(data.createdAt),
      };
    }

    const email = (firebaseUser.email || 'user@example.com').slice(0, 160);
    const username = sanitizeUsername(email.split('@')[0] || firebaseUser.uid.slice(0, 12));
    const displayName = (firebaseUser.displayName || username).trim().slice(0, 80) || 'ผู้ใช้งาน VeloID';
    const avatarUrl =
      firebaseUser.photoURL && firebaseUser.photoURL.startsWith('https://') && firebaseUser.photoURL.length <= 400
        ? firebaseUser.photoURL
        : PRESET_AVATARS[0].url;

    await setDoc(userRef, {
      uid: firebaseUser.uid,
      email,
      username,
      displayName,
      phone: '',
      avatarUrl,
      bio: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: firebaseUser.uid,
      email,
      username,
      displayName,
      phone: '',
      avatarUrl,
      bio: '',
      createdAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileInFirestore(
  uid: string,
  updates: { displayName: string; phone: string; bio: string; avatarUrl: string }
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  try {
    const cleanName = updates.displayName.trim().slice(0, 80) || 'ผู้ใช้งาน VeloID';
    const cleanPhone = updates.phone.trim().slice(0, 32);
    const cleanBio = updates.bio.trim().slice(0, 200);
    const cleanAvatar = updates.avatarUrl.trim().slice(0, 400) || PRESET_AVATARS[0].url;

    await updateDoc(userRef, {
      displayName: cleanName,
      phone: cleanPhone,
      bio: cleanBio,
      avatarUrl: cleanAvatar,
      updatedAt: serverTimestamp(),
    });

    const snap = await getDoc(userRef);
    const data = snap.data() || {};
    return {
      id: uid,
      email: String(data.email || ''),
      username: String(data.username || 'user'),
      displayName: cleanName,
      phone: cleanPhone,
      avatarUrl: cleanAvatar,
      bio: cleanBio,
      createdAt: timestampToMs(data.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchClientsFromFirestore(uid: string | null): Promise<OAuthClient[]> {
  if (!uid) {
    return SYSTEM_DEMO_CLIENTS;
  }
  const path = 'oauth_clients';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    const userClients: OAuthClient[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        ownerUserId: String(data.ownerId || ''),
        name: String(data.name || ''),
        description: String(data.description || ''),
        platformType: (data.platformType as 'web' | 'mobile' | 'multi') || 'web',
        appScheme: String(data.appScheme || ''),
        redirectUris: Array.isArray(data.redirectUris) ? data.redirectUris.map(String) : [],
        allowedScopes: Array.isArray(data.allowedScopes) ? data.allowedScopes.map(String) : ['openid', 'profile', 'email'],
        accentColor: String(data.accentColor || '#2563EB'),
        isPublicPkce: Boolean(data.isPublicPkce),
        isSystemDemo: Boolean(data.isSystemDemo),
        isVerified: Boolean(data.isVerified),
        createdAt: timestampToMs(data.createdAt),
      };
    });
    return [...userClients, ...SYSTEM_DEMO_CLIENTS];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getClientByIdFromFirestore(clientId: string): Promise<OAuthClient | null> {
  const demo = SYSTEM_DEMO_CLIENTS.find((c) => c.id === clientId);
  if (demo) return demo;

  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(clientId)) {
    return null;
  }

  const path = `oauth_clients/${clientId}`;
  try {
    const snap = await getDoc(doc(db, 'oauth_clients', clientId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: String(data.id || snap.id),
      ownerUserId: String(data.ownerId || ''),
      name: String(data.name || ''),
      description: String(data.description || ''),
      platformType: (data.platformType as 'web' | 'mobile' | 'multi') || 'web',
      appScheme: String(data.appScheme || ''),
      redirectUris: Array.isArray(data.redirectUris) ? data.redirectUris.map(String) : [],
      allowedScopes: Array.isArray(data.allowedScopes) ? data.allowedScopes.map(String) : ['openid', 'profile', 'email'],
      accentColor: String(data.accentColor || '#2563EB'),
      isPublicPkce: Boolean(data.isPublicPkce),
      isSystemDemo: Boolean(data.isSystemDemo),
      isVerified: Boolean(data.isVerified),
      createdAt: timestampToMs(data.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function generateClientId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `vid_${hex}`;
}

export async function createClientInFirestore(
  uid: string,
  input: {
    name: string;
    description: string;
    platformType: 'web' | 'mobile' | 'multi';
    appScheme: string;
    redirectUris: string[];
    allowedScopes: string[];
    accentColor: string;
    isPublicPkce: boolean;
  }
): Promise<OAuthClient> {
  const clientId = generateClientId();
  const path = `oauth_clients/${clientId}`;
  const cleanUris = input.redirectUris.map((u) => u.trim()).filter(Boolean).slice(0, 10);
  const supported = new Set(['openid', 'profile', 'email', 'phone']);
  const cleanScopes = Array.from(new Set(['openid', ...input.allowedScopes.filter((s) => supported.has(s))])).slice(0, 6);

  const payload = {
    id: clientId,
    ownerId: uid,
    name: input.name.trim().slice(0, 80),
    description: input.description.trim().slice(0, 160),
    platformType: input.platformType,
    appScheme: input.appScheme.trim().slice(0, 120),
    redirectUris: cleanUris,
    allowedScopes: cleanScopes,
    accentColor: /^#[0-9a-fA-F]{6}$/.test(input.accentColor) ? input.accentColor : '#2563EB',
    isPublicPkce: Boolean(input.isPublicPkce),
    isSystemDemo: false,
    isVerified: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'oauth_clients', clientId), payload);
    return {
      id: clientId,
      ownerUserId: uid,
      name: payload.name,
      description: payload.description,
      platformType: payload.platformType,
      appScheme: payload.appScheme,
      redirectUris: payload.redirectUris,
      allowedScopes: payload.allowedScopes,
      accentColor: payload.accentColor,
      isPublicPkce: payload.isPublicPkce,
      isSystemDemo: false,
      isVerified: true,
      createdAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteClientInFirestore(clientId: string): Promise<void> {
  const path = `oauth_clients/${clientId}`;
  try {
    await deleteDoc(doc(db, 'oauth_clients', clientId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordGrantInFirestore(
  uid: string,
  client: OAuthClient,
  scope: string
): Promise<void> {
  const grantId = `${uid}_${client.id}`.slice(0, 180);
  const path = `oauth_grants/${grantId}`;
  const grantRef = doc(db, 'oauth_grants', grantId);
  try {
    const existing = await getDoc(grantRef);
    if (existing.exists()) {
      await updateDoc(grantRef, {
        clientName: client.name.slice(0, 80),
        platformType: client.platformType,
        accentColor: client.accentColor,
        scope: scope.slice(0, 200),
        revoked: false,
        lastUsedAt: serverTimestamp(),
      });
    } else {
      await setDoc(grantRef, {
        id: grantId,
        ownerId: uid,
        clientId: client.id,
        clientName: client.name.slice(0, 80),
        platformType: client.platformType,
        accentColor: client.accentColor,
        scope: scope.slice(0, 200),
        revoked: false,
        lastUsedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchGrantsFromFirestore(uid: string): Promise<ConnectedApp[]> {
  const path = 'oauth_grants';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('revoked', '==', false),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          client_id: String(data.clientId || ''),
          name: String(data.clientName || ''),
          platform_type: (data.platformType as 'web' | 'mobile' | 'multi') || 'web',
          accent_color: String(data.accentColor || '#2563EB'),
          scope: String(data.scope || ''),
          last_used_at: timestampToMs(data.lastUsedAt),
        };
      })
      .sort((a, b) => b.last_used_at - a.last_used_at);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function revokeGrantInFirestore(uid: string, clientId: string): Promise<void> {
  const grantId = `${uid}_${clientId}`.slice(0, 180);
  const path = `oauth_grants/${grantId}`;
  try {
    await deleteDoc(doc(db, 'oauth_grants', grantId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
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

export function matchesRedirectUriClient(requestedUri: string, registeredUris: string[]): boolean {
  if (!requestedUri) return false;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  for (const reg of registeredUris) {
    if (reg === requestedUri) return true;
    if (reg.startsWith('/') && origin && `${origin}${reg}` === requestedUri) return true;
    if (requestedUri.startsWith('/') && origin && `${origin}${requestedUri}` === reg) return true;
    if (!reg.startsWith('/') && !requestedUri.startsWith('/')) {
      try {
        const parsedReg = new URL(reg);
        const parsedReq = new URL(requestedUri);
        if (
          parsedReg.pathname + parsedReg.search === parsedReq.pathname + parsedReq.search &&
          isSameOrAiStudioCounterpartOrigin(parsedReg.origin, parsedReq.origin)
        ) {
          return true;
        }
      } catch {
        // custom scheme
      }
    }
  }
  return false;
}
