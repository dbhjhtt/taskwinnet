import { ChevronRight, ImageIcon, Users } from 'lucide-react';
import { HERO_BANNER_IMAGE } from '../lib/assets';
import { formatBdt, formatUsdt, isValidSafeImageSrc, localizeField } from '../lib/format';
import { getTranslations } from '../lib/i18n';
import type { DisplayCurrency, HomeImage, Language, UserProfile, Wallet } from '../lib/types';

interface HomePageProps {
  lang: Language;
  profile: UserProfile | null;
  wallet: Wallet | null;
  homeImages: HomeImage[];
  teamCount: number;
  currency: DisplayCurrency;
  onChangeCurrency: (next: DisplayCurrency) => void;
  bdtRate: number;
  onOpenMyTeams: () => void;
}

export function HomePage({
  lang,
  profile,
  wallet,
  homeImages,
  teamCount,
  currency,
  onChangeCurrency,
  bdtRate,
  onOpenMyTeams,
}: HomePageProps) {
  const t = getTranslations(lang);
  const displayName = profile?.fullName || t.brand;
  const balance = wallet?.balance ?? 0;
  const refEarnings = wallet?.referralEarnings ?? 0;
  const validImages = homeImages
    .map((img) => ({
      ...img,
      caption: localizeField(lang, img.title, img.titleBn),
      safeUrl: isValidSafeImageSrc(img.imageUrl) ? img.imageUrl : '',
    }))
    .filter((img) => img.safeUrl.length > 0);

  const isSingle = validImages.length === 1;
  const trackDuration = Math.max(16, validImages.length * 7);

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Dual Balance Display (USDT + BDT) */}
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 text-white shadow-2xl shadow-blue-950/20 border border-white/10">
        <img
          src={HERO_BANNER_IMAGE}
          alt="TASK WINNER balance backdrop"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/95 via-blue-950/80 to-indigo-950/60" />

        <div className="relative z-10 p-6 sm:p-9 lg:p-11">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <p className="text-sm font-medium text-blue-200/95">
              {t.home.welcomeBack}, {displayName}
            </p>
            <div
              className="inline-flex items-center p-1 rounded-xl bg-white/10 backdrop-blur-md border border-white/15"
              role="group"
              aria-label="Currency"
            >
              <button
                type="button"
                onClick={() => onChangeCurrency('usdt')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  currency === 'usdt'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                USDT
              </button>
              <button
                type="button"
                onClick={() => onChangeCurrency('bdt')}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  currency === 'bdt'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                BDT ৳
              </button>
            </div>
          </div>

          <p className="text-xs font-semibold text-slate-300 mb-1.5">{t.home.totalBalance}</p>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight tabular-nums text-white leading-none">
            {currency === 'usdt' ? formatUsdt(balance) : formatBdt(balance, bdtRate)}
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 text-sm font-semibold text-blue-100 tabular-nums">
              <span className="text-xs text-slate-300">≈</span>
              {currency === 'usdt' ? formatBdt(balance, bdtRate) : formatUsdt(balance)}
            </span>
            <span className="text-[11px] font-medium text-slate-300/90 tabular-nums">
              1 USDT = ৳{bdtRate}
            </span>
          </div>
        </div>
      </section>

      {/* My Teams Quick Card (above scrolling banners) */}
      <button
        type="button"
        onClick={onOpenMyTeams}
        className="w-full text-left bg-white border border-slate-200/90 hover:border-blue-300 rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-4 shadow-sm hover:shadow-md transition-all cursor-pointer group"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-700 to-indigo-700 text-white flex items-center justify-center shrink-0 shadow-md shadow-blue-700/20">
            <Users className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-base font-bold text-slate-900 truncate">{t.profile.myTeams}</p>
            <p className="text-xs text-slate-600 truncate">
              {t.profile.commissionRate}: <span className="font-bold text-emerald-700">3%</span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums font-semibold text-slate-800">{teamCount}</span>{' '}
              {t.profile.teamMembers}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-xs font-bold text-blue-700 tabular-nums">
            {currency === 'usdt' ? formatUsdt(refEarnings) : formatBdt(refEarnings, bdtRate)}
          </span>
          <span className="w-9 h-9 rounded-xl bg-slate-100 group-hover:bg-blue-50 text-slate-600 group-hover:text-blue-700 flex items-center justify-center transition-colors">
            <ChevronRight className="w-5 h-5" />
          </span>
        </div>
      </button>

      {/* Auto-Scrolling Image Banner */}
      <section className="marquee-wrapper overflow-hidden rounded-3xl" aria-label={t.home.galleryTitle}>
        {validImages.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <ImageIcon className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">{t.home.noImages}</p>
            <p className="text-xs text-slate-500 mt-1">{t.home.noImagesHint}</p>
          </div>
        ) : isSingle ? (
          <div className="overflow-hidden rounded-3xl py-1">
            <figure className="animate-single-glide w-[88%] sm:w-[70%] md:w-[58%] lg:w-[48%] mx-auto bg-slate-950 rounded-3xl overflow-hidden shadow-lg shadow-slate-900/10 border border-slate-200/70">
              <div className="relative aspect-[16/9] overflow-hidden">
                <img
                  src={validImages[0].safeUrl}
                  alt={validImages[0].caption || t.brand}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {validImages[0].caption && (
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent px-4 py-3 text-sm font-semibold text-white">
                    {validImages[0].caption}
                  </figcaption>
                )}
              </div>
            </figure>
          </div>
        ) : (
          <div
            className="animate-marquee gap-4 py-1"
            style={{ ['--marquee-duration' as string]: `${trackDuration}s` }}
          >
            {[0, 1].map((dup) => (
              <div key={dup} className="flex shrink-0 gap-4 pr-4" aria-hidden={dup === 1}>
                {validImages.map((img) => (
                  <figure
                    key={`${dup}-${img.id}`}
                    className="w-[78vw] sm:w-[380px] lg:w-[440px] shrink-0 bg-slate-950 rounded-3xl overflow-hidden shadow-lg shadow-slate-900/10 border border-slate-200/70"
                  >
                    <div className="relative aspect-[16/9] overflow-hidden">
                      <img
                        src={img.safeUrl}
                        alt={img.caption || t.brand}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {img.caption && (
                        <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent px-4 py-3 text-sm font-semibold text-white">
                          {img.caption}
                        </figcaption>
                      )}
                    </div>
                  </figure>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
