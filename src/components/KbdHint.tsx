import React from 'react';

interface KbdHintProps {
  keys: string;
  variant?: 'paper' | 'primary' | 'dark';
  className?: string;
}

export const KbdHint: React.FC<KbdHintProps> = ({
  keys,
  variant = 'paper',
  className = '',
}) => {
  const styles =
    variant === 'primary'
      ? 'bg-white/18 border-white/30 text-white/95'
      : variant === 'dark'
      ? 'bg-white/10 border-white/20 text-[#E7E5E4]'
      : 'bg-[#EDF1F8] border-[#D8E0EE] text-[#44537A]';

  return (
    <kbd
      aria-hidden="true"
      className={`hidden sm:inline-flex items-center font-mono text-[10px] font-medium leading-none px-1.5 py-[3px] border rounded-[3px] select-none whitespace-nowrap shrink-0 ${styles} ${className}`}
    >
      {keys}
    </kbd>
  );
};
