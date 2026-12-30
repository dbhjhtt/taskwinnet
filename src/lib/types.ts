import { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'bn';

export type DisplayCurrency = 'usdt' | 'bdt';

export const DEFAULT_BDT_RATE = 132;

export type UserRole = 'user' | 'admin';

export type TaskTier = 'free' | 'membership';

export type TaskCategory = 'app_test' | 'social' | 'survey' | 'website' | 'other';

export type TaskStatus = 'active' | 'paused' | 'archived';

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export type PaymentMethod = 'binance' | 'bkash' | 'nagad';

export type TransactionType =
  | 'task_reward'
  | 'deposit'
  | 'withdrawal'
  | 'admin_credit'
  | 'admin_debit'
  | 'referral_commission'
  | 'membership';

export type AnnouncementPriority = 'normal' | 'important';

export type NavTab = 'home' | 'tasks' | 'wallet' | 'profile';

export const REFERRAL_COMMISSION_RATE = 0.03;

export const PAYMENT_METHODS: PaymentMethod[] = ['binance', 'bkash', 'nagad'];

export const LIMITS = {
  fullNameMax: 120,
  emailMax: 254,
  urlMax: 500,
  taskTitleMax: 140,
  taskTitleBnMax: 180,
  taskDescMax: 1000,
  taskDescBnMax: 1200,
  taskInstrMax: 2000,
  taskInstrBnMax: 2400,
  proofTextMin: 5,
  proofTextMax: 1500,
  adminNoteMax: 500,
  txDescMax: 240,
  accountDetailsMin: 4,
  accountDetailsMax: 300,
  txRefMin: 4,
  txRefMax: 120,
  announcementTitleMax: 140,
  announcementTitleBnMax: 180,
  announcementBodyMax: 1200,
  announcementBodyBnMax: 1500,
  imageTitleMax: 140,
  imageTitleBnMax: 180,
} as const;

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  photoUrl: string;
  language: Language;
  role: UserRole;
  referredBy?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Wallet {
  userId: string;
  balance: number;
  totalEarnings: number;
  totalDeposited: number;
  totalWithdrawn: number;
  referralEarnings?: number;
  completedTasks: number;
  membershipActive?: boolean;
  membershipActivatedAt?: Timestamp | null;
  lastAutoSubId?: string;
  lastRefSubId?: string;
  updatedAt: Timestamp | null;
}

export interface Task {
  id: string;
  title: string;
  titleBn: string;
  description: string;
  descriptionBn: string;
  instructions: string;
  instructionsBn: string;
  tier?: TaskTier;
  category: TaskCategory;
  reward: number;
  taskUrl?: string;
  holdSeconds?: number;
  featured: boolean;
  status: TaskStatus;
  maxCompletions: number;
  maxPerUser?: number;
  completedCount: number;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TaskSubmission {
  id: string;
  taskId: string;
  taskTitle: string;
  taskTier?: TaskTier;
  userId: string;
  userName: string;
  userEmail: string;
  reward: number;
  proofText: string;
  proofUrl: string;
  status: ReviewStatus;
  adminNote: string;
  submittedAt: Timestamp | null;
  reviewedAt?: Timestamp | null;
  reviewedBy?: string;
}

export interface TransactionRecord {
  id: string;
  userId: string;
  type: TransactionType;
  direction: 'credit' | 'debit';
  amount: number;
  status: 'completed' | 'pending' | 'rejected';
  description: string;
  referenceId: string;
  createdBy: string;
  createdAt: Timestamp | null;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amount: number;
  method: PaymentMethod;
  accountDetails: string;
  status: ReviewStatus;
  adminNote: string;
  createdAt: Timestamp | null;
  reviewedAt?: Timestamp | null;
  reviewedBy?: string;
}

export interface DepositRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amount: number;
  method: PaymentMethod;
  transactionRef: string;
  proofImage?: string;
  status: ReviewStatus;
  adminNote: string;
  createdAt: Timestamp | null;
  reviewedAt?: Timestamp | null;
  reviewedBy?: string;
}

export interface MembershipRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amount: number;
  method: PaymentMethod;
  transactionRef: string;
  status: ReviewStatus;
  adminNote: string;
  createdAt: Timestamp | null;
  reviewedAt?: Timestamp | null;
  reviewedBy?: string;
}

export interface HomeImage {
  id: string;
  imageUrl: string;
  title: string;
  titleBn: string;
  sortOrder: number;
  active: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ReferralRecord {
  referredUid: string;
  referredName: string;
  referrerId: string;
  commissionEarned: number;
  lastRefSubId?: string;
  createdAt: Timestamp | null;
}

export interface AdminRecord {
  id: string;
  email: string;
  note: string;
  addedBy: string;
  grantedAt: Timestamp | null;
}

export interface PlatformSettings {
  membershipPrice: number;
  membershipTitle: string;
  membershipTitleBn: string;
  membershipDesc: string;
  membershipDescBn: string;
  binanceId: string;
  bkashNumber: string;
  nagadNumber: string;
  binanceEnabled?: boolean;
  bkashEnabled?: boolean;
  nagadEnabled?: boolean;
  depositEnabled?: boolean;
  withdrawEnabled?: boolean;
  minDeposit?: number;
  minWithdraw?: number;
  depositNote?: string;
  depositNoteBn?: string;
  withdrawNote?: string;
  withdrawNoteBn?: string;
  bdtRate?: number;
  updatedBy: string;
  updatedAt: Timestamp | null;
}

export interface Announcement {
  id: string;
  title: string;
  titleBn: string;
  body: string;
  bodyBn: string;
  priority: AnnouncementPriority;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}
