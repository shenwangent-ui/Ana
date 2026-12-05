import React, { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { ArrowRight, Check, ExternalLink, Lock, ShieldCheck, Smartphone, Globe, RefreshCw, Copy } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import {
  getClientByIdFromFirestore,
  matchesRedirectUriClient,
  recordGrantInFirestore,
} from '../lib/firestoreStore.ts';
import { SCOPE_LABELS, type OAuthClient, type UserProfile } from '../types.ts';
import { AuthFormPanel } from './AuthFormPanel.tsx';
import { AvatarImage } from './AvatarImage.tsx';

export interface AuthorizeParams {
  clientId: string;
  redirectUri: string;
  scope: string;
  state?: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
  nonce?: string;
}

interface AuthorizeWindowProps {
  params: AuthorizeParams;
  user: UserProfile | null;
  onAuthChange: (user: UserProfile | null) => void;
  onCancel?: () => void;
  onCompleteRedirect?: (result: {
    redirectTo: string;
    code: string;
    state: string;
    isAppDeepLink: boolean;
  }) => void;
  embedded?: boolean;
}

export const AuthorizeWindow: React.FC<AuthorizeWindowProps> = ({
  params,
  user,
  onAuthChange,
  onCancel,
  onCompleteRedirect,
  embedded = false,
}) => {
  const [client, setClient] = useState<OAuthClient | null>(null);
  const [resolvedRedirectUri, setResolvedRedirectUri] = useState(params.redirectUri);
  const [loadingClient, setLoadingClient] = useState(true);
  const [clientError, setClientError] = useState<string | null>(null);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [deepLinkResult, setDeepLinkResult] = useState<{
    redirectTo: string;
    code: string;
    isAppDeepLink: boolean;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingClient(true);
    setClientError(null);
    setDeepLinkResult(null);

    getClientByIdFromFirestore(params.clientId)
      .then((found) => {
        if (!active) return;
        if (!found) {
          setClientError('ไม่พบแอปพลิเคชันนี้ในระบบ VeloID');
          return;
        }
        if (params.redirectUri && !matchesRedirectUriClient(params.redirectUri, found.redirectUris)) {
          setClientError('redirect_uri ไม่ตรงกับที่ลงทะเบียนไว้ในระบบ');
          return;
        }
        setClient(found);
        setResolvedRedirectUri(params.redirectUri || found.redirectUris[0] || '/simulator/callback');
      })
      .catch((err) => {
        if (!active) return;
        setClientError(err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบแอปพลิเคชันได้');
      })
      .finally(() => {
        if (active) setLoadingClient(false);
      });

    return () => {
      active = false;
    };
  }, [params.clientId, params.redirectUri]);

  const requestedScopes = (params.scope || 'openid profile email')
    .trim()
    .split(/\s+/)
    .filter((s) => !client || client.allowedScopes.includes(s));

  const handleOneTapAuthorize = async () => {
    if (!client || !user || !auth.currentUser) return;
    setAuthorizing(true);
    setAuthError(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const resp = await fetch('/api/oauth/consent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          clientId: client.id,
          redirectUri: resolvedRedirectUri,
          scope: requestedScopes.join(' '),
          state: params.state || '',
          codeChallenge: params.codeChallenge || '',
          codeChallengeMethod: params.codeChallengeMethod || '',
          nonce: params.nonce || '',
          profile: {
            displayName: user.displayName,
            username: user.username,
            email: user.email,
            phone: user.phone,
            bio: user.bio,
            avatarUrl: user.avatarUrl,
          },
        }),
      });

      const result = await resp.json();
      if (!resp.ok) {
        throw new Error(result.message || result.error || 'ไม่สามารถอนุญาตการเข้าสู่ระบบได้');
      }

      await recordGrantInFirestore(user.id, client, result.grantedScope || requestedScopes.join(' '));

      if (onCompleteRedirect) {
        onCompleteRedirect(result);
        return;
      }

      if (window.opener && !result.isAppDeepLink) {
        try {
          window.opener.postMessage(
            { type: 'veloid-oauth-callback', code: result.code, state: result.state, redirectTo: result.redirectTo },
            '*'
          );
          window.close();
          return;
        } catch {
          // fall back to full redirect
        }
      }

      setDeepLinkResult({
        redirectTo: result.redirectTo,
        code: result.code,
        isAppDeepLink: result.isAppDeepLink,
      });

      window.setTimeout(() => {
        window.location.href = result.redirectTo;
      }, 320);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ไม่สามารถอนุญาตการเข้าสู่ระบบได้');
    } finally {
      setAuthorizing(false);
    }
  };

  const handleCopyRedirect = async () => {
    if (!deepLinkResult) return;
    await navigator.clipboard.writeText(deepLinkResult.redirectTo);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const renderInnerCard = () => {
    if (loadingClient) {
      return (
        <div className="p-8 space-y-4 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            <div className="space-y-2 flex-1">
              <div className="h-4 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-3 w-56 bg-slate-100 dark:bg-slate-800/70 rounded" />
            </div>
          </div>
          <div className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-12 rounded-xl bg-slate-200 dark:bg-slate-800" />
        </div>
      );
    }

    if (clientError || !client) {
      return (
        <div className="p-8 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mb-4">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">ไม่สามารถเชื่อมต่อแพลตฟอร์มนี้ได้</h3>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {clientError || 'ไม่พบข้อมูลแอปพลิเคชันที่ร้องขอ'}
          </p>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="mt-6 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium cursor-pointer"
            >
              กลับหน้าหลัก
            </button>
          )}
        </div>
      );
    }

    if (deepLinkResult) {
      return (
        <div className="p-7 sm:p-8 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4">
            <Check className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-white">
            กำลังเด้งกลับไปยัง {client.name}
          </h3>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            ส่งข้อมูลโปรไฟล์และ Authorization Code เรียบร้อยแล้ว ไม่ต้องกรอกข้อมูลเพิ่มเติม
          </p>

          <div className="mt-5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-left">
            <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
              {deepLinkResult.isAppDeepLink ? 'App Deep Link Callback' : 'Redirect Callback URL'}
            </div>
            <div className="font-mono text-xs text-slate-800 dark:text-slate-200 break-all">
              {deepLinkResult.redirectTo}
            </div>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
            <a
              href={deepLinkResult.redirectTo}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              เปิด {client.name} ทันที
            </a>
            <button
              type="button"
              onClick={handleCopyRedirect}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {copiedUrl ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copiedUrl ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
            </button>
          </div>
        </div>
      );
    }

    const clientInitial = client.name.trim().slice(0, 1).toUpperCase();

    return (
      <div className="p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <span>ลงชื่อเข้าใช้ด้วย VeloID</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <Lock className="w-3.5 h-3.5" />
            <span>OAuth 2.0</span>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-4">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center text-white font-display font-bold text-lg shrink-0 shadow-sm"
            style={{ backgroundColor: client.accentColor }}
          >
            {clientInitial}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">{client.name}</h2>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              {client.platformType === 'mobile' ? (
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Globe className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate font-mono">{resolvedRedirectUri}</span>
            </div>
          </div>
        </div>

        {!user || switchingAccount ? (
          <div className="mt-6">
            {switchingAccount && user && (
              <div className="mb-4 flex items-center justify-between text-xs text-slate-500">
                <span>กำลังสลับบัญชีผู้ใช้งาน</span>
                <button
                  type="button"
                  onClick={() => setSwitchingAccount(false)}
                  className="text-blue-600 hover:underline font-medium cursor-pointer"
                >
                  กลับไปใช้บัญชี {user.displayName}
                </button>
              </div>
            )}
            <AuthFormPanel
              compact
              onSuccess={(loggedInUser) => {
                onAuthChange(loggedInUser);
                setSwitchingAccount(false);
              }}
            />
          </div>
        ) : (
          <div className="mt-6">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-3.5">
                <AvatarImage src={user.avatarUrl} name={user.displayName} sizeClass="w-12 h-12" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {user.displayName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                    {user.phone ? ` · ${user.phone}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut(auth).catch(() => {});
                    setSwitchingAccount(true);
                  }}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  สลับบัญชี
                </button>
              </div>
            </div>

            <div className="mt-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2.5">
                ข้อมูลที่จะส่งให้ {client.name} อัตโนมัติ (ไม่ต้องกรอกซ้ำ)
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {requestedScopes
                  .filter((s) => s !== 'openid')
                  .map((scopeKey) => {
                    const info = SCOPE_LABELS[scopeKey] || { title: scopeKey, detail: '' };
                    let previewValue = '';
                    if (scopeKey === 'profile') previewValue = `${user.displayName} (@${user.username})`;
                    if (scopeKey === 'email') previewValue = user.email;
                    if (scopeKey === 'phone') previewValue = user.phone || 'ยังไม่ได้ระบุเบอร์โทร';

                    return (
                      <li key={scopeKey} className="py-2.5 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">{info.title}</div>
                          {previewValue && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {previewValue}
                            </div>
                          )}
                        </div>
                        <Check className="w-4 h-4 text-blue-600 shrink-0" />
                      </li>
                    );
                  })}
              </ul>
            </div>

            {authError && (
              <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-600 dark:text-red-300">
                {authError}
              </div>
            )}

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                disabled={authorizing}
                onClick={handleOneTapAuthorize}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.99] cursor-pointer"
              >
                <span>
                  {authorizing
                    ? 'กำลังยืนยันและส่งตัวกลับ...'
                    : `ดำเนินการต่อในชื่อ ${user.displayName}`}
                </span>
                {!authorizing && <ArrowRight className="w-4 h-4" />}
              </button>

              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                >
                  ยกเลิก
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (embedded) {
    return (
      <div className="w-full max-w-[440px] mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden">
        {renderInnerCard()}
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-80px)] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[440px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden">
        {renderInnerCard()}
      </div>
      <p className="mt-5 text-xs text-slate-500 dark:text-slate-400 text-center max-w-sm">
        ยืนยันตัวตนอย่างปลอดภัยด้วยมาตรฐาน OAuth 2.0 · ข้อมูลโปรไฟล์จะถูกส่งเฉพาะรายการที่คุณอนุญาต
      </p>
    </div>
  );
};
