import { ComputedOrder, JerseyOrder } from '../types';
import { formatPHP, normalizeNameKey } from '../utils/calculations';
import {
  inferPaymentMethod,
  matchCategory,
  parseCurrency,
} from '../utils/csv';

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  sheets: { sheetId: number; title: string; rowCount: number }[];
}

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  // Standard Google Sheets URL
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch) return urlMatch[1];
  // Raw spreadsheet ID
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export async function fetchSpreadsheetMeta(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMeta> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title,sheets.properties(sheetId,title,gridProperties.rowCount)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    let msg = `Failed to load spreadsheet (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
      // ignore json parse failure
    }
    throw new SheetsApiError(msg, res.status);
  }
  const data = await res.json();
  return {
    spreadsheetId,
    title: String(data?.properties?.title || 'Untitled Spreadsheet'),
    sheets: Array.isArray(data?.sheets)
      ? data.sheets.map((s: { properties?: { sheetId?: number; title?: string; gridProperties?: { rowCount?: number } } }) => ({
          sheetId: Number(s?.properties?.sheetId ?? 0),
          title: String(s?.properties?.title || 'Sheet'),
          rowCount: Number(s?.properties?.gridProperties?.rowCount ?? 100),
        }))
      : [],
  };
}

export async function fetchSheetValues(
  spreadsheetId: string,
  sheetTitle: string,
  accessToken: string,
  cellRange = 'A1:Z500'
): Promise<string[][]> {
  const range = `${quoteSheetName(sheetTitle)}!${cellRange}`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(range)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    let msg = `Failed to read tab "${sheetTitle}" (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
      // ignore
    }
    throw new SheetsApiError(msg, res.status);
  }
  const data = await res.json();
  return Array.isArray(data?.values)
    ? data.values.map((row: unknown[]) => row.map((c) => String(c ?? '').trim()))
    : [];
}

export function buildAuditSheetRows(
  orders: ComputedOrder[],
  jerseyPrice: number,
  siglakasFee: number
): (string | number)[][] {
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

  const summaryRow: (string | number)[] = [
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
    `Synced ${new Date().toLocaleString('en-PH')}`,
  ];

  const headerRow: string[] = [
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
  const bodyRows: (string | number)[][] = sorted.map((o) => [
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

  return [summaryRow, headerRow, ...bodyRows];
}

export async function writeAuditTallyToSheet(
  spreadsheetId: string,
  sheetTitle: string,
  orders: ComputedOrder[],
  jerseyPrice: number,
  siglakasFee: number,
  accessToken: string
): Promise<number> {
  const rows = buildAuditSheetRows(orders, jerseyPrice, siglakasFee);
  // First clear A1:O500 so deleted rows don't linger at bottom
  const clearRange = `${quoteSheetName(sheetTitle)}!A1:O500`;
  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(clearRange)}:clear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  );
  if (!clearRes.ok) {
    let msg = `Failed to clear sheet tab "${sheetTitle}" (${clearRes.status})`;
    try {
      const errBody = await clearRes.json();
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
      // ignore
    }
    throw new SheetsApiError(msg, clearRes.status);
  }

  const targetRange = `${quoteSheetName(sheetTitle)}!A1:O${rows.length}`;
  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(targetRange)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: targetRange,
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );

  if (!writeRes.ok) {
    let msg = `Failed to update sheet tab "${sheetTitle}" (${writeRes.status})`;
    try {
      const errBody = await writeRes.json();
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
      // ignore
    }
    throw new SheetsApiError(msg, writeRes.status);
  }

  return orders.length;
}

