import {
  ComputedOrder,
  JerseyOrder,
  ORDER_CATEGORIES,
  OrderCategory,
  PaymentMethod,
} from '../types';
import { formatPHP } from './calculations';

/**
 * RFC-4180 compliant CSV/TSV parser that supports quoted fields with embedded newlines.
 */
export function parseDelimitedTable(rawText: string, delimiter?: ',' | '\t'): string[][] {
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const detectedDelimiter: ',' | '\t' =
    delimiter ?? (text.split('\n')[0]?.includes('\t') ? '\t' : ',');

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === detectedDelimiter) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n') {
        row.push(field.trim());
        if (row.some((cell) => cell.length > 0)) {
          rows.push(row);
        }
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

export function parseCurrency(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[₱,\s]/g, '').replace(/PHP/i, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function matchCategory(raw: string | undefined): OrderCategory {
  const val = (raw || '').trim().toLowerCase();
  const exact = ORDER_CATEGORIES.find((c) => c.toLowerCase() === val);
  if (exact) return exact;
  if (val.includes('volleyball') && val.includes('women')) return 'Volleyball - Women';
  if (val.includes('volleyball') && val.includes('men')) return 'Volleyball - Men';
  if (val.includes('basketball')) return 'Basketball - Men';
  if (val.includes('table tennis') && val.includes('women')) return 'Table Tennis - Women';
  if (val.includes('table tennis')) return 'Table Tennis - Men';
  if (val.includes('badminton') && val.includes('women')) return 'Badminton - Women';
  if (val.includes('badminton')) return 'Badminton - Men';
  if (val.includes('chess') && val.includes('women')) return 'Chess - Women';
  if (val.includes('chess')) return 'Chess - Men';
  return 'Magpapasabay / Others';
}

export function inferPaymentMethod(datePaid: string, notes: string): PaymentMethod {
  const combined = `${datePaid} ${notes}`.toUpperCase();
  if (combined.includes('GCASH')) return 'GCASH';
  if (combined.includes('BANK') || combined.includes('BDO') || combined.includes('BPI') || combined.includes('UB')) {
    return 'BANK';
  }
  if (combined.includes('CASH')) return 'CASH';
  return '';
}

export interface ParsedFillUpRow {
  seq: number;
  surname: string;
  firstName: string;
  fullName: string;
  jerseyNumber: string;
  blackSize: string;
  whiteSize: string;
  orderDetails: string;
  qty: number;
  notes: string;
}

export function parseFillUpSheet(rawText: string): ParsedFillUpRow[] {
  const rows = parseDelimitedTable(rawText);
  const results: ParsedFillUpRow[] = [];

  for (const r of rows) {
    const col0 = (r[0] || '').trim();
    if (!col0) continue;
    // Skip header/title/example lines
    if (
      /^(SEQ|BDVT|EX\.?|EXAMPLE|NO|#)/i.test(col0) ||
      col0.toUpperCase().includes('SURNAME')
    ) {
      continue;
    }

    const seq = parseInt(col0, 10);
    const surname = (r[1] || '').trim();
    const firstName = (r[2] || '').trim();
    if (!surname && !firstName) continue;

    const fullName = firstName ? `${surname}, ${firstName}` : surname;
    const jerseyNumber = (r[3] || '-').trim() || '-';
    const blackRaw = (r[4] || '').trim();
    const whiteRaw = (r[5] || '').trim();
    const notes = (r[6] || '').trim();

    const blackSize = blackRaw === '-' ? '' : blackRaw;
    const whiteSize = whiteRaw === '-' ? '' : whiteRaw;

    const parts: string[] = [];
    if (blackSize) parts.push(`Black Main (${blackSize})`);
    if (whiteSize) parts.push(`White Main (${whiteSize})`);

    const qty = parts.length;
    const orderDetails = qty > 0 ? parts.join(' + ') : 'Pending Size / Number';

    results.push({
      seq: Number.isFinite(seq) ? seq : results.length + 1,
      surname,
      firstName,
      fullName,
      jerseyNumber,
      blackSize,
      whiteSize,
      orderDetails,
      qty,
      notes,
    });
  }

  return results;
}

export function parseMasterAuditCsv(
  rawText: string,
  ownerId = 'local'
): JerseyOrder[] {
  const rows = parseDelimitedTable(rawText);
  const orders: JerseyOrder[] = [];
  const now = Date.now();

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    if (rows[i].some((c) => c.toLowerCase().includes('category / sport') || c.toLowerCase() === 'full name')) {
      headerIdx = i;
      break;
    }
  }

  const startIdx = headerIdx >= 0 ? headerIdx + 1 : 0;

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i];
    const seqRaw = (r[0] || '').trim();
    const seq = parseInt(seqRaw, 10);
    if (!Number.isFinite(seq)) continue;

    const category = matchCategory(r[1]);
    const fullName = (r[2] || '').trim();
    if (!fullName) continue;

    const jerseyNumber = (r[3] || '-').trim() || '-';
    const orderDetails = (r[4] || 'Pending Size / Number').trim() || 'Pending Size / Number';
    const qty = Math.max(0, parseInt((r[5] || '0').trim(), 10) || 0);
    const siglakasFeeVal = parseCurrency(r[7]);
    const hasSiglakasFee = qty > 0 ? siglakasFeeVal > 0 : false;
    const amountPaid = Math.max(0, parseCurrency(r[11]));
    const datePaid = (r[12] || '').trim();
    const transferredStatus = (r[13] || '').trim();
    const notes = (r[14] || '').trim();
    const paymentMethod = amountPaid > 0 ? inferPaymentMethod(datePaid, notes) : '';
    const isFaculty = /FACULTY|COLLAR/i.test(notes) || /COLLAR/i.test(orderDetails);
    const isSyncedFromFillUp = category === 'Volleyball - Women';
    const source =
      category === 'Magpapasabay / Others'
        ? 'pasabay'
        : isSyncedFromFillUp
        ? 'fillup_sheet'
        : 'master_csv';

    orders.push({
      id: `ord_${String(seq).padStart(3, '0')}`,
      ownerId,
      seq,
      category,
      fullName,
      jerseyNumber,
      isCaptain: false,
      isFaculty,
      orderDetails,
      qty,
      hasSiglakasFee,
      amountPaid,
      datePaid,
      paymentMethod,
      transferredStatus,
      notes,
      source,
      isSyncedFromFillUp,
      auditFlag: '',
      contactEmail: '',
      createdAtMs: now - (100 - seq) * 1000,
      updatedAtMs: now,
    });
  }

  return orders;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportAuditCsv(
  orders: ComputedOrder[],
  jerseyPrice: number,
  siglakasFee: number
): string {
  const totalQty = orders.reduce((s, o) => s + o.qty, 0);
  const totalJerseyCost = orders.reduce((s, o) => s + o.jerseyCost, 0);
  const totalSigFee = orders.reduce((s, o) => s + o.siglakasFee, 0);
  const totalDue = orders.reduce((s, o) => s + o.totalDue, 0);
  const totalBalance = orders.reduce((s, o) => s + o.balance, 0);
  const totalPaid = orders.reduce((s, o) => s + o.amountPaid, 0);
  const cashPaid = orders
    .filter((o) => o.paymentMethod === 'CASH')
    .reduce((s, o) => s + o.amountPaid, 0);
  const bankPaid = orders
    .filter((o) => o.paymentMethod === 'BANK' || o.paymentMethod === 'GCASH')
    .reduce((s, o) => s + o.amountPaid, 0);
  const pct = totalDue > 0 ? ((totalPaid / totalDue) * 100).toFixed(1) : '0.0';

  const summaryLine = [
    `Legend: Highlighted Row = Synced from Fill-Up Sheet | Faculty = Collar Jersey w/ Zipper | Pricing: ₱${jerseyPrice}/Jersey + ₱${siglakasFee} One-Time Siglakas Fee`,
    '',
    '',
    '',
    '',
    totalQty,
    formatPHP(totalJerseyCost),
    formatPHP(totalSigFee),
    formatPHP(totalDue),
    formatPHP(totalBalance),
    `${pct}% PAID`,
    formatPHP(totalPaid),
    `CASH = ${formatPHP(cashPaid)}`,
    `BANK/GCASH = ${formatPHP(bankPaid)}`,
    '',
  ];

  const headerLine = [
    '#',
    'Category / Sport',
    'Full Name',
    'Jersey #',
    'Order Details (Type & Size)',
    'Qty',
    'Jersey Cost (₱)',
    'Siglakas Fee (₱)',
    'Total Due (₱)',
    'Balance (₱)',
    'Payment Status',
    'Amount Paid (₱)',
    'Date Paid',
    'TRANSFERRED?',
    'Payment Mode / Notes',
  ];

  const sorted = [...orders].sort((a, b) => a.seq - b.seq);
  const bodyLines = sorted.map((o) => [
    o.seq,
    o.category,
    o.fullName,
    o.jerseyNumber,
    o.orderDetails,
    o.qty,
    formatPHP(o.jerseyCost),
    formatPHP(o.siglakasFee),
    formatPHP(o.totalDue),
    formatPHP(o.balance),
    o.status === 'Overpaid' ? 'Paid' : o.status,
    formatPHP(o.amountPaid),
    o.datePaid,
    o.transferredStatus,
    o.notes,
  ]);

  return [summaryLine, headerLine, ...bodyLines]
    .map((line) => line.map(escapeCsvCell).join(','))
    .join('\r\n');
}
