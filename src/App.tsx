import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Code2, Play, ShieldCheck, User, Moon, Sun, WifiOff } from 'lucide-react';
import { AuthorizeWindow, type AuthorizeParams } from './components/AuthorizeWindow.tsx';
import { AvatarImage } from './components/AvatarImage.tsx';
import { DeveloperConsoleView } from './components/DeveloperConsoleView.tsx';
import { IdentityVaultView } from './components/IdentityVaultView.tsx';
import { LiveSimulatorView } from './components/LiveSimulatorView.tsx';
import { useOnlineStatus } from './hooks/usePWAInstall.ts';
import { auth } from './lib/firebase.ts';
import {
  ensureUserProfileInFirestore,
  fetchClientsFromFirestore,
  fetchGrantsFromFirestore,
  SYSTEM_DEMO_CLIENTS,
} from './lib/firestoreStore.ts';
import type { ConnectedApp, OAuthClient, UserProfile } from './types.ts';

type MainTab = 'vault' | 'window' | 'developer' | 'simulator';

function parseAuthorizeRoute(): AuthorizeParams | null {
  if (typeof window === 'undefined') return null;
  if (window.location.pathname !== '/authorize') return null;
  const qs = new URLSearchParams(window.location.search);
  const clientId = qs.get('client_id') || '';
  if (!clientId) return null;
  return {
    clientId,
    redirectUri: qs.get('redirect_uri') || '',
    scope: qs.get('scope') || 'openid profile email',
    state: qs.get('state') || '',
    codeChallenge: qs.get('code_challenge') || '',
    codeChallengeMethod: qs.get('code_challenge_method') || '',
    nonce: qs.get('nonce') || '',
  };
}

