import type { AccountType } from '@/services/accountingService';

export const TYPE_BADGE: Record<AccountType, string> = {
  asset: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  liability: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  equity: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  income: 'bg-green-500/15 text-green-700 dark:text-green-300',
  expense: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};