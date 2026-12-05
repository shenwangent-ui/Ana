import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase.ts';
import { ensureUserProfileInFirestore } from '../lib/firestoreStore.ts';
import type { UserProfile } from '../types.ts';

interface AuthFormPanelProps {
  initialMode?: 'login' | 'register';
  title?: string;
  subtitle?: string;
  onSuccess: (user: UserProfile) => void;
  compact?: boolean;
}

export const AuthFormPanel: React.FC<AuthFormPanelProps> = ({
  title,
  subtitle,
  onSuccess,
  compact = false,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const profile = await ensureUserProfileInFirestore(result.user);
      onSuccess(profile);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบได้';
      if (msg.includes('popup-closed-by-user')) {
        setError('คุณปิดหน้าต่างเข้าสู่ระบบก่อนดำเนินการเสร็จสิ้น');
      } else {
        setError('ไม่สามารถเชื่อมต่อบัญชีได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={
        compact
          ? ''
          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm'
      }
    >
      {(title || subtitle) && (
        <div className="mb-6">
          {title && <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">{title}</h2>}
          {subtitle && <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-5 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-400">
          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <span>บันทึกข้อมูลถาวรบนคลาวด์ Cloud Firestore</span>
          </div>
          <p className="leading-relaxed">
            เข้าสู่ระบบหรือสมัครบัญชีครั้งเดียว ข้อมูลชื่อ อีเมล เบอร์โทร และแพลตฟอร์มที่คุณเชื่อมต่อจะถูกบันทึกอย่างถาวรและพร้อมใช้ทันทีทุกอุปกรณ์
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleSignIn}
          className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center justify-center gap-2.5 shadow-sm transition-all active:scale-[0.99] cursor-pointer"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.17v2.98h5.27c-.23 1.38-1.54 4.04-5.27 4.04-3.17 0-5.76-2.62-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.8 3.88 14.69 3 12.18 3 7.1 3 3 7.1 3 12.26s4.1 9.26 9.18 9.26c5.3 0 8.82-3.72 8.82-8.97 0-.6-.06-1.06-.15-1.45Z"
            />
          </svg>
          <span>{loading ? 'กำลังเชื่อมต่อบัญชี...' : 'เข้าสู่ระบบ / สมัครด้วยบัญชี Google'}</span>
          {!loading && <ArrowRight className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
