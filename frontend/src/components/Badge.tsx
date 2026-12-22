import type { ReactNode } from 'react';
import type { BadgeTone } from '../lib/status';

const TONE_CLASSES: Record<BadgeTone, string> = {
  sage: 'bg-[#4D9E6E]/12 text-[#6EBE8E] border-[#4D9E6E]/25',
  ochre: 'bg-[#D99B26]/12 text-[#E8B44B] border-[#D99B26]/25',
  crimson: 'bg-[#D64545]/12 text-[#EA7272] border-[#D64545]/25',
  slate: 'bg-[#5C7CFA]/12 text-[#89A0FC] border-[#5C7CFA]/25',
  terracotta: 'bg-[#D95D39]/12 text-[#E97D5E] border-[#D95D39]/25',
  neutral: 'bg-[#9C958C]/10 text-[#C4BDB3] border-[#9C958C]/20',
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  sage: 'bg-[#4D9E6E]',
  ochre: 'bg-[#D99B26]',
  crimson: 'bg-[#D64545]',
  slate: 'bg-[#5C7CFA]',
  terracotta: 'bg-[#D95D39]',
  neutral: 'bg-[#9C958C]',
};

interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  mono?: boolean;
  children: ReactNode;
  className?: string;
}

export function Badge({
  tone = 'neutral',
  dot = false,
  mono = false,
  children,
  className = '',
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap ${
        mono ? 'font-mono tracking-tight' : ''
      } ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_CLASSES[tone]}`} />}
      {children}
    </span>
  );
}
