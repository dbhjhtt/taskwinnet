import { Check } from 'lucide-react';
import { PAYMENT_METHOD_LOGOS } from '../lib/assets';
import type { PaymentMethod } from '../lib/types';

const METHOD_META: Record<
  PaymentMethod,
  {
    label: string;
    activeRing: string;
    checkBg: string;
    imgClass: string;
  }
> = {
  binance: {
    label: 'Binance',
    activeRing: 'border-amber-400 ring-2 ring-amber-400/70 shadow-lg shadow-amber-500/20',
    checkBg: 'bg-amber-400 text-slate-950',
    imgClass: 'w-full h-full object-contain scale-105',
  },
  bkash: {
    label: 'bKash',
    activeRing: 'border-pink-500 ring-2 ring-pink-500/70 shadow-lg shadow-pink-500/20',
    checkBg: 'bg-pink-500 text-white',
    imgClass: 'w-full h-full object-contain scale-110',
  },
  nagad: {
    label: 'Nagad',
    activeRing: 'border-orange-500 ring-2 ring-orange-500/70 shadow-lg shadow-orange-500/20',
    checkBg: 'bg-orange-500 text-white',
    imgClass: 'w-full h-full object-contain scale-105',
  },
};

interface PaymentMethodButtonProps {
  method: PaymentMethod;
  selected: boolean;
  onClick: () => void;
  size?: 'md' | 'sm';
}

export function PaymentMethodButton({
  method,
  selected,
  onClick,
  size = 'md',
}: PaymentMethodButtonProps) {
  const meta = METHOD_META[method];
  const logoSrc = PAYMENT_METHOD_LOGOS[method];

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={meta.label}
      aria-pressed={selected}
      className={`relative overflow-hidden bg-black rounded-2xl border-2 transition-all duration-200 cursor-pointer flex items-center justify-center ${
        size === 'md' ? 'h-16 sm:h-[72px] p-2' : 'h-14 p-1.5'
      } ${
        selected
          ? `${meta.activeRing} scale-[1.02]`
          : 'border-slate-800 hover:border-slate-500 opacity-85 hover:opacity-100'
      }`}
    >
      <img
        src={logoSrc}
        alt={meta.label}
        className={`${meta.imgClass} pointer-events-none select-none`}
      />
      {selected && (
        <span
          className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center shadow-sm ${meta.checkBg}`}
          aria-hidden="true"
        >
          <Check className="w-3 h-3 stroke-[3]" />
        </span>
      )}
    </button>
  );
}

interface PaymentMethodLogoBadgeProps {
  method: PaymentMethod;
  size?: 'sm' | 'md';
}

export function PaymentMethodLogoBadge({ method, size = 'sm' }: PaymentMethodLogoBadgeProps) {
  const meta = METHOD_META[method];
  const logoSrc = PAYMENT_METHOD_LOGOS[method];

  return (
    <span
      className={`inline-flex items-center justify-center bg-black rounded-lg overflow-hidden shrink-0 border border-slate-800 ${
        size === 'md' ? 'w-20 h-10 p-1' : 'w-14 h-7 px-1 py-0.5'
      }`}
      title={meta.label}
    >
      <img
        src={logoSrc}
        alt={meta.label}
        className={`${meta.imgClass} pointer-events-none select-none`}
      />
    </span>
  );
}
