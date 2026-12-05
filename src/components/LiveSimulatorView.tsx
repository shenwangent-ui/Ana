import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Globe, LogOut, ShieldCheck, Smartphone, ExternalLink } from 'lucide-react';
import { generatePkceChallenge, generatePkceVerifier, generateRandomState } from '../lib/api.ts';
import { matchesRedirectUriClient } from '../lib/firestoreStore.ts';
import type { OAuthClient, OAuthTokenResponse, UserProfile } from '../types.ts';
import { AuthorizeWindow, type AuthorizeParams } from './AuthorizeWindow.tsx';
import { AvatarImage } from './AvatarImage.tsx';

interface LiveSimulatorViewProps {
  clients: OAuthClient[];
  initialClientId?: string;
  user: UserProfile | null;
  onAuthChange: (user: UserProfile | null) => void;
  externalCallback?: { code: string; state: string } | null;
  onClearExternalCallback?: () => void;
}

export const LiveSimulatorView: React.FC<LiveSimulatorViewProps> = ({
  clients,
  initialClientId,
  user,
  onAuthChange,
  externalCallback,
  onClearExternalCallback,
}) => {
  const [selectedClientId, setSelectedClientId] = useState(initialClientId || clients[0]?.id || 'vid_pulsepay_mobile');
  const [deviceMode, setDeviceMode] = useState<'mobile' | 'web'>('mobile');
  const [pendingAuthParams, setPendingAuthParams] = useState<AuthorizeParams | null>(null);
  const [pkceVerifier, setPkceVerifier] = useState<string>('');
  const [expectedState, setExpectedState] = useState<string>('');
  const [partnerSession, setPartnerSession] = useState<{
    tokenResponse: OAuthTokenResponse;
    userInfo: Record<string, unknown>;
    callbackUrl: string;
  } | null>(null);
  const [exchanging, setExchanging] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  const selectedClient = clients.find((c) => c.id === selectedClientId) || clients[0] || null;
  const simulatorCallbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/simulator/callback` : '/simulator/callback';
  const supportsFullPageSimulator = selectedClient
    ? matchesRedirectUriClient(simulatorCallbackUrl, selectedClient.redirectUris)
    : false;

  useEffect(() => {
    if (initialClientId) {
      setSelectedClientId(initialClientId);
      const match = clients.find((c) => c.id === initialClientId);
      if (match) {
        setDeviceMode(match.platformType === 'web' ? 'web' : 'mobile');
      }
      setPartnerSession(null);
    }
  }, [initialClientId, clients]);

  useEffect(() => {
    if (externalCallback?.code && selectedClient) {
      const savedVerifier = sessionStorage.getItem('veloid_sim_pkce') || '';
      const savedClientId = sessionStorage.getItem('veloid_sim_client') || selectedClient.id;
      const savedRedirect = sessionStorage.getItem('veloid_sim_redirect') || simulatorCallbackUrl;
      sessionStorage.removeItem('veloid_sim_pkce');
      sessionStorage.removeItem('veloid_sim_client');
      sessionStorage.removeItem('veloid_sim_redirect');
      setSelectedClientId(savedClientId);
      void completeTokenExchange(externalCallback.code, savedRedirect, savedClientId, savedRedirect, savedVerifier).then(
        () => {
          onClearExternalCallback?.();
        }
      );
    }
  }, [externalCallback]);

  const startInAppLogin = async () => {
    if (!selectedClient) return;
    setSimError(null);
    const verifier = generatePkceVerifier();
    const challenge = await generatePkceChallenge(verifier);
    const state = generateRandomState(16);
    const redirectUri =
      deviceMode === 'mobile' && selectedClient.appScheme
        ? selectedClient.appScheme
        : selectedClient.redirectUris[0] || '/simulator/callback';

    setPkceVerifier(verifier);
    setExpectedState(state);
    setPendingAuthParams({
      clientId: selectedClient.id,
      redirectUri,
      scope: selectedClient.allowedScopes.join(' '),
      state,
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
    });
  };

  const openFullAuthorizeRoute = async () => {
    if (!selectedClient) return;
    setSimError(null);
    if (!supportsFullPageSimulator) {
      setSimError(
        'แพลตฟอร์มนี้ไม่ได้เพิ่ม /simulator/callback ในรายการ Redirect URI จึงแนะนำให้กดปุ่ม "เข้าสู่ระบบด้วย VeloID" ด้านบนแทน'
      );
      return;
    }

    const verifier = generatePkceVerifier();
    const challenge = await generatePkceChallenge(verifier);
    const state = generateRandomState(16);
    const redirectUri = simulatorCallbackUrl;

    sessionStorage.setItem('veloid_sim_pkce', verifier);
    sessionStorage.setItem('veloid_sim_client', selectedClient.id);
    sessionStorage.setItem('veloid_sim_redirect', redirectUri);

    const qs = new URLSearchParams({
      client_id: selectedClient.id,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: selectedClient.allowedScopes.join(' '),
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });

    window.location.assign(`/authorize?${qs.toString()}`);
  };

  const completeTokenExchange = async (
    code: string,
    callbackUrl: string,
    overrideClientId?: string,
    overrideRedirectUri?: string,
    overrideVerifier?: string
  ) => {
    if (!selectedClient) return;
    setExchanging(true);
    setSimError(null);
    try {
      const clientIdUsed = overrideClientId || selectedClient.id;
      const redirectUriUsed =
        overrideRedirectUri || pendingAuthParams?.redirectUri || selectedClient.redirectUris[0] || '/simulator/callback';
      const verifierUsed = overrideVerifier ?? pkceVerifier;
      const tokenRes = await fetch('/api/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'authorization_code',
          code,
          client_id: clientIdUsed,
          redirect_uri: redirectUriUsed,
          code_verifier: verifierUsed || undefined,
        }),
      });
      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok) {
        throw new Error(tokenJson.error_description || tokenJson.error || 'Token exchange failed');
      }

      const userInfoRes = await fetch('/api/oauth/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      const userInfoJson = await userInfoRes.json();

      setPendingAuthParams(null);
      setPartnerSession({
        tokenResponse: tokenJson as OAuthTokenResponse,
        userInfo: userInfoJson,
        callbackUrl,
      });
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'ไม่สามารถแลก Token ได้');
    } finally {
      setExchanging(false);
    }
  };

  if (!selectedClient) return null;

  const partnerName = selectedClient.name;
  const partnerUser = partnerSession?.userInfo;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            ทดสอบระบบล็อกอินและเด้งเข้าแอปจริง
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            ลองกดปุ่มล็อกอินจากมุมมองแอปมือถือหรือเว็บไซต์พาร์ทเนอร์ เพื่อดูการส่งตัวกลับพร้อมข้อมูลบัญชีทันที
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedClient.id}
            onChange={(e) => {
              setSelectedClientId(e.target.value);
              setPartnerSession(null);
              setPendingAuthParams(null);
              setSimError(null);
            }}
            aria-label="เลือกแพลตฟอร์มทดสอบ"
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setDeviceMode('mobile')}
              className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                deviceMode === 'mobile'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              แอปมือถือ
            </button>
            <button
              type="button"
              onClick={() => setDeviceMode('web')}
              className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                deviceMode === 'web'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              เว็บไซต์
            </button>
          </div>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 flex justify-center">
          <div
            className={`w-full transition-all bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden ${
              deviceMode === 'mobile'
                ? 'max-w-[390px] rounded-[36px] border-[6px] border-slate-900 dark:border-slate-700'
                : 'rounded-2xl'
            }`}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-7 h-7 rounded-lg text-white flex items-center justify-center font-bold text-xs shrink-0"
                  style={{ backgroundColor: selectedClient.accentColor }}
                >
                  {partnerName.slice(0, 1).toUpperCase()}
                </div>
                <span className="text-sm font-bold text-slate-900 dark:text-white truncate">{partnerName}</span>
              </div>
              <span className="text-[11px] font-mono text-slate-400 truncate">
                {deviceMode === 'mobile' ? 'iOS / Android App' : 'Partner Web App'}
              </span>
            </div>

            <div className="p-6 sm:p-7 min-h-[460px] flex flex-col justify-center">
              {exchanging ? (
                <div className="text-center space-y-3 py-10">
                  <div className="w-10 h-10 mx-auto rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    กำลังรับข้อมูลโปรไฟล์เข้าสู่ {partnerName}...
                  </div>
                </div>
              ) : partnerSession && partnerUser ? (
                <div className="space-y-6">
                  <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>เด้งเข้าแอปสำเร็จ · ไม่ต้องกรอกข้อมูลใหม่</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPartnerSession(null)}
                      className="text-xs font-medium text-slate-500 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      ออกจากแอป
                    </button>
                  </div>

                  <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                    <div className="flex items-center gap-4">
                      <AvatarImage
                        src={String(partnerUser.picture || '')}
                        name={String(partnerUser.name || 'User')}
                        sizeClass="w-14 h-14"
                      />
                      <div className="min-w-0">
                        <div className="text-base font-bold text-slate-900 dark:text-white truncate">
                          สวัสดี, {String(partnerUser.name || '')}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {String(partnerUser.email || '')}
                        </div>
                        {Boolean(partnerUser.phone_number) && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {String(partnerUser.phone_number)}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="font-medium text-slate-700 dark:text-slate-300">
                      บัญชีของคุณพร้อมใช้งานใน {partnerName} ทันที
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 font-mono text-[11px] text-slate-600 dark:text-slate-300 break-all">
                      Callback: {partnerSession.callbackUrl}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center space-y-6">
                  <div
                    className="w-16 h-16 mx-auto rounded-2xl text-white flex items-center justify-center font-display font-bold text-2xl shadow-md"
                    style={{ backgroundColor: selectedClient.accentColor }}
                  >
                    {partnerName.slice(0, 1).toUpperCase()}
                  </div>

                  <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                      ยินดีต้อนรับสู่ {partnerName}
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                      ไม่ต้องสมัครสมาชิกใหม่ให้ยุ่งยาก กดเข้าสู่ระบบด้วยบัญชี VeloID ของคุณได้ทันที
                    </p>
                  </div>

                  {simError && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-600 dark:text-red-300">
                      {simError}
                    </div>
                  )}

                  <div className="space-y-2.5 max-w-xs mx-auto">
                    <button
                      type="button"
                      onClick={startInAppLogin}
                      className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2.5 shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                    >
                      <ShieldCheck className="w-5 h-5" />
                      <span>เข้าสู่ระบบด้วย VeloID</span>
                    </button>

                    {supportsFullPageSimulator && (
                      <button
                        type="button"
                        onClick={openFullAuthorizeRoute}
                        className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>เปิดหน้าต่างล็อกอินเต็มหน้า (/authorize)</span>
                      </button>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-400">
                    ใช้มาตรฐาน OAuth 2.0 + PKCE (S256)
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
              ขั้นตอนการทำงานจริง (OAuth 2.0 Flow)
            </h2>
            <ol className="space-y-4 text-sm">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                  1
                </span>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">ผู้ใช้กดปุ่ม &ldquo;เข้าสู่ระบบด้วย VeloID&rdquo;</div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    แอปสร้าง PKCE Challenge แล้วเปิดหน้าต่าง VeloID
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                  2
                </span>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">กดยืนยัน 1 ครั้ง (มีข้อมูลอยู่แล้ว)</div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ไม่ต้องกรอกชื่อหรืออีเมลใหม่ ระบบออก Authorization Code ทันที
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                  3
                </span>
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">เด้งกลับเข้าแอปพร้อมข้อมูลผู้ใช้</div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ส่งกลับผ่าน Deep Link หรือ Web Callback แล้วแลกเป็น Access Token & UserInfo จบในพริบตา
                  </p>
                </div>
              </li>
            </ol>
          </div>

          {partnerSession && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  ข้อมูล UserInfo ที่แอปได้รับจริง
                </h3>
                <button
                  type="button"
                  onClick={() => setPartnerSession(null)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  ทดสอบใหม่
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                <code>{JSON.stringify(partnerSession.userInfo, null, 2)}</code>
              </pre>
            </div>
          )}
        </div>
      </div>

      {pendingAuthParams && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-[440px]">
            <AuthorizeWindow
              embedded
              params={pendingAuthParams}
              user={user}
              onAuthChange={onAuthChange}
              onCancel={() => setPendingAuthParams(null)}
              onCompleteRedirect={(result) => {
                if (expectedState && result.state !== expectedState) {
                  setSimError('State mismatch detected');
                  setPendingAuthParams(null);
                  return;
                }
                void completeTokenExchange(result.code, result.redirectTo);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
