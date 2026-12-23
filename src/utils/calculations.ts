import {
  ComputedOrder,
  GroupedReminderRecipient,
  JerseyOrder,
  ORDER_CATEGORIES,
  OrderCategory,
  OrderPaymentEntry,
  PaymentStatus,
  ReminderLog,
  SummaryStats,
  WorkspaceSettings,
} from '../types';

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  ownerId: 'local',
  jerseyPrice: 380,
  siglakasFee: 70,
  eventTitle: 'Siglakas 2027',
  paymentInstructions:
    'Cash drop-off with the team treasurer or via GCash / Bank Transfer (add your number in Reminder Settings). Please send a screenshot after paying.',
  defaultTemplateKey: 'taglish',
  customTemplate: '',
  seedCompleted: false,
  updatedAtMs: Date.now(),
};

export function formatPHP(amount: number, showSign = false): string {
  const isNeg = amount < 0;
  const formatted = Math.abs(amount).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (isNeg) return `-₱${formatted}`;
  if (showSign && amount > 0) return `+₱${formatted}`;
  return `₱${formatted}`;
}

export function normalizeNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/["'.,]/g, ' ')
    .replace(/\b(sir|ma'am|maam|coach)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectAuditFlag(order: {
  qty: number;
  amountPaid: number;
  notes: string;
  transferredStatus: string;
  totalDue: number;
}): string {
  const notesUpper = order.notes.toUpperCase();
  const transferUpper = order.transferredStatus.toUpperCase();
  const flags: string[] = [];

  if (order.amountPaid === 0 && /\b(FULLY PAID|PAID)\b/.test(notesUpper)) {
    flags.push('Note mentions paid, ₱0.00 logged');
  }
  if (order.qty > 0 && order.amountPaid > order.totalDue) {
    flags.push(`Overpaid by ${formatPHP(order.amountPaid - order.totalDue)}`);
  }
  if (/CASHOUT\s*-\s*\d+/i.test(transferUpper)) {
    flags.push(`Transfer deduction noted (${order.transferredStatus.trim()})`);
  }
  return flags.join(' · ');
}

export function computeOrder(
  order: JerseyOrder,
  jerseyPrice = 380,
  siglakasFeeAmount = 70
): ComputedOrder {
  const qty = Math.max(0, Math.round(order.qty));
  const jerseyCost = qty * jerseyPrice;
  const siglakasFee = qty > 0 && order.hasSiglakasFee ? siglakasFeeAmount : 0;
  const totalDue = jerseyCost + siglakasFee;
  const balance = totalDue - order.amountPaid;

  let status: PaymentStatus;
  if (qty === 0 || /pending size/i.test(order.orderDetails)) {
    status = 'Pending Size';
  } else if (balance < -0.009) {
    status = 'Overpaid';
  } else if (balance <= 0.009) {
    status = 'Paid';
  } else if (order.amountPaid > 0) {
    status = 'Partial';
  } else {
    status = 'Unpaid';
  }

  const autoFlag = detectAuditFlag({
    qty,
    amountPaid: order.amountPaid,
    notes: order.notes,
    transferredStatus: order.transferredStatus,
    totalDue,
  });

  const auditFlag = order.auditFlag || autoFlag;
  const hasAuditWarning = Boolean(
    autoFlag ||
      (order.auditFlag && order.auditFlag.trim().length > 0)
  );

  return {
    ...order,
    qty,
    jerseyCost,
    siglakasFee,
    totalDue,
    balance,
    status,
    auditFlag,
    hasAuditWarning,
  };
}

export function formatPaymentSummaryLabel(
  entries: OrderPaymentEntry[]
): string {
  if (entries.length === 0) return '';
  if (entries.length === 1) {
    const e = entries[0];
    return `${e.datePaid ? `${e.datePaid} ` : ''}${e.paymentMethod}`.trim().slice(0, 64);
  }
  const byMode = new Map<string, number>();
  for (const e of entries) {
    byMode.set(e.paymentMethod, (byMode.get(e.paymentMethod) || 0) + e.amount);
  }
  if (byMode.size === 1) {
    const latest = [...entries].sort((a, b) => a.createdAtMs - b.createdAtMs)[
      entries.length - 1
    ];
    return `${entries.length}x ${latest.paymentMethod}${latest.datePaid ? ` (last ${latest.datePaid})` : ''}`.slice(
      0,
      64
    );
  }
  const parts = Array.from(byMode.entries()).map(
    ([mode, amt]) => `${mode} ${Math.round(amt * 100) / 100}`
  );
  return parts.join(' + ').slice(0, 64);
}

export function computeSummary(
  orders: ComputedOrder[],
  orderPayments?: OrderPaymentEntry[]
): SummaryStats {
  const stats: SummaryStats = {
    totalRows: orders.length,
    totalJerseys: 0,
    totalJerseyCost: 0,
    totalSiglakasFee: 0,
    totalDue: 0,
    totalPaid: 0,
    totalBalance: 0,
    collectionPct: 0,
    cashPaid: 0,
    bankPaid: 0,
    gcashPaid: 0,
    otherPaid: 0,
    paidCount: 0,
    overpaidCount: 0,
    partialCount: 0,
    unpaidCount: 0,
    pendingSizeCount: 0,
    auditFlagCount: 0,
    cashoutCount: 0,
  };

  const paymentsByOrder = new Map<string, OrderPaymentEntry[]>();
  if (orderPayments && orderPayments.length > 0) {
    for (const p of orderPayments) {
      const list = paymentsByOrder.get(p.orderId);
      if (list) list.push(p);
      else paymentsByOrder.set(p.orderId, [p]);
    }
  }

  for (const o of orders) {
    stats.totalJerseys += o.qty;
    stats.totalJerseyCost += o.jerseyCost;
    stats.totalSiglakasFee += o.siglakasFee;
    stats.totalDue += o.totalDue;
    stats.totalPaid += o.amountPaid;
    stats.totalBalance += o.balance;

    const entries = paymentsByOrder.get(o.id);
    if (entries && entries.length > 0) {
      for (const e of entries) {
        if (e.paymentMethod === 'CASH') stats.cashPaid += e.amount;
        else if (e.paymentMethod === 'BANK') stats.bankPaid += e.amount;
        else if (e.paymentMethod === 'GCASH') stats.gcashPaid += e.amount;
        else if (e.amount > 0) stats.otherPaid += e.amount;
      }
    } else {
      if (o.paymentMethod === 'CASH') stats.cashPaid += o.amountPaid;
      else if (o.paymentMethod === 'BANK') stats.bankPaid += o.amountPaid;
      else if (o.paymentMethod === 'GCASH') stats.gcashPaid += o.amountPaid;
      else if (o.amountPaid > 0) stats.otherPaid += o.amountPaid;
    }

    if (o.status === 'Paid') stats.paidCount++;
    else if (o.status === 'Overpaid') stats.overpaidCount++;
    else if (o.status === 'Partial') stats.partialCount++;
    else if (o.status === 'Unpaid') stats.unpaidCount++;
    else stats.pendingSizeCount++;

    if (o.hasAuditWarning) stats.auditFlagCount++;
    if (o.transferredStatus.trim().length > 0) stats.cashoutCount++;
  }

  stats.collectionPct =
    stats.totalDue > 0 ? (stats.totalPaid / stats.totalDue) * 100 : 0;

  return stats;
}

export interface CategoryBreakdownItem {
  category: OrderCategory;
  shortLabel: string;
  count: number;
  jerseys: number;
  totalDue: number;
  totalPaid: number;
  totalBalance: number;
  paidPct: number;
}

const SHORT_CATEGORY_LABELS: Record<OrderCategory, string> = {
  'Volleyball - Women': 'VB Women',
  'Volleyball - Men': 'VB Men',
  'Basketball - Men': 'BB Men',
  'Table Tennis - Men': 'TT Men',
  'Table Tennis - Women': 'TT Women',
  'Badminton - Men': 'Badm. Men',
  'Badminton - Women': 'Badm. Women',
  'Chess - Men': 'Chess Men',
  'Chess - Women': 'Chess Women',
  'Magpapasabay / Others': 'Pasabay / Others',
};

export function computeCategoryBreakdown(
  orders: ComputedOrder[]
): CategoryBreakdownItem[] {
  const map = new Map<OrderCategory, CategoryBreakdownItem>();
  for (const cat of ORDER_CATEGORIES) {
    map.set(cat, {
      category: cat,
      shortLabel: SHORT_CATEGORY_LABELS[cat],
      count: 0,
      jerseys: 0,
      totalDue: 0,
      totalPaid: 0,
      totalBalance: 0,
      paidPct: 0,
    });
  }
  for (const o of orders) {
    const item = map.get(o.category);
    if (!item) continue;
    item.count += 1;
    item.jerseys += o.qty;
    item.totalDue += o.totalDue;
    item.totalPaid += o.amountPaid;
    item.totalBalance += o.balance;
  }
  return Array.from(map.values())
    .filter((i) => i.count > 0)
    .map((i) => ({
      ...i,
      paidPct: i.totalDue > 0 ? (i.totalPaid / i.totalDue) * 100 : 0,
    }));
}

export interface SizeBreakdownItem {
  size: string;
  count: number;
}

export function computeSizeBreakdown(orders: ComputedOrder[]): SizeBreakdownItem[] {
  const sizeCounts: Record<string, number> = {};
  const sizeOrder = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', 'Pending'];

  const normalizeSize = (raw: string): string => {
    const s = raw.trim().toUpperCase();
    if (s === 'XS' || s === 'X-SMALL' || s === 'EXTRA SMALL') return 'XS';
    if (s === 'S' || s === 'SMALL') return 'S';
    if (s === 'M' || s === 'MEDIUM' || s === 'MED') return 'M';
    if (s === 'L' || s === 'LARGE') return 'L';
    if (s === 'XL' || s === 'X-LARGE') return 'XL';
    if (s === '2XL' || s === 'XXL') return '2XL';
    if (s === '3XL' || s === 'XXXL') return '3XL';
    return s;
  };

  for (const o of orders) {
    if (o.qty === 0 || /pending size/i.test(o.orderDetails)) {
      sizeCounts['Pending'] = (sizeCounts['Pending'] || 0) + 1;
      continue;
    }
    const matches = o.orderDetails.matchAll(/\(([^)]+)\)/g);
    let found = 0;
    for (const m of matches) {
      const sz = normalizeSize(m[1]);
      sizeCounts[sz] = (sizeCounts[sz] || 0) + 1;
      found++;
    }
    if (found === 0 && o.qty > 0) {
      sizeCounts['Other'] = (sizeCounts['Other'] || 0) + o.qty;
    }
  }

  return Object.entries(sizeCounts)
    .map(([size, count]) => ({ size, count }))
    .sort((a, b) => {
      const ia = sizeOrder.indexOf(a.size);
      const ib = sizeOrder.indexOf(b.size);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.size.localeCompare(b.size);
    });
}