export async function appendFillUpRowToSheet(
  spreadsheetId: string,
  sheetTitle: string,
  row: {
    seq: number;
    fullName: string;
    jerseyNumber: string;
    orderDetails: string;
    notes: string;
  },
  accessToken: string
): Promise<void> {
  const parts = row.fullName.split(',');
  const surname = (parts[0] || '').trim();
  const firstName = parts.slice(1).join(',').trim();

  // Extract Black Main size if present, else put orderDetails summary in Note
  const blackMatch = row.orderDetails.match(/Black Main\s*\(([^)]+)\)/i);
  const sizeCol = blackMatch ? blackMatch[1].trim() : '';
  const extraNote = blackMatch ? row.notes : [row.orderDetails, row.notes].filter(Boolean).join(' | ');

  const targetRange = `${quoteSheetName(sheetTitle)}!A:F`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(targetRange)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: targetRange,
        majorDimension: 'ROWS',
        values: [[row.seq, surname, firstName, row.jerseyNumber, sizeCol, extraNote]],
      }),
    }
  );

  if (!res.ok) {
    let msg = `Failed to append row to "${sheetTitle}" (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
      // ignore
    }
    throw new SheetsApiError(msg, res.status);
  }
}

function findMatchingFillUpRowIndices(
  values: string[][],
  targetName: string
): number[] {
  const targetKey = normalizeNameKey(targetName);
  if (!targetKey) return [];

  const matched: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const r = values[i];
    const col0 = (r[0] || '').trim();
    if (!col0) continue;
    if (
      /^(SEQ|BDVT|EX\.?|EXAMPLE|NO|#)/i.test(col0) ||
      col0.toUpperCase().includes('SURNAME')
    ) {
      continue;
    }
    const surname = (r[1] || '').trim();
    const firstName = (r[2] || '').trim();
    if (!surname && !firstName) continue;
    const rowFullName = firstName ? `${surname}, ${firstName}` : surname;
    if (normalizeNameKey(rowFullName) === targetKey) {
      matched.push(i);
    }
  }
  return matched;
}

export async function removeFillUpRowByName(
  spreadsheetId: string,
  sheetTitle: string,
  fullName: string,
  accessToken: string
): Promise<number> {
  const meta = await fetchSpreadsheetMeta(spreadsheetId, accessToken);
  const sheet = meta.sheets.find((s) => s.title === sheetTitle);
  if (!sheet) return 0;

  const values = await fetchSheetValues(
    spreadsheetId,
    sheetTitle,
    accessToken,
    'A1:G500'
  );
  const indices = findMatchingFillUpRowIndices(values, fullName);
  if (indices.length === 0) return 0;

  // Delete from bottom to top so earlier row shifts never affect remaining indices
  const requests = [...indices]
    .sort((a, b) => b - a)
    .map((rowIndex) => ({
      deleteDimension: {
        range: {
          sheetId: sheet.sheetId,
          dimension: 'ROWS',
          startIndex: rowIndex,
          endIndex: rowIndex + 1,
        },
      },
    }));

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  );

  if (!res.ok) {
    let msg = `Failed to delete row from "${sheetTitle}" (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
      // ignore
    }
    throw new SheetsApiError(msg, res.status);
  }

  return indices.length;
}

