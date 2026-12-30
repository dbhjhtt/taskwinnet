import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  ClipboardCheck,
  Crown,
  ExternalLink,
  ImageIcon,
  LayoutDashboard,
  Link2,
  ListChecks,
  Loader2,
  Megaphone,
  Minus,
  Pencil,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Timer,
  Trash2,
  Upload,
  Users,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAILS,
  db,
  handleFirestoreError,
  isBootstrapAdminEmail,
  OperationType,
} from '../lib/firebase';
import {
  compressImageFile,
  formatCurrency,
  formatDate,
  getTimestampMillis,
  isValidHttpsUrl,
  isValidSafeImageSrc,
  roundMoney,
} from '../lib/format';
import { getTranslations } from '../lib/i18n';
import {
  DEFAULT_BDT_RATE,
  LIMITS,
  REFERRAL_COMMISSION_RATE,
  type AdminRecord,
  type Announcement,
  type AnnouncementPriority,
  type DepositRequest,
  type HomeImage,
  type Language,
  type MembershipRequest,
  type PlatformSettings,
  type ReferralRecord,
  type Task,
  type TaskCategory,
  type TaskStatus,
  type TaskSubmission,
  type TaskTier,
  type UserProfile,
  type Wallet,
  type WithdrawalRequest,
} from '../lib/types';
import { BrandLogo } from './BrandLogo';
import { PaymentMethodLogoBadge } from './PaymentMethodButton';

type AdminTab =
  | 'overview'
  | 'homeImages'
  | 'tasks'
  | 'submissions'
  | 'memberships'
  | 'walletSettings'
  | 'withdrawals'
  | 'deposits'
  | 'users'
  | 'announcements'
  | 'admins';

