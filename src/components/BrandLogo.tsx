import { BRAND_LOGO_IMAGE } from '../lib/assets';

interface BrandLogoProps {
  inverted?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function BrandLogo({ inverted = false, size = 'md' }: BrandLogoProps) {
  const iconClass =
    size === 'lg' ? 'w-11 h-11 rounded-xl' : size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-xl';

  return (
    <div className="flex items-center gap-2.5 shrink-0 select-none">
      <div
        className={`${iconClass} relative overflow-hidden bg-[#121927] shrink-0 shadow-sm ${
          inverted ? 'ring-1 ring-white/20' : 'ring-1 ring-slate-900/15 shadow-slate-900/15'
        }`}
      >
        <img
          src={BRAND_LOGO_IMAGE}
          alt="TASK WINNER"
          className="w-full h-full object-cover scale-[1.58] pointer-events-none"
        />
      </div>
      <span
        className={`text-[15px] sm:text-base font-extrabold tracking-tight whitespace-nowrap shrink-0 ${
          inverted ? 'text-white' : 'text-slate-900'
        }`}
      >
        TASK WINNER
      </span>
    </div>
  );
}
