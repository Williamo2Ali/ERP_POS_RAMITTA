import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  JOURNAL_SOURCE_LABELS,
  VOUCHER_TYPE_LABELS,
  type JournalEntryPage,
  type VoucherType,
} from '@/services/accountingService';
import { formatDate, formatEntryNumber } from '@/lib/formatters';
import { ensureArabicFont } from '@/lib/arabicPdfFont';

export interface JournalExportMeta {
  from: string;
  to: string;
  page: number;
}

export interface JournalExportRow {
  date: string;
  number: string;
  type: string;
  source: string;
  account: string;
  description: string;
  costCenter: string;
  debit: number;
  credit: number;
}

function typeLabel(voucherType: string | null): string {
  if (voucherType && voucherType in VOUCHER_TYPE_LABELS) {
    return VOUCHER_TYPE_LABELS[voucherType as VoucherType];
  }
  return VOUCHER_TYPE_LABELS.manual;
}

// البيانات المسطرة للتصدير: سطر عن كل سطر قيد (كما في الجدول)
export function buildJournalRows(pages: JournalEntryPage[]): JournalExportRow[] {
  const rows: JournalExportRow[] = [];
  for (const { entry, lines, source_ref } of pages) {
    for (const line of lines) {
      const cc = line.cost_center ?? entry.cost_center;
      rows.push({
        date: formatDate(entry.date),
        number: formatEntryNumber(entry.entry_number),
        type: typeLabel(entry.voucher_type),
        source:
          source_ref ??
          (entry.source_type === 'manual' ? 'قيد يدوي' : (JOURNAL_SOURCE_LABELS[entry.source_type] ?? '')),
        account: line.account ? `${line.account.code} — ${line.account.name}` : '',
        description: line.description ?? entry.description ?? '',
        costCenter: cc ? `${cc.code} — ${cc.name}` : '',
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
      });
    }
  }
  return rows;
}

function fileLabel(meta: JournalExportMeta, ext: string): string {
  const range = meta.from && meta.to ? `${meta.from}_${meta.to}` : meta.from || meta.to || 'الكل';
  return `دفتر-اليومية-${range}-ص${meta.page}.${ext}`;
}

function money(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const CSV_HEAD = ['التاريخ', 'رقم القيد', 'نوع السند', 'الحساب', 'البيان', 'مركز الكلفة', 'مدين', 'دائن', 'المصدر'];

// التصدير يشمل القيود المعروضة في الصفحة الحالية فقط (قرار plan1-مسألة 2)
export function exportJournalCSV(pages: JournalEntryPage[], meta: JournalExportMeta): void {
  const esc = (v: string): string => {
    const s = (v ?? '').replace(/\n/g, ' ').replace(/\r/g, '').trim();
    return /[",;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [CSV_HEAD.map(esc).join(',')];
  for (const r of buildJournalRows(pages)) {
    lines.push(
      [r.date, r.number, r.type, r.account, r.description, r.costCenter, money(r.debit), money(r.credit), r.source]
        .map(esc)
        .join(',')
    );
  }
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  download(blob, fileLabel(meta, 'csv'));
}

// أعمدة الجدول معكوسة ليظهر أول عمود منطقي (يمين القارئ) على أقصى اليمين في jsPDF
const PDF_COLUMNS = ['المصدر', 'دائن', 'مدين', 'مركز الكلفة', 'البيان', 'الحساب', 'نوع السند', 'رقم القيد', 'التاريخ'];

export async function exportJournalPDF(pages: JournalEntryPage[], meta: JournalExportMeta): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  await ensureArabicFont(doc);

  const rows = buildJournalRows(pages);
  const body = rows.map((r) => [
    r.source,
    money(r.credit),
    money(r.debit),
    r.costCenter,
    r.description,
    r.account,
    r.type,
    r.number,
    r.date,
  ]);

  // المجاميع في سطر سفلي (مدين/دائن بالأعمدة المعكوسة: مدين=2، دائن=1)
  const totals = rows.reduce(
    (acc, r) => ({ debit: acc.debit + r.debit, credit: acc.credit + r.credit }),
    { debit: 0, credit: 0 }
  );
  const foot = [['', money(totals.credit), money(totals.debit), '', 'المجاميع', '', '', '', '']];

  doc.setFont('Amiri', 'bold');
  doc.setFontSize(16);
  doc.text('دفتر اليومية', doc.internal.pageSize.getWidth() / 2, 40, { align: 'center' });
  doc.setFont('Amiri', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110);
  const period = meta.from && meta.to ? `من ${formatDate(`${meta.from}T12:00:00`)} إلى ${formatDate(`${meta.to}T12:00:00`)}` : '';
  doc.text(
    `${period}${period ? ' • ' : ''}الصفحة ${meta.page} • التصدير يشمل القيود المعروضة في الصفحة الحالية`,
    doc.internal.pageSize.getWidth() / 2,
    58,
    { align: 'center' }
  );
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 72,
    head: [PDF_COLUMNS],
    body,
    foot,
    styles: { font: 'Amiri', fontStyle: 'normal', fontSize: 8, cellPadding: 3, halign: 'center' },
    headStyles: { fontStyle: 'bold', fillColor: [31, 41, 55], textColor: 255, halign: 'center' },
    footStyles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: 30, halign: 'center' },
    margin: { left: 24, right: 24, top: 72, bottom: 24 },
    didDrawPage: () => {
      doc.setFont('Amiri', 'bold');
      doc.setFontSize(9);
      doc.text(`عدد القيود المعروضة: ${pages.length}`, 24, 24);
    },
  });

  doc.save(fileLabel(meta, 'pdf'));
}