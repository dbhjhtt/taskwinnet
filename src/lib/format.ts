import type { Timestamp } from 'firebase/firestore';
import { DEFAULT_BDT_RATE, type Language } from './types';

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatUsdt(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} USDT`;
}

export function formatBdt(amountUsd: number, rate: number = DEFAULT_BDT_RATE): string {
  const safeUsd = Number.isFinite(amountUsd) ? amountUsd : 0;
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_BDT_RATE;
  const bdt = safeUsd * safeRate;
  return `৳${bdt.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function roundMoney(amount: number): number {
  return Math.round((Number.isFinite(amount) ? amount : 0) * 100) / 100;
}

export function formatDate(
  timestamp: Timestamp | null | undefined,
  lang: Language,
  includeTime = false
): string {
  if (!timestamp) return '—';
  const date = typeof timestamp.toDate === 'function' ? timestamp.toDate() : null;
  if (!date || Number.isNaN(date.getTime())) return '—';
  const locale = lang === 'bn' ? 'bn-BD' : 'en-US';
  if (includeTime) {
    return date.toLocaleString(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function isSameLocalDay(timestamp: Timestamp | null | undefined): boolean {
  if (!timestamp || typeof timestamp.toDate !== 'function') return false;
  const d = timestamp.toDate();
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function getTimestampMillis(timestamp: Timestamp | null | undefined): number {
  if (!timestamp || typeof timestamp.toMillis !== 'function') return 0;
  return timestamp.toMillis();
}

export function isValidHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function isValidSafeImageSrc(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('https://')) {
    return isValidHttpsUrl(trimmed);
  }
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length <= 450000;
}

export async function compressImageFile(
  file: File,
  maxWidth = 960,
  initialQuality = 0.78
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode image.'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxWidth / Math.max(1, img.width));
  let width = Math.max(1, Math.round(img.width * scale));
  let height = Math.max(1, Math.round(img.height * scale));
  let quality = initialQuality;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not supported on this device.');
    ctx.drawImage(img, 0, 0, width, height);
    const out = canvas.toDataURL('image/jpeg', quality);
    if (out.length <= 420000) return out;
    width = Math.max(320, Math.round(width * 0.78));
    height = Math.max(180, Math.round(height * 0.78));
    quality = Math.max(0.45, quality - 0.1);
  }

  throw new Error('Image is too large even after compression. Try a smaller photo.');
}

export function localizeField(
  lang: Language,
  enValue: string,
  bnValue: string
): string {
  if (lang === 'bn' && bnValue.trim().length > 0) {
    return bnValue;
  }
  return enValue;
}

export function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'TW';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
