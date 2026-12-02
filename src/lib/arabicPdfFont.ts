import { jsPDF } from 'jspdf';
import AmiriRegularUrl from '@/assets/fonts/Amiri-Regular.ttf?url';
import AmiriBoldUrl from '@/assets/fonts/Amiri-Bold.ttf?url';

let loaded = false;

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** تسجيل خط Amiri (مرخص OFL) في مستند jsPDF ليُعرض النص العربي متصلاً (مع setR2L). */
export async function ensureArabicFont(doc: jsPDF): Promise<void> {
  if (loaded) return;
  const [regular, bold] = await Promise.all([
    fetch(AmiriRegularUrl).then((r) => r.arrayBuffer()),
    fetch(AmiriBoldUrl).then((r) => r.arrayBuffer()),
  ]);
  doc.addFileToVFS('Amiri-Regular.ttf', toBase64(regular));
  doc.addFileToVFS('Amiri-Bold.ttf', toBase64(bold));
  doc.addFont('Amiri-Regular.ttf', 'Amiri', 'normal');
  doc.addFont('Amiri-Bold.ttf', 'Amiri', 'bold');
  loaded = true;
}