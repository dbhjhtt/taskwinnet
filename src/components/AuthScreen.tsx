import { useState } from 'react';
import {
  sendEmailVerification,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { Check, Loader2, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { HERO_BANNER_IMAGE } from '../lib/assets';
import type { Language } from '../lib/types';
import { getTranslations } from '../lib/i18n';
import { BrandLogo } from './BrandLogo';

interface AuthScreenProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

function mapAuthError(err: unknown, lang: Language): string {
  const t = getTranslations(lang);
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return lang === 'bn' ? 'সাইন-ইন উইন্ডো বন্ধ করা হয়েছে।' : 'Sign-in popup was closed.';
  }
  if (code === 'auth/popup-blocked') {
    return lang === 'bn'
      ? 'ব্রাউজার পপআপ ব্লক করেছে। পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।'
      : 'Your browser blocked the sign-in popup. Please allow popups and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return lang === 'bn'
      ? 'ইন্টারনেট সংযোগে সমস্যা হচ্ছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
      : 'Network error. Please check your connection and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return lang === 'bn'
      ? `এই ডোমেইন (${host}) Firebase Authorized domains-এ যুক্ত করা নেই।`
      : `This domain (${host}) is not added to Firebase Authorized domains yet.`;
  }
  if (code === 'auth/too-many-requests') {
    return lang === 'bn'
      ? 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।'
      : 'Too many attempts. Please wait a moment and try again.';
  }
  return (err instanceof Error && err.message) || t.common.errorGeneric;
}

export function AuthScreen({ lang, onChangeLang, onNotify }: AuthScreenProps) {
  const t = getTranslations(lang);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [hasReferral] = useState(() => {
    try {
      const ref =
        new URLSearchParams(window.location.search).get('ref') ||
        sessionStorage.getItem('task_winner_pending_ref') ||
        localStorage.getItem('task_winner_pending_ref') ||
        '';
      return /^[a-zA-Z0-9_-]{4,128}$/.test(ref.trim());
    } catch {
      return false;
    }
  });
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onNotify(
        mode === 'register'
          ? lang === 'bn'
            ? 'Google দিয়ে সফলভাবে অ্যাকাউন্ট তৈরি/লগইন হয়েছে।'
            : 'Account ready! Signed in with Google.'
          : lang === 'bn'
          ? 'সফলভাবে লগইন হয়েছে।'
          : 'Signed in successfully.',
        'success'
      );
    } catch (err) {
      setError(mapAuthError(err, lang));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12">
      {/* Left Hero Panel (Desktop) */}
      <div className="relative hidden lg:flex lg:col-span-6 bg-slate-950 text-white flex-col justify-between p-12 overflow-hidden">
        <img
          src={HERO_BANNER_IMAGE}
          alt="TASK WINNER digital finance background"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/95 via-blue-950/75 to-indigo-950/60" />

        <div className="relative z-10">
          <BrandLogo inverted size="lg" />
        </div>

        <div className="relative z-10 max-w-lg">
          <h1 className="text-4xl font-bold tracking-tight leading-tight text-white [text-wrap:balance] mb-4">
            {t.auth.tagline}
          </h1>
          <p className="text-base text-slate-300 leading-relaxed mb-8">
            {t.auth.subTagline}
          </p>
          <div className="space-y-3 border-t border-white/15 pt-6">
            {[t.auth.trustPoint1, t.auth.trustPoint2, t.auth.trustPoint3].map((point) => (
              <div key={point} className="flex items-start gap-3 text-sm text-slate-200">
                <Check className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                <span>{point}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          © {new Date().getFullYear()} TASK WINNER
        </p>
      </div>

      {/* Right Google Sign-In & Registration with Login / Register Tabs */}
      <div className="lg:col-span-6 flex flex-col min-h-screen bg-gradient-to-b from-slate-50 via-white to-blue-50/40">
        <div className="flex items-center justify-between px-5 sm:px-8 h-16">
          <div className="lg:hidden">
            <BrandLogo />
          </div>
          <div className="hidden lg:block" />
          <div
            className="inline-flex items-center p-1 bg-slate-200/70 rounded-xl"
            role="group"
            aria-label="Language"
          >
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('bn')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                lang === 'bn' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center px-5 pb-12 pt-4">
          <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-3xl p-7 sm:p-9 shadow-xl shadow-slate-900/5 animate-fade-up space-y-6">
            {/* Login / Register Segmented Tabs */}
            <div
              className="grid grid-cols-2 p-1 bg-slate-100 border border-slate-200/70 rounded-2xl"
              role="tablist"
              aria-label="Account access mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`min-h-[42px] rounded-xl text-sm font-bold transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.auth.tabLogin}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`min-h-[42px] rounded-xl text-sm font-bold transition-all cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.auth.tabRegister}
              </button>
            </div>

            <div className="text-center space-y-2">
              <div className="flex justify-center mb-2 lg:hidden">
                <BrandLogo size="lg" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {mode === 'login'
                  ? lang === 'bn'
                    ? 'আপনার Google অ্যাকাউন্ট দিয়ে দ্রুত ও নিরাপদে লগইন করুন।'
                    : 'Sign in quickly and securely with your Google account.'
                  : lang === 'bn'
                  ? 'নতুন অ্যাকাউন্ট তৈরি করতে আপনার Google অ্যাকাউন্ট দিয়ে চালিয়ে যান।'
                  : 'Create your new account instantly using your Google account.'}
              </p>
            </div>

            {hasReferral && (
              <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-semibold">
                <Users className="w-4 h-4 text-blue-700 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? 'আপনাকে একটি রেফার লিংকের মাধ্যমে আমন্ত্রণ জানানো হয়েছে! Google দিয়ে চালিয়ে যান।'
                    : 'You were invited via a referral link! Continue with Google to join.'}
                </span>
              </div>
            )}

            {error && (
              <div className="px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium leading-relaxed">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={googleLoading}
              className="w-full min-h-[54px] flex items-center justify-center gap-3 px-5 py-3.5 rounded-2xl bg-slate-950 hover:bg-blue-700 disabled:opacity-60 text-white text-sm sm:text-base font-bold shadow-lg shadow-slate-900/15 transition-all cursor-pointer"
            >
              {googleLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 2.9 14.6 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-2H12z"
                  />
                </svg>
              )}
              <span>
                {mode === 'login'
                  ? t.auth.googleBtn
                  : lang === 'bn'
                  ? 'Google দিয়ে রেজিস্ট্রেশন করুন'
                  : 'Continue with Google'}
              </span>
            </button>

            <div className="text-center text-xs text-slate-500">
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className="font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  {lang === 'bn'
                    ? 'অ্যাকাউন্ট নেই? রেজিস্ট্রেশন করুন'
                    : "New here? Create an account"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className="font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                >
                  {lang === 'bn'
                    ? 'ইতোমধ্যে অ্যাকাউন্ট আছে? লগইন করুন'
                    : 'Already have an account? Sign in'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface EmailVerificationBannerProps {
  user: User;
  lang: Language;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function EmailVerificationBanner({
  user,
  lang,
  onRefresh,
  onNotify,
}: EmailVerificationBannerProps) {
  const t = getTranslations(lang);
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);

  const handleResend = async () => {
    setSending(true);
    try {
      await sendEmailVerification(user);
      onNotify(t.auth.resentSuccess, 'success');
    } catch (err) {
      onNotify(mapAuthError(err, lang), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleCheck = async () => {
    setChecking(true);
    try {
      await onRefresh();
      if (!auth.currentUser?.emailVerified) {
        onNotify(t.auth.stillUnverified, 'info');
      } else {
        onNotify(t.profile.emailVerified, 'success');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="mb-6 bg-white border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-slate-900">{t.auth.verifyTitle}</p>
          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
            {t.home.verifyReminder}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleResend}
          disabled={sending}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          {sending ? t.common.loading : t.auth.resendBtn}
        </button>
        <button
          type="button"
          onClick={handleCheck}
          disabled={checking}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          {t.profile.refreshVerifyBtn}
        </button>
        <button
          type="button"
          onClick={() => void signOut(auth)}
          className="px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer whitespace-nowrap"
        >
          {t.auth.signOut}
        </button>
      </div>
    </div>
  );
}
