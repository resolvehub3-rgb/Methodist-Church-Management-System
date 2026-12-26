import { useState } from 'react';
import { getInitials } from '../../utils/analytics';

interface AvatarProps {
  src?: string;
  name: string;
  sizeClass?: string;
  textSizeClass?: string;
  tone?: 'purple' | 'gold';
  className?: string;
}

export function Avatar({
  src,
  name,
  sizeClass = 'w-10 h-10',
  textSizeClass = 'text-xs',
  tone = 'purple',
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover object-top shrink-0 ${className}`}
      />
    );
  }

  const bgClass =
    tone === 'gold'
      ? 'bg-[#D9A91F] text-white'
      : 'bg-[#4D2380] text-white';

  return (
    <div
      aria-label={name}
      className={`${sizeClass} ${bgClass} ${textSizeClass} rounded-full font-bold flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getInitials(name)}
    </div>
  );
}
