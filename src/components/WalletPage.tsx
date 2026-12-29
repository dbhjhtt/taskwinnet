import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  compressImageFile,
  formatBdt,
  formatCurrency,
  formatDate,
  formatUsdt,
  isValidSafeImageSrc,
  roundMoney,
} from '../lib/format';
import { getTranslations } from '../lib/i18n';
import {
  LIMITS,
  PAYMENT_METHODS,
  type DepositRequest,
  type DisplayCurrency,
  type Language,
  type PaymentMethod,
  type PlatformSettings,
  type TransactionRecord,
  type UserProfile,
  type Wallet,
  type WithdrawalRequest,
} from '../lib/types';
import { PaymentMethodButton, PaymentMethodLogoBadge } from './PaymentMethodButton';

interface WalletPageProps {
  lang: Language;
  profile: UserProfile | null;
  wallet: Wallet | null;
  pendingRewards: number;
  transactions: TransactionRecord[];
  withdrawals: WithdrawalRequest[];
  deposits: DepositRequest[];
  settings: PlatformSettings | null;
  currency: DisplayCurrency;
  onChangeCurrency: (next: DisplayCurrency) => void;
  bdtRate: number;
  initialTab?: 'overview' | 'deposit' | 'withdraw';
  initialTabKey?: number;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function WalletPage({
  lang,
  profile,
  wallet,
  pendingRewards,
  transactions,
  withdrawals,
  deposits,
  settings,
  currency,
  onChangeCurrency,
  bdtRate,
  initialTab,
  initialTabKey,
  onNotify,
}: WalletPageProps) {
  const t = getTranslations(lang);
  const [tab, setTab] = useState<'overview' | 'deposit' | 'withdraw'>(initialTab || 'overview');
  const [txFilter, setTxFilter] = useState<'all' | 'credit' | 'debit'>('all');

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab, initialTabKey]);

  const [depMethod, setDepMethod] = useState<PaymentMethod>('binance');
  const [depAmount, setDepAmount] = useState('');
  const [depRef, setDepRef] = useState('');
  const [depProofImage, setDepProofImage] = useState('');
  const [depProofBusy, setDepProofBusy] = useState(false);
  const [depCopied, setDepCopied] = useState(false);
  const [depLoading, setDepLoading] = useState(false);
  const [depError, setDepError] = useState('');
  const [previewProof, setPreviewProof] = useState<string | null>(null);
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  const [wdMethod, setWdMethod] = useState<PaymentMethod>('binance');
  const [wdAmount, setWdAmount] = useState('');
  const [wdAccount, setWdAccount] = useState('');
  const [wdLoading, setWdLoading] = useState(false);
  const [wdError, setWdError] = useState('');

  const balance = wallet?.balance ?? 0;

  const enabledMethods = useMemo(() => {
    if (!settings) return PAYMENT_METHODS;
    return PAYMENT_METHODS.filter((m) => {
      if (m === 'binance') return settings.binanceEnabled !== false;
      if (m === 'bkash') return settings.bkashEnabled !== false;
      return settings.nagadEnabled !== false;
    });
  }, [settings]);

  const depositEnabled = settings?.depositEnabled !== false;
  const withdrawEnabled = settings?.withdrawEnabled !== false;
  const minDeposit = Math.max(0.01, settings?.minDeposit ?? 1);
  const minWithdraw = Math.max(0.01, settings?.minWithdraw ?? 1);
  const depositNote =
    (lang === 'bn' ? settings?.depositNoteBn : settings?.depositNote) ||
    settings?.depositNote ||
    settings?.depositNoteBn ||
    '';
  const withdrawNote =
    (lang === 'bn' ? settings?.withdrawNoteBn : settings?.withdrawNote) ||
    settings?.withdrawNote ||
    settings?.withdrawNoteBn ||
    '';

  useEffect(() => {
    if (enabledMethods.length > 0 && !enabledMethods.includes(depMethod)) {
      setDepMethod(enabledMethods[0]);
    }
    if (enabledMethods.length > 0 && !enabledMethods.includes(wdMethod)) {
      setWdMethod(enabledMethods[0]);
    }
  }, [enabledMethods, depMethod, wdMethod]);

  const getOfficialAccount = (method: PaymentMethod): string => {
    if (!settings) return '';
    if (method === 'binance') return settings.binanceId;
    if (method === 'bkash') return settings.bkashNumber;
    return settings.nagadNumber;
  };

  const depOfficial = getOfficialAccount(depMethod);

  const filteredTransactions = transactions.filter((tx) => {
    if (txFilter === 'all') return true;
    return tx.direction === txFilter;
  });

  const handleCopyOfficial = async () => {
    if (!depOfficial) return;
    try {
      await navigator.clipboard.writeText(depOfficial);
      setDepCopied(true);
      onNotify(t.wallet.copiedAccount, 'success');
      window.setTimeout(() => setDepCopied(false), 1800);
    } catch {
      onNotify(depOfficial, 'info');
    }
  };

  const handleSelectProofFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDepError('');
    setDepProofBusy(true);
    try {
      const compressed = await compressImageFile(file, 960, 0.78);
      setDepProofImage(compressed);
    } catch (err) {
      setDepError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setDepProofBusy(false);
    }
  };

  const quickAmountOptions = useMemo(
    () => [5, 10, 25, 50, 100].filter((n) => n >= minDeposit),
    [minDeposit]
  );

  const handleDeposit = async (e: FormEvent) => {
    e.preventDefault();
    setDepError('');
    const currentUser = auth.currentUser;
    if (!currentUser || !profile) return;
    if (!currentUser.emailVerified) {
      setDepError(t.wallet.verifyRequired);
      return;
    }

    if (!depositEnabled) {
      setDepError(t.wallet.depositDisabled);
      return;
    }
    if (enabledMethods.length === 0) {
      setDepError(t.wallet.noEnabledMethods);
      return;
    }

    const amount = roundMoney(Number(depAmount));
    if (!Number.isFinite(amount) || amount < minDeposit) {
      setDepError(`${t.wallet.minAmountDynamic} ${formatCurrency(minDeposit)}.`);
      return;
    }
    const cleanRef = depRef.trim();
    if (cleanRef.length < LIMITS.txRefMin) {
      setDepError(t.wallet.txRefPlaceholder);
      return;
    }

    setDepLoading(true);
    try {
      const payload: Record<string, unknown> = {
        userId: currentUser.uid,
        userName: profile.fullName.slice(0, LIMITS.fullNameMax),
        userEmail: currentUser.email || profile.email,
        amount,
        method: depMethod,
        transactionRef: cleanRef.slice(0, LIMITS.txRefMax),
        status: 'pending',
        adminNote: '',
        createdAt: serverTimestamp(),
      };
      if (depProofImage && isValidSafeImageSrc(depProofImage)) {
        payload.proofImage = depProofImage;
      }
      await addDoc(collection(db, 'depositRequests'), payload);
      setDepAmount('');
      setDepRef('');
      setDepProofImage('');
      onNotify(t.wallet.depositSubmitted, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'depositRequests');
    } finally {
      setDepLoading(false);
    }
  };

  const handleWithdraw = async (e: FormEvent) => {
    e.preventDefault();
    setWdError('');
    const currentUser = auth.currentUser;
    if (!currentUser || !profile) return;
    if (!currentUser.emailVerified) {
      setWdError(t.wallet.verifyRequired);
      return;
    }

    if (!withdrawEnabled) {
      setWdError(t.wallet.withdrawDisabled);
      return;
    }
    if (enabledMethods.length === 0) {
      setWdError(t.wallet.noEnabledMethods);
      return;
    }

    const amount = roundMoney(Number(wdAmount));
    if (!Number.isFinite(amount) || amount < minWithdraw) {
      setWdError(`${t.wallet.minAmountDynamic} ${formatCurrency(minWithdraw)}.`);
      return;
    }
    if (amount > balance) {
      setWdError(t.wallet.insufficientBalance);
      return;
    }
    const cleanAccount = wdAccount.trim();
    if (cleanAccount.length < LIMITS.accountDetailsMin) {
      setWdError(t.wallet.accountPlaceholder);
      return;
    }

    setWdLoading(true);
    try {
      await addDoc(collection(db, 'withdrawalRequests'), {
        userId: currentUser.uid,
        userName: profile.fullName.slice(0, LIMITS.fullNameMax),
        userEmail: currentUser.email || profile.email,
        amount,
        method: wdMethod,
        accountDetails: cleanAccount.slice(0, LIMITS.accountDetailsMax),
        status: 'pending',
        adminNote: '',
        createdAt: serverTimestamp(),
      });
      setWdAmount('');
      setWdAccount('');
      onNotify(t.wallet.withdrawSubmitted, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('permission')) {
        setWdError(t.wallet.insufficientBalance);
        return;
      }
      handleFirestoreError(error, OperationType.CREATE, 'withdrawalRequests');
    } finally {
      setWdLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          {t.wallet.title}
        </h1>
        <p className="text-sm text-slate-600 mt-1">{t.wallet.subtitle}</p>
      </div>

      {/* Authoritative Balance Summary (USDT + BDT) */}
      <section className="rounded-3xl bg-slate-950 text-white p-6 sm:p-8 shadow-xl shadow-slate-900/15">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <p className="text-xs font-medium text-blue-200">{t.wallet.currentBalance}</p>
          <div
            className="inline-flex items-center p-1 rounded-xl bg-white/10 border border-white/15"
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

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
          <div className="md:col-span-6">
            <p className="text-4xl sm:text-5xl font-bold tracking-tight tabular-nums leading-none">
              {currency === 'usdt' ? formatUsdt(balance) : formatBdt(balance, bdtRate)}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 border border-white/15 text-sm font-semibold text-blue-100 tabular-nums">
                <span className="text-xs text-slate-300">≈</span>
                {currency === 'usdt' ? formatBdt(balance, bdtRate) : formatUsdt(balance)}
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">1 USDT = ৳{bdtRate}</span>
            </div>
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-slate-300">
              <Lock className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>{t.wallet.balanceProtectedNote}</span>
            </p>
          </div>

          <div className="md:col-span-3 md:border-l md:border-white/15 md:pl-6">
            <p className="text-xs text-slate-400 mb-1">{t.wallet.totalEarnings}</p>
            <p className="text-2xl font-bold text-white tabular-nums">
              {currency === 'usdt'
                ? formatUsdt(wallet?.totalEarnings ?? 0)
                : formatBdt(wallet?.totalEarnings ?? 0, bdtRate)}
            </p>
            <p className="text-xs text-slate-400 tabular-nums mt-0.5">
              ≈{' '}
              {currency === 'usdt'
                ? formatBdt(wallet?.totalEarnings ?? 0, bdtRate)
                : formatUsdt(wallet?.totalEarnings ?? 0)}
            </p>
          </div>

          <div className="md:col-span-3 md:border-l md:border-white/15 md:pl-6">
            <p className="text-xs text-slate-400 mb-1">{t.wallet.pendingRewards}</p>
            <p className="text-2xl font-bold text-amber-300 tabular-nums">
              {currency === 'usdt'
                ? formatUsdt(pendingRewards)
                : formatBdt(pendingRewards, bdtRate)}
            </p>
            <p className="text-xs text-amber-200/75 tabular-nums mt-0.5">
              ≈{' '}
              {currency === 'usdt'
                ? formatBdt(pendingRewards, bdtRate)
                : formatUsdt(pendingRewards)}
            </p>
          </div>
        </div>
      </section>

      {/* Segmented Navigation */}
      <div className="inline-flex p-1 bg-slate-200/70 rounded-xl">
        {(['overview', 'deposit', 'withdraw'] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTab(item)}
            className={`px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              tab === item
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item === 'overview' && t.wallet.tabOverview}
            {item === 'deposit' && t.wallet.tabDeposit}
            {item === 'withdraw' && t.wallet.tabWithdraw}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">{t.wallet.transactions}</h2>
            <div className="inline-flex p-1 bg-slate-200/70 rounded-lg self-start">
              {(['all', 'credit', 'debit'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTxFilter(f)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    txFilter === f
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f === 'all' && t.wallet.filterAll}
                  {f === 'credit' && t.wallet.filterCredit}
                  {f === 'debit' && t.wallet.filterDebit}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {filteredTransactions.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-slate-900">{t.wallet.noTransactions}</p>
                <p className="text-xs text-slate-500 mt-1">{t.wallet.noTransactionsHint}</p>
              </div>
            ) : (
              filteredTransactions.map((tx) => {
                const isCredit = tx.direction === 'credit';
                return (
                  <div key={tx.id} className="p-4 sm:p-5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isCredit ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {tx.description}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {t.txTypes[tx.type]}
                          <span aria-hidden="true"> · </span>
                          {t.status[tx.status]}
                          <span aria-hidden="true"> · </span>
                          <span className="tabular-nums">{formatDate(tx.createdAt, lang, true)}</span>
                        </p>
                      </div>
                    </div>
                    <p
                      className={`text-sm sm:text-base font-bold tabular-nums shrink-0 ${
                        isCredit ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {formatCurrency(tx.amount)}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {tab === 'deposit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleDeposit}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-lg shadow-slate-900/5"
          >
            {/* Premium Header */}
            <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-slate-900 text-white px-6 py-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold tracking-tight">{t.wallet.depositTitle}</h2>
                <p className="text-xs text-blue-200/90 mt-0.5 leading-relaxed">
                  {t.wallet.depositDesc}
                </p>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
            </div>

            <div className="p-6 space-y-5">
              {!depositEnabled ? (
                <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                  {t.wallet.depositDisabled}
                </div>
              ) : enabledMethods.length === 0 ? (
                <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                  {t.wallet.noEnabledMethods}
                </div>
              ) : (
                <>
                  {depositNote && (
                    <p className="px-4 py-3 rounded-2xl bg-blue-50 border border-blue-100 text-blue-900 text-xs leading-relaxed whitespace-pre-line">
                      {depositNote}
                    </p>
                  )}

                  {depError && (
                    <div className="px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                      {depError}
                    </div>
                  )}

                  {/* Step 1: Logo-Only Payment Method Selector */}
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-blue-700 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        1
                      </span>
                      <p className="text-xs font-bold text-slate-900">{t.wallet.stepMethod}</p>
                    </div>
                    <div
                      className={`grid gap-2.5 ${
                        enabledMethods.length === 1
                          ? 'grid-cols-1'
                          : enabledMethods.length === 2
                            ? 'grid-cols-2'
                            : 'grid-cols-3'
                      }`}
                    >
                      {enabledMethods.map((m) => (
                        <PaymentMethodButton
                          key={m}
                          method={m}
                          selected={depMethod === m}
                          onClick={() => {
                            setDepMethod(m);
                            setDepCopied(false);
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Step 2: Official Account Card with One-Tap Copy */}
                  {depOfficial && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-blue-700 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          2
                        </span>
                        <p className="text-xs font-bold text-slate-900">{t.wallet.stepSend}</p>
                      </div>
                      <div className="bg-slate-950 rounded-2xl p-4 flex items-center justify-between gap-3 border border-slate-800">
                        <div className="flex items-center gap-3 min-w-0">
                          <PaymentMethodLogoBadge method={depMethod} size="md" />
                          <div className="min-w-0">
                            <p className="text-[11px] text-slate-400">{t.wallet.officialAccount}</p>
                            <p className="text-sm sm:text-base font-mono font-bold text-white tracking-wide break-all">
                              {depOfficial}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyOfficial()}
                          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                            depCopied
                              ? 'bg-emerald-500 text-white'
                              : 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
                          }`}
                        >
                          {depCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>{t.wallet.copiedAccount}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>{t.wallet.copyAccount}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Step 3: Amount, TrxID & Payment Screenshot */}
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-blue-700 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        3
                      </span>
                      <p className="text-xs font-bold text-slate-900">{t.wallet.stepConfirm}</p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="dep-amount" className="text-xs font-semibold text-slate-700">
                          {t.wallet.amount}
                        </label>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          Min: {formatCurrency(minDeposit)}
                        </span>
                      </div>
                      <input
                        id="dep-amount"
                        type="number"
                        step="0.01"
                        min={String(minDeposit)}
                        required
                        value={depAmount}
                        onChange={(e) => setDepAmount(e.target.value)}
                        placeholder={minDeposit.toFixed(2)}
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 text-sm font-semibold text-slate-900 tabular-nums focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      {Number(depAmount) > 0 && (
                        <p className="text-xs font-semibold text-emerald-700 mt-1.5 tabular-nums">
                          ≈ {formatBdt(Number(depAmount), bdtRate)} BDT (1 USDT = ৳{bdtRate})
                        </p>
                      )}
                      {quickAmountOptions.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {quickAmountOptions.map((amt) => {
                            const active = Number(depAmount) === amt;
                            return (
                              <button
                                key={amt}
                                type="button"
                                onClick={() => setDepAmount(amt.toFixed(2))}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold tabular-nums border cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-blue-700 text-white border-blue-700'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                ${amt}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      <label htmlFor="dep-ref" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.wallet.txRef}
                      </label>
                      <input
                        id="dep-ref"
                        type="text"
                        required
                        maxLength={LIMITS.txRefMax}
                        value={depRef}
                        onChange={(e) => setDepRef(e.target.value)}
                        placeholder={t.wallet.txRefPlaceholder}
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 text-sm text-slate-900 font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    {/* Payment Screenshot Upload Dropzone */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        {t.wallet.screenshotLabel}
                      </label>
                      <input
                        ref={proofInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/*"
                        onChange={(e) => void handleSelectProofFile(e)}
                        className="sr-only"
                      />

                      {depProofImage ? (
                        <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-950">
                          <img
                            src={depProofImage}
                            alt={t.wallet.screenshotLabel}
                            className="w-full max-h-56 object-contain bg-slate-950 cursor-pointer"
                            onClick={() => setPreviewProof(depProofImage)}
                          />
                          <div className="absolute top-2.5 right-2.5 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => proofInputRef.current?.click()}
                              className="px-3 py-1.5 rounded-xl bg-slate-900/85 hover:bg-slate-900 text-white text-xs font-semibold backdrop-blur-sm cursor-pointer"
                            >
                              {t.wallet.changeScreenshot}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDepProofImage('')}
                              className="p-1.5 rounded-xl bg-red-600/90 hover:bg-red-600 text-white backdrop-blur-sm cursor-pointer"
                              aria-label={t.wallet.removeScreenshot}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={depProofBusy}
                          onClick={() => proofInputRef.current?.click()}
                          className="w-full rounded-2xl border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50/70 hover:bg-blue-50/50 transition-colors p-5 flex flex-col items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          <div className="w-11 h-11 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center">
                            {depProofBusy ? (
                              <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                              <ImagePlus className="w-5 h-5" />
                            )}
                          </div>
                          <span className="text-xs font-bold text-slate-900">
                            {depProofBusy ? t.wallet.screenshotLoading : t.wallet.uploadScreenshot}
                          </span>
                          <span className="text-[11px] text-slate-500 text-center">
                            {t.wallet.screenshotHint}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={depLoading || depProofBusy}
                    className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-800 hover:to-indigo-800 disabled:opacity-60 text-white text-sm font-bold shadow-lg shadow-blue-700/20 cursor-pointer transition-all"
                  >
                    {depLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{t.wallet.submitDeposit}</span>
                  </button>
                </>
              )}
            </div>
          </form>

          <div className="lg:col-span-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">{t.wallet.depositHistory}</h3>
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
              {deposits.length === 0 ? (
                <p className="p-8 text-sm text-slate-500 text-center">{t.wallet.noDeposits}</p>
              ) : (
                deposits.map((item) => {
                  const safeShot =
                    item.proofImage && isValidSafeImageSrc(item.proofImage) ? item.proofImage : '';
                  return (
                    <div key={item.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <PaymentMethodLogoBadge method={item.method} size="sm" />
                          <span
                            className={`text-xs font-bold ${
                              item.status === 'approved'
                                ? 'text-emerald-700'
                                : item.status === 'rejected'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {t.status[item.status]}
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {formatDate(item.createdAt, lang)}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-800 break-all">
                          {item.transactionRef}
                        </p>
                        {safeShot && (
                          <button
                            type="button"
                            onClick={() => setPreviewProof(safeShot)}
                            className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                          >
                            <img
                              src={safeShot}
                              alt={t.wallet.screenshotLabel}
                              className="w-8 h-8 rounded-lg object-cover border border-slate-200"
                            />
                            <span>{t.wallet.viewScreenshot}</span>
                          </button>
                        )}
                        {item.adminNote && (
                          <p className="text-xs text-slate-600">{item.adminNote}</p>
                        )}
                      </div>
                      <p className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                        {formatCurrency(item.amount)}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'withdraw' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleWithdraw}
            className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-slate-900">{t.wallet.withdrawTitle}</h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{t.wallet.withdrawDesc}</p>
            </div>

            {!withdrawEnabled ? (
              <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                {t.wallet.withdrawDisabled}
              </div>
            ) : enabledMethods.length === 0 ? (
              <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                {t.wallet.noEnabledMethods}
              </div>
            ) : (
              <>
                {withdrawNote && (
                  <p className="px-3.5 py-2.5 rounded-xl bg-blue-50 border border-blue-100 text-blue-900 text-xs leading-relaxed whitespace-pre-line">
                    {withdrawNote}
                  </p>
                )}

                {wdError && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                    {wdError}
                  </div>
                )}

                {/* Logo-Only Payment Method Selector (Admin controlled) */}
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-2">{t.wallet.method}</p>
                  <div
                    className={`grid gap-2.5 ${
                      enabledMethods.length === 1
                        ? 'grid-cols-1'
                        : enabledMethods.length === 2
                          ? 'grid-cols-2'
                          : 'grid-cols-3'
                    }`}
                  >
                    {enabledMethods.map((m) => (
                      <PaymentMethodButton
                        key={m}
                        method={m}
                        selected={wdMethod === m}
                        onClick={() => setWdMethod(m)}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="wd-amount" className="text-xs font-semibold text-slate-700">
                      {t.wallet.amount} <span className="text-slate-400 font-normal">(Min {formatCurrency(minWithdraw)})</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setWdAmount(balance > 0 ? balance.toFixed(2) : '')}
                      className="text-xs font-semibold text-blue-700 hover:text-blue-800 tabular-nums cursor-pointer"
                    >
                      Max: {formatCurrency(balance)}
                    </button>
                  </div>
                  <input
                    id="wd-amount"
                    type="number"
                    step="0.01"
                    min={String(minWithdraw)}
                    required
                    value={wdAmount}
                    onChange={(e) => setWdAmount(e.target.value)}
                    placeholder={minWithdraw.toFixed(2)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {Number(wdAmount) > 0 && (
                    <p className="text-xs font-semibold text-emerald-700 mt-1.5 tabular-nums">
                      ≈ {formatBdt(Number(wdAmount), bdtRate)} BDT (1 USDT = ৳{bdtRate})
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="wd-account" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.wallet.accountDetails}
                  </label>
                  <input
                    id="wd-account"
                    type="text"
                    required
                    maxLength={LIMITS.accountDetailsMax}
                    value={wdAccount}
                    onChange={(e) => setWdAccount(e.target.value)}
                    placeholder={t.wallet.accountPlaceholder}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={wdLoading}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {wdLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{t.wallet.submitWithdraw}</span>
                </button>
              </>
            )}
          </form>

          <div className="lg:col-span-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">{t.wallet.withdrawHistory}</h3>
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {withdrawals.length === 0 ? (
                <p className="p-6 text-sm text-slate-500 text-center">{t.wallet.noWithdrawals}</p>
              ) : (
                withdrawals.map((item) => (
                  <div key={item.id} className="p-4 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <PaymentMethodLogoBadge method={item.method} size="sm" />
                        <span
                          className={`text-xs font-bold ${
                            item.status === 'approved'
                              ? 'text-emerald-700'
                              : item.status === 'rejected'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {t.status[item.status]}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          {formatDate(item.createdAt, lang)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-800 mt-1 break-all">{item.accountDetails}</p>
                      {item.adminNote && (
                        <p className="text-xs text-slate-600 mt-1">{item.adminNote}</p>
                      )}
                    </div>
                    <p className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                      {formatCurrency(item.amount)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Screenshot Preview Modal */}
      {previewProof && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewProof(null)}
        >
          <div
            className="relative max-w-xl w-full bg-slate-950 rounded-3xl overflow-hidden border border-white/10 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewProof(null)}
              className="absolute top-3 right-3 z-10 p-2 rounded-full bg-black/70 hover:bg-black text-white cursor-pointer"
              aria-label={t.common.close}
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewProof}
              alt={t.wallet.screenshotLabel}
              className="w-full max-h-[80vh] object-contain bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}
