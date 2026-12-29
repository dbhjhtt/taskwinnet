/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Home,
  ListChecks,
  Loader2,
  User as UserIcon,
  Wallet as WalletIcon,
} from 'lucide-react';
import {
  auth,
  db,
  isBootstrapAdminEmail,
} from './lib/firebase';
import {
  getInitials,
  getTimestampMillis,
  isValidHttpsUrl,
  roundMoney,
} from './lib/format';
import { getTranslations } from './lib/i18n';
import {
  DEFAULT_BDT_RATE,
  LIMITS,
  type DepositRequest,
  type DisplayCurrency,
  type HomeImage,
  type Language,
  type MembershipRequest,
  type NavTab,
  type PlatformSettings,
  type ReferralRecord,
  type Task,
  type TaskSubmission,
  type TransactionRecord,
  type UserProfile,
  type Wallet,
  type WithdrawalRequest,
} from './lib/types';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthScreen, EmailVerificationBanner } from './components/AuthScreen';
import { BrandLogo } from './components/BrandLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomePage } from './components/HomePage';
import { ProfilePage } from './components/ProfilePage';
import { TasksPage } from './components/TasksPage';
import { Toast, type ToastMessage, type ToastTone } from './components/Toast';
import { WalletPage } from './components/WalletPage';

const LANG_STORAGE_KEY = 'task_winner_lang';
const CURRENCY_STORAGE_KEY = 'task_winner_currency';
const REF_STORAGE_KEY = 'task_winner_pending_ref';
const ACTIVE_TAB_STORAGE_KEY = 'task_winner_active_tab';
const LAST_UID_STORAGE_KEY = 'task_winner_last_uid';
const TASKS_TIER_STORAGE_KEY = 'task_winner_tasks_tier';
const TASKS_HOLD_STORAGE_KEY = 'task_winner_tasks_hold';

function isValidNavTab(value: string | null | undefined): value is NavTab {
  return value === 'home' || value === 'tasks' || value === 'wallet' || value === 'profile';
}

