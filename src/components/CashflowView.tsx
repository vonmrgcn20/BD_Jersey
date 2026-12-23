import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  History,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  ComputedOrder,
  FIELD_LIMITS,
  MoneyTransfer,
  MoneyTransferType,
  OrderPaymentEntry,
  SummaryStats,
} from '../types';
import { MoneyTransferInput } from '../hooks/useTallyStore';
import { formatPHP, formatTodayShort } from '../utils/calculations';

interface CashflowViewProps {
  orders: ComputedOrder[];
  orderPayments?: OrderPaymentEntry[];
  summary: SummaryStats;
  transfers: MoneyTransfer[];
  onAddTransfer: (input: MoneyTransferInput) => Promise<void>;
  onDeleteTransfer: (id: string) => Promise<void>;
  onUpdateOrderTransferred: (
    orderId: string,
    transferredStatus: string
  ) => Promise<void>;
  onSelectOrder?: (order: ComputedOrder) => void;
  onToast: (msg: string) => void;
}

interface PaymentAuditRow {
  rowKey: string;
  order: ComputedOrder;
  amount: number;
  paymentMethod: string;
  datePaid: string;
  notes: string;
  sortMs: number;
  splitLabel: string;
}

type PlayerTransferFilter = 'All' | 'Pending' | 'Done';
type PlayerModeFilter = 'All' | 'GCASH' | 'CASH' | 'BANK' | 'OTHER';
type PlayerSortMode = 'latest' | 'seq';

const TRANSFER_TYPE_OPTIONS: { value: MoneyTransferType; label: string }[] = [
  { value: 'cashout', label: 'Cashout' },
  { value: 'transfer', label: 'Account Transfer' },
  { value: 'supplier_payment', label: 'Paid to Jersey Supplier' },
  { value: 'expense', label: 'Other Expense' },
];

type LedgerTypeFilter = 'All' | MoneyTransferType;

const ACCOUNT_PRESETS = ['Cash on Hand', 'GCash', 'Bank', 'Other'] as const;
type AccountBucket = (typeof ACCOUNT_PRESETS)[number];

const FROM_ACCOUNT_BASE_OPTIONS = [
  'Cash on Hand',
  'GCash',
  'Bank (MariBank)',
  'Bank',
  'Other',
] as const;

interface AccountLedgerBalance {
  bucket: string;
  isStandard: boolean;
  original: number;
  movedIn: number;
  movedOut: number;
  spentOut: number;
  current: number;
  lastDate: string | null;
  lastMovementText: string | null;
  subAccounts: { label: string; amount: number }[];
}

function classifyStandardBucket(raw: string): AccountBucket | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (
    s === 'cash on hand' ||
    s === 'cash' ||
    s.startsWith('cash on hand') ||
    s.startsWith('cash -')
  ) {
    return 'Cash on Hand';
  }
  if (s.includes('gcash') || s.includes('g-cash')) {
    return 'GCash';
  }
  if (
    s.startsWith('bank') ||
    /\b(maribank|mari bank|seabank|sea bank|gotyme|bdo|bpi|unionbank|ub|metrobank|landbank|rcbc|security bank|pnb|chinabank|eastwest|maya bank|cimb|psbank|tonik|ownbank|netbank|bank)\b/.test(
      s
    )
  ) {
    return 'Bank';
  }
  if (/\b(cashout|cash out|on hand|wallet|envelope|physical)\b/.test(s)) {
    return 'Cash on Hand';
  }
  return null;
}

function extractSubAccountLabel(
  raw: string,
  bucket: AccountBucket
): string | null {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (!trimmed) return null;
  if (
    lower === 'cash on hand' ||
    lower === 'cash' ||
    lower === 'gcash' ||
    lower === 'bank' ||
    lower === 'other'
  ) {
    return null;
  }

  // Match "Bank (MariBank)" or "GCash (Personal)"
  const parenMatch = trimmed.match(/\(([^)]+)\)/);
  if (parenMatch && parenMatch[1].trim()) {
    return parenMatch[1].trim();
  }

  // Match "Bank - MariBank" or "Bank: MariBank"
  const dashMatch = trimmed.match(
    /^(?:bank|gcash|g-cash|cash on hand|cash|other)\s*[-:]\s*(.+)$/i
  );
  if (dashMatch && dashMatch[1].trim()) {
    return dashMatch[1].trim();
  }

  // Standalone named bank like "MariBank" or "BDO Savings"
  if (bucket === 'Bank') return trimmed;
  if (bucket === 'GCash' && lower !== 'gcash') return trimmed;
  return null;
}

function classifyFromAccount(raw: string): {
  bucket: AccountBucket;
  subLabel: string | null;
} {
  const bucket = classifyStandardBucket(raw) ?? 'Other';
  return {
    bucket,
    subLabel: extractSubAccountLabel(raw, bucket),
  };
}

function classifyTransferDestination(raw: string): {
  bucket: AccountBucket | null;
  subLabel: string | null;
  customLabel?: string;
} {
  const trimmed = raw.trim();
  const s = trimmed.toLowerCase();
  if (!s) return { bucket: 'Other', subLabel: null };
  if (s.startsWith('other -') || s.startsWith('other:')) {
    const rest = trimmed.replace(/^other\s*[-:]\s*/i, '').trim();
    return rest
      ? { bucket: null, subLabel: null, customLabel: rest }
      : { bucket: 'Other', subLabel: null };
  }
  if (s === 'other') return { bucket: 'Other', subLabel: null };
  const std = classifyStandardBucket(trimmed);
  if (std) {
    return {
      bucket: std,
      subLabel: extractSubAccountLabel(trimmed, std),
    };
  }
  return { bucket: null, subLabel: null, customLabel: trimmed };
}

