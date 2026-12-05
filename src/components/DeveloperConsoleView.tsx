import React, { useState } from 'react';
import { Check, Code2, Copy, Globe, Key, Plus, RefreshCw, Smartphone, Trash2, Layers } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import { createClientInFirestore, deleteClientInFirestore } from '../lib/firestoreStore.ts';
import type { OAuthClient, UserProfile } from '../types.ts';

interface DeveloperConsoleViewProps {
  user: UserProfile | null;
  clients: OAuthClient[];
  onRefreshClients: () => Promise<void>;
  onTestClientInSimulator: (clientId: string) => void;
  onRequireAuth: () => void;
}

const ACCENT_PRESETS = ['#2563EB', '#0F172A', '#059669', '#D97706', '#DC2626', '#4F46E5'];

export const DeveloperConsoleView: React.FC<DeveloperConsoleViewProps> = ({
  user,
  clients,
  onRefreshClients,
  onTestClientInSimulator,
  onRequireAuth,
}) => {
  const [selectedId, setSelectedId] = useState<string>(clients[0]?.id || '');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newlyCreatedSecret, setNewlyCreatedSecret] = useState<{ clientId: string; secret: string } | null>(null);
  const [codeTab, setCodeTab] = useState<'html' | 'react' | 'mobile'>('html');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [platformType, setPlatformType] = useState<'web' | 'mobile' | 'multi'>('multi');
  const [appScheme, setAppScheme] = useState('myapp://auth/callback');
  const [redirectUrisText, setRedirectUrisText] = useState(
    '/simulator/callback\nmyapp://auth/callback\nhttps://myapp.com/auth/callback'
  );
  const [accentColor, setAccentColor] = useState('#2563EB');
  const [isPublicPkce, setIsPublicPkce] = useState(true);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedClient = clients.find((c) => c.id === selectedId) || clients[0] || null;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-veloid-domain.com';

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const issueSecretForClient = async (clientId: string): Promise<string | null> => {
    if (!auth.currentUser) return null;
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/clients/issue-secret', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ clientId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return null;
    return data.clientSecret || null;
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      const uris = redirectUrisText
        .split('\n')
        .map((u) => u.trim())
        .filter(Boolean);

      if (uris.length === 0) {
        throw new Error('ต้องระบุ Redirect URI อย่างน้อย 1 รายการ');
      }

      const created = await createClientInFirestore(user.id, {
        name,
        description,
        platformType,
        appScheme: platformType === 'web' ? '' : appScheme,
        redirectUris: uris,
        allowedScopes: ['openid', 'profile', 'email', 'phone'],
        accentColor,
        isPublicPkce,
      });

      await onRefreshClients();
      setSelectedId(created.id);

      if (!isPublicPkce) {
        const secret = await issueSecretForClient(created.id);
        if (secret) {
          setNewlyCreatedSecret({ clientId: created.id, secret });
        }
      } else {
        setNewlyCreatedSecret(null);
      }

      setShowCreateForm(false);
      setName('');
      setDescription('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ไม่สามารถสร้างแพลตฟอร์มได้');
    } finally {
      setCreating(false);
    }
  };

  const handleShowSecret = async (clientId: string) => {
    const secret = await issueSecretForClient(clientId);
    if (secret) {
      setNewlyCreatedSecret({ clientId, secret });
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    await deleteClientInFirestore(clientId);
    await onRefreshClients();
    if (selectedId === clientId) {
      setSelectedId('');
    }
  };

  const buildSnippet = (client: OAuthClient): string => {
    const primaryRedirect = client.redirectUris[0] || `${origin}/simulator/callback`;
    const resolvedPrimary = primaryRedirect.startsWith('/') ? `${origin}${primaryRedirect}` : primaryRedirect;
    if (codeTab === 'html') {
      return `<!-- ปุ่มล็อกอินด้วย VeloID สำหรับเว็บไซต์ใดๆ -->
<button id="veloid-login-btn" style="background:${client.accentColor};color:#fff;padding:12px 20px;border:none;border-radius:10px;font-weight:600;cursor:pointer;">
  เข้าสู่ระบบด้วย VeloID
</button>

<script>
document.getElementById('veloid-login-btn').onclick = () => {
  const params = new URLSearchParams({
    client_id: '${client.id}',
    redirect_uri: '${resolvedPrimary}',
    response_type: 'code',
    scope: '${client.allowedScopes.join(' ')}',
    state: crypto.randomUUID()
  });
  window.location.href = '${origin}/authorize?' + params.toString();
};
</script>`;
    }

    if (codeTab === 'react') {
      return `// React / Next.js: กดปุ่มปุ๊บเด้งไปล็อกอินแล้วรับ UserInfo กลับเข้าแอป
export function LoginWithVeloIDButton() {
  const startLogin = async () => {
    const state = crypto.randomUUID();
    const url = new URL('${origin}/authorize');
    url.searchParams.set('client_id', '${client.id}');
    url.searchParams.set('redirect_uri', '${resolvedPrimary}');
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', '${client.allowedScopes.join(' ')}');
    url.searchParams.set('state', state);
    window.location.href = url.toString();
  };

  return (
    <button onClick={startLogin}>
      เข้าสู่ระบบด้วย VeloID
    </button>
  );
}`;
    }

    const mobileScheme = client.appScheme || client.redirectUris[0] || 'myapp://auth/callback';
    return `// Mobile App (React Native / Flutter / Swift / Kotlin)
const authUrl = "${origin}/authorize"
  + "?client_id=${client.id}"
  + "&redirect_uri=" + encodeURIComponent("${mobileScheme}")
  + "&response_type=code"
  + "&scope=${encodeURIComponent(client.allowedScopes.join(' '))}"
  + "&code_challenge=" + pkceChallenge
  + "&code_challenge_method=S256";

// เมื่อผู้ใช้กด "ดำเนินการต่อ" ระบบจะเด้ง Deep Link กลับเข้าแอปทันที:
// ${mobileScheme}?code=vcode_xxx&state=...
// จากนั้นนำ code + code_verifier ยิง POST ${origin}/api/oauth/token`;
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            เชื่อมต่อแพลตฟอร์มและรับ SDK
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            ข้อมูลแพลตฟอร์มที่คุณลงทะเบียนถูกบันทึกบน Cloud Firestore ถาวร ใช้งานได้ทั้งลิงก์พัฒนาและลิงก์แชร์
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!user) {
              onRequireAuth();
              return;
            }
            setShowCreateForm(!showCreateForm);
          }}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{showCreateForm ? 'ปิดฟอร์ม' : 'ลงทะเบียนแพลตฟอร์มใหม่'}</span>
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreateClient}
          className="mt-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white">ลงทะเบียนแพลตฟอร์มเชื่อมต่อใหม่</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                ชื่อแอป หรือ เว็บไซต์
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น ShopFast App หรือ MyPortal"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                ประเภทแพลตฟอร์ม
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {[
                  { id: 'web' as const, label: 'เว็บไซต์' },
                  { id: 'mobile' as const, label: 'แอปมือถือ' },
                  { id: 'multi' as const, label: 'ทั้งคู่' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPlatformType(opt.id)}
                    className={`min-h-[36px] text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      platformType === opt.id
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                คำอธิบายสั้นๆ
              </label>
              <input
                type="text"
                maxLength={160}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="แพลตฟอร์มสำหรับ..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>

            {platformType !== 'web' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  App Deep Link Scheme (สำหรับเด้งเข้าแอป)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={appScheme}
                  onChange={(e) => setAppScheme(e.target.value)}
                  placeholder="myapp://auth/callback"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Redirect URIs ที่อนุญาต (ใส่ได้หลายบรรทัด รองรับ /simulator/callback, https:// และ custom scheme)
            </label>
            <textarea
              rows={3}
              required
              value={redirectUrisText}
              onChange={(e) => setRedirectUrisText(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">สีประจำแพลตฟอร์ม:</span>
              {ACCENT_PRESETS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAccentColor(color)}
                  className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                    accentColor === color ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110' : ''
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={color}
                />
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublicPkce}
                onChange={(e) => setIsPublicPkce(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>ใช้ Public PKCE (แนะนำสำหรับแอปมือถือและ SPA)</span>
            </label>
          </div>

          {formError && <div className="text-xs text-red-600 dark:text-red-400">{formError}</div>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={creating}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold cursor-pointer"
            >
              {creating ? 'กำลังบันทึก...' : 'บันทึกลง Cloud Firestore'}
            </button>
          </div>
        </form>
      )}

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-white">
            แพลตฟอร์มที่ลงทะเบียน ({clients.length})
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {clients.map((c) => {
              const active = selectedClient?.id === c.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full px-5 py-4 text-left flex items-center gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-50 dark:bg-slate-800/60'
                        : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <div
                      className="w-10 h-10 rounded-xl text-white flex items-center justify-center font-bold text-sm shrink-0"
                      style={{ backgroundColor: c.accentColor }}
                    >
                      {c.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{c.name}</div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        {c.platformType === 'mobile' ? (
                          <Smartphone className="w-3 h-3" />
                        ) : c.platformType === 'multi' ? (
                          <Layers className="w-3 h-3" />
                        ) : (
                          <Globe className="w-3 h-3" />
                        )}
                        <span>{c.isSystemDemo ? 'แพลตฟอร์มตัวอย่าง' : 'บันทึกบนคลาวด์'}</span>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {selectedClient && (
          <div className="lg:col-span-8 space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3.5">
                  <div
                    className="w-12 h-12 rounded-2xl text-white flex items-center justify-center font-bold text-lg shrink-0"
                    style={{ backgroundColor: selectedClient.accentColor }}
                  >
                    {selectedClient.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">{selectedClient.name}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedClient.description || 'เชื่อมต่อด้วย OAuth 2.0 / OpenID Connect'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onTestClientInSimulator(selectedClient.id)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
                  >
                    ทดสอบล็อกอินแอปนี้
                  </button>
                  {!selectedClient.isSystemDemo && user && selectedClient.ownerUserId === user.id && (
                    <button
                      type="button"
                      onClick={() => handleDeleteClient(selectedClient.id)}
                      aria-label="ลบแพลตฟอร์ม"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {newlyCreatedSecret && newlyCreatedSecret.clientId === selectedClient.id && (
                <div className="mt-5 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Client Secret สำหรับเชื่อมต่อฝั่งเซิร์ฟเวอร์
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('secret', newlyCreatedSecret.secret)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 dark:text-amber-200 cursor-pointer"
                    >
                      {copiedKey === 'secret' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'secret' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                    </button>
                  </div>
                  <div className="mt-1.5 font-mono text-xs text-slate-900 dark:text-white break-all">
                    {newlyCreatedSecret.secret}
                  </div>
                </div>
              )}

              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Client ID</span>
                    <button
                      type="button"
                      onClick={() => copyText('clientId', selectedClient.id)}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium cursor-pointer"
                    >
                      {copiedKey === 'clientId' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'clientId' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                    </button>
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-900 dark:text-white break-all">
                    {selectedClient.id}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>โหมดความปลอดภัย</span>
                    {!selectedClient.isPublicPkce && !selectedClient.isSystemDemo && user && (
                      <button
                        type="button"
                        onClick={() => handleShowSecret(selectedClient.id)}
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        แสดง Secret
                      </button>
                    )}
                  </div>
                  <div className="mt-1 text-xs font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-slate-400" />
                    <span>{selectedClient.isPublicPkce ? 'Public PKCE (S256)' : 'Confidential Client Secret'}</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <div>
                  <span className="font-medium text-slate-700 dark:text-slate-300">Discovery URL: </span>
                  <span className="font-mono break-all">{origin}/.well-known/openid-configuration</span>
                </div>
                <div>
                  <span className="font-medium text-slate-700 dark:text-slate-300">Redirect URIs: </span>
                  <span className="font-mono break-all">{selectedClient.redirectUris.join(' · ')}</span>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Code2 className="w-4 h-4 text-blue-600" />
                  <span>โค้ดพร้อมนำไปวางในแพลตฟอร์มของคุณ</span>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                  {[
                    { id: 'html' as const, label: 'HTML / JS' },
                    { id: 'react' as const, label: 'React' },
                    { id: 'mobile' as const, label: 'Mobile App' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setCodeTab(t.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        codeTab === t.id
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => copyText('snippet', buildSnippet(selectedClient))}
                  className="absolute right-3 top-3 min-h-[34px] px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'snippet' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'snippet' ? 'คัดลอกแล้ว' : 'คัดลอกโค้ด'}
                </button>
                <pre className="p-4 pt-12 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                  <code>{buildSnippet(selectedClient)}</code>
                </pre>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