interface AdminDashboardProps {
  lang: Language;
  isAdmin: boolean;
  onBack: () => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AdminDashboard({ lang, isAdmin, onBack, onNotify }: AdminDashboardProps) {
  const t = getTranslations(lang);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [wallets, setWallets] = useState<Map<string, Wallet>>(new Map());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [homeImages, setHomeImages] = useState<HomeImage[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [membershipRequests, setMembershipRequests] = useState<MembershipRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [adminRecords, setAdminRecords] = useState<AdminRecord[]>([]);

  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [subFilter, setSubFilter] = useState<'all' | 'approved' | 'pending'>('all');
  const [memFilter, setMemFilter] = useState<'pending' | 'all'>('pending');
  const [wdFilter, setWdFilter] = useState<'pending' | 'all'>('pending');
  const [depFilter, setDepFilter] = useState<'pending' | 'all'>('pending');
  const [userSearch, setUserSearch] = useState('');

  // Admin Access Form
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminNote, setNewAdminNote] = useState('');
  const [adminAdding, setAdminAdding] = useState(false);

  // Settings Form (Membership fee + Wallet Deposit/Withdraw + Binance/bKash/Nagad accounts)
  const [settingsForm, setSettingsForm] = useState({
    membershipPrice: '5.00',
    membershipTitle: 'Unlock Membership Tasks',
    membershipTitleBn: 'মেম্বারশিপ টাস্ক আনলক করুন',
    membershipDesc: 'Purchase membership to unlock and complete exclusive Membership Tasks.',
    membershipDescBn: 'মেম্বারশিপ কিনে এক্সক্লুসিভ মেম্বারশিপ টাস্ক সম্পন্ন করুন।',
    binanceId: '',
    bkashNumber: '',
    nagadNumber: '',
    binanceEnabled: true,
    bkashEnabled: true,
    nagadEnabled: true,
    depositEnabled: true,
    withdrawEnabled: true,
    minDeposit: '1.00',
    minWithdraw: '1.00',
    depositNote: '',
    depositNoteBn: '',
    withdrawNote: '',
    withdrawNoteBn: '',
    bdtRate: String(DEFAULT_BDT_RATE),
  });
  const [settingsSaving, setSettingsSaving] = useState(false);

  // Home Image Modal & Bulk Add Modal
  const [imgModalOpen, setImgModalOpen] = useState(false);
  const [bulkImgModalOpen, setBulkImgModalOpen] = useState(false);
  const [bulkImgUrls, setBulkImgUrls] = useState('');
  const [bulkImgTitle, setBulkImgTitle] = useState('');
  const [bulkImgTitleBn, setBulkImgTitleBn] = useState('');
  const [bulkImgSaving, setBulkImgSaving] = useState(false);
  const [editingImg, setEditingImg] = useState<HomeImage | null>(null);
  const [imgForm, setImgForm] = useState({
    imageUrl: '',
    title: '',
    titleBn: '',
    sortOrder: '1',
    active: true,
  });
  const [imgSaving, setImgSaving] = useState(false);
  const [galleryUploading, setGalleryUploading] = useState(false);
  const [galleryPreviews, setGalleryPreviews] = useState<string[]>([]);
  const [singleFileBusy, setSingleFileBusy] = useState(false);
  const multiGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const singleGalleryInputRef = useRef<HTMLInputElement | null>(null);

  // Task Modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: '',
    titleBn: '',
    description: '',
    descriptionBn: '',
    instructions: '',
    instructionsBn: '',
    tier: 'free' as TaskTier,
    category: 'app_test' as TaskCategory,
    reward: '1.00',
    taskUrl: '',
    holdSeconds: '5',
    maxCompletions: '100',
    perUserMode: 'multiple' as 'once' | 'multiple',
    maxPerUser: '0',
    status: 'active' as TaskStatus,
    featured: false,
  });
  const [taskSaving, setTaskSaving] = useState(false);

  // Announcement Modal
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annForm, setAnnForm] = useState({
    title: '',
    titleBn: '',
    body: '',
    bodyBn: '',
    priority: 'normal' as AnnouncementPriority,
  });
  const [annSaving, setAnnSaving] = useState(false);

  // Balance Adjust Modal
  const [adjustTarget, setAdjustTarget] = useState<UserProfile | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<'credit' | 'debit'>('credit');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustSaving, setAdjustSaving] = useState(false);

  // Delete Confirm Modal
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'task' | 'announcement' | 'homeImage' | 'admin';
    id: string;
  } | null>(null);

  // Deposit Screenshot Preview Modal
  const [previewScreenshot, setPreviewScreenshot] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin || !auth.currentUser) {
      setLoading(false);
      return;
    }

    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 3) setLoading(false);
    };

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UserProfile);
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setUsers(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubWallets = onSnapshot(
      query(collection(db, 'wallets'), limit(150)),
      (snap) => {
        const map = new Map<string, Wallet>();
        snap.docs.forEach((d) => {
          const data = d.data() as Wallet;
          map.set(data.userId || d.id, data);
        });
        setWallets(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'wallets')
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'tasks'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Task, 'id'>) }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setTasks(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
    );

    const unsubImages = onSnapshot(
      query(collection(db, 'homeImages'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HomeImage, 'id'>) }));
        list.sort((a, b) => a.sortOrder - b.sortOrder || getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setHomeImages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'homeImages')
    );

    const unsubSubs = onSnapshot(
      query(collection(db, 'submissions'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskSubmission, 'id'>) }));
        list.sort((a, b) => getTimestampMillis(b.submittedAt) - getTimestampMillis(a.submittedAt));
        setSubmissions(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'submissions')
    );

    const unsubMems = onSnapshot(
      query(collection(db, 'membershipRequests'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MembershipRequest, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setMembershipRequests(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'membershipRequests')
    );

    const unsubWds = onSnapshot(
      query(collection(db, 'withdrawalRequests'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WithdrawalRequest, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setWithdrawals(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawalRequests')
    );

    const unsubDeps = onSnapshot(
      query(collection(db, 'depositRequests'), limit(150)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DepositRequest, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setDeposits(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'depositRequests')
    );

    const unsubAnns = onSnapshot(
      query(collection(db, 'announcements'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Announcement, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setAnnouncements(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'announcements')
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'membership'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() as PlatformSettings;
          setSettingsForm({
            membershipPrice: String(d.membershipPrice ?? 5),
            membershipTitle: d.membershipTitle || 'Unlock Membership Tasks',
            membershipTitleBn: d.membershipTitleBn || '',
            membershipDesc: d.membershipDesc || '',
            membershipDescBn: d.membershipDescBn || '',
            binanceId: d.binanceId || '',
            bkashNumber: d.bkashNumber || '',
            nagadNumber: d.nagadNumber || '',
            binanceEnabled: d.binanceEnabled !== false,
            bkashEnabled: d.bkashEnabled !== false,
            nagadEnabled: d.nagadEnabled !== false,
            depositEnabled: d.depositEnabled !== false,
            withdrawEnabled: d.withdrawEnabled !== false,
            minDeposit: String(d.minDeposit ?? 1),
            minWithdraw: String(d.minWithdraw ?? 1),
            depositNote: d.depositNote || '',
            depositNoteBn: d.depositNoteBn || '',
            withdrawNote: d.withdrawNote || '',
            withdrawNoteBn: d.withdrawNoteBn || '',
            bdtRate: String(d.bdtRate ?? DEFAULT_BDT_RATE),
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/membership')
    );

    const unsubAdmins = onSnapshot(
      query(collection(db, 'admins'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AdminRecord, 'id'>),
        }));
        list.sort((a, b) => getTimestampMillis(b.grantedAt) - getTimestampMillis(a.grantedAt));
        setAdminRecords(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'admins')
    );

    return () => {
      unsubUsers();
      unsubWallets();
      unsubTasks();
      unsubImages();
      unsubSubs();
      unsubMems();
      unsubWds();
      unsubDeps();
      unsubAnns();
      unsubSettings();
      unsubAdmins();
    };
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">{t.admin.accessDenied}</h1>
          <p className="text-sm text-slate-600">{t.admin.accessDeniedBody}</p>
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer"
          >
            {t.admin.backToApp}
          </button>
        </div>
      </div>
    );
  }

  const pendingSubsCount = submissions.filter((s) => s.status === 'pending').length;
  const pendingMemCount = membershipRequests.filter((m) => m.status === 'pending').length;
  const pendingWdCount = withdrawals.filter((w) => w.status === 'pending').length;
  const pendingDepCount = deposits.filter((d) => d.status === 'pending').length;
  const activeTasksCount = tasks.filter((x) => x.status === 'active').length;
  const totalWithdrawnSum = Array.from(wallets.values()).reduce(
    (sum, w) => sum + (w.totalWithdrawn || 0),
    0
  );

  // --- Home Image Handlers ---
  const openCreateImage = () => {
    setEditingImg(null);
    setImgForm({
      imageUrl: '',
      title: '',
      titleBn: '',
      sortOrder: String(homeImages.length + 1),
      active: true,
    });
    setImgModalOpen(true);
  };

  const openEditImage = (img: HomeImage) => {
    setEditingImg(img);
    setImgForm({
      imageUrl: img.imageUrl,
      title: img.title,
      titleBn: img.titleBn,
      sortOrder: String(img.sortOrder),
      active: img.active,
    });
    setImgModalOpen(true);
  };

  const handlePickSingleGalleryFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSingleFileBusy(true);
    try {
      const dataUrl = await compressImageFile(file);
      setImgForm((p) => ({ ...p, imageUrl: dataUrl }));
    } catch (error) {
      onNotify(error instanceof Error ? error.message : t.common.errorGeneric, 'error');
    } finally {
      setSingleFileBusy(false);
    }
  };

  const handleMultiGallerySelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 12);
    e.target.value = '';
    if (files.length === 0) return;

    const uid = auth.currentUser?.uid;
    if (!uid) return;

    setGalleryUploading(true);
    setGalleryPreviews([]);
    try {
      const compressed: string[] = [];
      for (const file of files) {
        const dataUrl = await compressImageFile(file);
        compressed.push(dataUrl);
      }
      setGalleryPreviews(compressed);
      const startOrder = homeImages.length + 1;
      for (let idx = 0; idx < compressed.length; idx += 1) {
        await addDoc(collection(db, 'homeImages'), {
          imageUrl: compressed[idx],
          title: '',
          titleBn: '',
          sortOrder: Math.min(9999, startOrder + idx),
          active: true,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setGalleryPreviews([]);
      onNotify(`${compressed.length} ${t.admin.images.uploadSuccess}`, 'success');
    } catch (error) {
      if (error instanceof Error && !error.message.includes('Firestore')) {
        onNotify(error.message, 'error');
      } else {
        handleFirestoreError(error, OperationType.CREATE, 'homeImages');
      }
    } finally {
      setGalleryUploading(false);
    }
  };

  const handleSaveImage = async (e: FormEvent) => {
    e.preventDefault();
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const cleanUrl = imgForm.imageUrl.trim();
    const isDataImg = cleanUrl.startsWith('data:image/');
    if (
      !isValidSafeImageSrc(cleanUrl) ||
      (!isDataImg && cleanUrl.length > LIMITS.urlMax)
    ) {
      onNotify(t.admin.images.noPhotosSelected, 'error');
      return;
    }

    setImgSaving(true);
    try {
      const payload = {
        imageUrl: cleanUrl,
        title: imgForm.title.trim().slice(0, LIMITS.imageTitleMax),
        titleBn: imgForm.titleBn.trim().slice(0, LIMITS.imageTitleBnMax),
        sortOrder: Math.max(0, Math.min(9999, Math.floor(Number(imgForm.sortOrder) || 0))),
        active: imgForm.active,
        updatedAt: serverTimestamp(),
      };
      if (editingImg) {
        await updateDoc(doc(db, 'homeImages', editingImg.id), payload);
        onNotify(t.admin.images.updated, 'success');
      } else {
        await addDoc(collection(db, 'homeImages'), {
          ...payload,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
        onNotify(t.admin.images.created, 'success');
      }
      setImgModalOpen(false);
    } catch (error) {
      handleFirestoreError(
        error,
        editingImg ? OperationType.UPDATE : OperationType.CREATE,
        'homeImages'
      );
    } finally {
      setImgSaving(false);
    }
  };

  const handleSaveBulkImages = async (e: FormEvent) => {
    e.preventDefault();
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const urls = bulkImgUrls
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('https://') && isValidHttpsUrl(line));

    if (urls.length === 0) {
      onNotify(t.admin.images.bulkInvalid, 'error');
      return;
    }

    setBulkImgSaving(true);
    try {
      const startOrder = homeImages.length + 1;
      await Promise.all(
        urls.slice(0, 20).map((url, idx) =>
          addDoc(collection(db, 'homeImages'), {
            imageUrl: url.slice(0, LIMITS.urlMax),
            title: bulkImgTitle.trim().slice(0, LIMITS.imageTitleMax),
            titleBn: bulkImgTitleBn.trim().slice(0, LIMITS.imageTitleBnMax),
            sortOrder: Math.min(9999, startOrder + idx),
            active: true,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        )
      );
      setBulkImgUrls('');
      setBulkImgTitle('');
      setBulkImgTitleBn('');
      setBulkImgModalOpen(false);
      onNotify(`${Math.min(urls.length, 20)} ${t.admin.images.bulkAdded}`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'homeImages');
    } finally {
      setBulkImgSaving(false);
    }
  };

  // --- Platform Settings Handler (Membership + Wallet) ---
  const handleSaveSettings = async (e: FormEvent, successMsg?: string) => {
    e.preventDefault();
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const price = roundMoney(Number(settingsForm.membershipPrice));
    const minDep = roundMoney(Number(settingsForm.minDeposit));
    const minWd = roundMoney(Number(settingsForm.minWithdraw));
    const bdtRateVal = Number(settingsForm.bdtRate);
    const safeBdtRate =
      Number.isFinite(bdtRateVal) && bdtRateVal >= 1 && bdtRateVal <= 10000
        ? Math.round(bdtRateVal * 100) / 100
        : DEFAULT_BDT_RATE;
    if (!Number.isFinite(price) || price < 0.01) {
      onNotify('Enter a valid membership fee ($0.01 minimum).', 'error');
      return;
    }
    if (!Number.isFinite(minDep) || minDep < 0.01 || !Number.isFinite(minWd) || minWd < 0.01) {
      onNotify('Minimum deposit and withdraw must be at least $0.01.', 'error');
      return;
    }
    setSettingsSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'membership'), {
        membershipPrice: price,
        membershipTitle: settingsForm.membershipTitle.trim().slice(0, 140),
        membershipTitleBn: settingsForm.membershipTitleBn.trim().slice(0, 180),
        membershipDesc: settingsForm.membershipDesc.trim().slice(0, 800),
        membershipDescBn: settingsForm.membershipDescBn.trim().slice(0, 1000),
        binanceId: settingsForm.binanceId.trim().slice(0, 120),
        bkashNumber: settingsForm.bkashNumber.trim().slice(0, 60),
        nagadNumber: settingsForm.nagadNumber.trim().slice(0, 60),
        binanceEnabled: settingsForm.binanceEnabled,
        bkashEnabled: settingsForm.bkashEnabled,
        nagadEnabled: settingsForm.nagadEnabled,
        depositEnabled: settingsForm.depositEnabled,
        withdrawEnabled: settingsForm.withdrawEnabled,
        minDeposit: minDep,
        minWithdraw: minWd,
        depositNote: settingsForm.depositNote.trim().slice(0, 600),
        depositNoteBn: settingsForm.depositNoteBn.trim().slice(0, 800),
        withdrawNote: settingsForm.withdrawNote.trim().slice(0, 600),
        withdrawNoteBn: settingsForm.withdrawNoteBn.trim().slice(0, 800),
        bdtRate: safeBdtRate,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
      onNotify(successMsg || t.admin.memberships.savedSettings, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/membership');
    } finally {
      setSettingsSaving(false);
    }
  };

  // --- Multi-Admin Email Management ---
  const handleAddAdminEmail = async (e: FormEvent) => {
    e.preventDefault();
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const emailLower = newAdminEmail.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(emailLower) || emailLower.length > 254) {
      onNotify(t.admin.admins.invalidEmail, 'error');
      return;
    }
    if (isBootstrapAdminEmail(emailLower)) {
      setNewAdminEmail('');
      onNotify(t.admin.admins.ownerBadge, 'info');
      return;
    }
    setAdminAdding(true);
    try {
      await setDoc(doc(db, 'admins', emailLower), {
        email: emailLower,
        note: newAdminNote.trim().slice(0, 120),
        addedBy: uid,
        grantedAt: serverTimestamp(),
      });
      setNewAdminEmail('');
      setNewAdminNote('');
      onNotify(t.admin.admins.added, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${emailLower}`);
    } finally {
      setAdminAdding(false);
    }
  };

  const adjustMembershipPriceBy = (delta: number) => {
    const curr = Number(settingsForm.membershipPrice) || 0;
    const next = Math.max(0.01, roundMoney(curr + delta));
    setSettingsForm((p) => ({ ...p, membershipPrice: next.toFixed(2) }));
  };

  // --- Task Handlers ---
  const openCreateTask = () => {
    setEditingTask(null);
    setTaskForm({
      title: '',
      titleBn: '',
      description: '',
      descriptionBn: '',
      instructions: '',
      instructionsBn: '',
      tier: 'free',
      category: 'app_test',
      reward: '1.00',
      taskUrl: '',
      holdSeconds: '5',
      maxCompletions: '100',
      perUserMode: 'multiple',
      maxPerUser: '0',
      status: 'active',
      featured: false,
    });
    setTaskModalOpen(true);
  };

  const openEditTask = (task: Task) => {
    const existingCap = Math.max(0, Math.floor(task.maxPerUser ?? 0));
    setEditingTask(task);
    setTaskForm({
      title: task.title,
      titleBn: task.titleBn,
      description: task.description,
      descriptionBn: task.descriptionBn,
      instructions: task.instructions,
      instructionsBn: task.instructionsBn,
      tier: task.tier || 'free',
      category: task.category,
      reward: String(task.reward),
      taskUrl: task.taskUrl || '',
      holdSeconds: String(task.holdSeconds ?? 5),
      maxCompletions: String(task.maxCompletions),
      perUserMode: existingCap === 1 ? 'once' : 'multiple',
      maxPerUser: String(existingCap),
      status: task.status,
      featured: task.featured,
    });
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const cleanTitle = taskForm.title.trim().slice(0, LIMITS.taskTitleMax);
    const cleanDesc = taskForm.description.trim().slice(0, LIMITS.taskDescMax);
    const cleanInstr = taskForm.instructions.trim().slice(0, LIMITS.taskInstrMax);
    const cleanTaskUrl = taskForm.taskUrl.trim().slice(0, LIMITS.urlMax);
    const holdSeconds = Math.max(0, Math.min(300, Math.floor(Number(taskForm.holdSeconds) || 0)));
    const reward = roundMoney(Number(taskForm.reward));
    const maxCompletions = Math.max(1, Math.min(1000000, Math.floor(Number(taskForm.maxCompletions) || 1)));
    if (!cleanTitle || !cleanDesc || !cleanInstr) {
      onNotify(
        lang === 'bn'
          ? 'টাস্কের শিরোনাম, বিবরণ ও নির্দেশনা পূরণ করুন।'
          : 'Please fill in task title, description, and instructions.',
        'error'
      );
      return;
    }
    if (cleanTaskUrl && (!cleanTaskUrl.startsWith('https://') || !isValidHttpsUrl(cleanTaskUrl))) {
      onNotify(t.tasks.invalidProofUrl, 'error');
      return;
    }
    if (!Number.isFinite(reward) || reward < 0.01 || reward > 100000) {
      onNotify(
        lang === 'bn'
          ? 'পুরস্কার অবশ্যই $0.01 থেকে $100,000 এর মধ্যে হতে হবে।'
          : 'Reward must be between $0.01 and $100,000.',
        'error'
      );
      return;
    }
    if (editingTask && maxCompletions < Math.floor(editingTask.completedCount || 0)) {
      const done = Math.floor(editingTask.completedCount || 0);
      onNotify(
        lang === 'bn'
          ? `সর্বোচ্চ সম্পন্ন সীমা বর্তমান সম্পন্ন সংখ্যার (${done}) চেয়ে কম হতে পারবে না।`
          : `Max completions cannot be less than current completed count (${done}).`,
        'error'
      );
      return;
    }

    const rawPerUser =
      taskForm.perUserMode === 'once'
        ? 1
        : Math.max(0, Math.min(maxCompletions, Math.floor(Number(taskForm.maxPerUser) || 0)));

    setTaskSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        titleBn: taskForm.titleBn.trim().slice(0, LIMITS.taskTitleBnMax),
        description: cleanDesc,
        descriptionBn: taskForm.descriptionBn.trim().slice(0, LIMITS.taskDescBnMax),
        instructions: cleanInstr,
        instructionsBn: taskForm.instructionsBn.trim().slice(0, LIMITS.taskInstrBnMax),
        tier: taskForm.tier,
        category: taskForm.category,
        reward,
        taskUrl: cleanTaskUrl,
        holdSeconds: cleanTaskUrl ? holdSeconds : 0,
        featured: taskForm.featured,
        status: taskForm.status,
        maxCompletions,
        maxPerUser: rawPerUser,
        updatedAt: serverTimestamp(),
      };

      if (editingTask) {
        await updateDoc(doc(db, 'tasks', editingTask.id), payload);
        onNotify(t.admin.tasks.updated, 'success');
      } else {
        await addDoc(collection(db, 'tasks'), {
          ...payload,
          completedCount: 0,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
        onNotify(t.admin.tasks.created, 'success');
      }
      setTaskModalOpen(false);
    } catch (error) {
      handleFirestoreError(error, editingTask ? OperationType.UPDATE : OperationType.CREATE, 'tasks');
    } finally {
      setTaskSaving(false);
    }
  };

  // --- Submission Review (Atomic Transaction + Automatic 3% Referral Commission) ---
  const handleReviewSubmission = async (sub: TaskSubmission, decision: 'approved' | 'rejected') => {
    const adminUid = auth.currentUser?.uid;
    if (!adminUid) return;
    const note = (reviewNotes[sub.id] || '').trim().slice(0, LIMITS.adminNoteMax);

    setBusyId(sub.id);
    try {
      if (decision === 'rejected') {
        await updateDoc(doc(db, 'submissions', sub.id), {
          status: 'rejected',
          adminNote: note,
          reviewedAt: serverTimestamp(),
          reviewedBy: adminUid,
        });
        onNotify(t.admin.review.rejectedMsg, 'info');
      } else {
        await runTransaction(db, async (tx) => {
          const subRef = doc(db, 'submissions', sub.id);
          const walletRef = doc(db, 'wallets', sub.userId);
          const taskRef = doc(db, 'tasks', sub.taskId);
          const referralRef = doc(db, 'referrals', sub.userId);

          const [subSnap, walletSnap, taskSnap, referralSnap] = await Promise.all([
            tx.get(subRef),
            tx.get(walletRef),
            tx.get(taskRef),
            tx.get(referralRef),
          ]);

          if (!subSnap.exists() || subSnap.data().status !== 'pending') {
            throw new Error('Submission is no longer pending.');
          }
          if (!walletSnap.exists()) {
            throw new Error('User wallet not found.');
          }
          if (!taskSnap.exists()) {
            throw new Error(
              lang === 'bn'
                ? 'এই টাস্কটি আর নেই — সাবমিশনটি Reject করুন।'
                : 'Task no longer exists. Please reject this submission.'
            );
          }

          const currentTask = taskSnap.data() as Task;
          const currentCompleted = Math.floor(currentTask.completedCount || 0);
          const currentMax = Math.max(1, Math.floor(currentTask.maxCompletions || 1));
          if (currentCompleted >= currentMax) {
            throw new Error(
              lang === 'bn'
                ? `এই টাস্কের লিমিট (${currentMax}/${currentMax}) শেষ হয়ে গেছে — আর Approve করা যাবে না, Reject করুন।`
                : `Task completion limit (${currentMax}/${currentMax}) reached. Reject this submission instead.`
            );
          }

          const perUserCap = Math.max(0, Math.floor(currentTask.maxPerUser ?? 0));
          if (perUserCap > 0) {
            const userSubsSnap = await getDocs(
              query(collection(db, 'submissions'), where('userId', '==', sub.userId), limit(250))
            );
            const userApprovedForTask = userSubsSnap.docs.filter((d) => {
              const data = d.data() as TaskSubmission;
              return data.taskId === sub.taskId && data.status === 'approved';
            }).length;
            if (userApprovedForTask >= perUserCap) {
              throw new Error(
                lang === 'bn'
                  ? `এই ইউজার ইতিমধ্যেই এই টাস্কটি সর্বোচ্চ সীমা (${perUserCap} বার) অনুযায়ী সম্পন্ন করেছে — আর Approve করা যাবে না, Reject করুন।`
                  : `This user already reached the per-user limit (${perUserCap}x) for this task. Reject this submission instead.`
              );
            }
          }

          // Check referrer wallet if this user has a referrer
          let referrerWalletSnap = null;
          let referralData: ReferralRecord | null = null;
          if (referralSnap.exists()) {
            referralData = referralSnap.data() as ReferralRecord;
            if (referralData.referrerId && referralData.referrerId !== sub.userId) {
              referrerWalletSnap = await tx.get(doc(db, 'wallets', referralData.referrerId));
            }
          }

          const currentWallet = walletSnap.data() as Wallet;
          const reward = roundMoney(sub.reward);

          tx.update(subRef, {
            status: 'approved',
            adminNote: note,
            reviewedAt: serverTimestamp(),
            reviewedBy: adminUid,
          });

          tx.update(walletRef, {
            balance: roundMoney(currentWallet.balance + reward),
            totalEarnings: roundMoney(currentWallet.totalEarnings + reward),
            completedTasks: Math.floor(currentWallet.completedTasks) + 1,
            updatedAt: serverTimestamp(),
          });

          tx.update(taskRef, {
            completedCount: currentCompleted + 1,
            updatedAt: serverTimestamp(),
          });

          const rewardTxRef = doc(collection(db, 'transactions'));
          tx.set(rewardTxRef, {
            userId: sub.userId,
            type: 'task_reward',
            direction: 'credit',
            amount: reward,
            status: 'completed',
            description: `Task reward: ${sub.taskTitle}`.slice(0, LIMITS.txDescMax),
            referenceId: sub.id,
            createdBy: adminUid,
            createdAt: serverTimestamp(),
          });

          // Automatically credit 3% referral commission to referrer
          const commission = roundMoney(reward * REFERRAL_COMMISSION_RATE);
          if (referralData && referrerWalletSnap?.exists() && commission >= 0.01) {
            const refWallet = referrerWalletSnap.data() as Wallet;
            tx.update(doc(db, 'wallets', referralData.referrerId), {
              balance: roundMoney(refWallet.balance + commission),
              totalEarnings: roundMoney(refWallet.totalEarnings + commission),
              referralEarnings: roundMoney((refWallet.referralEarnings ?? 0) + commission),
              updatedAt: serverTimestamp(),
            });

            tx.update(referralRef, {
              commissionEarned: roundMoney((referralData.commissionEarned ?? 0) + commission),
            });

            const commTxRef = doc(collection(db, 'transactions'));
            tx.set(commTxRef, {
              userId: referralData.referrerId,
              type: 'referral_commission',
              direction: 'credit',
              amount: commission,
              status: 'completed',
              description: `3% referral commission from ${sub.userName}`.slice(0, LIMITS.txDescMax),
              referenceId: sub.id,
              createdBy: adminUid,
              createdAt: serverTimestamp(),
            });
          }
        });
        onNotify(t.admin.review.approvedMsg, 'success');
      }
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('no longer pending') ||
          error.message.includes('completion limit') ||
          error.message.includes('per-user limit') ||
          error.message.includes('লিমিট') ||
          error.message.includes('সর্বোচ্চ সীমা') ||
          error.message.includes('no longer exists') ||
          error.message.includes('টাস্কটি আর নেই'))
      ) {
        onNotify(error.message, 'error');
      } else {
        handleFirestoreError(error, OperationType.WRITE, `submissions/${sub.id}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  // --- Membership Request Review ---
  const handleReviewMembership = async (
    req: MembershipRequest,
    decision: 'approved' | 'rejected'
  ) => {
    const adminUid = auth.currentUser?.uid;
    if (!adminUid) return;
    const note = (reviewNotes[req.id] || '').trim().slice(0, LIMITS.adminNoteMax);

    setBusyId(req.id);
    try {
      if (decision === 'rejected') {
        await updateDoc(doc(db, 'membershipRequests', req.id), {
          status: 'rejected',
          adminNote: note,
          reviewedAt: serverTimestamp(),
          reviewedBy: adminUid,
        });
        onNotify(t.admin.review.rejectedMsg, 'info');
      } else {
        await runTransaction(db, async (tx) => {
          const reqRef = doc(db, 'membershipRequests', req.id);
          const walletRef = doc(db, 'wallets', req.userId);
          const [reqSnap, walletSnap] = await Promise.all([tx.get(reqRef), tx.get(walletRef)]);

          if (!reqSnap.exists() || reqSnap.data().status !== 'pending') {
            throw new Error('Membership request is no longer pending.');
          }
          if (!walletSnap.exists()) {
            throw new Error('User wallet not found.');
          }

          tx.update(reqRef, {
            status: 'approved',
            adminNote: note,
            reviewedAt: serverTimestamp(),
            reviewedBy: adminUid,
          });

          tx.update(walletRef, {
            membershipActive: true,
            membershipActivatedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const txRef = doc(collection(db, 'transactions'));
          tx.set(txRef, {
            userId: req.userId,
            type: 'membership',
            direction: 'debit',
            amount: roundMoney(req.amount),
            status: 'completed',
            description: `Membership activated via ${t.methods[req.method]}`.slice(0, LIMITS.txDescMax),
            referenceId: req.id,
            createdBy: adminUid,
            createdAt: serverTimestamp(),
          });
        });
        onNotify(t.admin.memberships.approved, 'success');
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('no longer pending')) {
        onNotify(error.message, 'error');
      } else {
        handleFirestoreError(error, OperationType.WRITE, `membershipRequests/${req.id}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleMembership = async (u: UserProfile, nextActive: boolean) => {
    setBusyId(u.uid);
    try {
      await updateDoc(doc(db, 'wallets', u.uid), {
        membershipActive: nextActive,
        ...(nextActive ? { membershipActivatedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
      onNotify(
        nextActive ? t.admin.memberships.approved : 'Membership revoked.',
        'success'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wallets/${u.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  // --- Withdrawal Review ---
  const handleReviewWithdrawal = async (
    req: WithdrawalRequest,
    decision: 'approved' | 'rejected'
  ) => {
    const adminUid = auth.currentUser?.uid;
    if (!adminUid) return;
    const note = (reviewNotes[req.id] || '').trim().slice(0, LIMITS.adminNoteMax);

    setBusyId(req.id);
    try {
      if (decision === 'rejected') {
        await updateDoc(doc(db, 'withdrawalRequests', req.id), {
          status: 'rejected',
          adminNote: note,
          reviewedAt: serverTimestamp(),
          reviewedBy: adminUid,
        });
        onNotify(t.admin.review.rejectedMsg, 'info');
      } else {
        await runTransaction(db, async (tx) => {
          const reqRef = doc(db, 'withdrawalRequests', req.id);
          const walletRef = doc(db, 'wallets', req.userId);
          const [reqSnap, walletSnap] = await Promise.all([tx.get(reqRef), tx.get(walletRef)]);
          if (!reqSnap.exists() || reqSnap.data().status !== 'pending') {
            throw new Error('Withdrawal request is no longer pending.');
          }
          if (!walletSnap.exists()) throw new Error('User wallet not found.');

          const currentWallet = walletSnap.data() as Wallet;
          const amount = roundMoney(req.amount);
          if (currentWallet.balance < amount) {
            throw new Error('User wallet balance is insufficient for this withdrawal.');
          }

          tx.update(reqRef, {
            status: 'approved',
            adminNote: note,
            reviewedAt: serverTimestamp(),
            reviewedBy: adminUid,
          });

          tx.update(walletRef, {
            balance: roundMoney(currentWallet.balance - amount),
            totalWithdrawn: roundMoney(currentWallet.totalWithdrawn + amount),
            updatedAt: serverTimestamp(),
          });

          const txRef = doc(collection(db, 'transactions'));
          tx.set(txRef, {
            userId: req.userId,
            type: 'withdrawal',
            direction: 'debit',
            amount,
            status: 'completed',
            description: `Withdrawal via ${t.methods[req.method]}`.slice(0, LIMITS.txDescMax),
            referenceId: req.id,
            createdBy: adminUid,
            createdAt: serverTimestamp(),
          });
        });
        onNotify(t.admin.review.approvedMsg, 'success');
      }
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('insufficient') || error.message.includes('no longer pending'))
      ) {
        onNotify(error.message, 'error');
      } else {
        handleFirestoreError(error, OperationType.WRITE, `withdrawalRequests/${req.id}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  // --- Deposit Review ---
  const handleReviewDeposit = async (req: DepositRequest, decision: 'approved' | 'rejected') => {
    const adminUid = auth.currentUser?.uid;
    if (!adminUid) return;
    const note = (reviewNotes[req.id] || '').trim().slice(0, LIMITS.adminNoteMax);

    setBusyId(req.id);
    try {
      if (decision === 'rejected') {
        await updateDoc(doc(db, 'depositRequests', req.id), {
          status: 'rejected',
          adminNote: note,
          reviewedAt: serverTimestamp(),
          reviewedBy: adminUid,
        });
        onNotify(t.admin.review.rejectedMsg, 'info');
      } else {
        await runTransaction(db, async (tx) => {
          const reqRef = doc(db, 'depositRequests', req.id);
          const walletRef = doc(db, 'wallets', req.userId);
          const [reqSnap, walletSnap] = await Promise.all([tx.get(reqRef), tx.get(walletRef)]);
          if (!reqSnap.exists() || reqSnap.data().status !== 'pending') {
            throw new Error('Deposit request is no longer pending.');
          }
          if (!walletSnap.exists()) throw new Error('User wallet not found.');

          const currentWallet = walletSnap.data() as Wallet;
          const amount = roundMoney(req.amount);

          tx.update(reqRef, {
            status: 'approved',
            adminNote: note,
            reviewedAt: serverTimestamp(),
            reviewedBy: adminUid,
          });

          tx.update(walletRef, {
            balance: roundMoney(currentWallet.balance + amount),
            totalDeposited: roundMoney(currentWallet.totalDeposited + amount),
            updatedAt: serverTimestamp(),
          });

          const txRef = doc(collection(db, 'transactions'));
          tx.set(txRef, {
            userId: req.userId,
            type: 'deposit',
            direction: 'credit',
            amount,
            status: 'completed',
            description: `Deposit via ${t.methods[req.method]} (${req.transactionRef})`.slice(
              0,
              LIMITS.txDescMax
            ),
            referenceId: req.id,
            createdBy: adminUid,
            createdAt: serverTimestamp(),
          });
        });
        onNotify(t.admin.review.approvedMsg, 'success');
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('no longer pending')) {
        onNotify(error.message, 'error');
      } else {
        handleFirestoreError(error, OperationType.WRITE, `depositRequests/${req.id}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  // --- Manual Balance Adjust ---
  const handleAdjustBalance = async (e: FormEvent) => {
    e.preventDefault();
    const adminUid = auth.currentUser?.uid;
    if (!adminUid || !adjustTarget) return;

    const amount = roundMoney(Number(adjustAmount));
    const reason = adjustReason.trim();
    if (!Number.isFinite(amount) || amount < 0.01) {
      onNotify('Enter a valid amount ($0.01 minimum).', 'error');
      return;
    }
    if (reason.length < 2) {
      onNotify('Please provide a reason for this adjustment.', 'error');
      return;
    }

    setAdjustSaving(true);
    try {
      await runTransaction(db, async (tx) => {
        const walletRef = doc(db, 'wallets', adjustTarget.uid);
        const walletSnap = await tx.get(walletRef);
        if (!walletSnap.exists()) throw new Error('User wallet not found.');

        const currentWallet = walletSnap.data() as Wallet;
        const nextBalance =
          adjustDirection === 'credit'
            ? roundMoney(currentWallet.balance + amount)
            : roundMoney(currentWallet.balance - amount);

        if (nextBalance < 0) throw new Error('Cannot debit below $0.00 balance.');

        tx.update(walletRef, {
          balance: nextBalance,
          updatedAt: serverTimestamp(),
        });

        const txRef = doc(collection(db, 'transactions'));
        tx.set(txRef, {
          userId: adjustTarget.uid,
          type: adjustDirection === 'credit' ? 'admin_credit' : 'admin_debit',
          direction: adjustDirection,
          amount,
          status: 'completed',
          description: reason.slice(0, LIMITS.txDescMax),
          referenceId: adminUid,
          createdBy: adminUid,
          createdAt: serverTimestamp(),
        });
      });

      setAdjustTarget(null);
      setAdjustAmount('');
      setAdjustReason('');
      onNotify(t.admin.users.adjusted, 'success');
    } catch (error) {
      if (error instanceof Error && error.message.includes('Cannot debit')) {
        onNotify(error.message, 'error');
      } else {
        handleFirestoreError(error, OperationType.WRITE, `wallets/${adjustTarget.uid}`);
      }
    } finally {
      setAdjustSaving(false);
    }
  };

  // --- Announcements ---
  const openCreateAnn = () => {
    setEditingAnn(null);
    setAnnForm({ title: '', titleBn: '', body: '', bodyBn: '', priority: 'normal' });
    setAnnModalOpen(true);
  };

  const openEditAnn = (ann: Announcement) => {
    setEditingAnn(ann);
    setAnnForm({
      title: ann.title,
      titleBn: ann.titleBn,
      body: ann.body,
      bodyBn: ann.bodyBn,
      priority: ann.priority,
    });
    setAnnModalOpen(true);
  };

  const handleSaveAnn = async (e: FormEvent) => {
    e.preventDefault();
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setAnnSaving(true);
    try {
      const payload = {
        title: annForm.title.trim().slice(0, LIMITS.announcementTitleMax),
        titleBn: annForm.titleBn.trim().slice(0, LIMITS.announcementTitleBnMax),
        body: annForm.body.trim().slice(0, LIMITS.announcementBodyMax),
        bodyBn: annForm.bodyBn.trim().slice(0, LIMITS.announcementBodyBnMax),
        priority: annForm.priority,
        updatedAt: serverTimestamp(),
      };
      if (editingAnn) {
        await updateDoc(doc(db, 'announcements', editingAnn.id), payload);
      } else {
        await addDoc(collection(db, 'announcements'), {
          ...payload,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
      }
      setAnnModalOpen(false);
      onNotify(t.admin.announcements.save, 'success');
    } catch (error) {
      handleFirestoreError(
        error,
        editingAnn ? OperationType.UPDATE : OperationType.CREATE,
        'announcements'
      );
    } finally {
      setAnnSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'task') {
        await deleteDoc(doc(db, 'tasks', deleteTarget.id));
        onNotify(t.admin.tasks.deleted, 'info');
      } else if (deleteTarget.kind === 'homeImage') {
        await deleteDoc(doc(db, 'homeImages', deleteTarget.id));
        onNotify(t.admin.images.deleted, 'info');
      } else if (deleteTarget.kind === 'admin') {
        await deleteDoc(doc(db, 'admins', deleteTarget.id));
        onNotify(t.admin.admins.removed, 'info');
      } else {
        await deleteDoc(doc(db, 'announcements', deleteTarget.id));
        onNotify(t.admin.announcements.deleted, 'info');
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `${deleteTarget.kind}s/${deleteTarget.id}`
      );
    } finally {
      setDeleteTarget(null);
    }
  };

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'overview', label: t.admin.tabs.overview, icon: LayoutDashboard },
    { id: 'homeImages', label: t.admin.tabs.homeImages, icon: ImageIcon, count: homeImages.length },
    { id: 'tasks', label: t.admin.tabs.tasks, icon: ListChecks, count: tasks.length },
    { id: 'submissions', label: t.admin.tabs.submissions, icon: ClipboardCheck, count: pendingSubsCount },
    { id: 'memberships', label: t.admin.tabs.memberships, icon: Crown, count: pendingMemCount },
    { id: 'walletSettings', label: t.admin.tabs.walletSettings, icon: Settings },
    { id: 'withdrawals', label: t.admin.tabs.withdrawals, icon: WalletIcon, count: pendingWdCount },
    { id: 'deposits', label: t.admin.tabs.deposits, icon: WalletIcon, count: pendingDepCount },
    { id: 'users', label: t.admin.tabs.users, icon: Users, count: users.length },
    { id: 'announcements', label: t.admin.tabs.announcements, icon: Megaphone, count: announcements.length },
    { id: 'admins', label: t.admin.tabs.admins, icon: Shield, count: adminRecords.length + BOOTSTRAP_ADMIN_EMAILS.length },
  ];

  const approvedSubsCount = submissions.filter((s) => s.status === 'approved').length;
  const filteredSubs = submissions.filter((s) =>
    subFilter === 'all' ? true : s.status === subFilter
  );
  const filteredMems = membershipRequests.filter((m) => memFilter === 'all' || m.status === 'pending');
  const filteredWds = withdrawals.filter((w) => wdFilter === 'all' || w.status === 'pending');
  const filteredDeps = deposits.filter((d) => depFilter === 'all' || d.status === 'pending');
  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-950 text-white p-5">
        <div className="pb-6 border-b border-white/10">
          <BrandLogo inverted />
          <p className="text-xs text-slate-400 mt-2">{t.admin.title}</p>
        </div>

        <nav className="flex-1 py-5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl flex items-center justify-between text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className={`text-xs tabular-nums ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onBack}
          className="min-h-[42px] px-3.5 py-2 rounded-xl flex items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.admin.backToApp}</span>
        </button>
      </aside>

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="lg:hidden min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label={t.admin.backToApp}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {t.admin.title} — {navItems.find((i) => i.id === tab)?.label}
            </h1>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.admin.backToApp}
          </button>
        </header>

        {/* Mobile Tab Strip */}
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-2 overflow-x-auto flex items-center gap-1.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
              {typeof item.count === 'number' && item.count > 0 ? ` (${item.count})` : ''}
            </button>
          ))}
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t.common.loading}</span>
            </div>
          ) : (
            <>
              {/* OVERVIEW */}
              {tab === 'overview' && (
                <div className="space-y-6 animate-fade-up">
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                    {[
                      { label: t.admin.stats.totalUsers, value: String(users.length) },
                      { label: t.admin.stats.activeTasks, value: String(activeTasksCount) },
                      { label: t.admin.stats.pendingSubs, value: String(pendingSubsCount), accent: pendingSubsCount > 0 },
                      { label: t.admin.stats.pendingMemberships, value: String(pendingMemCount), accent: pendingMemCount > 0 },
                      { label: t.admin.stats.pendingWithdraws, value: String(pendingWdCount), accent: pendingWdCount > 0 },
                      { label: t.admin.stats.totalPaidOut, value: formatCurrency(totalWithdrawnSum) },
                    ].map((stat) => (
                      <div key={stat.label} className="bg-white border border-slate-200 rounded-2xl p-5">
                        <p className="text-xs font-medium text-slate-500">{stat.label}</p>
                        <p
                          className={`text-2xl sm:text-3xl font-bold tabular-nums mt-1.5 ${
                            stat.accent ? 'text-blue-700' : 'text-slate-900'
                          }`}
                        >
                          {stat.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={openCreateImage}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4" />
                      {t.admin.images.addNew}
                    </button>
                    <button
                      type="button"
                      onClick={openCreateTask}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      {t.admin.tasks.addNew}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('memberships')}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-sm font-semibold cursor-pointer"
                    >
                      <Crown className="w-4 h-4 text-blue-700" />
                      {t.admin.memberships.settingsTitle}
                    </button>
                  </div>
                </div>
              )}

              {/* HOME IMAGES */}
              {tab === 'homeImages' && (
                <div className="space-y-4 animate-fade-up">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900">
                        {t.admin.images.uploadFromGallery}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">{t.admin.images.uploadHint}</p>
                    </div>
                    <div className="flex flex-wrap gap-2.5 shrink-0">
                      <input
                        ref={multiGalleryInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/*"
                        multiple
                        onChange={(e) => void handleMultiGallerySelect(e)}
                        className="sr-only"
                      />
                      <button
                        type="button"
                        disabled={galleryUploading}
                        onClick={() => multiGalleryInputRef.current?.click()}
                        className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {galleryUploading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Upload className="w-4 h-4" />
                        )}
                        {galleryUploading ? t.admin.images.uploading : t.admin.images.pickPhotos}
                      </button>
                      <button
                        type="button"
                        onClick={openCreateImage}
                        className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-sm font-semibold cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        {t.admin.images.addNew}
                      </button>
                    </div>
                  </div>

                  {galleryPreviews.length > 0 && (
                    <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-2">
                      <p className="text-xs font-semibold text-blue-800">
                        {t.admin.images.uploading} ({galleryPreviews.length})
                      </p>
                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                        {galleryPreviews.map((src, i) => (
                          <div
                            key={i}
                            className="aspect-square rounded-lg overflow-hidden bg-white border border-blue-100"
                          >
                            <img src={src} alt="" className="w-full h-full object-cover" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {homeImages.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                      {t.admin.images.empty}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {homeImages.map((img) => (
                        <div
                          key={img.id}
                          className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
                        >
                          <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                            <img
                              src={img.imageUrl}
                              alt={img.title || 'Home image'}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-4 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs text-slate-500">
                                <span className={img.active ? 'text-emerald-700 font-semibold' : 'text-slate-500 font-semibold'}>
                                  {img.active ? t.status.active : t.status.paused}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span className="tabular-nums">#{img.sortOrder}</span>
                              </p>
                              <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                                {img.title || img.titleBn || '—'}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditImage(img)}
                                className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: 'homeImage', id: img.id })}
                                className="p-2 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TASKS */}
              {tab === 'tasks' && (
                <div className="space-y-4 animate-fade-up">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={openCreateTask}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      {t.admin.tasks.addNew}
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                    {tasks.length === 0 ? (
                      <p className="p-10 text-center text-sm text-slate-500">{t.admin.tasks.empty}</p>
                    ) : (
                      tasks.map((task) => {
                        const isMember = task.tier === 'membership';
                        return (
                          <div
                            key={task.id}
                            className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                          >
                            <div className="min-w-0">
                              <p className="text-xs text-slate-500">
                                <span
                                  className={
                                    isMember
                                      ? 'font-semibold text-blue-700'
                                      : 'font-semibold text-emerald-700'
                                  }
                                >
                                  {isMember ? t.admin.tasks.tierMembership : t.admin.tasks.tierFree}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span
                                  className={
                                    task.status === 'active'
                                      ? 'text-slate-700 font-medium'
                                      : 'text-amber-700 font-semibold'
                                  }
                                >
                                  {t.status[task.status]}
                                </span>
                                <span aria-hidden="true"> · </span>
                                {t.categories[task.category]}
                                <span aria-hidden="true"> · </span>
                                <span className="tabular-nums">
                                  {task.completedCount}/{task.maxCompletions}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span
                                  className={
                                    (task.maxPerUser ?? 0) === 1
                                      ? 'font-semibold text-amber-700'
                                      : 'font-medium text-slate-600'
                                  }
                                >
                                  {(task.maxPerUser ?? 0) === 1
                                    ? lang === 'bn'
                                      ? '১ বার/ইউজার'
                                      : '1x/user'
                                    : (task.maxPerUser ?? 0) > 1
                                      ? lang === 'bn'
                                        ? `সর্বোচ্চ ${task.maxPerUser} বার/ইউজার`
                                        : `Max ${task.maxPerUser}x/user`
                                      : lang === 'bn'
                                        ? 'একাধিক বার'
                                        : 'Repeatable'}
                                </span>
                              </p>
                              <h3 className="text-sm font-bold text-slate-900 mt-1">{task.title}</h3>
                              {task.taskUrl && (
                                <p className="text-xs text-blue-700 mt-1 flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1 min-w-0 truncate max-w-[260px]">
                                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">{task.taskUrl}</span>
                                  </span>
                                  {(task.holdSeconds ?? 0) > 0 && (
                                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700 tabular-nums">
                                      <Timer className="w-3.5 h-3.5" />
                                      {task.holdSeconds}s
                                    </span>
                                  )}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <span className="text-base font-bold text-blue-700 tabular-nums">
                                {formatCurrency(task.reward)}
                              </span>
                              <button
                                type="button"
                                onClick={() => openEditTask(task)}
                                className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: 'task', id: task.id })}
                                className="p-2 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* SUBMISSIONS */}
              {tab === 'submissions' && (
                <div className="space-y-4 animate-fade-up">
                  <div className="inline-flex flex-wrap p-1 bg-slate-200/70 rounded-lg gap-0.5">
                    {(['all', 'approved', 'pending'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setSubFilter(f)}
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                          subFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {f === 'all'
                          ? `${t.wallet.filterAll} (${submissions.length})`
                          : f === 'approved'
                            ? `${lang === 'bn' ? 'সম্পন্ন' : 'Completed'} (${approvedSubsCount})`
                            : `${t.status.pending} (${pendingSubsCount})`}
                      </button>
                    ))}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                    {filteredSubs.length === 0 ? (
                      <p className="p-10 text-center text-sm text-slate-500">
                        {subFilter === 'pending'
                          ? t.admin.review.pendingEmpty
                          : lang === 'bn'
                            ? 'এখনো কেউ কোনো টাস্ক সম্পন্ন করেনি।'
                            : 'No task completions yet.'}
                      </p>
                    ) : (
                      filteredSubs.map((sub) => (
                        <div key={sub.id} className="p-5 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                <span
                                  className={`font-semibold ${
                                    sub.status === 'approved'
                                      ? 'text-emerald-700'
                                      : sub.status === 'rejected'
                                        ? 'text-red-700'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {t.status[sub.status]}
                                  {sub.reviewedBy === 'auto'
                                    ? lang === 'bn'
                                      ? ' (অটো)'
                                      : ' (Auto)'
                                    : ''}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {sub.taskTier === 'membership'
                                    ? t.admin.tasks.tierMembership
                                    : t.admin.tasks.tierFree}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-slate-700">
                                  {sub.userName} ({sub.userEmail})
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{formatDate(sub.submittedAt, lang, true)}</span>
                              </p>
                              <h3 className="text-sm font-bold text-slate-900 mt-1">{sub.taskTitle}</h3>
                            </div>
                            <span className="text-base font-bold text-blue-700 tabular-nums shrink-0">
                              {formatCurrency(sub.reward)}
                            </span>
                          </div>

                          <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 whitespace-pre-line break-words">
                            {sub.proofText}
                          </p>

                          {sub.proofUrl && isValidHttpsUrl(sub.proofUrl) && (
                            <a
                              href={sub.proofUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              {t.admin.review.viewProof}
                            </a>
                          )}

                          {sub.status === 'pending' && (
                            <div className="flex flex-col sm:flex-row gap-2 pt-2">
                              <input
                                type="text"
                                value={reviewNotes[sub.id] || ''}
                                onChange={(e) =>
                                  setReviewNotes((p) => ({ ...p, [sub.id]: e.target.value }))
                                }
                                placeholder={t.admin.review.notePlaceholder}
                                maxLength={LIMITS.adminNoteMax}
                                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              <button
                                type="button"
                                disabled={busyId === sub.id}
                                onClick={() => void handleReviewSubmission(sub, 'approved')}
                                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                <Check className="w-3.5 h-3.5" />
                                {t.admin.review.approve}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === sub.id}
                                onClick={() => void handleReviewSubmission(sub, 'rejected')}
                                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                <X className="w-3.5 h-3.5" />
                                {t.admin.review.reject}
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* MEMBERSHIPS & PAYMENT SETTINGS */}
              {tab === 'memberships' && (
                <div className="space-y-6 animate-fade-up">
                  <form
                    onSubmit={handleSaveSettings}
                    className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
                  >
                    <h2 className="text-base font-bold text-slate-900">
                      {t.admin.memberships.settingsTitle}
                    </h2>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {t.admin.memberships.price}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => adjustMembershipPriceBy(-1)}
                            aria-label="Decrease membership price"
                            className="min-w-[40px] min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            required
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={settingsForm.membershipPrice}
                            onChange={(e) =>
                              setSettingsForm((p) => ({ ...p, membershipPrice: e.target.value }))
                            }
                            className="w-full min-w-0 min-h-[42px] px-2.5 rounded-xl border border-slate-200 text-sm text-center font-semibold tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => adjustMembershipPriceBy(1)}
                            aria-label="Increase membership price"
                            className="min-w-[40px] min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {t.admin.memberships.binanceId}
                        </label>
                        <input
                          value={settingsForm.binanceId}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, binanceId: e.target.value }))
                          }
                          placeholder="Binance Pay ID"
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {t.admin.memberships.bkashNumber}
                        </label>
                        <input
                          value={settingsForm.bkashNumber}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, bkashNumber: e.target.value }))
                          }
                          placeholder="01XXXXXXXXX"
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {t.admin.memberships.nagadNumber}
                        </label>
                        <input
                          value={settingsForm.nagadNumber}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, nagadNumber: e.target.value }))
                          }
                          placeholder="01XXXXXXXXX"
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        placeholder={t.admin.memberships.titleEn}
                        value={settingsForm.membershipTitle}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, membershipTitle: e.target.value }))
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
                      />
                      <input
                        placeholder={t.admin.memberships.titleBn}
                        value={settingsForm.membershipTitleBn}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, membershipTitleBn: e.target.value }))
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
                      />
                      <textarea
                        rows={2}
                        placeholder={t.admin.memberships.descEn}
                        value={settingsForm.membershipDesc}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, membershipDesc: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                      <textarea
                        rows={2}
                        placeholder={t.admin.memberships.descBn}
                        value={settingsForm.membershipDescBn}
                        onChange={(e) =>
                          setSettingsForm((p) => ({ ...p, membershipDescBn: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={settingsSaving}
                        className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {settingsSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                        {t.admin.memberships.saveSettings}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-base font-bold text-slate-900">
                        {t.admin.memberships.requestsTitle}
                      </h3>
                      <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
                        {(['pending', 'all'] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setMemFilter(f)}
                            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                              memFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                            }`}
                          >
                            {f === 'pending'
                              ? `${t.status.pending} (${pendingMemCount})`
                              : `${t.wallet.filterAll} (${membershipRequests.length})`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                      {filteredMems.length === 0 ? (
                        <p className="p-8 text-center text-sm text-slate-500">
                          {t.admin.review.pendingEmpty}
                        </p>
                      ) : (
                        filteredMems.map((req) => (
                          <div key={req.id} className="p-5 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                              <div>
                                <p className="text-xs text-slate-500">
                                  <span
                                    className={`font-semibold ${
                                      req.status === 'approved'
                                        ? 'text-emerald-700'
                                        : req.status === 'rejected'
                                          ? 'text-red-700'
                                          : 'text-amber-700'
                                    }`}
                                  >
                                    {t.status[req.status]}
                                  </span>
                                  <span aria-hidden="true"> · </span>
                                  {t.methods[req.method]}
                                  <span aria-hidden="true"> · </span>
                                  {req.userName} ({req.userEmail})
                                </p>
                                <p className="text-sm font-mono font-semibold text-slate-900 mt-1">
                                  TrxID: {req.transactionRef}
                                </p>
                              </div>
                              <span className="text-base font-bold text-blue-700 tabular-nums">
                                {formatCurrency(req.amount)}
                              </span>
                            </div>

                            {req.status === 'pending' && (
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={reviewNotes[req.id] || ''}
                                  onChange={(e) =>
                                    setReviewNotes((p) => ({ ...p, [req.id]: e.target.value }))
                                  }
                                  placeholder={t.admin.review.notePlaceholder}
                                  className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => void handleReviewMembership(req, 'approved')}
                                  className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                                >
                                  {t.admin.review.approve}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => void handleReviewMembership(req, 'rejected')}
                                  className="min-h-[40px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                                >
                                  {t.admin.review.reject}
                                </button>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* WALLET SETTINGS (Deposit & Withdraw controls + Payment accounts) */}
              {tab === 'walletSettings' && (
                <form
                  onSubmit={(e) => void handleSaveSettings(e, t.admin.walletSettings.saved)}
                  className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 animate-fade-up max-w-3xl"
                >
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {t.admin.walletSettings.title}
                    </h2>
                    <p className="text-xs text-slate-600 mt-1">
                      {t.admin.walletSettings.subtitle}
                    </p>
                  </div>

                  {/* Global Deposit / Withdraw Switches & Minimums */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <span className="text-sm font-semibold text-slate-900">
                          {t.admin.walletSettings.depositToggle}
                        </span>
                        <input
                          type="checkbox"
                          checked={settingsForm.depositEnabled}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, depositEnabled: e.target.checked }))
                          }
                          className="w-5 h-5 accent-blue-700"
                        />
                      </label>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          {t.admin.walletSettings.minDeposit}
                        </label>
                        <input
                          required
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={settingsForm.minDeposit}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, minDeposit: e.target.value }))
                          }
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-sm tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <label className="flex items-center justify-between gap-3 cursor-pointer">
                        <span className="text-sm font-semibold text-slate-900">
                          {t.admin.walletSettings.withdrawToggle}
                        </span>
                        <input
                          type="checkbox"
                          checked={settingsForm.withdrawEnabled}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, withdrawEnabled: e.target.checked }))
                          }
                          className="w-5 h-5 accent-blue-700"
                        />
                      </label>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          {t.admin.walletSettings.minWithdraw}
                        </label>
                        <input
                          required
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={settingsForm.minWithdraw}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, minWithdraw: e.target.value }))
                          }
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-sm tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  {/* BDT Exchange Rate */}
                  <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-2">
                    <label className="block text-sm font-semibold text-slate-900">
                      {t.admin.walletSettings.bdtRateLabel}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max="10000"
                      value={settingsForm.bdtRate}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, bdtRate: e.target.value }))
                      }
                      className="w-full sm:w-56 min-h-[40px] px-3 rounded-xl border border-blue-200 bg-white text-sm font-semibold tabular-nums"
                    />
                    <p className="text-xs text-slate-600">{t.admin.walletSettings.bdtRateHint}</p>
                  </div>

                  {/* Individual Payment Methods (Binance ID, bKash, Nagad) */}
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    {(
                      [
                        {
                          key: 'binance',
                          label: t.admin.memberships.binanceId,
                          valKey: 'binanceId' as const,
                          enKey: 'binanceEnabled' as const,
                          placeholder: 'Binance Pay ID',
                        },
                        {
                          key: 'bkash',
                          label: t.admin.memberships.bkashNumber,
                          valKey: 'bkashNumber' as const,
                          enKey: 'bkashEnabled' as const,
                          placeholder: '01XXXXXXXXX',
                        },
                        {
                          key: 'nagad',
                          label: t.admin.memberships.nagadNumber,
                          valKey: 'nagadNumber' as const,
                          enKey: 'nagadEnabled' as const,
                          placeholder: '01XXXXXXXXX',
                        },
                      ]
                    ).map((m) => (
                      <div
                        key={m.key}
                        className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-xl border border-slate-200"
                      >
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 sm:w-44 shrink-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={settingsForm[m.enKey]}
                            onChange={(e) =>
                              setSettingsForm((p) => ({ ...p, [m.enKey]: e.target.checked }))
                            }
                            className="w-4 h-4 accent-blue-700"
                          />
                          <span>{t.methods[m.key as 'binance' | 'bkash' | 'nagad']}</span>
                        </label>
                        <input
                          value={settingsForm[m.valKey]}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, [m.valKey]: e.target.value }))
                          }
                          placeholder={m.placeholder}
                          className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm font-mono"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Deposit & Withdraw Instructions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <textarea
                      rows={2}
                      maxLength={600}
                      placeholder={t.admin.walletSettings.depositNoteEn}
                      value={settingsForm.depositNote}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, depositNote: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                    <textarea
                      rows={2}
                      maxLength={800}
                      placeholder={t.admin.walletSettings.depositNoteBn}
                      value={settingsForm.depositNoteBn}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, depositNoteBn: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                    <textarea
                      rows={2}
                      maxLength={600}
                      placeholder={t.admin.walletSettings.withdrawNoteEn}
                      value={settingsForm.withdrawNote}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, withdrawNote: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                    <textarea
                      rows={2}
                      maxLength={800}
                      placeholder={t.admin.walletSettings.withdrawNoteBn}
                      value={settingsForm.withdrawNoteBn}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, withdrawNoteBn: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={settingsSaving}
                      className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {settingsSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                      {t.admin.walletSettings.save}
                    </button>
                  </div>
                </form>
              )}

              {/* WITHDRAWALS */}
              {tab === 'withdrawals' && (
                <div className="space-y-4 animate-fade-up">
                  <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
                    {(['pending', 'all'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setWdFilter(f)}
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                          wdFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {f === 'pending'
                          ? `${t.status.pending} (${pendingWdCount})`
                          : `${t.wallet.filterAll} (${withdrawals.length})`}
                      </button>
                    ))}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                    {filteredWds.length === 0 ? (
                      <p className="p-10 text-center text-sm text-slate-500">
                        {t.admin.review.pendingEmpty}
                      </p>
                    ) : (
                      filteredWds.map((req) => (
                        <div key={req.id} className="p-5 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs text-slate-500">
                                <span
                                  className={`font-semibold ${
                                    req.status === 'approved'
                                      ? 'text-emerald-700'
                                      : req.status === 'rejected'
                                        ? 'text-red-700'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {t.status[req.status]}
                                </span>
                                <span aria-hidden="true"> · </span>
                                {t.methods[req.method]}
                                <span aria-hidden="true"> · </span>
                                {req.userName} ({req.userEmail})
                              </p>
                              <p className="text-sm font-mono font-semibold text-slate-900 mt-1 break-all">
                                {req.accountDetails}
                              </p>
                            </div>
                            <div className="text-left sm:text-right shrink-0">
                              <p className="text-base font-bold text-slate-900 tabular-nums">
                                {formatCurrency(req.amount)}
                              </p>
                              <p className="text-xs text-slate-500 tabular-nums">
                                Balance: {formatCurrency(wallets.get(req.userId)?.balance ?? 0)}
                              </p>
                            </div>
                          </div>

                          {req.status === 'pending' && (
                            <div className="flex flex-col sm:flex-row gap-2 pt-1">
                              <input
                                type="text"
                                value={reviewNotes[req.id] || ''}
                                onChange={(e) =>
                                  setReviewNotes((p) => ({ ...p, [req.id]: e.target.value }))
                                }
                                placeholder={t.admin.review.notePlaceholder}
                                maxLength={LIMITS.adminNoteMax}
                                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => void handleReviewWithdrawal(req, 'approved')}
                                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                {t.admin.review.approve}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => void handleReviewWithdrawal(req, 'rejected')}
                                className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                {t.admin.review.reject}
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* DEPOSITS */}
              {tab === 'deposits' && (
                <div className="space-y-4 animate-fade-up">
                  {/* Quick Official Payment Accounts Card */}
                  <form
                    onSubmit={(e) => void handleSaveSettings(e, t.admin.walletSettings.saved)}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                  >
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        {lang === 'bn'
                          ? 'অফিসিয়াল পেমেন্ট অ্যাকাউন্ট (ডিপোজিট নম্বর/আইডি)'
                          : 'Official Payment Accounts (Deposit Numbers / IDs)'}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {lang === 'bn'
                          ? 'এখানে bKash, Nagad এবং Binance ID যোগ বা পরিবর্তন করলে সাথে সাথে ইউজারের ডিপোজিট পেজে দেখাবে।'
                          : 'Numbers and IDs saved here appear immediately on the user Deposit page.'}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <div className="mb-1.5">
                          <PaymentMethodLogoBadge method="bkash" size="md" />
                        </div>
                        <input
                          type="text"
                          maxLength={60}
                          placeholder="01XXXXXXXXX"
                          value={settingsForm.bkashNumber}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, bkashNumber: e.target.value }))
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <div className="mb-1.5">
                          <PaymentMethodLogoBadge method="nagad" size="md" />
                        </div>
                        <input
                          type="text"
                          maxLength={60}
                          placeholder="01XXXXXXXXX"
                          value={settingsForm.nagadNumber}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, nagadNumber: e.target.value }))
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <div className="mb-1.5">
                          <PaymentMethodLogoBadge method="binance" size="md" />
                        </div>
                        <input
                          type="text"
                          maxLength={120}
                          placeholder="Binance Pay ID"
                          value={settingsForm.binanceId}
                          onChange={(e) =>
                            setSettingsForm((p) => ({ ...p, binanceId: e.target.value }))
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={settingsSaving}
                        className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {settingsSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                        {t.admin.memberships.saveSettings}
                      </button>
                    </div>
                  </form>

                  <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
                    {(['pending', 'all'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setDepFilter(f)}
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                          depFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {f === 'pending'
                          ? `${t.status.pending} (${pendingDepCount})`
                          : `${t.wallet.filterAll} (${deposits.length})`}
                      </button>
                    ))}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                    {filteredDeps.length === 0 ? (
                      <p className="p-10 text-center text-sm text-slate-500">
                        {t.admin.review.pendingEmpty}
                      </p>
                    ) : (
                      filteredDeps.map((req) => (
                        <div key={req.id} className="p-5 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                <PaymentMethodLogoBadge method={req.method} size="sm" />
                                <span
                                  className={`font-semibold ${
                                    req.status === 'approved'
                                      ? 'text-emerald-700'
                                      : req.status === 'rejected'
                                        ? 'text-red-700'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {t.status[req.status]}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span>
                                  {req.userName} ({req.userEmail})
                                </span>
                              </div>
                              <p className="text-sm font-mono font-semibold text-slate-900 break-all">
                                TrxID: {req.transactionRef}
                              </p>
                              {req.proofImage && isValidSafeImageSrc(req.proofImage) && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewScreenshot(req.proofImage || null)}
                                  className="inline-flex items-center gap-2.5 p-1.5 pr-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-xs font-semibold text-blue-700 cursor-pointer transition-colors"
                                >
                                  <img
                                    src={req.proofImage}
                                    alt={t.wallet.screenshotLabel}
                                    className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                                  />
                                  <span>{t.wallet.viewScreenshot}</span>
                                </button>
                              )}
                            </div>
                            <span className="text-base font-bold text-blue-700 tabular-nums shrink-0">
                              {formatCurrency(req.amount)}
                            </span>
                          </div>

                          {req.status === 'pending' && (
                            <div className="flex flex-col sm:flex-row gap-2 pt-1">
                              <input
                                type="text"
                                value={reviewNotes[req.id] || ''}
                                onChange={(e) =>
                                  setReviewNotes((p) => ({ ...p, [req.id]: e.target.value }))
                                }
                                placeholder={t.admin.review.notePlaceholder}
                                maxLength={LIMITS.adminNoteMax}
                                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => void handleReviewDeposit(req, 'approved')}
                                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                {t.admin.review.approve}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => void handleReviewDeposit(req, 'rejected')}
                                className="min-h-[40px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                {t.admin.review.reject}
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* USERS */}
              {tab === 'users' && (
                <div className="space-y-4 animate-fade-up">
                  <div className="relative max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder={t.admin.users.searchPlaceholder}
                      className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                    {filteredUsers.length === 0 ? (
                      <p className="p-10 text-center text-sm text-slate-500">{t.admin.users.empty}</p>
                    ) : (
                      <table className="w-full text-left text-sm min-w-[780px]">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <tr>
                            <th className="px-5 py-3">User</th>
                            <th className="px-4 py-3 text-right">Balance</th>
                            <th className="px-4 py-3 text-right">Ref (3%)</th>
                            <th className="px-4 py-3 text-center">Membership</th>
                            <th className="px-5 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredUsers.map((u) => {
                            const w = wallets.get(u.uid);
                            const isMem = Boolean(w?.membershipActive);
                            return (
                              <tr key={u.uid} className="hover:bg-slate-50/70">
                                <td className="px-5 py-3.5">
                                  <p className="font-semibold text-slate-900">{u.fullName}</p>
                                  <p className="text-xs text-slate-500">{u.email}</p>
                                </td>
                                <td className="px-4 py-3.5 text-right font-bold tabular-nums text-slate-900">
                                  {formatCurrency(w?.balance ?? 0)}
                                </td>
                                <td className="px-4 py-3.5 text-right tabular-nums text-emerald-700 font-semibold">
                                  {formatCurrency(w?.referralEarnings ?? 0)}
                                </td>
                                <td className="px-4 py-3.5 text-center">
                                  <span
                                    className={`text-xs font-semibold ${
                                      isMem ? 'text-blue-700' : 'text-slate-500'
                                    }`}
                                  >
                                    {isMem ? t.profile.membershipActive : t.profile.membershipInactive}
                                  </span>
                                </td>
                                <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={busyId === u.uid}
                                    onClick={() => void handleToggleMembership(u, !isMem)}
                                    className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                                  >
                                    {isMem
                                      ? t.admin.memberships.toggleRevoke
                                      : t.admin.memberships.toggleActive}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAdjustTarget(u);
                                      setAdjustDirection('credit');
                                      setAdjustAmount('');
                                      setAdjustReason('');
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    {t.admin.users.adjustBalance}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}

              {/* ANNOUNCEMENTS */}
              {tab === 'announcements' && (
                <div className="space-y-4 animate-fade-up">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={openCreateAnn}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      {t.admin.announcements.addNew}
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                    {announcements.length === 0 ? (
                      <p className="p-10 text-center text-sm text-slate-500">
                        {t.admin.announcements.empty}
                      </p>
                    ) : (
                      announcements.map((ann) => (
                        <div key={ann.id} className="p-5 flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-xs text-slate-500">
                              <span
                                className={
                                  ann.priority === 'important'
                                    ? 'font-semibold text-blue-700'
                                    : 'font-medium text-slate-600'
                                }
                              >
                                {ann.priority === 'important' ? 'Important' : 'Update'}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span className="tabular-nums">{formatDate(ann.createdAt, lang)}</span>
                            </p>
                            <h3 className="text-sm font-bold text-slate-900 mt-1">{ann.title}</h3>
                            <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">{ann.body}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditAnn(ann)}
                              className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ kind: 'announcement', id: ann.id })}
                              className="p-2 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* MULTI-ADMIN GMAIL ACCESS MANAGEMENT */}
              {tab === 'admins' && (
                <div className="space-y-6 animate-fade-up max-w-2xl">
                  <form
                    onSubmit={handleAddAdminEmail}
                    className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
                  >
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">{t.admin.admins.title}</h2>
                      <p className="text-xs text-slate-600 mt-1">{t.admin.admins.subtitle}</p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {t.admin.admins.emailLabel}
                        </label>
                        <input
                          required
                          type="email"
                          value={newAdminEmail}
                          onChange={(e) => setNewAdminEmail(e.target.value)}
                          placeholder={t.admin.admins.emailPlaceholder}
                          className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {t.admin.admins.noteLabel}
                        </label>
                        <input
                          maxLength={120}
                          value={newAdminNote}
                          onChange={(e) => setNewAdminNote(e.target.value)}
                          placeholder={t.admin.admins.notePlaceholder}
                          className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500">{t.admin.admins.mustRegisterNote}</p>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={adminAdding}
                        className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {adminAdding && <Loader2 className="w-4 h-4 animate-spin" />}
                        <Plus className="w-4 h-4" />
                        {t.admin.admins.addBtn}
                      </button>
                    </div>
                  </form>

                  <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                    {BOOTSTRAP_ADMIN_EMAILS.map((ownerEmail) => (
                      <div
                        key={ownerEmail}
                        className="p-4 flex items-center justify-between gap-4 bg-slate-50/70"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 break-all">
                            {ownerEmail}
                          </p>
                          <p className="text-xs text-slate-500">{t.admin.admins.ownerBadge}</p>
                        </div>
                        <span className="text-xs font-bold text-blue-700 shrink-0">
                          {t.admin.admins.ownerBadge}
                        </span>
                      </div>
                    ))}

                    {adminRecords.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">
                        {t.admin.admins.empty}
                      </p>
                    ) : (
                      adminRecords.map((rec) => (
                        <div key={rec.id} className="p-4 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 break-all">
                              {rec.email || rec.id}
                            </p>
                            <p className="text-xs text-slate-500">
                              {rec.note || 'Admin'}
                              {rec.grantedAt ? ` · ${formatDate(rec.grantedAt, lang)}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ kind: 'admin', id: rec.id })}
                            className="p-2 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                            aria-label="Remove admin"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Home Image Modal */}
      {imgModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveImage}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingImg ? t.admin.images.editImage : t.admin.images.addNew}
              </h2>
              <button
                type="button"
                onClick={() => setImgModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <input
                ref={singleGalleryInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                onChange={(e) => void handlePickSingleGalleryFile(e)}
                className="sr-only"
              />
              <button
                type="button"
                disabled={singleFileBusy}
                onClick={() => singleGalleryInputRef.current?.click()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {singleFileBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                {t.admin.images.pickPhotos}
              </button>

              {imgForm.imageUrl && isValidSafeImageSrc(imgForm.imageUrl) && (
                <div className="aspect-[16/9] rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                  <img
                    src={imgForm.imageUrl}
                    alt="Preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.admin.images.orUrl}
                </label>
                <input
                  type="url"
                  maxLength={LIMITS.urlMax}
                  placeholder="https://..."
                  value={imgForm.imageUrl.startsWith('data:') ? '' : imgForm.imageUrl}
                  onChange={(e) => setImgForm((p) => ({ ...p, imageUrl: e.target.value }))}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <input
              maxLength={LIMITS.imageTitleMax}
              placeholder={t.admin.images.titleEn}
              value={imgForm.title}
              onChange={(e) => setImgForm((p) => ({ ...p, title: e.target.value }))}
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            <input
              maxLength={LIMITS.imageTitleBnMax}
              placeholder={t.admin.images.titleBn}
              value={imgForm.titleBn}
              onChange={(e) => setImgForm((p) => ({ ...p, titleBn: e.target.value }))}
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />

            <div className="flex items-center justify-between gap-4">
              <div className="w-28">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.admin.images.sortOrder}
                </label>
                <input
                  type="number"
                  min="0"
                  max="9999"
                  value={imgForm.sortOrder}
                  onChange={(e) => setImgForm((p) => ({ ...p, sortOrder: e.target.value }))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                />
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700 pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={imgForm.active}
                  onChange={(e) => setImgForm((p) => ({ ...p, active: e.target.checked }))}
                  className="w-4 h-4 accent-blue-700"
                />
                <span>{t.admin.images.active}</span>
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setImgModalOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={imgSaving}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {imgSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {t.admin.images.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Multiple Home Images Modal */}
      {bulkImgModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveBulkImages}
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{t.admin.images.addMultiple}</h2>
              <button
                type="button"
                onClick={() => setBulkImgModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.admin.images.bulkUrls}
              </label>
              <textarea
                required
                rows={5}
                value={bulkImgUrls}
                onChange={(e) => setBulkImgUrls(e.target.value)}
                placeholder={t.admin.images.bulkPlaceholder}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                maxLength={LIMITS.imageTitleMax}
                placeholder={t.admin.images.titleEn}
                value={bulkImgTitle}
                onChange={(e) => setBulkImgTitle(e.target.value)}
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
              <input
                maxLength={LIMITS.imageTitleBnMax}
                placeholder={t.admin.images.titleBn}
                value={bulkImgTitleBn}
                onChange={(e) => setBulkImgTitleBn(e.target.value)}
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setBulkImgModalOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={bulkImgSaving}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {bulkImgSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {t.admin.images.bulkSave}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Task Modal */}
      {taskModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveTask}
            className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl animate-fade-up"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingTask ? t.admin.tasks.editTask : t.admin.tasks.addNew}
              </h2>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {/* Task Tier Selector: Free vs Membership */}
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1.5">{t.admin.tasks.tier}</p>
                <div className="grid grid-cols-2 gap-2">
                  {(['free', 'membership'] as const).map((tierVal) => (
                    <button
                      key={tierVal}
                      type="button"
                      onClick={() => setTaskForm((p) => ({ ...p, tier: tierVal }))}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        taskForm.tier === tierVal
                          ? tierVal === 'membership'
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {tierVal === 'free' ? t.admin.tasks.tierFree : t.admin.tasks.tierMembership}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.titleEn}
                  </label>
                  <input
                    required
                    maxLength={LIMITS.taskTitleMax}
                    value={taskForm.title}
                    onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.titleBn}
                  </label>
                  <input
                    maxLength={LIMITS.taskTitleBnMax}
                    value={taskForm.titleBn}
                    onChange={(e) => setTaskForm((p) => ({ ...p, titleBn: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.descEn}
                  </label>
                  <textarea
                    required
                    rows={3}
                    maxLength={LIMITS.taskDescMax}
                    value={taskForm.description}
                    onChange={(e) => setTaskForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.descBn}
                  </label>
                  <textarea
                    rows={3}
                    maxLength={LIMITS.taskDescBnMax}
                    value={taskForm.descriptionBn}
                    onChange={(e) => setTaskForm((p) => ({ ...p, descriptionBn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.instrEn}
                  </label>
                  <textarea
                    required
                    rows={3}
                    maxLength={LIMITS.taskInstrMax}
                    value={taskForm.instructions}
                    onChange={(e) => setTaskForm((p) => ({ ...p, instructions: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.instrBn}
                  </label>
                  <textarea
                    rows={3}
                    maxLength={LIMITS.taskInstrBnMax}
                    value={taskForm.instructionsBn}
                    onChange={(e) => setTaskForm((p) => ({ ...p, instructionsBn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.taskUrl}
                  </label>
                  <input
                    type="url"
                    maxLength={LIMITS.urlMax}
                    placeholder={t.admin.tasks.taskUrlPlaceholder}
                    value={taskForm.taskUrl}
                    onChange={(e) => setTaskForm((p) => ({ ...p, taskUrl: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.holdSeconds}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="300"
                    step="1"
                    value={taskForm.holdSeconds}
                    onChange={(e) => setTaskForm((p) => ({ ...p, holdSeconds: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 -mt-2">{t.admin.tasks.holdSecondsHint}</p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.category}
                  </label>
                  <select
                    value={taskForm.category}
                    onChange={(e) =>
                      setTaskForm((p) => ({ ...p, category: e.target.value as TaskCategory }))
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                  >
                    {(['app_test', 'social', 'survey', 'website', 'other'] as TaskCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {t.categories[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.reward}
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={taskForm.reward}
                    onChange={(e) => setTaskForm((p) => ({ ...p, reward: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.maxCompletions}
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    step="1"
                    value={taskForm.maxCompletions}
                    onChange={(e) => setTaskForm((p) => ({ ...p, maxCompletions: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.admin.tasks.status}
                  </label>
                  <select
                    value={taskForm.status}
                    onChange={(e) =>
                      setTaskForm((p) => ({ ...p, status: e.target.value as TaskStatus }))
                    }
                    className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                  >
                    <option value="active">{t.status.active}</option>
                    <option value="paused">{t.status.paused}</option>
                    <option value="archived">{t.status.archived}</option>
                  </select>
                </div>
              </div>

              {/* Per-user completion limit: Once per user vs Multiple times */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <p className="text-xs font-semibold text-slate-800">
                  {lang === 'bn' ? 'প্রতি ইউজার কতবার করতে পারবে' : 'Completions per user'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setTaskForm((p) => ({ ...p, perUserMode: 'once', maxPerUser: '1' }))
                    }
                    className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      taskForm.perUserMode === 'once'
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {lang === 'bn' ? 'একবার (১ বার / ইউজার)' : 'Once per user (1x)'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTaskForm((p) => ({
                        ...p,
                        perUserMode: 'multiple',
                        maxPerUser: p.maxPerUser === '1' ? '0' : p.maxPerUser,
                      }))
                    }
                    className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      taskForm.perUserMode === 'multiple'
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {lang === 'bn' ? 'একাধিক বার' : 'Multiple times'}
                  </button>
                </div>
                {taskForm.perUserMode === 'multiple' ? (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-0.5">
                    <label className="text-[11px] text-slate-600 flex-1">
                      {lang === 'bn'
                        ? 'একজন ইউজার সর্বোচ্চ কতবার পারবে (0 দিলে মোট লিমিট পর্যন্ত আনলিমিটেড)'
                        : 'Max times per user (0 = unlimited up to total limit)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={Math.max(1, Number(taskForm.maxCompletions) || 1000000)}
                      step="1"
                      value={taskForm.maxPerUser}
                      onChange={(e) => setTaskForm((p) => ({ ...p, maxPerUser: e.target.value }))}
                      className="w-24 min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-sm tabular-nums"
                    />
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-600">
                    {lang === 'bn'
                      ? 'প্রতিটি ইউজার এই টাস্কটি শুধুমাত্র ১ বার সম্পন্ন করতে পারবে।'
                      : 'Each user can complete this task only once.'}
                  </p>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={taskSaving}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {taskSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingTask ? t.admin.tasks.saveTask : t.admin.tasks.createTask}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Announcement Modal */}
      {annModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveAnn}
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingAnn ? t.admin.announcements.edit : t.admin.announcements.addNew}
              </h2>
              <button
                type="button"
                onClick={() => setAnnModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              maxLength={LIMITS.announcementTitleMax}
              placeholder={t.admin.announcements.titleEn}
              value={annForm.title}
              onChange={(e) => setAnnForm((p) => ({ ...p, title: e.target.value }))}
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            <input
              maxLength={LIMITS.announcementTitleBnMax}
              placeholder={t.admin.announcements.titleBn}
              value={annForm.titleBn}
              onChange={(e) => setAnnForm((p) => ({ ...p, titleBn: e.target.value }))}
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            <textarea
              required
              rows={3}
              maxLength={LIMITS.announcementBodyMax}
              placeholder={t.admin.announcements.bodyEn}
              value={annForm.body}
              onChange={(e) => setAnnForm((p) => ({ ...p, body: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <textarea
              rows={2}
              maxLength={LIMITS.announcementBodyBnMax}
              placeholder={t.admin.announcements.bodyBn}
              value={annForm.bodyBn}
              onChange={(e) => setAnnForm((p) => ({ ...p, bodyBn: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
            />
            <select
              value={annForm.priority}
              onChange={(e) =>
                setAnnForm((p) => ({ ...p, priority: e.target.value as AnnouncementPriority }))
              }
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm"
            >
              <option value="normal">Update</option>
              <option value="important">Important</option>
            </select>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAnnModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={annSaving}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {annSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {t.admin.announcements.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Adjust Balance Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAdjustBalance}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl animate-fade-up"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{t.admin.users.adjustBalance}</h2>
                <p className="text-xs text-slate-500">
                  {adjustTarget.fullName} · {formatCurrency(wallets.get(adjustTarget.uid)?.balance ?? 0)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setAdjustDirection('credit')}
                className={`py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                  adjustDirection === 'credit' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t.admin.users.credit}
              </button>
              <button
                type="button"
                onClick={() => setAdjustDirection('debit')}
                className={`py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                  adjustDirection === 'debit' ? 'bg-white text-red-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t.admin.users.debit}
              </button>
            </div>

            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={adjustAmount}
              onChange={(e) => setAdjustAmount(e.target.value)}
              placeholder="5.00"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums"
            />
            <input
              required
              maxLength={LIMITS.txDescMax}
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder={t.admin.users.reasonPlaceholder}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={adjustSaving}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {adjustSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {t.admin.users.apply}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl p-6 space-y-4 shadow-xl">
            <h2 className="text-base font-bold text-slate-900">{t.admin.tasks.deleteConfirm}</h2>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                {t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Deposit Screenshot Fullscreen Preview */}
      {previewScreenshot && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewScreenshot(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-slate-950 rounded-3xl overflow-hidden border border-white/10 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewScreenshot(null)}
              className="absolute top-3 right-3 z-10 p-2 rounded-full bg-black/70 hover:bg-black text-white cursor-pointer"
              aria-label={t.common.close}
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewScreenshot}
              alt={t.wallet.screenshotLabel}
              className="w-full max-h-[82vh] object-contain bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
}