function accountIcon(label: string) {
  switch (label) {
    case 'Cash on Hand':
      return <Banknote className="w-4 h-4 text-emerald-700" />;
    case 'GCash':
      return <Smartphone className="w-4 h-4 text-[#1D4ED8]" />;
    case 'Bank':
      return <Building2 className="w-4 h-4 text-slate-700" />;
    default:
      return <Wallet className="w-4 h-4 text-slate-600" />;
  }
}

function transferTypeLabel(type: MoneyTransferType): string {
  switch (type) {
    case 'cashout':
      return 'Cashout';
    case 'transfer':
      return 'Transfer';
    case 'supplier_payment':
      return 'Supplier Payment';
    case 'expense':
      return 'Expense';
  }
}

function transferTypeBadgeClass(type: MoneyTransferType): string {
  switch (type) {
    case 'supplier_payment':
      return 'text-[#1D4ED8]';
    case 'cashout':
      return 'text-amber-700';
    case 'expense':
      return 'text-red-700';
    default:
      return 'text-slate-700';
  }
}

export const CashflowView: React.FC<CashflowViewProps> = ({
  orders,
  orderPayments = [],
  summary,
  transfers,
  onAddTransfer,
  onDeleteTransfer,
  onUpdateOrderTransferred,
  onSelectOrder,
  onToast,
}) => {
  const [transferType, setTransferType] = useState<MoneyTransferType>('transfer');
  const [amount, setAmount] = useState('');
  const [fromAccount, setFromAccount] = useState('Cash on Hand');
  const [toAccountBucket, setToAccountBucket] = useState<string>('Bank (MariBank)');
  const [toDestination, setToDestination] = useState('');
  const [dateLabel, setDateLabel] = useState(() => formatTodayShort());
  const [notes, setNotes] = useState('');
  const [savingTransfer, setSavingTransfer] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState<LedgerTypeFilter>('All');

  const [playerFilter, setPlayerFilter] =
    useState<PlayerTransferFilter>('All');
  const [playerModeFilter, setPlayerModeFilter] =
    useState<PlayerModeFilter>('All');
  const [playerSort, setPlayerSort] = useState<PlayerSortMode>('latest');
  const [selectedAccount, setSelectedAccount] = useState<AccountBucket | null>(
    null
  );
  const [search, setSearch] = useState('');
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editingStatusText, setEditingStatusText] = useState('');
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);

  const paidOrders = useMemo(
    () => orders.filter((o) => o.amountPaid > 0.009),
    [orders]
  );

  const transferTotals = useMemo(() => {
    const cashoutTotal = transfers
      .filter((t) => t.transferType === 'cashout')
      .reduce((s, t) => s + t.amount, 0);
    const movedTotal = transfers
      .filter((t) => t.transferType === 'transfer')
      .reduce((s, t) => s + t.amount, 0);
    const supplierTotal = transfers
      .filter((t) => t.transferType === 'supplier_payment')
      .reduce((s, t) => s + t.amount, 0);
    const expenseTotal = transfers
      .filter((t) => t.transferType === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    const totalDisbursed = supplierTotal + expenseTotal;
    const netRemaining = summary.totalPaid - totalDisbursed;
    return {
      cashoutTotal,
      movedTotal,
      supplierTotal,
      expenseTotal,
      totalDisbursed,
      netRemaining,
    };
  }, [transfers, summary.totalPaid]);

  const latestBreakdown = useMemo(() => {
    const standardMap = new Map<AccountBucket, AccountLedgerBalance>([
      [
        'Cash on Hand',
        {
          bucket: 'Cash on Hand',
          isStandard: true,
          original: summary.cashPaid,
          movedIn: 0,
          movedOut: 0,
          spentOut: 0,
          current: summary.cashPaid,
          lastDate: null,
          lastMovementText: null,
          subAccounts: [],
        },
      ],
      [
        'GCash',
        {
          bucket: 'GCash',
          isStandard: true,
          original: summary.gcashPaid,
          movedIn: 0,
          movedOut: 0,
          spentOut: 0,
          current: summary.gcashPaid,
          lastDate: null,
          lastMovementText: null,
          subAccounts: [],
        },
      ],
      [
        'Bank',
        {
          bucket: 'Bank',
          isStandard: true,
          original: summary.bankPaid,
          movedIn: 0,
          movedOut: 0,
          spentOut: 0,
          current: summary.bankPaid,
          lastDate: null,
          lastMovementText: null,
          subAccounts: [],
        },
      ],
      [
        'Other',
        {
          bucket: 'Other',
          isStandard: true,
          original: summary.otherPaid,
          movedIn: 0,
          movedOut: 0,
          spentOut: 0,
          current: summary.otherPaid,
          lastDate: null,
          lastMovementText: null,
          subAccounts: [],
        },
      ],
    ]);

    const subMaps = new Map<AccountBucket, Map<string, number>>([
      ['Cash on Hand', new Map()],
      ['GCash', new Map()],
      ['Bank', new Map()],
      ['Other', new Map()],
    ]);

    const addSub = (bucket: AccountBucket, label: string | null, delta: number) => {
      if (!label) return;
      const m = subMaps.get(bucket)!;
      m.set(label, (m.get(label) || 0) + delta);
    };

    const customMap = new Map<string, AccountLedgerBalance>();

    // Walk chronologically so lastDate and lastMovementText reflect the latest movement per bucket
    const sorted = [...transfers].sort((a, b) => a.createdAtMs - b.createdAtMs);

    for (const t of sorted) {
      const fromInfo = classifyFromAccount(t.fromAccount);
      const fromKey = fromInfo.bucket;
      const fromEntry = standardMap.get(fromKey)!;

      if (t.transferType === 'supplier_payment' || t.transferType === 'expense') {
        fromEntry.spentOut += t.amount;
        fromEntry.lastDate = t.dateLabel;
        fromEntry.lastMovementText = `-${formatPHP(t.amount)} → ${t.toDestination}`;
        addSub(fromKey, fromInfo.subLabel, -t.amount);
      } else if (t.transferType === 'cashout') {
        if (fromKey !== 'Cash on Hand') {
          const cashEntry = standardMap.get('Cash on Hand')!;
          fromEntry.movedOut += t.amount;
          fromEntry.lastDate = t.dateLabel;
          fromEntry.lastMovementText = `-${formatPHP(t.amount)} → Cash on Hand`;
          addSub(fromKey, fromInfo.subLabel, -t.amount);

          cashEntry.movedIn += t.amount;
          cashEntry.lastDate = t.dateLabel;
          cashEntry.lastMovementText = `+${formatPHP(t.amount)} from ${t.fromAccount}`;
        }
      } else if (t.transferType === 'transfer') {
        const dest = classifyTransferDestination(t.toDestination);
        if (dest.bucket) {
          if (dest.bucket !== fromKey) {
            const toEntry = standardMap.get(dest.bucket)!;
            fromEntry.movedOut += t.amount;
            fromEntry.lastDate = t.dateLabel;
            fromEntry.lastMovementText = `-${formatPHP(t.amount)} → ${t.toDestination}`;
            addSub(fromKey, fromInfo.subLabel, -t.amount);

            toEntry.movedIn += t.amount;
            toEntry.lastDate = t.dateLabel;
            toEntry.lastMovementText = `+${formatPHP(t.amount)} from ${t.fromAccount}`;
            addSub(dest.bucket, dest.subLabel, t.amount);
          } else if (fromInfo.subLabel !== dest.subLabel) {
            // Same bucket transfer (e.g. BDO -> MariBank)
            addSub(fromKey, fromInfo.subLabel, -t.amount);
            addSub(dest.bucket, dest.subLabel, t.amount);
            fromEntry.lastDate = t.dateLabel;
            fromEntry.lastMovementText = `${t.fromAccount} → ${t.toDestination}`;
          }
        } else if (dest.customLabel) {
          fromEntry.movedOut += t.amount;
          fromEntry.lastDate = t.dateLabel;
          fromEntry.lastMovementText = `-${formatPHP(t.amount)} → ${dest.customLabel}`;
          addSub(fromKey, fromInfo.subLabel, -t.amount);

          const label = dest.customLabel;
          const existingCustom = customMap.get(label);
          if (existingCustom) {
            existingCustom.movedIn += t.amount;
            existingCustom.lastDate = t.dateLabel;
            existingCustom.lastMovementText = `+${formatPHP(t.amount)} from ${t.fromAccount}`;
          } else {
            customMap.set(label, {
              bucket: label,
              isStandard: false,
              original: 0,
              movedIn: t.amount,
              movedOut: 0,
              spentOut: 0,
              current: t.amount,
              lastDate: t.dateLabel,
              lastMovementText: `+${formatPHP(t.amount)} from ${t.fromAccount}`,
              subAccounts: [],
            });
          }
        }
      }
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;
    const standardList = Array.from(standardMap.values()).map((entry) => {
      const m = subMaps.get(entry.bucket as AccountBucket)!;
      const subAccounts = Array.from(m.entries())
        .map(([label, amt]) => ({ label, amount: round2(amt) }))
        .filter((s) => Math.abs(s.amount) > 0.009)
        .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
      return {
        ...entry,
        current: round2(
          entry.original + entry.movedIn - entry.movedOut - entry.spentOut
        ),
        subAccounts,
      };
    });
    const customList = Array.from(customMap.values()).map((entry) => ({
      ...entry,
      current: round2(
        entry.original + entry.movedIn - entry.movedOut - entry.spentOut
      ),
    }));

    const totalCurrent = round2(
      [...standardList, ...customList].reduce((s, x) => s + x.current, 0)
    );
    const hasMovements = transfers.length > 0;
    const latestMovement = sorted.length > 0 ? sorted[sorted.length - 1] : null;

    return {
      standardList,
      customList,
      totalCurrent,
      hasMovements,
      latestMovement,
    };
  }, [
    summary.cashPaid,
    summary.gcashPaid,
    summary.bankPaid,
    summary.otherPaid,
    transfers,
  ]);

  const fromAccountOptions = useMemo(() => {
    const seen = new Set<string>(FROM_ACCOUNT_BASE_OPTIONS);
    const opts: string[] = [...FROM_ACCOUNT_BASE_OPTIONS];
    for (const t of transfers) {
      if (t.transferType === 'transfer' && t.toDestination.trim()) {
        const clean = t.toDestination.trim();
        if (clean.length <= 80 && !seen.has(clean)) {
          seen.add(clean);
          opts.push(clean);
        }
      }
    }
    return opts;
  }, [transfers]);

  const filteredTransfers = useMemo(() => {
    if (ledgerFilter === 'All') return transfers;
    return transfers.filter((t) => t.transferType === ledgerFilter);
  }, [transfers, ledgerFilter]);

  const playerTransferStats = useMemo(() => {
    const done = paidOrders.filter((o) => o.transferredStatus.trim() !== '');
    const pending = paidOrders.filter((o) => o.transferredStatus.trim() === '');
    return {
      doneCount: done.length,
      doneAmount: done.reduce((s, o) => s + o.amountPaid, 0),
      pendingCount: pending.length,
      pendingAmount: pending.reduce((s, o) => s + o.amountPaid, 0),
    };
  }, [paidOrders]);

  // Build exact audit rows: individual OrderPaymentEntry rows when present, legacy order row otherwise
  const paymentAuditRows = useMemo<PaymentAuditRow[]>(() => {
    const entriesByOrder = new Map<string, OrderPaymentEntry[]>();
    for (const p of orderPayments) {
      const list = entriesByOrder.get(p.orderId);
      if (list) list.push(p);
      else entriesByOrder.set(p.orderId, [p]);
    }

    const rows: PaymentAuditRow[] = [];
    for (const o of paidOrders) {
      const entries = entriesByOrder.get(o.id);
      if (entries && entries.length > 0) {
        const ordered = [...entries].sort((a, b) => a.createdAtMs - b.createdAtMs);
        ordered.forEach((e, idx) => {
          rows.push({
            rowKey: e.id,
            order: o,
            amount: e.amount,
            paymentMethod: e.paymentMethod,
            datePaid: e.datePaid,
            notes: [e.notes, e.referenceNo ? `Ref ${e.referenceNo}` : '']
              .filter(Boolean)
              .join(' · '),
            sortMs: e.createdAtMs || o.updatedAtMs || o.createdAtMs || 0,
            splitLabel:
              ordered.length > 1 ? `Split ${idx + 1}/${ordered.length}` : '',
          });
        });
      } else {
        rows.push({
          rowKey: `ord_${o.id}`,
          order: o,
          amount: o.amountPaid,
          paymentMethod: o.paymentMethod,
          datePaid: o.datePaid,
          notes: o.notes,
          sortMs: o.updatedAtMs || o.createdAtMs || 0,
          splitLabel: '',
        });
      }
    }
    return rows;
  }, [paidOrders, orderPayments]);

  const playerModeCounts = useMemo(() => {
    const counts = {
      All: paymentAuditRows.length,
      GCASH: 0,
      CASH: 0,
      BANK: 0,
      OTHER: 0,
    };
    for (const r of paymentAuditRows) {
      if (r.paymentMethod === 'GCASH') counts.GCASH++;
      else if (r.paymentMethod === 'CASH') counts.CASH++;
      else if (r.paymentMethod === 'BANK') counts.BANK++;
      else counts.OTHER++;
    }
    return counts;
  }, [paymentAuditRows]);

  const filteredPaidRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = paymentAuditRows.filter((r) => {
      const o = r.order;
      const hasStatus = o.transferredStatus.trim() !== '';
      if (playerFilter === 'Pending' && hasStatus) return false;
      if (playerFilter === 'Done' && !hasStatus) return false;
      if (playerModeFilter !== 'All') {
        if (playerModeFilter === 'OTHER') {
          if (
            r.paymentMethod === 'CASH' ||
            r.paymentMethod === 'GCASH' ||
            r.paymentMethod === 'BANK'
          ) {
            return false;
          }
        } else if (r.paymentMethod !== playerModeFilter) {
          return false;
        }
      }
      if (q) {
        const hay = `${o.seq} ${o.fullName} ${o.category} ${r.paymentMethod} ${r.datePaid} ${o.transferredStatus} ${r.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (playerSort === 'latest') {
        return b.sortMs - a.sortMs;
      }
      if (a.order.seq !== b.order.seq) return a.order.seq - b.order.seq;
      return a.sortMs - b.sortMs;
    });
  }, [paymentAuditRows, playerFilter, playerModeFilter, playerSort, search]);

  const filteredPaidTotal = useMemo(
    () => filteredPaidRows.reduce((s, r) => s + r.amount, 0),
    [filteredPaidRows]
  );

  const selectedAccountDetails = useMemo(() => {
    if (!selectedAccount) return null;
    const balanceInfo = latestBreakdown.standardList.find(
      (b) => b.bucket === selectedAccount
    );
    if (!balanceInfo) return null;

    // Exact 1-to-1 match with computeSummary(orders, orderPayments)
    const matchedRows = paymentAuditRows
      .filter((r) => {
        if (selectedAccount === 'Cash on Hand') return r.paymentMethod === 'CASH';
        if (selectedAccount === 'GCash') return r.paymentMethod === 'GCASH';
        if (selectedAccount === 'Bank') return r.paymentMethod === 'BANK';
        return (
          r.paymentMethod !== 'CASH' &&
          r.paymentMethod !== 'GCASH' &&
          r.paymentMethod !== 'BANK'
        );
      })
      .sort((a, b) => b.sortMs - a.sortMs);

    const matchedMovements = transfers
      .map((t) => {
        const fromInfo = classifyFromAccount(t.fromAccount);
        let impact: 'in' | 'out' | 'internal' | null = null;
        let label = '';

        if (t.transferType === 'supplier_payment' || t.transferType === 'expense') {
          if (fromInfo.bucket === selectedAccount) {
            impact = 'out';
            label = `${transferTypeLabel(t.transferType)} → ${t.toDestination}`;
          }
        } else if (t.transferType === 'cashout') {
          if (fromInfo.bucket === selectedAccount && selectedAccount !== 'Cash on Hand') {
            impact = 'out';
            label = 'Cashout → Cash on Hand';
          } else if (selectedAccount === 'Cash on Hand' && fromInfo.bucket !== 'Cash on Hand') {
            impact = 'in';
            label = `Cashout from ${t.fromAccount}`;
          }
        } else if (t.transferType === 'transfer') {
          const dest = classifyTransferDestination(t.toDestination);
          if (fromInfo.bucket === selectedAccount && dest.bucket === selectedAccount) {
            if (fromInfo.subLabel !== dest.subLabel) {
              impact = 'internal';
              label = `${t.fromAccount} → ${t.toDestination}`;
            }
          } else if (fromInfo.bucket === selectedAccount) {
            impact = 'out';
            label = `Transfer → ${t.toDestination}`;
          } else if (dest.bucket === selectedAccount) {
            impact = 'in';
            label = `Transfer from ${t.fromAccount}`;
          }
        }

        if (!impact) return null;
        return { transfer: t, impact, label };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.transfer.createdAtMs - a.transfer.createdAtMs);

    return {
      bucket: selectedAccount,
      balanceInfo,
      matchedRows,
      matchedMovements,
    };
  }, [selectedAccount, latestBreakdown.standardList, paymentAuditRows, transfers]);

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      onToast('Please enter a valid amount greater than 0');
      return;
    }
    const trimmedDetail = toDestination.trim();
    let finalDestination = trimmedDetail;

    if (transferType === 'transfer') {
      if (toAccountBucket === 'Other / Custom') {
        if (!trimmedDetail) {
          onToast('Please enter where the money was transferred');
          return;
        }
        finalDestination = `Other - ${trimmedDetail}`;
      } else {
        finalDestination = trimmedDetail
          ? `${toAccountBucket} - ${trimmedDetail}`
          : toAccountBucket;
      }
    } else if (!trimmedDetail) {
      onToast(
        transferType === 'cashout'
          ? 'Please enter cashout details (e.g. via Sari-sari / ATM)'
          : 'Please enter where the money was sent or spent'
      );
      return;
    }

    setSavingTransfer(true);
    try {
      await onAddTransfer({
        transferType,
        amount: Math.round(numericAmount * 100) / 100,
        fromAccount: fromAccount.trim() || 'Cash on Hand',
        toDestination: finalDestination,
        dateLabel: dateLabel.trim() || formatTodayShort(),
        notes: notes.trim(),
      });
      setAmount('');
      setToDestination('');
      setNotes('');
      onToast('Saved cashout / transfer record');
    } finally {
      setSavingTransfer(false);
    }
  };

  const handleQuickStatus = async (orderId: string, label: string) => {
    setSavingOrderId(orderId);
    try {
      await onUpdateOrderTransferred(orderId, label);
      setEditingOrderId(null);
      setEditingStatusText('');
      onToast(
        label ? `Updated transfer status to "${label}"` : 'Cleared transfer status'
      );
    } finally {
      setSavingOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Money-Only KPI Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="px-5 py-4">
            <div className="text-xs text-slate-500">Total Collected</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
              {formatPHP(summary.totalPaid)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              Cash {formatPHP(summary.cashPaid)} · GCash {formatPHP(summary.gcashPaid)}
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="text-xs text-slate-500">
              Cashout / Moved
            </div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-700">
              {formatPHP(transferTotals.cashoutTotal + transferTotals.movedTotal)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              Cashout {formatPHP(transferTotals.cashoutTotal)} · Transfer{' '}
              {formatPHP(transferTotals.movedTotal)}
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="text-xs text-slate-500">Paid Out (Supplier / Exp)</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-[#1D4ED8]">
              {formatPHP(transferTotals.totalDisbursed)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              Supplier {formatPHP(transferTotals.supplierTotal)} · Exp{' '}
              {formatPHP(transferTotals.expenseTotal)}
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="text-xs text-slate-500">Net Funds Remaining</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {formatPHP(transferTotals.netRemaining)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
              {playerTransferStats.pendingCount} payment
              {playerTransferStats.pendingCount === 1 ? '' : 's'} unmarked (
              <span className="font-mono">
                {formatPHP(playerTransferStats.pendingAmount)}
              </span>
              )
            </div>
          </div>
        </div>
      </div>

      {/* Latest Money Location (Live Current Breakdown) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Latest Collection Breakdown — Where the Money Is Now
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {latestBreakdown.hasMovements
                ? `Updated automatically from player payments plus ${transfers.length} logged cashout/transfer/payout entr${transfers.length === 1 ? 'y' : 'ies'}.`
                : 'No cashouts or transfers logged yet — showing current balances directly from player payments.'}
            </p>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
            Total Held:{' '}
            <strong className="text-slate-900 text-sm">
              {formatPHP(latestBreakdown.totalCurrent)}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          {latestBreakdown.standardList.map((loc) => {
            const isNegative = loc.current < -0.009;
            const totalOut = loc.movedOut + loc.spentOut;
            const sharePct =
              latestBreakdown.totalCurrent > 0 && loc.current > 0
                ? Math.round((loc.current / latestBreakdown.totalCurrent) * 100)
                : 0;
            const isSelected = selectedAccount === loc.bucket;
            return (
              <button
                key={loc.bucket}
                type="button"
                onClick={() =>
                  setSelectedAccount((prev) =>
                    prev === loc.bucket
                      ? null
                      : (loc.bucket as AccountBucket)
                  )
                }
                className={`text-left px-5 py-4 flex flex-col gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#1D4ED8]/5 ring-1 ring-inset ring-[#1D4ED8]/30'
                    : 'hover:bg-slate-50/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    {accountIcon(loc.bucket)}
                    {loc.bucket}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-400">
                    {sharePct > 0 && <span>{sharePct}%</span>}
                    {isSelected ? (
                      <ChevronUp className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </span>
                </div>

                <div
                  className={`text-xl font-semibold font-mono tabular-nums ${
                    isNegative
                      ? 'text-red-700'
                      : loc.current > 0
                      ? 'text-slate-900'
                      : 'text-slate-400'
                  }`}
                >
                  {formatPHP(loc.current)}
                </div>

                <div className="space-y-0.5 text-[11px] text-slate-500 font-mono tabular-nums w-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans">Original paid:</span>
                    <span>{formatPHP(loc.original)}</span>
                  </div>
                  {loc.movedIn > 0 && (
                    <div className="flex items-center justify-between gap-2 text-emerald-700">
                      <span className="font-sans inline-flex items-center gap-0.5">
                        <ArrowDownLeft className="w-3 h-3" />
                        Moved in:
                      </span>
                      <span>+{formatPHP(loc.movedIn)}</span>
                    </div>
                  )}
                  {totalOut > 0 && (
                    <div className="flex items-center justify-between gap-2 text-amber-700">
                      <span className="font-sans inline-flex items-center gap-0.5">
                        <ArrowUpRight className="w-3 h-3" />
                        Out / Paid:
                      </span>
                      <span>-{formatPHP(totalOut)}</span>
                    </div>
                  )}
                </div>

                {loc.subAccounts.length > 0 && (
                  <div className="border-t border-slate-100 pt-1.5 space-y-0.5 text-[11px] font-mono tabular-nums w-full">
                    {loc.subAccounts.map((sub) => (
                      <div
                        key={sub.label}
                        className="flex items-center justify-between gap-2 text-slate-700"
                      >
                        <span className="font-sans font-medium truncate">
                          {sub.label}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {formatPHP(sub.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {isNegative && (
                  <div className="text-[11px] text-red-700">
                    Check &ldquo;From&rdquo; account in ledger below.
                  </div>
                )}
                {!isNegative && loc.lastMovementText && (
                  <div
                    className="text-[11px] text-slate-500 truncate w-full"
                    title={`${loc.lastMovementText} (${loc.lastDate || ''})`}
                  >
                    Last: {loc.lastMovementText}
                    {loc.lastDate ? ` · ${loc.lastDate}` : ''}
                  </div>
                )}
                <div
                  className={`text-[10px] font-medium pt-0.5 ${
                    isSelected ? 'text-[#1D4ED8]' : 'text-slate-400'
                  }`}
                >
                  {isSelected
                    ? 'Showing who paid & movements below'
                    : 'Click to see who paid'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Inline Account Drilldown Panel */}
        {selectedAccountDetails && (
          <div className="border-t border-slate-200 bg-[#F7F8FA] px-5 py-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <History className="w-4 h-4 text-[#1D4ED8]" />
                  {selectedAccountDetails.bucket} — Why is it{' '}
                  <span className="font-mono tabular-nums">
                    {formatPHP(selectedAccountDetails.balanceInfo.current)}
                  </span>
                  ?
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 font-mono tabular-nums">
                  <span>
                    <span className="font-sans">Player payments:</span>{' '}
                    <strong className="text-emerald-700">
                      +{formatPHP(selectedAccountDetails.balanceInfo.original)}
                    </strong>
                  </span>
                  <span>+</span>
                  <span>
                    <span className="font-sans">Moved in:</span>{' '}
                    <strong className="text-emerald-700">
                      +{formatPHP(selectedAccountDetails.balanceInfo.movedIn)}
                    </strong>
                  </span>
                  <span>−</span>
                  <span>
                    <span className="font-sans">Moved/Paid out:</span>{' '}
                    <strong className="text-amber-700">
                      {formatPHP(
                        selectedAccountDetails.balanceInfo.movedOut +
                          selectedAccountDetails.balanceInfo.spentOut
                      )}
                    </strong>
                  </span>
                  <span>=</span>
                  <strong className="text-slate-900">
                    {formatPHP(selectedAccountDetails.balanceInfo.current)}
                  </strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAccount(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Players counted in this account */}
              <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="px-3.5 py-2 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>
                    Payments Counted in {selectedAccountDetails.bucket} (
                    {selectedAccountDetails.matchedRows.length})
                  </span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatPHP(selectedAccountDetails.balanceInfo.original)}
                  </span>
                </div>
                {selectedAccountDetails.matchedRows.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    No player payments tagged as {selectedAccountDetails.bucket}.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {selectedAccountDetails.matchedRows.map((r) => (
                      <div
                        key={r.rowKey}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-slate-900 truncate">
                              #{r.order.seq} {r.order.fullName}
                            </span>
                            {r.splitLabel && (
                              <span className="text-[10px] font-medium text-[#1D4ED8] bg-[#1D4ED8]/8 px-1.5 py-0.5 rounded">
                                {r.splitLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {r.order.category}
                            {r.datePaid ? ` · ${r.datePaid}` : ''}
                            {r.paymentMethod
                              ? ` · ${r.paymentMethod}`
                              : ' · Mode unset'}
                            {r.notes ? ` · ${r.notes}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums font-semibold text-emerald-700">
                            {formatPHP(r.amount)}
                          </span>
                          {onSelectOrder && (
                            <button
                              type="button"
                              onClick={() => onSelectOrder(r.order)}
                              className="px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8] bg-[#1D4ED8]/8 hover:bg-[#1D4ED8]/15 rounded cursor-pointer"
                            >
                              {r.splitLabel ? 'Edit' : 'Edit / Split'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Movements affecting this account */}
              <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="px-3.5 py-2 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>
                    Cashout / Transfer Movements (
                    {selectedAccountDetails.matchedMovements.length})
                  </span>
                </div>
                {selectedAccountDetails.matchedMovements.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    No cashouts, transfers, or payouts recorded for{' '}
                    {selectedAccountDetails.bucket} yet.
                    {selectedAccountDetails.bucket === 'GCash' &&
                      selectedAccountDetails.balanceInfo.original > 0 && (
                        <div className="mt-1 text-slate-400">
                          If your real GCash is lower, either edit a player&rsquo;s payment mode on the left or log a cashout/transfer below.
                        </div>
                      )}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {selectedAccountDetails.matchedMovements.map(
                      ({ transfer: t, impact, label }) => (
                        <div
                          key={t.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {label}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {t.dateLabel}
                              {t.notes ? ` · ${t.notes}` : ''}
                            </div>
                          </div>
                          <span
                            className={`font-mono tabular-nums font-semibold shrink-0 ${
                              impact === 'in'
                                ? 'text-emerald-700'
                                : impact === 'out'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {impact === 'in' ? '+' : impact === 'out' ? '-' : ''}
                            {formatPHP(t.amount)}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {latestBreakdown.customList.length > 0 && (
          <div className="border-t border-slate-200 bg-[#F7F8FA] px-5 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <span className="font-semibold text-slate-700">
              Other Accounts / Holders:
            </span>
            {latestBreakdown.customList.map((loc) => (
              <span
                key={loc.bucket}
                className="inline-flex items-center gap-1.5 font-mono tabular-nums"
              >
                <span className="font-sans text-slate-600">{loc.bucket}:</span>
                <strong className="text-slate-900">
                  {formatPHP(loc.current)}
                </strong>
                {loc.lastDate && (
                  <span className="font-sans text-[11px] text-slate-400">
                    ({loc.lastDate})
                  </span>
                )}
              </span>
            ))}
          </div>
        )}

        <div className="border-t border-slate-200 px-5 py-2.5 bg-white flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
            <span className="font-sans font-medium text-slate-600">
              Original (when players paid):
            </span>
            <span>Cash {formatPHP(summary.cashPaid)}</span>
            <span>GCash {formatPHP(summary.gcashPaid)}</span>
            <span>Bank {formatPHP(summary.bankPaid)}</span>
            {summary.otherPaid > 0 && (
              <span>Other {formatPHP(summary.otherPaid)}</span>
            )}
          </div>
          {latestBreakdown.latestMovement && (
            <div className="text-slate-500 whitespace-nowrap">
              Latest movement:{' '}
              <span className="font-medium text-slate-700">
                {latestBreakdown.latestMovement.fromAccount} →{' '}
                {latestBreakdown.latestMovement.toDestination}
              </span>{' '}
              <span className="font-mono tabular-nums">
                ({formatPHP(latestBreakdown.latestMovement.amount)},{' '}
                {latestBreakdown.latestMovement.dateLabel})
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Transfer / Cashout Logger + History Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form */}
        <form
          onSubmit={handleSubmitTransfer}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="border-b border-slate-100 pb-3 space-y-2.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Log Cashout / Transfer
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Track whenever you move money (e.g. Cash to Bank / MariBank), cash out, or pay the supplier.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-400">Quick:</span>
              <button
                type="button"
                onClick={() => {
                  setTransferType('transfer');
                  setFromAccount('Cash on Hand');
                  setToAccountBucket('Bank (MariBank)');
                  setToDestination('');
                }}
                className="px-2 py-0.5 font-medium text-[#1D4ED8] bg-[#1D4ED8]/8 hover:bg-[#1D4ED8]/15 rounded cursor-pointer whitespace-nowrap"
              >
                Cash → Bank (MariBank)
              </button>
              <button
                type="button"
                onClick={() => {
                  setTransferType('cashout');
                  setFromAccount('GCash');
                  setToDestination('');
                }}
                className="px-2 py-0.5 font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded cursor-pointer whitespace-nowrap"
              >
                GCash → Cashout
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Type</label>
              <select
                value={transferType}
                onChange={(e) =>
                  setTransferType(e.target.value as MoneyTransferType)
                }
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                {TRANSFER_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Amount (₱) *
              </label>
              <input
                type="number"
                required
                min={1}
                max={FIELD_LIMITS.maxTransferAmount}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full h-9 px-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">From</label>
              <select
                value={fromAccount}
                onChange={(e) => setFromAccount(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                {fromAccountOptions.map((acc) => (
                  <option key={acc} value={acc}>
                    {acc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Date</label>
              <input
                type="text"
                value={dateLabel}
                onChange={(e) => setDateLabel(e.target.value)}
                maxLength={64}
                placeholder="e.g. 12/23"
                className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
              />
            </div>
          </div>

          {transferType === 'transfer' && (
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                To Account
              </label>
              <select
                value={toAccountBucket}
                onChange={(e) => setToAccountBucket(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="Bank (MariBank)">Bank (MariBank)</option>
                <option value="Bank">Bank (Other)</option>
                <option value="GCash">GCash</option>
                <option value="Cash on Hand">Cash on Hand</option>
                <option value="Other / Custom">Other / Custom Account</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-600 mb-1">
              {transferType === 'transfer'
                ? toAccountBucket === 'Other / Custom'
                  ? 'Where Was It Transferred? *'
                  : 'Destination Detail (optional)'
                : transferType === 'cashout'
                ? 'Cashout Details *'
                : 'Transferred To / Destination *'}
            </label>
            <input
              type="text"
              required={
                transferType !== 'transfer' ||
                toAccountBucket === 'Other / Custom'
              }
              value={toDestination}
              onChange={(e) => setToDestination(e.target.value)}
              maxLength={100}
              placeholder={
                transferType === 'transfer'
                  ? toAccountBucket === 'Other / Custom'
                    ? 'e.g. Maya Wallet, Co-organizer Ate Anna'
                    : toAccountBucket === 'Bank (MariBank)'
                    ? 'e.g. Savings / Siglakas fund (optional)'
                    : toAccountBucket === 'Bank'
                    ? 'e.g. BDO, BPI, SeaBank, GoTyme'
                    : 'e.g. Personal wallet / backup number'
                  : transferType === 'cashout'
                  ? 'e.g. Cashout via Sari-sari / ATM'
                  : 'e.g. Jersey Supplier downpayment'
              }
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
            />
            {transferType === 'cashout' && (
              <p className="text-[11px] text-emerald-700 mt-1">
                Automatically moves this amount into Cash on Hand in your Latest Breakdown above.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs text-slate-600 mb-1">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={400}
              placeholder="e.g. Downpayment batch 1, fee deducted ₱15"
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-md resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={savingTransfer}
            className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {savingTransfer ? 'Saving...' : 'Record Cashout / Transfer'}
          </button>
        </form>

        {/* Logged Transfers Ledger */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Cashout & Transfer History
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {transfers.length} recorded movement
                {transfers.length === 1 ? '' : 's'} · Private to admin only
              </p>
            </div>
            {transfers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['All', 'All'],
                    ['transfer', 'Transfer'],
                    ['cashout', 'Cashout'],
                    ['supplier_payment', 'Supplier'],
                    ['expense', 'Expense'],
                  ] as [LedgerTypeFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLedgerFilter(key)}
                    className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                      ledgerFilter === key
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filteredTransfers.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              {transfers.length === 0
                ? 'No cashouts or transfers logged yet. Click "Cash → Bank (MariBank)" or fill out the form on the left to record a movement.'
                : 'No movements match this filter.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2 pl-4 pr-2">Date</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">Flow (From → To)</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 pl-2 pr-4 text-right w-16"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTransfers.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pl-4 pr-2 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {t.dateLabel}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-xs font-medium whitespace-nowrap ${transferTypeBadgeClass(
                          t.transferType
                        )}`}
                      >
                        {transferTypeLabel(t.transferType)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5 text-xs text-slate-900 font-medium flex-wrap">
                          <span>{t.fromAccount}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{t.toDestination}</span>
                        </div>
                        {t.notes && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {t.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatPHP(t.amount)}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                        {confirmDeleteId === t.id ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteTransfer(t.id);
                                setConfirmDeleteId(null);
                                onToast('Transfer record deleted');
                              }}
                              className="text-red-700 font-semibold hover:underline cursor-pointer"
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-slate-500 hover:underline cursor-pointer"
                            >
                              No
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(t.id)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="Delete transfer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Per-Player Payment History & Transfer / Cashout Status */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Payment History — Who Paid &amp; Where It Went
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Showing{' '}
                <span className="font-medium text-slate-700">
                  {filteredPaidRows.length} payment entr
                  {filteredPaidRows.length === 1 ? 'y' : 'ies'}
                </span>{' '}
                totalling{' '}
                <span className="font-mono tabular-nums font-semibold text-emerald-700">
                  {formatPHP(filteredPaidTotal)}
                </span>
                . Each installment (e.g. Cash + GCash) appears as its own row — click Edit / Split on any player to separate or fix payments.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search player or status..."
                  className="h-8 pl-8 pr-2.5 text-xs bg-[#F7F8FA] border border-slate-300 rounded-md w-48"
                />
              </div>
              <select
                value={playerSort}
                onChange={(e) => setPlayerSort(e.target.value as PlayerSortMode)}
                className="h-8 px-2 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
                aria-label="Sort payment history"
              >
                <option value="latest">Latest Paid First</option>
                <option value="seq">Sort by Seq #</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Mode filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['All', 'All Modes', playerModeCounts.All],
                  ['GCASH', 'GCash', playerModeCounts.GCASH],
                  ['CASH', 'Cash', playerModeCounts.CASH],
                  ['BANK', 'Bank', playerModeCounts.BANK],
                  ...(playerModeCounts.OTHER > 0
                    ? [['OTHER', 'Other / Unset', playerModeCounts.OTHER]]
                    : []),
                ] as [PlayerModeFilter, string, number][]
              ).map(([mode, label, count]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPlayerModeFilter(mode)}
                  className={`h-7 px-2.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    playerModeFilter === mode
                      ? 'bg-[#1D4ED8] text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}{' '}
                  <span
                    className={`font-mono ml-0.5 ${
                      playerModeFilter === mode
                        ? 'text-blue-200'
                        : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              ))}
            </div>

            {/* Transfer status filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['All', paidOrders.length],
                  ['Pending', playerTransferStats.pendingCount],
                  ['Done', playerTransferStats.doneCount],
                ] as [PlayerTransferFilter, number][]
              ).map(([tab, count]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPlayerFilter(tab)}
                  className={`h-7 px-2.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    playerFilter === tab
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {tab}{' '}
                  <span
                    className={`font-mono ml-0.5 ${
                      playerFilter === tab ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px] min-w-[780px]">
            <thead>
              <tr className="bg-[#F7F8FA] border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2 pl-4 pr-2 w-12">#</th>
                <th className="py-2 px-3">Player</th>
                <th className="py-2 px-3 text-right">Amount Paid</th>
                <th className="py-2 px-3">Mode / Date</th>
                <th className="py-2 px-3">Transferred / Cashout Where?</th>
                <th className="py-2 pl-2 pr-4 text-right w-64">Quick Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPaidRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    No paid entries match this filter.
                  </td>
                </tr>
              ) : (
                filteredPaidRows.map((r) => {
                  const o = r.order;
                  const isEditing = editingOrderId === r.rowKey;
                  const isBusy = savingOrderId === o.id;
                  return (
                    <tr key={r.rowKey} className="hover:bg-slate-50">
                      <td className="py-2.5 pl-4 pr-2 font-mono text-xs text-slate-400">
                        {o.seq}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">
                            {o.fullName}
                          </span>
                          {r.splitLabel && (
                            <span className="text-[10px] font-medium text-[#1D4ED8] bg-[#1D4ED8]/8 px-1.5 py-0.5 rounded">
                              {r.splitLabel}
                            </span>
                          )}
                          {onSelectOrder && (
                            <button
                              type="button"
                              onClick={() => onSelectOrder(o)}
                              className="text-[11px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                            >
                              {r.splitLabel ? 'Edit' : 'Edit / Split'}
                            </button>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {o.category}
                          {r.notes ? ` · ${r.notes}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-medium whitespace-nowrap">
                        {formatPHP(r.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        <span className="font-medium text-slate-800">
                          {r.paymentMethod || 'UNSET'}
                        </span>
                        {r.datePaid && (
                          <span className="text-slate-500"> · {r.datePaid}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              autoFocus
                              value={editingStatusText}
                              onChange={(e) =>
                                setEditingStatusText(e.target.value)
                              }
                              maxLength={64}
                              placeholder="e.g. CASHOUT, GCash -> BDO"
                              className="h-7 px-2 text-xs bg-white border border-slate-300 rounded w-48"
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleQuickStatus(o.id, editingStatusText.trim())
                              }
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                              aria-label="Save status"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingOrderId(null);
                                setEditingStatusText('');
                              }}
                              className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                              aria-label="Cancel edit"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : o.transferredStatus.trim() ? (
                          <span className="font-medium text-emerald-700">
                            {o.transferredStatus}
                          </span>
                        ) : (
                          <span className="text-slate-400">Not marked yet</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleQuickStatus(o.id, 'CASHOUT')
                            }
                            className="px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded cursor-pointer disabled:opacity-50"
                          >
                            Cashout
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleQuickStatus(o.id, 'TRANSFERRED')
                            }
                            className="px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded cursor-pointer disabled:opacity-50"
                          >
                            Transferred
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setEditingOrderId(r.rowKey);
                              setEditingStatusText(o.transferredStatus);
                            }}
                            className="p-1 text-slate-500 hover:text-[#1D4ED8] rounded cursor-pointer"
                            aria-label="Edit custom destination"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
