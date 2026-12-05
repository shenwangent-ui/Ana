import React, { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { Check, KeyRound, LogOut, Play, Plus, ShieldCheck, Smartphone, Trash2, Globe } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import { revokeGrantInFirestore, updateUserProfileInFirestore } from '../lib/firestoreStore.ts';
import { PRESET_AVATARS, type ConnectedApp, type UserProfile } from '../types.ts';
import { AuthFormPanel } from './AuthFormPanel.tsx';
import { AvatarImage } from './AvatarImage.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface IdentityVaultViewProps {
  user: UserProfile | null;
  connectedApps: ConnectedApp[];
  onAuthChange: (user: UserProfile | null) => void;
  onRefreshMe: () => Promise<void>;
  onNavigate: (tab: 'vault' | 'window' | 'developer' | 'simulator') => void;
}

export const IdentityVaultView: React.FC<IdentityVaultViewProps> = ({
  user,
  connectedApps,
  onAuthChange,
  onRefreshMe,
  onNavigate,
}) => {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || PRESET_AVATARS[0].url);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setPhone(user.phone);
      setBio(user.bio);
      setAvatarUrl(user.avatarUrl);
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const updated = await updateUserProfileInFirestore(user.id, {
        displayName,
        phone,
        bio,
        avatarUrl,
      });
      onAuthChange(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2400);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth).catch(() => {});
    onAuthChange(null);
  };

  const handleRevokeApp = async (clientId: string) => {
    if (!user) return;
    await revokeGrantInFirestore(user.id, clientId);
    await onRefreshMe();
  };

  if (!user) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between">
            <div>
              <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
                Universal Third-Party Identity · OAuth 2.0 & Cloud Firestore
              </p>
              <h1 className="mt-3 text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-slate-900 dark:text-white tracking-tight leading-[1.15] [text-wrap:balance]">
                กดปุ่มเดียว ล็อกอินเข้าทุกแอปและเว็บไซต์ทันที
              </h1>
              <p className="mt-4 text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                สร้างบัญชีครั้งเดียว บันทึกชื่อ อีเมล และโปรไฟล์ของคุณไว้ในฐานข้อมูลคลาวด์จริง
                เมื่อนำไปใช้กับแพลตฟอร์มของคุณเองหรือแพลตฟอร์มอื่น แค่กดยืนยันปุ๊บ ระบบจะส่งตัวกลับเข้าแอปทันทีโดยไม่ต้องกรอกข้อมูลใหม่
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('simulator')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  ทดลองกดปุ่มเด้งเข้าแอป
                </button>
                <PWAInstallButton variant="card" />
              </div>
            </div>

            <div className="mt-10 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">One-Tap Login</div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  จำบัญชีอัตโนมัติ กดปุ่มยืนยันครั้งเดียวไม่ต้องพิมพ์รหัสซ้ำ
                </p>
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">เด้งเข้าแอปทันที</div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  รองรับทั้ง Web Callback URL และ Mobile App Deep Link
                </p>
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">บันทึกถาวรบนคลาวด์</div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  เก็บข้อมูลบัญชีและ Client App บน Cloud Firestore ใช้ได้ทุกเครื่อง
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <AuthFormPanel
              initialMode="register"
              title="เริ่มต้นใช้งานบัญชี VeloID"
              subtitle="สมัครหรือเข้าสู่ระบบครั้งเดียว เพื่อใช้เป็นข้อมูลหลักสำหรับล็อกอินเข้าทุกแพลตฟอร์ม"
              onSuccess={(loggedInUser) => {
                onAuthChange(loggedInUser);
                void onRefreshMe();
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            บัญชีตัวตนสากลของคุณ
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            ข้อมูลในหน้านี้ถูกบันทึกบน Cloud Firestore และจะถูกส่งไปยังแอปที่คุณกดล็อกอินอัตโนมัติ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => onNavigate('simulator')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            ทดสอบเด้งเข้าแอป
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            ออกจากระบบ
          </button>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7"
        >
          <div className="flex items-center gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
            <AvatarImage src={avatarUrl} name={displayName || user.displayName} sizeClass="w-16 h-16" />
            <div className="min-w-0 flex-1">
              <div className="text-lg font-bold text-slate-900 dark:text-white truncate">{user.displayName}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                @{user.username} · {user.email}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-400 truncate">ID: {user.id}</div>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">รูปโปรไฟล์</div>
              <div className="flex items-center gap-3">
                {PRESET_AVATARS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAvatarUrl(preset.url)}
                    className={`p-1 rounded-full transition-all cursor-pointer ${
                      avatarUrl === preset.url
                        ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    <AvatarImage src={preset.url} name={preset.label} sizeClass="w-11 h-11" />
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  ชื่อที่แสดง
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  หมายเลขโทรศัพท์
                </label>
                <input
                  type="tel"
                  maxLength={32}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="089-xxx-xxxx"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                คำอธิบายโปรไฟล์
              </label>
              <input
                type="text"
                maxLength={200}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="ตำแหน่งงาน หรือข้อมูลสั้นๆ"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>

            {error && <div className="text-xs text-red-600 dark:text-red-400">{error}</div>}

            <div className="pt-2 flex items-center justify-between gap-4">
              <div className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                {savedNotice && (
                  <>
                    <Check className="w-4 h-4" />
                    <span>บันทึกลง Cloud Firestore เรียบร้อย</span>
                  </>
                )}
              </div>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกโปรไฟล์'}
              </button>
            </div>
          </div>
        </form>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                แอปและเว็บไซต์ที่เคยล็อกอินแล้ว
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('developer')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                เพิ่มแอป
              </button>
            </div>

            {connectedApps.length === 0 ? (
              <div className="py-8 text-center">
                <ShieldCheck className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-2.5" />
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  ยังไม่มีแพลตฟอร์มที่เชื่อมต่อกับบัญชีนี้
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('simulator')}
                  className="mt-3 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  ไปที่หน้าทดสอบเด้งเข้าแอป →
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {connectedApps.map((app) => (
                  <li key={app.client_id} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-xl text-white flex items-center justify-center font-bold text-sm shrink-0"
                        style={{ backgroundColor: app.accent_color }}
                      >
                        {app.name.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{app.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                          {app.platform_type === 'mobile' ? (
                            <Smartphone className="w-3 h-3 shrink-0" />
                          ) : (
                            <Globe className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate">{app.scope.split(' ').join(' · ')}</span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeApp(app.client_id)}
                      title="เพิกถอนสิทธิ์"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-slate-400" />
              สถานะการซิงค์ฐานข้อมูล
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              ข้อมูลโปรไฟล์และสิทธิ์การใช้งานทั้งหมดเชื่อมต่อกับ Cloud Firestore อัตโนมัติ สามารถใช้งานข้ามอุปกรณ์และข้ามโดเมนได้ทันที
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
