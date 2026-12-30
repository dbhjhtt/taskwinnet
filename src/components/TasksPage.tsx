import { useEffect, useState, type FormEvent } from 'react';
import { collection, doc, increment, runTransaction, serverTimestamp } from 'firebase/firestore';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Loader2,
  Lock,
  Search,
  Timer,
  Wallet as WalletIcon,
  X,
  XCircle,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatCurrency, formatDate, isValidHttpsUrl, localizeField, roundMoney } from '../lib/format';
import { getTranslations } from '../lib/i18n';
import {
  LIMITS,
  REFERRAL_COMMISSION_RATE,
  type Language,
  type MembershipRequest,
  type PlatformSettings,
  type ReferralRecord,
  type Task,
  type TaskCategory,
  type TaskSubmission,
  type TaskTier,
  type UserProfile,
  type Wallet,
} from '../lib/types';

interface TasksPageProps {
  lang: Language;
  profile: UserProfile | null;
  wallet: Wallet | null;
  tasks: Task[];
  submissions: TaskSubmission[];
  membershipRequests: MembershipRequest[];
  settings: PlatformSettings | null;
  selectedTask: Task | null;
  onSelectTask: (task: Task | null) => void;
  onOpenDeposit: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const CATEGORY_LIST: Array<'all' | TaskCategory> = [
  'all',
  'app_test',
  'social',
  'survey',
  'website',
  'other',
];

const TASKS_TIER_STORAGE_KEY = 'task_winner_tasks_tier';
const TASKS_HOLD_STORAGE_KEY = 'task_winner_tasks_hold';

interface StoredHoldState {
  starts: Record<string, number>;
  done: Record<string, boolean>;
}

function readStoredTier(): TaskTier {
  try {
    return sessionStorage.getItem(TASKS_TIER_STORAGE_KEY) === 'membership' ? 'membership' : 'free';
  } catch {
    return 'free';
  }
}

function readStoredHold(): StoredHoldState {
  try {
    const raw = sessionStorage.getItem(TASKS_HOLD_STORAGE_KEY);
    if (!raw) return { starts: {}, done: {} };
    const parsed = JSON.parse(raw) as Partial<StoredHoldState>;
    return {
      starts: parsed && typeof parsed.starts === 'object' && parsed.starts ? parsed.starts : {},
      done: parsed && typeof parsed.done === 'object' && parsed.done ? parsed.done : {},
    };
  } catch {
    return { starts: {}, done: {} };
  }
}

function writeStoredHold(starts: Record<string, number>, done: Record<string, boolean>): void {
  try {
    sessionStorage.setItem(TASKS_HOLD_STORAGE_KEY, JSON.stringify({ starts, done }));
  } catch {
    // ignore storage errors
  }
}

export function TasksPage({
  lang,
  profile,
  wallet,
  tasks,
  submissions,
  membershipRequests,
  settings,
  selectedTask,
  onSelectTask,
  onOpenDeposit,
  onNotify,
}: TasksPageProps) {
  const t = getTranslations(lang);
  const [tierTab, setTierTabState] = useState<TaskTier>(() => readStoredTier());
  const setTierTab = (next: TaskTier) => {
    setTierTabState(next);
    try {
      sessionStorage.setItem(TASKS_TIER_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };
  const [category, setCategory] = useState<'all' | TaskCategory>('all');
  const [queryText, setQueryText] = useState('');

  // Proof modal state
  const [proofText, setProofText] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Membership purchase modal state
  const [buyModalOpen, setBuyModalOpen] = useState(false);
  const [buyLoading, setBuyLoading] = useState(false);
  const [buyError, setBuyError] = useState('');

  // Timed link task state (taskId -> start timestamp / remaining seconds / done)
  const [holdStarts, setHoldStarts] = useState<Record<string, number>>(() => readStoredHold().starts);
  const [holdDone, setHoldDone] = useState<Record<string, boolean>>(() => readStoredHold().done);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const activeIds = Object.keys(holdStarts).filter((id) => !holdDone[id]);
    if (activeIds.length === 0) return;

    const updateTimers = () => {
      const now = Date.now();
      setNowTick(now);
      setHoldDone((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const id of activeIds) {
          const task = tasks.find((tk) => tk.id === id);
          if (!task) continue;
          const reqSec = Math.max(0, Math.floor(task.holdSeconds ?? 0));
          const elapsed = (now - holdStarts[id]) / 1000;
          if (elapsed >= reqSec) {
            next[id] = true;
            changed = true;
          }
        }
        if (changed) {
          writeStoredHold(holdStarts, next);
          return next;
        }
        return prev;
      });
    };

    updateTimers();
    const interval = window.setInterval(updateTimers, 250);
    window.addEventListener('visibilitychange', updateTimers);
    window.addEventListener('focus', updateTimers);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('visibilitychange', updateTimers);
      window.removeEventListener('focus', updateTimers);
    };
  }, [holdStarts, holdDone, tasks]);

  const startHoldTimer = (task: Task) => {
    if (task.completedCount >= task.maxCompletions) return;
    const cap = Math.max(0, Math.floor(task.maxPerUser ?? 0));
    const userApproved = submissions.filter(
      (s) => s.taskId === task.id && s.status === 'approved'
    ).length;
    if (cap > 0 && userApproved >= cap) return;
    const reqSec = Math.max(0, Math.floor(task.holdSeconds ?? 0));
    const started = Date.now();
    const nextStarts = { ...holdStarts, [task.id]: started };
    const nextDone = { ...holdDone, [task.id]: reqSec === 0 };
    // Persist synchronously before mobile WebView/browser follows the external link
    writeStoredHold(nextStarts, nextDone);
    try {
      sessionStorage.setItem('task_winner_active_tab', 'tasks');
      sessionStorage.setItem(TASKS_TIER_STORAGE_KEY, tierTab);
      if (window.location.hash !== '#tasks') {
        window.history.replaceState(
          window.history.state && typeof window.history.state === 'object'
            ? { ...window.history.state, twTab: 'tasks' }
            : { twTab: 'tasks' },
          '',
          `${window.location.pathname}${window.location.search}#tasks`
        );
      }
    } catch {
      // ignore storage/history errors
    }
    setHoldStarts(nextStarts);
    setHoldDone(nextDone);
    setNowTick(started);
  };

  const getHoldRemaining = (task: Task): number => {
    const reqSec = Math.max(0, Math.floor(task.holdSeconds ?? 0));
    if (holdDone[task.id]) return 0;
    const start = holdStarts[task.id];
    if (!start) return reqSec;
    return Math.max(0, Math.ceil(reqSec - (nowTick - start) / 1000));
  };

  const membershipActive = Boolean(wallet?.membershipActive);
  const pendingMembership = membershipRequests.find((r) => r.status === 'pending');
  const membershipPrice = settings?.membershipPrice ?? 0;

  const latestSubByTask = new Map<string, TaskSubmission>();
  const pendingSubByTask = new Map<string, TaskSubmission>();
  const approvedCountByTask = new Map<string, number>();
  for (const s of submissions) {
    if (!latestSubByTask.has(s.taskId)) {
      latestSubByTask.set(s.taskId, s);
    }
    if (s.status === 'pending' && !pendingSubByTask.has(s.taskId)) {
      pendingSubByTask.set(s.taskId, s);
    }
    if (s.status === 'approved') {
      approvedCountByTask.set(s.taskId, (approvedCountByTask.get(s.taskId) || 0) + 1);
    }
  }

  const freeTasks = tasks.filter((item) => (item.tier || 'free') === 'free');
  const membershipTasks = tasks.filter((item) => item.tier === 'membership');
  const tierTasks = tierTab === 'free' ? freeTasks : membershipTasks;

  const filteredTasks = tierTasks.filter((task) => {
    if (category !== 'all' && task.category !== category) return false;
    const q = queryText.trim().toLowerCase();
    if (!q) return true;
    return (
      task.title.toLowerCase().includes(q) ||
      task.titleBn.toLowerCase().includes(q) ||
      task.description.toLowerCase().includes(q) ||
      task.descriptionBn.toLowerCase().includes(q)
    );
  });

  const getTaskMaxPerUser = (task: Task): number => Math.max(0, Math.floor(task.maxPerUser ?? 0));

  const isUserLimitReached = (task: Task): boolean => {
    const cap = getTaskMaxPerUser(task);
    if (cap <= 0) return false;
    return (approvedCountByTask.get(task.id) || 0) >= cap;
  };

  const isTaskLimitReached = (task: Task): boolean => {
    const done = approvedCountByTask.get(task.id) || 0;
    return task.completedCount >= task.maxCompletions || done >= task.maxCompletions;
  };

  const liveSelectedTask = selectedTask
    ? tasks.find((tk) => tk.id === selectedTask.id) ?? selectedTask
    : null;
  const selectedTaskStillActive = Boolean(
    selectedTask && tasks.some((tk) => tk.id === selectedTask.id)
  );
  const isSelectedLimitReached = Boolean(liveSelectedTask && isTaskLimitReached(liveSelectedTask));
  const isSelectedUserLimitReached = Boolean(
    liveSelectedTask && isUserLimitReached(liveSelectedTask)
  );
  const isSelectedBlocked =
    !selectedTaskStillActive || isSelectedLimitReached || isSelectedUserLimitReached;

  const userCompletedLabel = lang === 'bn' ? 'সম্পন্ন হয়েছে' : 'Already completed';
  const getPerUserBadge = (task: Task): string => {
    const cap = getTaskMaxPerUser(task);
    if (cap === 1) return lang === 'bn' ? '১ বার' : '1x/user';
    if (cap > 1) return lang === 'bn' ? `সর্বোচ্চ ${cap} বার` : `Max ${cap}/user`;
    return lang === 'bn' ? 'একাধিক বার' : 'Repeatable';
  };

  const closeModal = () => {
    onSelectTask(null);
    setProofText('');
    setProofUrl('');
    setFormError('');
  };

  const handleOpenTask = (task: Task) => {
    const taskTier = task.tier || 'free';
    const hasPending = pendingSubByTask.has(task.id);
    if (isUserLimitReached(task) && !hasPending) {
      onNotify(userCompletedLabel, 'info');
      return;
    }
    if (isTaskLimitReached(task) && !hasPending) {
      onNotify(t.tasks.fullBtn, 'info');
      return;
    }
    if (taskTier === 'membership' && !membershipActive && !hasPending) {
      setBuyError('');
      setBuyModalOpen(true);
      return;
    }
    if (task.taskUrl && holdDone[task.id] && !hasPending) {
      const sec = Math.max(0, Math.floor(task.holdSeconds ?? 0));
      setProofText(`${t.tasks.autoProofPrefix} ${sec} ${t.tasks.secondsWord}.`);
      setProofUrl(task.taskUrl);
    }
    onSelectTask(task);
  };

  const handleSubmitProof = async (e: FormEvent) => {
    e.preventDefault();
    if (!liveSelectedTask) return;
    setFormError('');

    const currentUser = auth.currentUser;
    if (!currentUser || !profile) {
      setFormError(t.common.errorGeneric);
      return;
    }
    if (!currentUser.emailVerified) {
      setFormError(t.tasks.verifyRequired);
      return;
    }
    if (!selectedTaskStillActive) {
      setFormError(t.tasks.fullBtn);
      return;
    }
    const taskTier: TaskTier = liveSelectedTask.tier || 'free';
    if (taskTier === 'membership' && !membershipActive) {
      setFormError(t.tasks.membershipRequiredErr);
      return;
    }
    if (pendingSubByTask.has(liveSelectedTask.id)) {
      setFormError(t.tasks.duplicateError);
      return;
    }
    if (isUserLimitReached(liveSelectedTask)) {
      setFormError(userCompletedLabel);
      return;
    }
    if (isTaskLimitReached(liveSelectedTask)) {
      setFormError(t.tasks.fullBtn);
      return;
    }
    const reqHold = Math.max(0, Math.floor(liveSelectedTask.holdSeconds ?? 0));
    if (
      liveSelectedTask.taskUrl &&
      isValidHttpsUrl(liveSelectedTask.taskUrl) &&
      reqHold > 0 &&
      !holdDone[liveSelectedTask.id]
    ) {
      setFormError(t.tasks.openLinkFirst);
      return;
    }

    const cleanProof = proofText.trim();
    const cleanUrl = proofUrl.trim();
    if (cleanProof.length < LIMITS.proofTextMin) {
      setFormError(t.tasks.invalidProofText);
      return;
    }
    if (!isValidHttpsUrl(cleanUrl)) {
      setFormError(t.tasks.invalidProofUrl);
      return;
    }

    setSubmitting(true);
    try {
      const perUserCap = Math.max(0, Math.floor(liveSelectedTask.maxPerUser ?? 0));
      const subRef =
        perUserCap === 1
          ? doc(db, 'submissions', `${liveSelectedTask.id}_${currentUser.uid}`)
          : doc(collection(db, 'submissions'));
      const taskRef = doc(db, 'tasks', liveSelectedTask.id);
      const walletRef = doc(db, 'wallets', currentUser.uid);
      const referralRef = doc(db, 'referrals', currentUser.uid);
      const rewardTxRef = doc(db, 'transactions', subRef.id);

      let creditedReward = 0;

      await runTransaction(db, async (tx) => {
        const [taskSnap, walletSnap, referralSnap, existingSubSnap] = await Promise.all([
          tx.get(taskRef),
          tx.get(walletRef),
          tx.get(referralRef),
          perUserCap === 1 ? tx.get(subRef) : Promise.resolve(null),
        ]);

        if (existingSubSnap && existingSubSnap.exists()) {
          throw new Error(userCompletedLabel);
        }
        if (!taskSnap.exists()) {
          throw new Error(t.tasks.fullBtn);
        }
        if (!walletSnap.exists()) {
          throw new Error(t.common.errorGeneric);
        }

        const currentTask = taskSnap.data() as Task;
        const currentWallet = walletSnap.data() as Wallet;
        const serverTier: TaskTier = currentTask.tier || 'free';
        if (currentTask.status !== 'active') {
          throw new Error(t.tasks.fullBtn);
        }
        if (serverTier === 'membership' && currentWallet.membershipActive !== true) {
          throw new Error(t.tasks.membershipRequiredErr);
        }

        const currentCompleted = Math.floor(currentTask.completedCount || 0);
        const currentMax = Math.max(1, Math.floor(currentTask.maxCompletions || 1));
        if (currentCompleted >= currentMax) {
          throw new Error(t.tasks.fullBtn);
        }

        const serverReward = roundMoney(currentTask.reward);
        creditedReward = serverReward;

        // 1. Create auto-approved submission so admin can view completed history
        tx.set(subRef, {
          taskId: liveSelectedTask.id,
          taskTitle: currentTask.title.slice(0, LIMITS.taskTitleMax),
          taskTier: serverTier,
          userId: currentUser.uid,
          userName: profile.fullName.slice(0, LIMITS.fullNameMax),
          userEmail: currentUser.email || profile.email,
          reward: serverReward,
          proofText: cleanProof.slice(0, LIMITS.proofTextMax),
          proofUrl: cleanUrl.slice(0, LIMITS.urlMax),
          status: 'approved',
          adminNote: '',
          submittedAt: serverTimestamp(),
          reviewedAt: serverTimestamp(),
          reviewedBy: 'auto',
        });

        // 2. Increment global task completion counter atomically
        tx.update(taskRef, {
          completedCount: currentCompleted + 1,
          updatedAt: serverTimestamp(),
        });

        // 3. Credit user's wallet immediately
        tx.update(walletRef, {
          balance: roundMoney(currentWallet.balance + serverReward),
          totalEarnings: roundMoney(currentWallet.totalEarnings + serverReward),
          completedTasks: Math.floor(currentWallet.completedTasks || 0) + 1,
          lastAutoSubId: subRef.id,
          updatedAt: serverTimestamp(),
        });

        // 4. Record immutable task reward transaction
        tx.set(rewardTxRef, {
          userId: currentUser.uid,
          type: 'task_reward',
          direction: 'credit',
          amount: serverReward,
          status: 'completed',
          description: `Task reward: ${currentTask.title}`.slice(0, LIMITS.txDescMax),
          referenceId: subRef.id,
          createdBy: currentUser.uid,
          createdAt: serverTimestamp(),
        });

        // 5. Credit 3% referral commission atomically via increment() without reading referrer wallet
        const commission = roundMoney(serverReward * REFERRAL_COMMISSION_RATE);
        if (referralSnap.exists() && commission >= 0.01) {
          const refData = referralSnap.data() as ReferralRecord;
          if (refData.referrerId && refData.referrerId !== currentUser.uid) {
            tx.update(doc(db, 'wallets', refData.referrerId), {
              balance: increment(commission),
              totalEarnings: increment(commission),
              referralEarnings: increment(commission),
              lastRefSubId: subRef.id,
              updatedAt: serverTimestamp(),
            });

            tx.update(referralRef, {
              commissionEarned: roundMoney((refData.commissionEarned ?? 0) + commission),
              lastRefSubId: subRef.id,
            });

            tx.set(doc(db, 'transactions', `ref_${subRef.id}`), {
              userId: refData.referrerId,
              type: 'referral_commission',
              direction: 'credit',
              amount: commission,
              status: 'completed',
              description: `3% referral commission from ${profile.fullName}`.slice(0, LIMITS.txDescMax),
              referenceId: subRef.id,
              createdBy: currentUser.uid,
              createdAt: serverTimestamp(),
            });
          }
        }
      });

      // Reset hold timer so user can complete repeatable tasks again while spots remain
      const nextStarts = { ...holdStarts };
      delete nextStarts[liveSelectedTask.id];
      const nextDone = { ...holdDone };
      delete nextDone[liveSelectedTask.id];
      writeStoredHold(nextStarts, nextDone);
      setHoldStarts(nextStarts);
      setHoldDone(nextDone);
      onNotify(
        lang === 'bn'
          ? `টাস্ক সম্পন্ন হয়েছে! ${formatCurrency(creditedReward)} অটো-অ্যাপ্রুভ হয়ে আপনার ওয়ালেটে যোগ হয়েছে।`
          : `Task completed! ${formatCurrency(creditedReward)} auto-approved and added to your wallet.`,
        'success'
      );
      closeModal();
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      const lower = msg.toLowerCase();
      if (
        msg === userCompletedLabel ||
        msg === t.tasks.fullBtn ||
        msg === t.tasks.membershipRequiredErr
      ) {
        setFormError(msg);
        return;
      }
      if (lower.includes('permission')) {
        setFormError(
          taskTier === 'membership' && !membershipActive
            ? t.tasks.membershipRequiredErr
            : lang === 'bn'
              ? 'সাবমিট সম্পন্ন হয়নি। আপনি ইতিমধ্যে এটি সম্পন্ন করে থাকলে বা সীমা পূর্ণ হলে আর করা যাবে না।'
              : 'Unable to complete task. You may have already completed it or the limit has been reached.'
        );
        return;
      }
      handleFirestoreError(error, OperationType.WRITE, 'submissions');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBuyNowMembership = async (e: FormEvent) => {
    e.preventDefault();
    setBuyError('');
    const currentUser = auth.currentUser;
    if (!currentUser || !profile) return;
    if (!currentUser.emailVerified) {
      setBuyError(t.tasks.verifyRequired);
      return;
    }
    if (membershipActive) {
      setBuyModalOpen(false);
      onNotify(t.tasks.membershipAlreadyActive, 'info');
      return;
    }
    if (membershipPrice <= 0) {
      setBuyError(t.tasks.membershipNotConfigured);
      return;
    }

    const currentBalance = roundMoney(wallet?.balance ?? 0);
    if (currentBalance < membershipPrice) {
      const shortfall = roundMoney(membershipPrice - currentBalance);
      setBuyError(`${t.tasks.insufficientForMembership} ${formatCurrency(shortfall)}.`);
      return;
    }

    setBuyLoading(true);
    try {
      await runTransaction(db, async (tx) => {
        const settingsRef = doc(db, 'settings', 'membership');
        const walletRef = doc(db, 'wallets', currentUser.uid);
        const [settingsSnap, walletSnap] = await Promise.all([
          tx.get(settingsRef),
          tx.get(walletRef),
        ]);

        if (!settingsSnap.exists()) {
          throw new Error(t.tasks.membershipNotConfigured);
        }
        const serverPrice = roundMoney(Number(settingsSnap.data().membershipPrice) || 0);
        if (serverPrice <= 0) {
          throw new Error(t.tasks.membershipNotConfigured);
        }
        if (!walletSnap.exists()) {
          throw new Error(t.common.errorGeneric);
        }

        const wData = walletSnap.data();
        if (wData.membershipActive === true) {
          return;
        }
        const serverBalance = roundMoney(Number(wData.balance) || 0);
        if (serverBalance < serverPrice) {
          const need = roundMoney(serverPrice - serverBalance);
          throw new Error(`${t.tasks.insufficientForMembership} ${formatCurrency(need)}.`);
        }

        const nextBalance = roundMoney(serverBalance - serverPrice);
        tx.update(walletRef, {
          balance: nextBalance,
          membershipActive: true,
          membershipActivatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const txDocRef = doc(collection(db, 'transactions'));
        tx.set(txDocRef, {
          userId: currentUser.uid,
          type: 'membership',
          direction: 'debit',
          amount: serverPrice,
          status: 'completed',
          description: 'Membership activated from wallet balance',
          referenceId: `membership_${currentUser.uid}`.slice(0, 128),
          createdBy: currentUser.uid,
          createdAt: serverTimestamp(),
        });
      });

      setBuyModalOpen(false);
      onNotify(t.tasks.membershipActivatedInstant, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : t.common.errorGeneric;
      if (msg.toLowerCase().includes('permission')) {
        handleFirestoreError(error, OperationType.WRITE, `wallets/${currentUser.uid}`);
      } else {
        setBuyError(msg);
      }
    } finally {
      setBuyLoading(false);
    }
  };

  const activeSubmission = selectedTask ? pendingSubByTask.get(selectedTask.id) : undefined;
  const walletBalance = roundMoney(wallet?.balance ?? 0);
  const hasEnoughBalance = membershipPrice > 0 && walletBalance >= membershipPrice;
  const balanceShortfall = roundMoney(Math.max(0, membershipPrice - walletBalance));

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {t.tasks.title}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{t.tasks.subtitle}</p>
        </div>

        {/* Exactly Two Category Tabs: Free Task Available / Membership Tasks */}
        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl shrink-0 self-start">
          <button
            type="button"
            onClick={() => setTierTab('free')}
            className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tierTab === 'free'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.tasks.tabFree} ({freeTasks.length})
          </button>
          <button
            type="button"
            onClick={() => setTierTab('membership')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tierTab === 'membership'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            <span>
              {t.tasks.tabMembership} ({membershipTasks.length})
            </span>
          </button>
        </div>
      </div>

      {/* Membership Banner on Membership Tasks tab */}
      {tierTab === 'membership' && (
        <section
          className={`rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border ${
            membershipActive
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-slate-950 border-slate-900 text-white'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Crown
                className={`w-5 h-5 ${membershipActive ? 'text-emerald-700' : 'text-blue-400'}`}
              />
              <h2
                className={`text-base font-bold ${
                  membershipActive ? 'text-emerald-900' : 'text-white'
                }`}
              >
                {membershipActive
                  ? t.tasks.membershipBannerActive
                  : localizeField(
                      lang,
                      settings?.membershipTitle || t.tasks.membershipBannerTitle,
                      settings?.membershipTitleBn || ''
                    )}
              </h2>
            </div>
            <p
              className={`text-xs leading-relaxed ${
                membershipActive ? 'text-emerald-800' : 'text-slate-300'
              }`}
            >
              {membershipActive
                ? t.tasks.membershipBannerActiveDesc
                : localizeField(
                    lang,
                    settings?.membershipDesc || t.tasks.membershipBannerLockedDesc,
                    settings?.membershipDescBn || ''
                  )}
            </p>
            {!membershipActive && membershipPrice > 0 && (
              <p className="text-sm font-bold text-blue-300 tabular-nums pt-1">
                {t.tasks.membershipPriceLabel}: {formatCurrency(membershipPrice)}
              </p>
            )}
          </div>

          {!membershipActive && (
            <div className="shrink-0">
              {pendingMembership ? (
                <p className="text-xs font-semibold text-amber-300 max-w-xs">
                  {t.tasks.membershipPending}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setBuyError('');
                    setBuyModalOpen(true);
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Crown className="w-4 h-4" />
                  <span>{t.tasks.membershipBuyBtn}</span>
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Search & Category Filter */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={t.tasks.searchPlaceholder}
            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CATEGORY_LIST.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                category === cat
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat === 'all' ? t.tasks.allCategories : t.categories[cat]}
            </button>
          ))}
        </div>
      </div>

      {/* Tasks Grid */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <p className="text-base font-bold text-slate-900">
            {tierTab === 'free' ? t.tasks.noFreeTasks : t.tasks.noMembershipTasks}
          </p>
          <p className="text-sm text-slate-500 mt-1.5">{t.tasks.noTasksHint}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredTasks.map((task) => {
            const latestSub = latestSubByTask.get(task.id);
            const hasPending = pendingSubByTask.has(task.id);
            const doneCount = approvedCountByTask.get(task.id) || 0;
            const title = localizeField(lang, task.title, task.titleBn);
            const desc = localizeField(lang, task.description, task.descriptionBn);
            const spotsLeft = Math.max(0, task.maxCompletions - task.completedCount);
            const limitReached = isTaskLimitReached(task);
            const userLimitReached = isUserLimitReached(task);
            const isFull = (limitReached || userLimitReached) && !hasPending;
            const isLocked = (task.tier || 'free') === 'membership' && !membershipActive && !hasPending;
            const hasLink = Boolean(task.taskUrl && isValidHttpsUrl(task.taskUrl));
            const holdSec = Math.max(0, Math.floor(task.holdSeconds ?? 0));
            const isCounting = hasLink && Boolean(holdStarts[task.id]) && !holdDone[task.id];
            const isHoldFinished = hasLink && Boolean(holdDone[task.id]);
            const remaining = hasLink ? getHoldRemaining(task) : 0;

            return (
              <article
                key={task.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-blue-300 hover:shadow-md transition-all"
              >
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1.5">
                    <span className="inline-flex items-center gap-1.5 flex-wrap">
                      <span>{t.categories[task.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`tabular-nums ${limitReached ? 'font-semibold text-red-600' : ''}`}
                      >
                        {Math.min(task.completedCount, task.maxCompletions)}/{task.maxCompletions} ·{' '}
                        {limitReached ? t.tasks.fullBtn : `${spotsLeft} ${t.tasks.spotsLeft}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          getTaskMaxPerUser(task) === 1 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {getPerUserBadge(task)}
                      </span>
                      {hasLink && holdSec > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700 tabular-nums">
                            <Timer className="w-3 h-3" />
                            {holdSec}s {t.tasks.holdBadge}
                          </span>
                        </>
                      )}
                    </span>
                    <span className="font-bold text-blue-700 text-base tabular-nums shrink-0">
                      {formatCurrency(task.reward)}
                    </span>
                  </div>

                  <h2 className="text-base font-bold text-slate-900 leading-snug mb-1.5">
                    {title}
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3 mb-4">
                    {desc}
                  </p>

                  {(latestSub || doneCount > 0) && (
                    <p
                      className={`text-xs font-semibold inline-flex items-center gap-1 mb-3 ${
                        hasPending
                          ? 'text-amber-700'
                          : latestSub?.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {hasPending ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : latestSub?.status === 'rejected' ? (
                        <XCircle className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {hasPending
                          ? `${t.status.pending} · ${formatDate(latestSub?.submittedAt, lang)}`
                          : latestSub
                            ? `${t.status[latestSub.status]} · ${formatDate(latestSub.submittedAt, lang)}`
                            : ''}
                        {doneCount > 0 && (
                          <span className="tabular-nums">
                            {' '}
                            ({lang === 'bn' ? `${doneCount} বার সম্পন্ন` : `${doneCount}x done`})
                          </span>
                        )}
                      </span>
                    </p>
                  )}

                  {hasLink && !hasPending && !isFull && !isLocked ? (
                    <div className="mt-auto space-y-2">
                      {!isHoldFinished ? (
                        <a
                          href={task.taskUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => startHoldTimer(task)}
                          className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                            isCounting
                              ? 'bg-amber-600 text-white'
                              : 'bg-blue-700 hover:bg-blue-800 text-white'
                          }`}
                        >
                          {isCounting ? (
                            <>
                              <Timer className="w-4 h-4 animate-pulse" />
                              <span className="tabular-nums">
                                {t.tasks.holdWaiting} {remaining}s...
                              </span>
                            </>
                          ) : (
                            <>
                              <ExternalLink className="w-4 h-4" />
                              <span>
                                {t.tasks.clickNow}
                                {holdSec > 0 ? ` (${holdSec}s)` : ''}
                              </span>
                            </>
                          )}
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenTask(task)}
                          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{t.tasks.holdComplete}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenTask(task)}
                      disabled={isFull}
                      className={`mt-auto w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-75 ${
                        hasPending
                          ? 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                          : userLimitReached
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : isLocked
                              ? 'bg-slate-900 hover:bg-blue-700 text-white'
                              : 'bg-blue-700 hover:bg-blue-800 text-white'
                      }`}
                    >
                      {isLocked && <Lock className="w-4 h-4" />}
                      {!hasPending && userLimitReached && <CheckCircle2 className="w-4 h-4" />}
                      <span>
                        {hasPending
                          ? t.tasks.pendingBtn
                          : userLimitReached
                            ? userCompletedLabel
                            : limitReached
                              ? t.tasks.fullBtn
                              : isLocked
                                ? t.tasks.lockedBtn
                                : latestSub && getTaskMaxPerUser(task) !== 1
                                  ? lang === 'bn'
                                    ? 'আবার সম্পন্ন করুন'
                                    : 'Complete Again'
                                  : t.tasks.completeBtn}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Task Detail & Proof Submission Modal */}
      {liveSelectedTask && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
        >
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl animate-fade-up">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div className="min-w-0 pr-4">
                <p className="text-xs text-slate-500">
                  {(liveSelectedTask.tier || 'free') === 'membership'
                    ? t.tasks.tabMembership
                    : t.tasks.tabFree}
                  <span aria-hidden="true"> · </span>
                  <span className="font-semibold text-blue-700 tabular-nums">
                    {formatCurrency(liveSelectedTask.reward)}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span className={`tabular-nums ${isSelectedLimitReached ? 'font-semibold text-red-600' : ''}`}>
                    {Math.min(liveSelectedTask.completedCount, liveSelectedTask.maxCompletions)}/
                    {liveSelectedTask.maxCompletions}
                  </span>
                </p>
                <h2 id="task-modal-title" className="text-base font-bold text-slate-900 truncate">
                  {localizeField(lang, liveSelectedTask.title, liveSelectedTask.titleBn)}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label={t.common.close}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {localizeField(lang, liveSelectedTask.description, liveSelectedTask.descriptionBn)}
              </p>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-xs font-bold text-slate-900 mb-1.5">{t.tasks.instructions}</p>
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                  {localizeField(lang, liveSelectedTask.instructions, liveSelectedTask.instructionsBn)}
                </p>
              </div>

              {!activeSubmission && isSelectedBlocked && (
                <div
                  className={`px-4 py-3 rounded-xl border text-xs font-semibold ${
                    isSelectedUserLimitReached
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {isSelectedUserLimitReached
                    ? lang === 'bn'
                      ? 'আপনি এই টাস্কটি ইতিমধ্যেই সর্বোচ্চ সীমা অনুযায়ী সম্পন্ন করেছেন — আর করতে পারবেন না।'
                      : 'You have already completed this task the maximum number of times allowed.'
                    : lang === 'bn'
                      ? 'এই টাস্কের সম্পন্ন সীমা শেষ হয়ে গেছে — আর সম্পন্ন করা যাবে না।'
                      : 'This task has reached its completion limit and can no longer be completed.'}
                </div>
              )}

              {liveSelectedTask.taskUrl &&
                isValidHttpsUrl(liveSelectedTask.taskUrl) &&
                !activeSubmission &&
                !isSelectedBlocked && (
                  <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-blue-900">{t.tasks.clickNow}</span>
                      {Math.max(0, Math.floor(liveSelectedTask.holdSeconds ?? 0)) > 0 && (
                        <span className="inline-flex items-center gap-1 font-bold text-amber-700 tabular-nums">
                          <Timer className="w-3.5 h-3.5" />
                          {holdDone[liveSelectedTask.id]
                            ? t.tasks.approvedBtn
                            : `${getHoldRemaining(liveSelectedTask)}s ${t.tasks.holdBadge}`}
                        </span>
                      )}
                    </div>
                    <a
                      href={liveSelectedTask.taskUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => startHoldTimer(liveSelectedTask)}
                      className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                        holdDone[liveSelectedTask.id]
                          ? 'bg-emerald-600 text-white'
                          : holdStarts[liveSelectedTask.id]
                            ? 'bg-amber-600 text-white'
                            : 'bg-blue-700 hover:bg-blue-800 text-white'
                      }`}
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span className="tabular-nums">
                        {holdDone[liveSelectedTask.id]
                          ? t.tasks.holdComplete
                          : holdStarts[liveSelectedTask.id]
                            ? `${t.tasks.holdWaiting} ${getHoldRemaining(liveSelectedTask)}s...`
                            : t.tasks.clickNow}
                      </span>
                    </a>
                  </div>
                )}

              {activeSubmission ? (
                <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <p className="text-xs font-bold text-slate-900">
                    {t.status[activeSubmission.status]} ·{' '}
                    <span className="font-normal text-slate-500">
                      {formatDate(activeSubmission.submittedAt, lang, true)}
                    </span>
                  </p>
                  <p className="text-xs text-slate-600 whitespace-pre-line">
                    {activeSubmission.proofText}
                  </p>
                  {activeSubmission.proofUrl && isValidHttpsUrl(activeSubmission.proofUrl) && (
                    <a
                      href={activeSubmission.proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {t.admin.review.viewProof}
                    </a>
                  )}
                  {activeSubmission.adminNote && (
                    <p className="text-xs text-slate-700 pt-1">
                      <span className="font-semibold">{t.tasks.adminNote}: </span>
                      {activeSubmission.adminNote}
                    </p>
                  )}
                </div>
              ) : (
                <form id="submit-proof-form" onSubmit={handleSubmitProof} className="space-y-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">{t.tasks.submitTitle}</h3>
                    <p className="text-xs text-emerald-700 font-medium">
                      {lang === 'bn'
                        ? 'সাবমিট করার সাথে সাথে অটো-অ্যাপ্রুভ হয়ে পুরস্কার আপনার ওয়ালেটে যোগ হবে।'
                        : 'Auto-approved instantly — your reward is credited right away.'}
                    </p>
                  </div>

                  {formError && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                      {formError}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="proof-text"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      {t.tasks.proofTextLabel}
                    </label>
                    <textarea
                      id="proof-text"
                      value={proofText}
                      onChange={(e) => setProofText(e.target.value)}
                      rows={4}
                      maxLength={LIMITS.proofTextMax}
                      required
                      disabled={isSelectedBlocked}
                      placeholder={t.tasks.proofTextPlaceholder}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-y disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="proof-url"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      {t.tasks.proofUrlLabel}
                    </label>
                    <input
                      id="proof-url"
                      type="url"
                      value={proofUrl}
                      onChange={(e) => setProofUrl(e.target.value)}
                      maxLength={LIMITS.urlMax}
                      disabled={isSelectedBlocked}
                      placeholder={t.tasks.proofUrlPlaceholder}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>
                </form>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3 bg-slate-50">
              <button
                type="button"
                onClick={closeModal}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-sm font-semibold cursor-pointer"
              >
                {activeSubmission || isSelectedBlocked ? t.common.close : t.tasks.cancel}
              </button>
              {!activeSubmission && (
                <button
                  type="submit"
                  form="submit-proof-form"
                  disabled={submitting || isSelectedBlocked}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {isSelectedUserLimitReached
                      ? userCompletedLabel
                      : !selectedTaskStillActive || isSelectedLimitReached
                        ? t.tasks.fullBtn
                        : submitting
                          ? t.tasks.submitting
                          : t.tasks.submitBtn}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Membership Purchase Modal */}
      {buyModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleBuyNowMembership}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl animate-fade-up"
          >
            <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 text-white px-6 py-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-400/20 border border-amber-300/30 flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h2 className="text-lg font-bold tracking-tight">
                    {t.tasks.membershipRequestTitle}
                  </h2>
                  <p className="text-xs text-blue-200/90">{t.tasks.payToLabel}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBuyModalOpen(false)}
                className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {buyError && (
                <div className="px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                  {buyError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                  <p className="text-[11px] font-medium text-slate-500">
                    {t.tasks.membershipPriceLabel}
                  </p>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {membershipPrice > 0 ? formatCurrency(membershipPrice) : '—'}
                  </p>
                </div>
                <div
                  className={`rounded-2xl border p-4 ${
                    hasEnoughBalance
                      ? 'bg-emerald-50 border-emerald-200'
                      : 'bg-amber-50 border-amber-200'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-600 inline-flex items-center gap-1">
                    <WalletIcon className="w-3.5 h-3.5" />
                    <span>{t.tasks.walletBalanceLabel}</span>
                  </p>
                  <p
                    className={`text-2xl font-bold tabular-nums mt-1 ${
                      hasEnoughBalance ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {formatCurrency(walletBalance)}
                  </p>
                </div>
              </div>

              {!hasEnoughBalance && membershipPrice > 0 && (
                <div className="px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                  {t.tasks.insufficientForMembership}{' '}
                  <span className="font-bold tabular-nums">
                    {formatCurrency(balanceShortfall)}
                  </span>
                  .
                </div>
              )}

              <div className="flex flex-col gap-2.5 pt-1">
                {hasEnoughBalance ? (
                  <button
                    type="submit"
                    disabled={buyLoading || membershipPrice <= 0}
                    className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-800 hover:to-indigo-800 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-blue-700/25 cursor-pointer"
                  >
                    {buyLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Crown className="w-4 h-4 text-amber-300" />
                    )}
                    <span>
                      {t.tasks.buyNowBtn} — {formatCurrency(membershipPrice)}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setBuyModalOpen(false);
                      onOpenDeposit();
                    }}
                    className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-slate-900 hover:bg-blue-700 text-white text-sm font-bold shadow-lg cursor-pointer transition-colors"
                  >
                    <WalletIcon className="w-4 h-4" />
                    <span>{t.tasks.depositNowBtn}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setBuyModalOpen(false)}
                  className="w-full min-h-[42px] px-4 py-2 rounded-2xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
