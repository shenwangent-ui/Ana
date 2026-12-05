import React, { useState } from 'react';
import { User } from 'lucide-react';

interface AvatarImageProps {
  src?: string;
  name: string;
  sizeClass?: string;
}

export const AvatarImage: React.FC<AvatarImageProps> = ({
  src,
  name,
  sizeClass = 'w-12 h-12',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    const initial = name.trim().slice(0, 1).toUpperCase() || '';
    return (
      <div
        className={`${sizeClass} rounded-full bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center font-semibold shrink-0 select-none`}
        aria-label={name}
      >
        {initial || <User className="w-5 h-5" />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800`}
    />
  );
};
