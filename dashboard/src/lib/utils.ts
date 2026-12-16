import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const fmt = (n: number | undefined | null, digits = 0) =>
  n == null || Number.isNaN(n) ? '–' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: digits });

export const hours = (min: number) => (min >= 60 ? `${(min / 60).toFixed(1)} h` : `${min} min`);