export default function App() {
  const [routeAuthorizeParams] = useState<AuthorizeParams | null>(() => parseAuthorizeRoute());
  const [activeTab, setActiveTab] = useState<MainTab>('vault');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [connectedApps, setConnectedApps] = useState<ConnectedApp[]>([]);
  const [clients, setClients] = useState<OAuthClient[]>(SYSTEM_DEMO_CLIENTS);
  const [loadingBoot, setLoadingBoot] = useState(true);
  const [simTargetClientId, setSimTargetClientId] = useState<string | undefined>(undefined);
  const [windowPreviewClientId, setWindowPreviewClientId] = useState<string>('vid_pulsepay_mobile');
  const [externalCallback, setExternalCallback] = useState<{ code: string; state: string } | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    if (window.location.pathname === '/simulator/callback') {
      const qs = new URLSearchParams(window.location.search);
      const code = qs.get('code');
      const state = qs.get('state') || '';
      if (code) {
        if (window.opener) {
          window.opener.postMessage(
            { type: 'veloid-oauth-callback', code, state, redirectTo: window.location.href },
            window.location.origin
          );
          window.close();
          return;
        }
        setExternalCallback({ code, state });
        setActiveTab('simulator');
        window.history.replaceState({}, '', '/');
      }
    }
  }, []);

  const refreshMe = useCallback(async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      setUser(null);
      setConnectedApps([]);
      return;
    }
    const [profile, grants] = await Promise.all([
      ensureUserProfileInFirestore(fbUser),
      fetchGrantsFromFirestore(fbUser.uid),
    ]);
    setUser(profile);
    setConnectedApps(grants);
  }, []);

  const refreshClients = useCallback(async () => {
    const fbUser = auth.currentUser;
    const list = await fetchClientsFromFirestore(fbUser?.uid || null);
    setClients(list);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      try {
        if (fbUser) {
          const [profile, grants, clientList] = await Promise.all([
            ensureUserProfileInFirestore(fbUser),
            fetchGrantsFromFirestore(fbUser.uid),
            fetchClientsFromFirestore(fbUser.uid),
          ]);
          setUser(profile);
          setConnectedApps(grants);
          setClients(clientList);
        } else {
          setUser(null);
          setConnectedApps([]);
          setClients(SYSTEM_DEMO_CLIENTS);
        }
      } catch (err) {
        console.error('Auth state hydration error:', err);
      } finally {
        setLoadingBoot(false);
      }
    });
    return () => unsubscribe();
  }, []);

  const handleAuthChange = (nextUser: UserProfile | null) => {
    setUser(nextUser);
    if (nextUser) {
      void refreshMe();
      void refreshClients();
    } else {
      setConnectedApps([]);
      setClients(SYSTEM_DEMO_CLIENTS);
    }
  };

  if (routeAuthorizeParams) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <header className="px-6 py-4 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
          <a
            href="/"
            className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            VeloID
          </a>
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            aria-label="สลับโหมดสี"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        <AuthorizeWindow
          params={routeAuthorizeParams}
          user={user}
          onAuthChange={handleAuthChange}
          onCancel={() => {
            if (window.opener) {
              window.close();
            } else {
              window.location.href = '/';
            }
          }}
        />
      </div>
    );
  }

  const previewClient = clients.find((c) => c.id === windowPreviewClientId) || clients[0];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-0">
      {!isOnline && (
        <div className="bg-amber-600 text-white text-xs font-medium py-2 px-4 flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5" />
          <span>คุณกำลังใช้งานแบบออฟไลน์ — แอปจะเชื่อมต่อเซิร์ฟเวอร์อัตโนมัติเมื่อมีอินเทอร์เน็ต</span>
        </div>
      )}

      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('vault')}
            className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            VeloID
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {[
              { id: 'vault' as const, label: 'บัญชีของฉัน' },
              { id: 'window' as const, label: 'หน้าต่างล็อกอิน' },
              { id: 'developer' as const, label: 'เชื่อมต่อแอป' },
              { id: 'simulator' as const, label: 'ทดสอบเด้งเข้าแอป' },
            ].map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-600 text-slate-900 dark:text-white font-semibold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => setActiveTab('vault')}
                className="min-h-[40px] pl-1.5 pr-3 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <AvatarImage src={user.avatarUrl} name={user.displayName} sizeClass="w-7 h-7" />
                <span className="text-xs font-semibold text-slate-900 dark:text-white max-w-[130px] truncate">
                  {user.displayName}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('vault')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                เข้าสู่ระบบ / สมัคร
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {loadingBoot ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
            <div className="h-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
          </div>
        ) : activeTab === 'vault' ? (
          <IdentityVaultView
            user={user}
            connectedApps={connectedApps}
            onAuthChange={handleAuthChange}
            onRefreshMe={refreshMe}
            onNavigate={setActiveTab}
          />
        ) : activeTab === 'window' ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                  หน้าต่างล็อกอิน One-Tap
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  หน้าต่างจริงที่แพลตฟอร์มภายนอกจะเรียกเปิด — หากมีบัญชีอยู่แล้ว กดปุ่มเดียวเด้งเข้าแอปได้ทันที
                </p>
              </div>
              {clients.length > 0 && (
                <select
                  value={previewClient?.id || ''}
                  onChange={(e) => setWindowPreviewClientId(e.target.value)}
                  aria-label="เลือกแอปสำหรับแสดงหน้าต่างล็อกอิน"
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      จำลองหน้าต่างสำหรับ: {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="mt-8">
              {previewClient && (
                <AuthorizeWindow
                  embedded
                  params={{
                    clientId: previewClient.id,
                    redirectUri: previewClient.redirectUris[0] || '/simulator/callback',
                    scope: previewClient.allowedScopes.join(' '),
                    state: 'preview_state',
                  }}
                  user={user}
                  onAuthChange={handleAuthChange}
                  onCompleteRedirect={() => {
                    setSimTargetClientId(previewClient.id);
                    setActiveTab('simulator');
                  }}
                />
              )}
            </div>
          </div>
        ) : activeTab === 'developer' ? (
          <DeveloperConsoleView
            user={user}
            clients={clients}
            onRefreshClients={refreshClients}
            onTestClientInSimulator={(clientId) => {
              setSimTargetClientId(clientId);
              setActiveTab('simulator');
            }}
            onRequireAuth={() => setActiveTab('vault')}
          />
        ) : (
          <LiveSimulatorView
            clients={clients}
            initialClientId={simTargetClientId}
            user={user}
            onAuthChange={handleAuthChange}
            externalCallback={externalCallback}
            onClearExternalCallback={() => setExternalCallback(null)}
          />
        )}
      </main>

      <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <div>VeloID · ระบบยืนยันตัวตนบุคคลที่ 3 มาตรฐาน OAuth 2.0 & Cloud Firestore</div>
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'โหมดสว่าง' : 'โหมดมืด'}</span>
          </button>
        </div>
      </footer>

      <nav
        aria-label="เมนูหลักมือถือ"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-4 h-16">
          {[
            { id: 'vault' as const, label: 'บัญชี', icon: User },
            { id: 'window' as const, label: 'หน้าต่าง', icon: ShieldCheck },
            { id: 'developer' as const, label: 'เชื่อมต่อ', icon: Code2 },
            { id: 'simulator' as const, label: 'ทดสอบ', icon: Play },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                  active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
