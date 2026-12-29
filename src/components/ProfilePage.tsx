import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile as updateAuthProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  UserPen,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isBootstrapAdminEmail,
  OperationType,
} from '../lib/firebase';
import { formatCurrency, formatDate, getInitials, isValidHttpsUrl } from '../lib/format';
import { getTranslations } from '../lib/i18n';
import {
  LIMITS,
  type Language,
  type ReferralRecord,
  type TransactionRecord,
  type UserProfile,
  type Wallet,
} from '../lib/types';

interface ProfilePageProps {
  user: User;
  profile: UserProfile | null;
  wallet: Wallet | null;
  teamMembers: ReferralRecord[];
  myReferrerRecord: ReferralRecord | null;
  transactions: TransactionRecord[];
  isAdmin: boolean;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onRefreshAuth: () => Promise<void>;
  onOpenAdmin: () => void;
  onAdminVerifyChange?: (inProgress: boolean) => void;
  initialView?: 'profile' | 'teams';
  initialViewKey?: number;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ProfilePage({
  user,
  profile,
  wallet,
  teamMembers,
  myReferrerRecord,
  transactions,
  isAdmin,
  lang,
  onChangeLang,
  onRefreshAuth,
  onOpenAdmin,
  onAdminVerifyChange,
  initialView,
  initialViewKey,
  onNotify,
}: ProfilePageProps) {
  const t = getTranslations(lang);
  const [view, setView] = useState<'profile' | 'teams'>(initialView || 'profile');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (initialView) {
      setView(initialView);
    }
  }, [initialView, initialViewKey]);
  const [editOpen, setEditOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  const [fullName, setFullName] = useState(profile?.fullName || user.displayName || '');
  const [photoUrl, setPhotoUrl] = useState(profile?.photoUrl || user.photoURL || '');
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState('');

  const [referrerInput, setReferrerInput] = useState('');
  const [refLoading, setRefLoading] = useState(false);
  const [refError, setRefError] = useState('');

  const [sendingVerify, setSendingVerify] = useState(false);
  const [refreshingVerify, setRefreshingVerify] = useState(false);

  // Hidden triple-click Admin Access trigger state
  const verifyClickCountRef = useRef(0);
  const verifyClickTimerRef = useRef<number | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminAuthLoading, setAdminAuthLoading] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState('');

  const isPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  const avatarSrc = profile?.photoUrl || user.photoURL || '';
  const displayName = profile?.fullName || user.displayName || t.brand;
  const referralLink = `${window.location.origin}${window.location.pathname}?ref=${user.uid}`;
  const referralTransactions = transactions.filter((tx) => tx.type === 'referral_commission');

  const handleCopy = async (text: string, kind: 'id' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === 'id') {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      onNotify(text, 'info');
    }
  };

  const openEditModal = () => {
    setFullName(profile?.fullName || user.displayName || '');
    setPhotoUrl(profile?.photoUrl || user.photoURL || '');
    setEditError('');
    setEditOpen(true);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setEditError('');
    const cleanName = fullName.trim();
    const cleanUrl = photoUrl.trim();
    if (!cleanName) {
      setEditError(t.auth.nameRequired);
      return;
    }
    if (!isValidHttpsUrl(cleanUrl)) {
      setEditError(t.tasks.invalidProofUrl);
      return;
    }

    setEditLoading(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        fullName: cleanName.slice(0, LIMITS.fullNameMax),
        photoUrl: cleanUrl.slice(0, LIMITS.urlMax),
        updatedAt: serverTimestamp(),
      });
      await updateAuthProfile(user, {
        displayName: cleanName.slice(0, LIMITS.fullNameMax),
        photoURL: cleanUrl || null,
      });
      setEditOpen(false);
      onNotify(t.profile.profileUpdated, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setEditLoading(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (newPassword.length < 6) {
      setPwError(t.auth.passwordShort);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError(t.auth.passwordsMismatch);
      return;
    }
    if (!user.email) return;

    setPwLoading(true);
    try {
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordOpen(false);
      onNotify(t.profile.passwordUpdated, 'success');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setPwLoading(false);
    }
  };

  const extractReferralUid = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      if (trimmed.includes('ref=')) {
        const parsed = new URL(
          trimmed.startsWith('http') ? trimmed : `https://example.com/${trimmed.replace(/^\/+/, '')}`
        );
        return (parsed.searchParams.get('ref') || '').trim();
      }
    } catch {
      const match = trimmed.match(/[?&]ref=([a-zA-Z0-9_-]{1,128})/);
      if (match) return match[1];
    }
    return trimmed;
  };

  const handleBindReferrer = async (e: FormEvent) => {
    e.preventDefault();
    setRefError('');
    const cleanRefId = extractReferralUid(referrerInput);
    if (!cleanRefId || !/^[a-zA-Z0-9_-]+$/.test(cleanRefId) || cleanRefId.length > 128) {
      setRefError(t.profile.referrerInvalid);
      return;
    }
    if (cleanRefId === user.uid) {
      setRefError(t.profile.referrerSelfError);
      return;
    }

    setRefLoading(true);
    try {
      await setDoc(doc(db, 'referrals', user.uid), {
        referredUid: user.uid,
        referredName: displayName.slice(0, LIMITS.fullNameMax),
        referrerId: cleanRefId,
        commissionEarned: 0,
        createdAt: serverTimestamp(),
      });
      setReferrerInput('');
      onNotify(t.profile.referrerApplied, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `referrals/${user.uid}`);
    } finally {
      setRefLoading(false);
    }
  };

  const handleSendVerify = async () => {
    setSendingVerify(true);
    try {
      await sendEmailVerification(user);
      onNotify(t.auth.resentSuccess, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.common.errorGeneric, 'error');
    } finally {
      setSendingVerify(false);
    }
  };

  const handleRefreshVerify = async () => {
    setRefreshingVerify(true);
    try {
      await onRefreshAuth();
      onNotify(
        auth.currentUser?.emailVerified ? t.profile.emailVerified : t.auth.stillUnverified,
        auth.currentUser?.emailVerified ? 'success' : 'info'
      );
    } finally {
      setRefreshingVerify(false);
    }
  };

  const handleHiddenVerifyTap = () => {
    verifyClickCountRef.current += 1;
    if (verifyClickTimerRef.current) {
      window.clearTimeout(verifyClickTimerRef.current);
    }
    if (verifyClickCountRef.current >= 3) {
      verifyClickCountRef.current = 0;
      setAdminAuthError('');
      setAdminModalOpen(true);
      return;
    }
    verifyClickTimerRef.current = window.setTimeout(() => {
      verifyClickCountRef.current = 0;
    }, 2500);
  };

  const verifyAdminPrivilege = async (targetUser: User): Promise<'ok' | 'unverified' | 'denied'> => {
    await targetUser.reload();
    await targetUser.getIdToken(true);
    if (!targetUser.emailVerified) return 'unverified';
    const emailLower = (targetUser.email || '').trim().toLowerCase();
    if (isBootstrapAdminEmail(emailLower)) return 'ok';
    if (emailLower) {
      try {
        const emailSnap = await getDoc(doc(db, 'admins', emailLower));
        if (emailSnap.exists()) return 'ok';
      } catch {
        // continue
      }
    }
    try {
      const uidSnap = await getDoc(doc(db, 'admins', targetUser.uid));
      if (uidSnap.exists()) return 'ok';
    } catch {
      // ignore
    }
    return 'denied';
  };

  const handleAdminGoogleLogin = async () => {
    setAdminAuthError('');
    setAdminAuthLoading(true);
    onAdminVerifyChange?.(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const status = await verifyAdminPrivilege(cred.user);
      if (status === 'unverified') {
        setAdminAuthError(t.profile.adminAuthVerifyFirst);
        return;
      }
      if (status === 'denied') {
        const triedEmail = cred.user.email || '';
        setAdminAuthError(
          triedEmail
            ? `${t.profile.adminAuthNotAuthorized} (${triedEmail})`
            : t.profile.adminAuthNotAuthorized
        );
        return;
      }
      await onRefreshAuth();
      setAdminModalOpen(false);
      onOpenAdmin();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAdminAuthError(lang === 'bn' ? 'সাইন-ইন উইন্ডো বন্ধ করা হয়েছে।' : 'Sign-in popup was closed.');
      } else {
        setAdminAuthError(err instanceof Error ? err.message : t.common.errorGeneric);
      }
    } finally {
      onAdminVerifyChange?.(false);
      setAdminAuthLoading(false);
    }
  };

  // --- MY TEAMS VIEW (3% Referral Commission) ---
  if (view === 'teams') {
    return (
      <div className="space-y-6 animate-fade-up max-w-3xl">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setView('profile')}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer"
            aria-label={t.common.close}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {t.profile.myTeams}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">{t.profile.myTeamsSubtitle}</p>
          </div>
        </div>

        {/* Team KPI Summary */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-slate-950 text-white rounded-2xl p-5">
            <p className="text-xs text-blue-200">{t.profile.commissionRate}</p>
            <p className="text-3xl font-bold tabular-nums mt-1">3%</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">{t.profile.teamMembers}</p>
            <p className="text-3xl font-bold text-slate-900 tabular-nums mt-1">
              {teamMembers.length}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">{t.profile.referralEarnings}</p>
            <p className="text-3xl font-bold text-emerald-700 tabular-nums mt-1">
              {formatCurrency(wallet?.referralEarnings ?? 0)}
            </p>
          </div>
        </section>

        {/* Share Referral Link ONLY (no separate Referral ID box) */}
        <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div>
            <p className="text-xs font-bold text-slate-700 mb-2">{t.profile.referralLink}</p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={referralLink}
                className="flex-1 min-h-[44px] px-4 rounded-2xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCopy(referralLink, 'link')}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 sm:px-5 rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-800 hover:to-indigo-800 text-white text-xs font-bold shadow-md shadow-blue-700/20 cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? t.profile.copied : t.profile.copyLink}
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            {myReferrerRecord ? (
              <p className="text-xs text-slate-600">
                {t.profile.referredByLabel}:{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {myReferrerRecord.referrerId}
                </span>
              </p>
            ) : (
              <form onSubmit={handleBindReferrer} className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">{t.profile.enterReferrerTitle}</p>
                {refError && <p className="text-xs text-red-600 font-medium">{refError}</p>}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={referrerInput}
                    onChange={(e) => setReferrerInput(e.target.value)}
                    placeholder={t.profile.enterReferrerPlaceholder}
                    className="flex-1 min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={refLoading}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {refLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {t.profile.bindReferrerBtn}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* Team Members List */}
        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">{t.profile.teamMembers}</h2>
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {teamMembers.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-semibold text-slate-900">{t.profile.noMembers}</p>
                <p className="text-xs text-slate-500 mt-1">{t.profile.noMembersHint}</p>
              </div>
            ) : (
              teamMembers.map((member) => (
                <div
                  key={member.referredUid}
                  className="p-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {member.referredName}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {t.profile.joinedTeam}: {formatDate(member.createdAt, lang)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-slate-500">{t.profile.earnedFromMember}</p>
                    <p className="text-sm font-bold text-emerald-700 tabular-nums">
                      +{formatCurrency(member.commissionEarned || 0)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Referral Commission History */}
        {referralTransactions.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">{t.wallet.transactions}</h2>
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {referralTransactions.map((tx) => (
                <div key={tx.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {tx.description}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {formatDate(tx.createdAt, lang, true)}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-emerald-700 tabular-nums shrink-0">
                    +{formatCurrency(tx.amount)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          {t.profile.title}
        </h1>
        <p className="text-sm text-slate-600 mt-1">{t.profile.subtitle}</p>
      </div>

      {/* Identity Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {avatarSrc && isValidHttpsUrl(avatarSrc) ? (
            <img
              src={avatarSrc}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-2xl object-cover bg-slate-100 shrink-0"
            />
          ) : (
            <div className="w-20 h-20 rounded-2xl bg-slate-900 text-white text-2xl font-bold flex items-center justify-center shrink-0">
              {getInitials(displayName)}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-xl font-bold text-slate-900 truncate">{displayName}</h2>
            <p className="text-sm text-slate-600 break-all">{user.email}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
              <span
                onClick={handleHiddenVerifyTap}
                className={`inline-flex items-center gap-1 font-semibold select-none cursor-default ${
                  user.emailVerified ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {user.emailVerified ? t.profile.emailVerified : t.profile.emailUnverified}
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  wallet?.membershipActive ? 'text-blue-700' : 'text-slate-600'
                }`}
              >
                <Crown className="w-3.5 h-3.5" />
                {wallet?.membershipActive ? t.profile.membershipActive : t.profile.membershipInactive}
              </span>
            </div>
          </div>
        </div>

        {!user.emailVerified && (
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSendVerify}
              disabled={sendingVerify}
              className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {sendingVerify ? t.common.loading : t.profile.verifyEmailBtn}
            </button>
            <button
              type="button"
              onClick={handleRefreshVerify}
              disabled={refreshingVerify}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingVerify ? 'animate-spin' : ''}`} />
              {t.profile.refreshVerifyBtn}
            </button>
          </div>
        )}

        <dl className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-xs font-medium text-slate-500">{t.profile.userId}</dt>
            <dd className="mt-1 flex items-center gap-2">
              <span className="font-mono text-xs text-slate-900 truncate">{user.uid}</span>
              <button
                type="button"
                onClick={() => void handleCopy(user.uid, 'id')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer shrink-0"
              >
                {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId ? t.profile.copied : t.profile.copy}
              </button>
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium text-slate-500">{t.profile.joined}</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
              {formatDate(profile?.createdAt, lang)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Actions */}
      <section className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
        <button
          type="button"
          onClick={() => setView('teams')}
          className="w-full min-h-[58px] px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-blue-50/70 transition-colors cursor-pointer text-left"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-900">
            <Users className="w-4 h-4 text-blue-700" />
            {t.profile.myTeams}
          </span>
          <span className="text-xs font-semibold text-blue-700 tabular-nums">
            3% · {teamMembers.length} · {formatCurrency(wallet?.referralEarnings ?? 0)}
          </span>
        </button>

        <button
          type="button"
          onClick={openEditModal}
          className="w-full min-h-[56px] px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors cursor-pointer text-left"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-900">
            <UserPen className="w-4 h-4 text-slate-500" />
            {t.profile.editProfile}
          </span>
          <span className="text-xs text-slate-500">{displayName}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPwError('');
            setPasswordOpen(true);
          }}
          className="w-full min-h-[56px] px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors cursor-pointer text-left"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-900">
            <KeyRound className="w-4 h-4 text-slate-500" />
            {t.profile.changePassword}
          </span>
          <span className="text-xs text-slate-500">
            {isPasswordProvider ? '••••••' : 'Google'}
          </span>
        </button>

        <div className="min-h-[56px] px-5 py-3.5 flex items-center justify-between gap-4">
          <span className="text-sm font-semibold text-slate-900">{t.profile.language}</span>
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('bn')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                lang === 'bn' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void signOut(auth)}
          className="w-full min-h-[56px] px-5 py-3.5 flex items-center gap-3 hover:bg-red-50 transition-colors cursor-pointer text-left text-sm font-semibold text-red-700"
        >
          <LogOut className="w-4 h-4" />
          {t.profile.logout}
        </button>
      </section>

      {/* Quiet Account Verification Status Footer (hidden 3-tap entry) */}
      <div className="pt-2 flex justify-center">
        <span
          onClick={handleHiddenVerifyTap}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-400 select-none cursor-default"
        >
          <CheckCircle2 className={`w-3.5 h-3.5 ${user.emailVerified ? 'text-emerald-600' : 'text-amber-500'}`} />
          <span>{user.emailVerified ? t.profile.emailVerified : t.profile.emailUnverified}</span>
        </span>
      </div>

      {/* Edit Profile Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveProfile}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{t.profile.editProfile}</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editError && (
              <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {editError}
              </div>
            )}

            <div>
              <label htmlFor="edit-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.auth.fullName}
              </label>
              <input
                id="edit-name"
                type="text"
                required
                maxLength={LIMITS.fullNameMax}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="edit-photo" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t.profile.avatarUrl}
              </label>
              <input
                id="edit-photo"
                type="url"
                maxLength={LIMITS.urlMax}
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={editLoading}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {editLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {t.profile.saveChanges}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Change Password Modal */}
      {passwordOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl animate-fade-up">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{t.profile.changePassword}</h2>
              <button
                type="button"
                onClick={() => setPasswordOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isPasswordProvider ? (
              <div className="space-y-4">
                <p className="text-sm text-slate-600 leading-relaxed">
                  {t.profile.googlePasswordNote}
                </p>
                <button
                  type="button"
                  onClick={() => setPasswordOpen(false)}
                  className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer"
                >
                  {t.common.close}
                </button>
              </div>
            ) : (
              <form onSubmit={handleChangePassword} className="space-y-4">
                {pwError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                    {pwError}
                  </div>
                )}

                <div>
                  <label htmlFor="pw-curr" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.profile.currentPassword}
                  </label>
                  <input
                    id="pw-curr"
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="pw-new" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.profile.newPassword}
                  </label>
                  <input
                    id="pw-new"
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="pw-conf" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.profile.confirmNewPassword}
                  </label>
                  <input
                    id="pw-conf"
                    type="password"
                    required
                    minLength={6}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setPasswordOpen(false)}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={pwLoading}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {pwLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    {t.profile.updatePasswordBtn}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Hidden Admin Access Modal */}
      {adminModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-2xl animate-fade-up">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">{t.profile.adminAuthTitle}</h2>
                  <p className="text-[11px] text-slate-500">{t.profile.adminAuthSubtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {adminAuthError && (
              <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium break-words">
                {adminAuthError}
              </div>
            )}

            <button
              type="button"
              disabled={adminAuthLoading}
              onClick={() => void handleAdminGoogleLogin()}
              className="w-full min-h-[50px] inline-flex items-center justify-center gap-3 px-4 py-3 rounded-2xl bg-slate-950 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-slate-900/15 transition-all cursor-pointer"
            >
              {adminAuthLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 2.9 14.6 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-2H12z"
                  />
                </svg>
              )}
              <span>{t.profile.adminAuthGoogle}</span>
            </button>

            <p className="text-[11px] text-center text-slate-500 leading-relaxed">
              {t.profile.adminAuthNote}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