export function groupPendingRecipients(
  orders: ComputedOrder[],
  reminderLogs: ReminderLog[]
): GroupedReminderRecipient[] {
  const groups = new Map<string, GroupedReminderRecipient>();

  // Map orderId -> latest reminder log
  const latestByOrderId = new Map<string, ReminderLog>();
  for (const log of reminderLogs) {
    for (const oid of log.orderIds) {
      const prev = latestByOrderId.get(oid);
      if (!prev || log.sentAtMs > prev.sentAtMs) {
        latestByOrderId.set(oid, log);
      }
    }
  }

  for (const o of orders) {
    const needsReminder = o.balance > 0.009 || o.status === 'Pending Size';
    if (!needsReminder) continue;

    // Group orders for the same person (main player + magpasabay rows)
    const key = normalizeNameKey(o.fullName);
    let g = groups.get(key);
    if (!g) {
      g = {
        groupKey: key,
        recipientName: o.fullName,
        primaryCategory: o.category,
        categories: [o.category],
        orders: [],
        totalDue: 0,
        totalPaid: 0,
        totalBalance: 0,
        totalQty: 0,
        contactEmail: o.contactEmail || '',
        hasPendingSize: false,
        lastRemindedAtMs: null,
        lastReminderChannel: null,
      };
      groups.set(key, g);
    }

    // Prefer non-pasabay row as primary category & display name
    if (
      g.primaryCategory === 'Magpapasabay / Others' &&
      o.category !== 'Magpapasabay / Others'
    ) {
      g.primaryCategory = o.category;
      g.recipientName = o.fullName;
    }
    if (!g.categories.includes(o.category)) {
      g.categories.push(o.category);
    }
    if (!g.contactEmail && o.contactEmail) {
      g.contactEmail = o.contactEmail;
    }

    g.orders.push(o);
    g.totalDue += o.totalDue;
    g.totalPaid += o.amountPaid;
    g.totalBalance += Math.max(0, o.balance);
    g.totalQty += o.qty;
    if (o.status === 'Pending Size') g.hasPendingSize = true;

    const latest = latestByOrderId.get(o.id);
    if (latest && (!g.lastRemindedAtMs || latest.sentAtMs > g.lastRemindedAtMs)) {
      g.lastRemindedAtMs = latest.sentAtMs;
      g.lastReminderChannel = latest.channel;
    }
  }

  return Array.from(groups.values()).sort((a, b) => {
    if (b.totalBalance !== a.totalBalance) return b.totalBalance - a.totalBalance;
    return a.recipientName.localeCompare(b.recipientName);
  });
}

export function findDuplicateJerseyNumbers(orders: ComputedOrder[]): Set<string> {
  const counts = new Map<string, number>();
  for (const o of orders) {
    const num = o.jerseyNumber.trim();
    if (!num || num === '-' || num === '0') continue;
    const normalized = String(parseInt(num, 10) || num);
    const key = `${o.category}::${normalized}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const duplicates = new Set<string>();
  for (const [k, c] of counts.entries()) {
    if (c > 1) duplicates.add(k);
  }
  return duplicates;
}

export function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatTodayShort(): string {
  const d = new Date();
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
