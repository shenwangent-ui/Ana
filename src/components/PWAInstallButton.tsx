import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          variant === 'card'
            ? 'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
            : 'inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        {isIOS ? <Smartphone className="w-4 h-4 text-blue-600" /> : <Download className="w-4 h-4 text-blue-600" />}
        <span>{isInstallable ? 'ติดตั้งเป็นแอป' : 'ติดตั้งแอปบนเครื่อง'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
            <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  ติดตั้ง VeloID เป็นแอปพลิเคชัน
                </h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  เปิดใช้งานหน้าต่างล็อกอินแบบเต็มจอได้ทันทีจากหน้าจอโฮม
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="ปิดหน้าต่าง"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 space-y-3 text-sm text-slate-700 dark:text-slate-300">
              {isIOS ? (
                <>
                  <p>1. แตะปุ่ม <strong className="text-slate-900 dark:text-white">แชร์ (Share)</strong> ที่แถบด้านล่างของ Safari</p>
                  <p>2. เลื่อนลงแล้วเลือก <strong className="text-slate-900 dark:text-white">เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong></p>
                  <p>3. กด <strong className="text-slate-900 dark:text-white">เพิ่ม (Add)</strong> เพื่อเปิดใช้งานแบบแอป</p>
                </>
              ) : (
                <>
                  <p>1. เปิดเมนูเบราว์เซอร์ (Chrome / Edge / Android)</p>
                  <p>2. เลือก <strong className="text-slate-900 dark:text-white">ติดตั้งแอป (Install VeloID)</strong> หรือ <strong className="text-slate-900 dark:text-white">เพิ่มลงหน้าจอหลัก</strong></p>
                  <p>3. เมื่อติดตั้งแล้ว สามารถเรียกเปิดใช้งานและจำบัญชีเดิมได้ทันที</p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium text-sm hover:opacity-90 transition-opacity cursor-pointer"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      )}
    </>
  );
};