export async function updateFillUpRowByName(
  spreadsheetId: string,
  sheetTitle: string,
  previousFullName: string,
  row: {
    seq: number;
    fullName: string;
    jerseyNumber: string;
    orderDetails: string;
    notes: string;
  },
  accessToken: string
): Promise<boolean> {
  const values = await fetchSheetValues(
    spreadsheetId,
    sheetTitle,
    accessToken,
    'A1:G500'
  );
  const indices = findMatchingFillUpRowIndices(values, previousFullName);
  if (indices.length === 0) return false;

  const rowIdx = indices[0];
  const existingRow = values[rowIdx] || [];
  const rowNumber = rowIdx + 1;

  const parts = row.fullName.split(',');
  const surname = (parts[0] || '').trim();
  const firstName = parts.slice(1).join(',').trim();

  const blackMatch = row.orderDetails.match(/Black Main\s*\(([^)]+)\)/i);
  const sizeCol = blackMatch ? blackMatch[1].trim() : '';
  const hasLegacySevenCols = existingRow.length >= 7;

  const updatedValues = hasLegacySevenCols
    ? [
        [
          row.seq,
          surname,
          firstName,
          row.jerseyNumber,
          sizeCol,
          existingRow[5] || '',
          row.notes,
        ],
      ]
    : [
        [
          row.seq,
          surname,
          firstName,
          row.jerseyNumber,
          sizeCol,
          blackMatch
            ? row.notes
            : [row.orderDetails, row.notes].filter(Boolean).join(' | '),
        ],
      ];

  const endCol = hasLegacySevenCols ? 'G' : 'F';
  const targetRange = `${quoteSheetName(sheetTitle)}!A${rowNumber}:${endCol}${rowNumber}`;

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(targetRange)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: targetRange,
        majorDimension: 'ROWS',
        values: updatedValues,
      }),
    }
  );

  if (!res.ok) {
    let msg = `Failed to update row in "${sheetTitle}" (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) msg = errBody.error.message;
    } catch {
      // ignore
    }
    throw new SheetsApiError(msg, res.status);
  }

  return true;
}

export function parseFillUpSheetValues(values: string[][]): {
  seq: number;
  fullName: string;
  jerseyNumber: string;
  orderDetails: string;
  qty: number;
  notes: string;
}[] {
  const results: {
    seq: number;
    fullName: string;
    jerseyNumber: string;
    orderDetails: string;
    qty: number;
    notes: string;
  }[] = [];

  for (const r of values) {
    const col0 = (r[0] || '').trim();
    if (!col0) continue;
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
    const sizeCol4 = (r[4] || '').trim();
    const sizeCol5 = (r[5] || '').trim();
    const notes = (r[6] || '').trim();

    const parts: string[] = [];
    if (sizeCol4 && sizeCol4 !== '-') {
      parts.push(`Black Main (${sizeCol4})`);
    }
    // Only include White Main if explicitly filled in legacy sheets
    if (sizeCol5 && sizeCol5 !== '-' && sizeCol5.toUpperCase() !== 'N/A') {
      parts.push(`White Main (${sizeCol5})`);
    }

    const qty = parts.length;
    results.push({
      seq: Number.isFinite(seq) ? seq : results.length + 1,
      fullName,
      jerseyNumber,
      orderDetails: qty > 0 ? parts.join(' + ') : 'Pending Size / Number',
      qty,
      notes,
    });
  }

  return results;
}

export function parseAuditSheetValues(values: string[][], ownerId: string): JerseyOrder[] {
  const results: JerseyOrder[] = [];
  const now = Date.now();
  let startIdx = 0;

  for (let i = 0; i < Math.min(values.length, 5); i++) {
    if (
      values[i].some(
        (c) =>
          c.toLowerCase().includes('category / sport') ||
          c.toLowerCase() === 'full name'
      )
    ) {
      startIdx = i + 1;
      break;
    }
  }

  for (let i = startIdx; i < values.length; i++) {
    const r = values[i];
    const seq = parseInt((r[0] || '').trim(), 10);
    if (!Number.isFinite(seq)) continue;
    const category = matchCategory(r[1]);
    const fullName = (r[2] || '').trim();
    if (!fullName) continue;

    const jerseyNumber = (r[3] || '-').trim() || '-';
    const orderDetails = (r[4] || 'Pending Size / Number').trim();
    const qty = Math.max(0, parseInt((r[5] || '0').trim(), 10) || 0);
    const siglakasFeeVal = parseCurrency(r[7]);
    const hasSiglakasFee = qty > 0 ? siglakasFeeVal > 0 : false;
    const amountPaid = Math.max(0, parseCurrency(r[11]));
    const datePaid = (r[12] || '').trim();
    const transferredStatus = (r[13] || '').trim();
    const notes = (r[14] || '').trim();
    const paymentMethod = amountPaid > 0 ? inferPaymentMethod(datePaid, notes) : '';
    const isFaculty = /FACULTY|COLLAR/i.test(notes) || /COLLAR/i.test(orderDetails);

    results.push({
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
      source: category === 'Magpapasabay / Others' ? 'pasabay' : 'master_csv',
      isSyncedFromFillUp: category === 'Volleyball - Women',
      auditFlag: '',
      contactEmail: '',
      createdAtMs: now - (100 - seq) * 1000,
      updatedAtMs: now,
    });
  }

  return results;
}
