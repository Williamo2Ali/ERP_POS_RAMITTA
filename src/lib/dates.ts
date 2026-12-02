export type MonthNameStyle = 'levantine' | 'western';

export const MONTH_NAMES_LEVANTINE = [
  'كانون الثاني',
  'شباط',
  'آذار',
  'نيسان',
  'أيار',
  'حزيران',
  'تموز',
  'آب',
  'أيلول',
  'تشرين الأول',
  'تشرين الثاني',
  'كانون الأول',
] as const;

export const MONTH_NAMES_WESTERN = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

export function monthName(monthIndex: number, style: MonthNameStyle = 'levantine'): string {
  const months = style === 'western' ? MONTH_NAMES_WESTERN : MONTH_NAMES_LEVANTINE;
  return months[monthIndex] ?? '';
}