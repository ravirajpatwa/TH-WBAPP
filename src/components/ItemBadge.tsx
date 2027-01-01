import React from 'react';
import {
  AlertCircle,
  Bookmark,
  Flame,
  Tag,
  TrendingUp,
  Turtle,
  Zap,
} from 'lucide-react';
import { getItemBadgeTone, ItemBadgeTone, normalizeItemBadge } from '../types';

interface ItemBadgeProps {
  badge?: string | null;
  size?: 'xs' | 'sm';
  className?: string;
}

const TONE_CLASSES: Record<ItemBadgeTone, string> = {
  crimson: 'bg-[#FDF2F4] text-[#B80D29] border-[#F4C4CC]',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  navy: 'bg-[#EEF3FB] text-[#1B2A5E] border-[#C9D8F0]',
  blue: 'bg-blue-50 text-blue-800 border-blue-200',
  orange: 'bg-orange-50 text-orange-800 border-orange-200',
  neutral: 'bg-[#F1F5FA] text-[#2D3B63] border-[#D8E0EE]',
};

function renderBadgeIcon(tone: ItemBadgeTone, iconClass: string) {
  switch (tone) {
    case 'crimson':
      return <Flame className={iconClass} aria-hidden="true" />;
    case 'emerald':
      return <TrendingUp className={iconClass} aria-hidden="true" />;
    case 'amber':
      return <Turtle className={iconClass} aria-hidden="true" />;
    case 'navy':
      return <Zap className={iconClass} aria-hidden="true" />;
    case 'blue':
      return <Tag className={iconClass} aria-hidden="true" />;
    case 'orange':
      return <AlertCircle className={iconClass} aria-hidden="true" />;
    default:
      return <Bookmark className={iconClass} aria-hidden="true" />;
  }
}

export const ItemBadge: React.FC<ItemBadgeProps> = ({
  badge,
  size = 'xs',
  className = '',
}) => {
  const label = normalizeItemBadge(badge);
  if (!label) return null;

  const tone = getItemBadgeTone(label);
  const sizeClass =
    size === 'sm'
      ? 'px-2 py-1 text-[11px] gap-1'
      : 'px-1.5 py-[3px] text-[10px] gap-1';
  const iconClass = size === 'sm' ? 'w-3 h-3 shrink-0' : 'w-2.5 h-2.5 shrink-0';

  return (
    <span
      className={`inline-flex items-center rounded-[4px] border font-semibold leading-none whitespace-nowrap shrink-0 align-middle ${sizeClass} ${TONE_CLASSES[tone]} ${className}`}
      title={`Item badge: ${label}`}
    >
      {renderBadgeIcon(tone, iconClass)}
      <span>{label}</span>
    </span>
  );
};