function readStoredTab(): NavTab {
  try {
    const hashTab = window.location.hash.replace(/^#/, '').trim().toLowerCase();
    if (isValidNavTab(hashTab)) return hashTab;
  } catch {
    // ignore hash errors
  }
  try {
    const saved = sessionStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
    if (isValidNavTab(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return 'home';
}

function persistTab(next: NavTab, push = false): void {
  try {
    sessionStorage.setItem(ACTIVE_TAB_STORAGE_KEY, next);
  } catch {
    // ignore storage errors
  }
  try {
    const nextUrl = `${window.location.pathname}${window.location.search}#${next}`;
    if (push) {
      window.history.pushState({ twTab: next }, '', nextUrl);
    } else {
      window.history.replaceState(
        window.history.state && typeof window.history.state === 'object'
          ? { ...window.history.state, twTab: next }
          : { twTab: next },
        '',
        nextUrl
      );
    }
  } catch {
    // ignore history errors
  }
}

function clearTaskSessionState(): void {
  try {
    sessionStorage.removeItem(TASKS_TIER_STORAGE_KEY);
    sessionStorage.removeItem(TASKS_HOLD_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function TaskWinnerApp() {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });
  const [currency, setCurrency] = useState<DisplayCurrency>(() => {
    try {
      const saved = localStorage.getItem(CURRENCY_STORAGE_KEY);
      return saved === 'bdt' ? 'bdt' : 'usdt';
    } catch {
      return 'usdt';
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [profileReadyUid, setProfileReadyUid] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>(() => readStoredTab());
  const [showAdmin, setShowAdmin] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [walletJump, setWalletJump] = useState<{ tab: 'overview' | 'deposit' | 'withdraw'; key: number } | null>(null);
  const [profileJump, setProfileJump] = useState<{ view: 'profile' | 'teams'; key: number } | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [homeImages, setHomeImages] = useState<HomeImage[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [membershipRequests, setMembershipRequests] = useState<MembershipRequest[]>([]);
  const [teamMembers, setTeamMembers] = useState<ReferralRecord[]>([]);
  const [myReferrerRecord, setMyReferrerRecord] = useState<ReferralRecord | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const langRef = useRef<Language>(lang);
  langRef.current = lang;
  const prevUidRef = useRef<string | null>(null);
  const adminVerifyInProgressRef = useRef<boolean>(false);
  const selectedTaskRef = useRef<Task | null>(null);
  selectedTaskRef.current = selectedTask;
  const activeTabRef = useRef<NavTab>(activeTab);
  activeTabRef.current = activeTab;

  const t = getTranslations(lang);

  // Capture ?ref=REFERRER_UID from URL on initial load into both localStorage and sessionStorage
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const refParam = params.get('ref')?.trim();
      if (refParam && /^[a-zA-Z0-9_-]{1,128}$/.test(refParam)) {
        sessionStorage.setItem(REF_STORAGE_KEY, refParam);
        localStorage.setItem(REF_STORAGE_KEY, refParam);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  const handleChangeCurrency = useCallback((next: DisplayCurrency) => {
    setCurrency(next);
    try {
      localStorage.setItem(CURRENCY_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const navigateTab = useCallback((next: NavTab) => {
    setActiveTab(next);
    persistTab(next);
  }, []);

  const handleSelectTask = useCallback((task: Task | null) => {
    if (task) {
      try {
        const nextUrl = `${window.location.pathname}${window.location.search}#tasks`;
        const currentState =
          window.history.state && typeof window.history.state === 'object'
            ? (window.history.state as { twModal?: string })
            : null;
        if (currentState?.twModal !== task.id) {
          window.history.pushState({ twTab: 'tasks', twModal: task.id }, '', nextUrl);
        }
        sessionStorage.setItem(ACTIVE_TAB_STORAGE_KEY, 'tasks');
      } catch {
        // ignore history/storage errors
      }
      setActiveTab('tasks');
      setSelectedTask(task);
    } else {
      setSelectedTask(null);
      try {
        const currentState =
          window.history.state && typeof window.history.state === 'object'
            ? (window.history.state as { twModal?: string })
            : null;
        if (currentState?.twModal) {
          const tab = activeTabRef.current;
          window.history.replaceState(
            { twTab: tab },
            '',
            `${window.location.pathname}${window.location.search}#${tab}`
          );
        }
      } catch {
        // ignore history errors
      }
    }
  }, []);

  // Keep browser/phone Back button inside Tasks when closing a task modal or returning to a hash tab
  useEffect(() => {
    const onPopState = () => {
      if (selectedTaskRef.current) {
        setSelectedTask(null);
        setActiveTab('tasks');
        persistTab('tasks');
        return;
      }
      const hashTab = window.location.hash.replace(/^#/, '').trim().toLowerCase();
      if (isValidNavTab(hashTab)) {
        setActiveTab(hashTab);
        try {
          sessionStorage.setItem(ACTIVE_TAB_STORAGE_KEY, hashTab);
        } catch {
          // ignore storage errors
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleChangeLang = useCallback(
    (next: Language) => {
      setLang(next);
      if (user) {
        updateDoc(doc(db, 'users', user.uid), {
          language: next,
          updatedAt: serverTimestamp(),
        }).catch(() => {
          // non-blocking preference sync
        });
      }
    },
    [user]
  );

  // Sync Firebase Auth state & provision new user / wallet / referral link
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        prevUidRef.current = null;
        setUser(null);
        setProfileReadyUid(null);
        setIsAdmin(false);
        setProfile(null);
        setWallet(null);
        setHomeImages([]);
        setTasks([]);
        setSubmissions([]);
        setTransactions([]);
        setWithdrawals([]);
        setDeposits([]);
        setMembershipRequests([]);
        setTeamMembers([]);
        setMyReferrerRecord(null);
        setSettings(null);
        setShowAdmin(false);
        setActiveTab('home');
        setProfileJump(null);
        setWalletJump(null);
        setSelectedTask(null);
        clearTaskSessionState();
        try {
          sessionStorage.removeItem(LAST_UID_STORAGE_KEY);
          sessionStorage.removeItem(ACTIVE_TAB_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        persistTab('home');
        setAuthReady(true);
        return;
      }

      const isAccountSwitch = prevUidRef.current !== nextUser.uid;
      if (isAccountSwitch) {
        let storedUid: string | null = null;
        try {
          storedUid = sessionStorage.getItem(LAST_UID_STORAGE_KEY);
        } catch {
          storedUid = null;
        }
        const isSameSessionReload = storedUid === nextUser.uid;

        prevUidRef.current = nextUser.uid;
        try {
          sessionStorage.setItem(LAST_UID_STORAGE_KEY, nextUser.uid);
        } catch {
          // ignore storage errors
        }
        setProfileReadyUid(null);
        setProfile(null);
        setWallet(null);
        setSubmissions([]);
        setTransactions([]);
        setWithdrawals([]);
        setDeposits([]);
        setMembershipRequests([]);
        setTeamMembers([]);
        setMyReferrerRecord(null);
        if (!adminVerifyInProgressRef.current) {
          if (isSameSessionReload) {
            const restored = readStoredTab();
            setActiveTab(restored);
            persistTab(restored);
          } else {
            clearTaskSessionState();
            setActiveTab('home');
            persistTab('home');
            setProfileJump(null);
            setWalletJump(null);
            setSelectedTask(null);
            setShowAdmin(false);
          }
        }
      }
      setUser(nextUser);

      try {
        const userRef = doc(db, 'users', nextUser.uid);
        const walletRef = doc(db, 'wallets', nextUser.uid);
        const [userSnap, walletSnap] = await Promise.all([getDoc(userRef), getDoc(walletRef)]);

        let pendingRef = '';
        try {
          const savedRef =
            sessionStorage.getItem(REF_STORAGE_KEY) ||
            localStorage.getItem(REF_STORAGE_KEY) ||
            '';
          if (savedRef && savedRef !== nextUser.uid && /^[a-zA-Z0-9_-]{1,128}$/.test(savedRef)) {
            pendingRef = savedRef;
          }
        } catch {
          pendingRef = '';
        }

        const fallbackName =
          nextUser.displayName?.trim() ||
          nextUser.email?.split('@')[0] ||
          'Task Winner User';
        const safeEmail = (nextUser.email || '').trim().toLowerCase();

        if (!userSnap.exists() && safeEmail.length >= 3) {
          const rawPhoto =
            nextUser.photoURL && isValidHttpsUrl(nextUser.photoURL) ? nextUser.photoURL : '';
          const safePhoto = rawPhoto.length <= LIMITS.urlMax ? rawPhoto : '';
          await setDoc(userRef, {
            uid: nextUser.uid,
            fullName: fallbackName.slice(0, LIMITS.fullNameMax),
            email: safeEmail.slice(0, 254),
            photoUrl: safePhoto,
            language: langRef.current,
            role: 'user',
            referredBy: pendingRef,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          // Auto-create immutable referral link if signed up via ?ref=
          if (pendingRef) {
            try {
              await setDoc(doc(db, 'referrals', nextUser.uid), {
                referredUid: nextUser.uid,
                referredName: fallbackName.slice(0, LIMITS.fullNameMax),
                referrerId: pendingRef,
                commissionEarned: 0,
                createdAt: serverTimestamp(),
              });
              sessionStorage.removeItem(REF_STORAGE_KEY);
              localStorage.removeItem(REF_STORAGE_KEY);
            } catch {
              // ignore if already linked or invalid referrer
            }
          }
        }

        if (!walletSnap.exists()) {
          await setDoc(walletRef, {
            userId: nextUser.uid,
            balance: 0,
            totalEarnings: 0,
            totalDeposited: 0,
            totalWithdrawn: 0,
            referralEarnings: 0,
            completedTasks: 0,
            membershipActive: false,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        console.warn('Account provisioning warning:', error);
      }

      const emailLower = (nextUser.email || '').trim().toLowerCase();
      let adminFlag =
        nextUser.emailVerified && isBootstrapAdminEmail(emailLower);
      if (!adminFlag && nextUser.emailVerified && emailLower) {
        try {
          const emailAdminSnap = await getDoc(doc(db, 'admins', emailLower));
          if (emailAdminSnap.exists()) adminFlag = true;
        } catch {
          // continue to legacy uid check
        }
      }
      if (!adminFlag && nextUser.emailVerified) {
        try {
          const uidAdminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
          if (uidAdminSnap.exists()) adminFlag = true;
        } catch {
          adminFlag = false;
        }
      }
      setIsAdmin(adminFlag);
      setProfileReadyUid(nextUser.uid);
      setAuthReady(true);
    });

    return unsub;
  }, []);

  // Subscribe to real-time Firestore collections only after user/wallet provisioning finishes
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid || profileReadyUid !== uid) return;

    const logListenerErr = (path: string) => (err: unknown) => {
      console.warn(`Firestore listener warning on ${path}:`, err);
    };

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) setProfile(snap.data() as UserProfile);
      },
      logListenerErr(`users/${uid}`)
    );

    const unsubWallet = onSnapshot(
      doc(db, 'wallets', uid),
      (snap) => {
        if (snap.exists()) setWallet(snap.data() as Wallet);
      },
      logListenerErr(`wallets/${uid}`)
    );

    const unsubImages = onSnapshot(
      query(collection(db, 'homeImages'), where('active', '==', true), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HomeImage, 'id'>) }));
        list.sort((a, b) => a.sortOrder - b.sortOrder || getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setHomeImages(list);
      },
      logListenerErr('homeImages')
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'tasks'), where('status', '==', 'active'), limit(80)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Task, 'id'>) }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setTasks(list);
      },
      logListenerErr('tasks')
    );

    const unsubSubs = onSnapshot(
      query(collection(db, 'submissions'), where('userId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TaskSubmission, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.submittedAt) - getTimestampMillis(a.submittedAt));
        setSubmissions(list);
      },
      logListenerErr('submissions')
    );

    const unsubTxs = onSnapshot(
      query(collection(db, 'transactions'), where('userId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TransactionRecord, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setTransactions(list);
      },
      logListenerErr('transactions')
    );

    const unsubWds = onSnapshot(
      query(collection(db, 'withdrawalRequests'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WithdrawalRequest, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setWithdrawals(list);
      },
      logListenerErr('withdrawalRequests')
    );

    const unsubDeps = onSnapshot(
      query(collection(db, 'depositRequests'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DepositRequest, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setDeposits(list);
      },
      logListenerErr('depositRequests')
    );

    const unsubMems = onSnapshot(
      query(collection(db, 'membershipRequests'), where('userId', '==', uid), limit(20)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MembershipRequest, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setMembershipRequests(list);
      },
      logListenerErr('membershipRequests')
    );

    const unsubTeam = onSnapshot(
      query(collection(db, 'referrals'), where('referrerId', '==', uid), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ReferralRecord);
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setTeamMembers(list);
      },
      logListenerErr('referrals')
    );

    const unsubMyRef = onSnapshot(
      doc(db, 'referrals', uid),
      (snap) => {
        setMyReferrerRecord(snap.exists() ? (snap.data() as ReferralRecord) : null);
      },
      logListenerErr(`referrals/${uid}`)
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'membership'),
      (snap) => {
        setSettings(snap.exists() ? (snap.data() as PlatformSettings) : null);
      },
      logListenerErr('settings/membership')
    );

    return () => {
      unsubProfile();
      unsubWallet();
      unsubImages();
      unsubTasks();
      unsubSubs();
      unsubTxs();
      unsubWds();
      unsubDeps();
      unsubMems();
      unsubTeam();
      unsubMyRef();
      unsubSettings();
    };
  }, [authReady, uid, profileReadyUid]);

  const handleRefreshAuth = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    setUser(refreshed);
    const emailLower = (refreshed.email || '').trim().toLowerCase();
    let adminFlag =
      refreshed.emailVerified && isBootstrapAdminEmail(emailLower);
    if (!adminFlag && refreshed.emailVerified && emailLower) {
      try {
        const emailAdminSnap = await getDoc(doc(db, 'admins', emailLower));
        if (emailAdminSnap.exists()) adminFlag = true;
      } catch {
        // continue to legacy uid check
      }
    }
    if (!adminFlag && refreshed.emailVerified) {
      try {
        const uidAdminSnap = await getDoc(doc(db, 'admins', refreshed.uid));
        if (uidAdminSnap.exists()) adminFlag = true;
      } catch {
        adminFlag = false;
      }
    }
    setIsAdmin(adminFlag);
  }, []);

  const pendingRewards = useMemo(
    () =>
      roundMoney(
        submissions
          .filter((s) => s.status === 'pending')
          .reduce((sum, s) => sum + (s.reward || 0), 0)
      ),
    [submissions]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4">
        <BrandLogo />
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
          <span>{t.common.loading}</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthScreen lang={lang} onChangeLang={handleChangeLang} onNotify={notify} />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (showAdmin) {
    return (
      <>
        <AdminDashboard
          lang={lang}
          isAdmin={isAdmin}
          onBack={() => setShowAdmin(false)}
          onNotify={notify}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const avatarSrc = profile?.photoUrl || user.photoURL || '';
  const displayName = profile?.fullName || user.displayName || t.brand;

  const bottomNav: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'tasks', label: t.nav.tasks, icon: ListChecks },
    { id: 'wallet', label: t.nav.wallet, icon: WalletIcon },
    { id: 'profile', label: t.nav.profile, icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-slate-50 to-blue-50/40 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur-xl border-b border-slate-200/80 shadow-sm shadow-slate-900/[0.03]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigateTab('home')}
            className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
          >
            <BrandLogo />
          </button>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200/70 rounded-xl"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => handleChangeLang('en')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => handleChangeLang('bn')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  lang === 'bn' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                বাংলা
              </button>
            </div>

            <button
              type="button"
              onClick={() => navigateTab('profile')}
              aria-label={t.nav.profile}
              className="w-9 h-9 rounded-full overflow-hidden bg-gradient-to-br from-slate-900 to-blue-900 text-white text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer ring-2 ring-slate-200 hover:ring-blue-600 transition-all shadow-sm"
            >
              {avatarSrc && isValidHttpsUrl(avatarSrc) ? (
                <img
                  src={avatarSrc}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                getInitials(displayName)
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Viewport */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-28">
        {!user.emailVerified && (
          <EmailVerificationBanner
            user={user}
            lang={lang}
            onRefresh={handleRefreshAuth}
            onNotify={notify}
          />
        )}

        {activeTab === 'home' && (
          <HomePage
            lang={lang}
            profile={profile}
            wallet={wallet}
            homeImages={homeImages}
            teamCount={teamMembers.length}
            currency={currency}
            onChangeCurrency={handleChangeCurrency}
            bdtRate={settings?.bdtRate && settings.bdtRate > 0 ? settings.bdtRate : DEFAULT_BDT_RATE}
            onOpenMyTeams={() => {
              setProfileJump({ view: 'teams', key: Date.now() });
              navigateTab('profile');
            }}
          />
        )}

        {activeTab === 'tasks' && (
          <TasksPage
            lang={lang}
            profile={profile}
            wallet={wallet}
            tasks={tasks}
            submissions={submissions}
            membershipRequests={membershipRequests}
            settings={settings}
            selectedTask={selectedTask}
            onSelectTask={handleSelectTask}
            onOpenDeposit={() => {
              setWalletJump({ tab: 'deposit', key: Date.now() });
              navigateTab('wallet');
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'wallet' && (
          <WalletPage
            lang={lang}
            profile={profile}
            wallet={wallet}
            pendingRewards={pendingRewards}
            transactions={transactions}
            withdrawals={withdrawals}
            deposits={deposits}
            settings={settings}
            currency={currency}
            onChangeCurrency={handleChangeCurrency}
            bdtRate={settings?.bdtRate && settings.bdtRate > 0 ? settings.bdtRate : DEFAULT_BDT_RATE}
            initialTab={walletJump?.tab}
            initialTabKey={walletJump?.key}
            onNotify={notify}
          />
        )}

        {activeTab === 'profile' && (
          <ProfilePage
            user={user}
            profile={profile}
            wallet={wallet}
            teamMembers={teamMembers}
            myReferrerRecord={myReferrerRecord}
            transactions={transactions}
            isAdmin={isAdmin}
            lang={lang}
            onChangeLang={handleChangeLang}
            onRefreshAuth={handleRefreshAuth}
            onOpenAdmin={() => setShowAdmin(true)}
            onAdminVerifyChange={(busy) => {
              adminVerifyInProgressRef.current = busy;
            }}
            initialView={profileJump?.view}
            initialViewKey={profileJump?.key}
            onNotify={notify}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation Bar — Exactly 4 buttons */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xl border-t border-slate-200/90 shadow-[0_-8px_30px_rgba(15,23,42,0.06)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-xl mx-auto grid grid-cols-4 h-[68px] px-2">
          {bottomNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-2xl transition-all cursor-pointer ${
                  active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-11 h-7 rounded-full transition-all ${
                    active ? 'bg-blue-700/10' : ''
                  }`}
                >
                  <Icon className="w-5 h-5" strokeWidth={active ? 2.5 : 1.9} />
                </span>
                <span className={`text-[11px] leading-none whitespace-nowrap ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TaskWinnerApp />
    </ErrorBoundary>
  );
}
