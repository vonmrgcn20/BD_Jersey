import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ComputedOrder,
  ORDER_CATEGORIES,
  OrderCategory,
  PaymentStatus,
  SummaryStats,
} from '../types';
import { findDuplicateJerseyNumbers, formatPHP } from '../utils/calculations';

interface AuditTallyViewProps {
  orders: ComputedOrder[];
  summary: SummaryStats;
  jerseyPrice: number;
  siglakasFee: number;
  isAdminUser: boolean;
  onSelectOrder: (order: ComputedOrder) => void;
  onQuickMarkPaid: (order: ComputedOrder) => Promise<void>;
  onOpenAdd: () => void;
}

type StatusFilter =
  | 'All'
  | 'Pending Balance'
  | 'Unpaid'
  | 'Partial'
  | 'Paid'
  | 'Pending Size'
  | 'Audit Flags';

type SortField = 'seq' | 'fullName' | 'category' | 'qty' | 'totalDue' | 'balance' | 'amountPaid';

const STATUS_TABS: StatusFilter[] = [
  'All',
  'Pending Balance',
  'Unpaid',
  'Partial',
  'Paid',
  'Pending Size',
  'Audit Flags',
];

function statusTextClass(status: PaymentStatus): string {
  switch (status) {
    case 'Paid':
      return 'text-emerald-700 font-medium';
    case 'Overpaid':
      return 'text-blue-700 font-medium';
    case 'Partial':
      return 'text-amber-700 font-medium';
    case 'Unpaid':
      return 'text-red-700 font-medium';
    default:
      return 'text-slate-600 font-medium';
  }
}

export const AuditTallyView: React.FC<AuditTallyViewProps> = ({
  orders,
  summary,
  jerseyPrice,
  siglakasFee,
  isAdminUser,
  onSelectOrder,
  onQuickMarkPaid,
  onOpenAdd,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | OrderCategory>('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [sortField, setSortField] = useState<SortField>('seq');
  const [sortAsc, setSortAsc] = useState(true);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const duplicates = useMemo(() => findDuplicateJerseyNumbers(orders), [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (categoryFilter !== 'All' && o.category !== categoryFilter) return false;
      if (statusFilter === 'Pending Balance') {
        if (o.balance <= 0.009) return false;
      } else if (statusFilter === 'Unpaid') {
        if (o.status !== 'Unpaid') return false;
      } else if (statusFilter === 'Partial') {
        if (o.status !== 'Partial') return false;
      } else if (statusFilter === 'Paid') {
        if (o.status !== 'Paid' && o.status !== 'Overpaid') return false;
      } else if (statusFilter === 'Pending Size') {
        if (o.status !== 'Pending Size') return false;
      } else if (statusFilter === 'Audit Flags') {
        if (!o.hasAuditWarning) return false;
      }

      if (q) {
        const hay = `${o.seq} ${o.fullName} ${o.category} ${o.jerseyNumber} ${o.orderDetails} ${o.notes} ${o.datePaid} ${o.transferredStatus}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'seq') cmp = a.seq - b.seq;
      else if (sortField === 'fullName') cmp = a.fullName.localeCompare(b.fullName);
      else if (sortField === 'category') cmp = a.category.localeCompare(b.category);
      else if (sortField === 'qty') cmp = a.qty - b.qty;
      else if (sortField === 'totalDue') cmp = a.totalDue - b.totalDue;
      else if (sortField === 'balance') cmp = a.balance - b.balance;
      else if (sortField === 'amountPaid') cmp = a.amountPaid - b.amountPaid;
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [orders, search, categoryFilter, statusFilter, sortField, sortAsc]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortAsc((p) => !p);
    else {
      setSortField(field);
      setSortAsc(field === 'seq' || field === 'fullName' || field === 'category');
    }
  };

  const tabCount = (tab: StatusFilter): number => {
    switch (tab) {
      case 'All':
        return summary.totalRows;
      case 'Pending Balance':
        return summary.unpaidCount + summary.partialCount;
      case 'Unpaid':
        return summary.unpaidCount;
      case 'Partial':
        return summary.partialCount;
      case 'Paid':
        return summary.paidCount + summary.overpaidCount;
      case 'Pending Size':
        return summary.pendingSizeCount;
      case 'Audit Flags':
        return summary.auditFlagCount;
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip — Single flat white bar separated by hairline dividers */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="px-5 py-4">
            <div className="text-xs text-slate-500">Total Jerseys</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {summary.totalJerseys}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                {summary.totalRows} rows
              </span>
            </div>
            {isAdminUser && (
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                {formatPHP(summary.totalJerseyCost)} + {formatPHP(summary.totalSiglakasFee)} fee
              </div>
            )}
          </div>

          <div className="px-5 py-4">
            <div className="text-xs text-slate-500">Total Due</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {formatPHP(summary.totalDue)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {isAdminUser
                ? `₱${jerseyPrice}/jersey · ₱${siglakasFee} one-time fee`
                : `₱${jerseyPrice + siglakasFee} / pc`}
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="text-xs text-slate-500">Collected</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold font-mono tabular-nums text-emerald-700">
                {formatPHP(summary.totalPaid)}
              </span>
              <span className="text-xs font-mono tabular-nums text-emerald-700 font-medium">
                {summary.collectionPct.toFixed(1)}%
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-transform origin-left"
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, summary.collectionPct / 100))})`,
                }}
              />
            </div>
          </div>

          <div className="px-5 py-4">
            <div className="text-xs text-slate-500">Pending Balance</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-red-700">
              {formatPHP(summary.totalBalance)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              {summary.unpaidCount} unpaid · {summary.partialCount} partial
            </div>
          </div>

          <div className="px-5 py-4 col-span-2 lg:col-span-1">
            <div className="text-xs text-slate-500">Breakdown by Mode</div>
            <div className="mt-1.5 space-y-1 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-sans">Cash</span>
                <span className="text-slate-900 font-medium">
                  {formatPHP(summary.cashPaid)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-sans">Bank / GCash</span>
                <span className="text-slate-900 font-medium">
                  {formatPHP(summary.bankPaid + summary.gcashPaid)}
                </span>
              </div>
              {summary.auditFlagCount > 0 && (
                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-amber-700 font-sans font-medium">Audit flags</span>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('Audit Flags')}
                    className="text-amber-700 font-semibold underline underline-offset-2 cursor-pointer"
                  >
                    {summary.auditFlagCount} review
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, jersey #, size, sport, or notes..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <SlidersHorizontal className="w-4 h-4 text-slate-400 hidden sm:block" />
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'All' | OrderCategory)
              }
              aria-label="Filter by sport category"
              className="h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900"
            >
              <option value="All">All Categories ({orders.length})</option>
              {ORDER_CATEGORIES.map((cat) => {
                const count = orders.filter((o) => o.category === cat).length;
                if (count === 0) return null;
                return (
                  <option key={cat} value={cat}>
                    {cat} ({count})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Status Segmented Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab;
            const count = tabCount(tab);
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {tab}{' '}
                <span
                  className={`font-mono tabular-nums ml-1 ${
                    active ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* High-Density Payment Audit Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1060px]">
            <thead>
              <tr className="bg-[#F7F8FA] border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 pl-4 pr-2 w-12">
                  <button
                    type="button"
                    onClick={() => toggleSort('seq')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    #
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('category')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    Category / Sport
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('fullName')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    Full Name
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 text-center w-16">No.</th>
                <th className="py-2.5 px-3">Order Details</th>
                <th className="py-2.5 px-2 text-right w-14">
                  <button
                    type="button"
                    onClick={() => toggleSort('qty')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    Qty
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('totalDue')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    Total Due
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('amountPaid')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    Paid
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('balance')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                  >
                    Balance
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Date / Mode / Notes</th>
                {isAdminUser && (
                  <th className="py-2.5 pl-2 pr-4 text-right w-24">Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdminUser ? 12 : 11} className="py-12 px-6 text-center">
                    <p className="text-sm font-medium text-slate-800">
                      No matching jersey orders
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {isAdminUser
                        ? 'Adjust your search or filters, or add a new order to the tally.'
                        : 'Try adjusting your search or category filter.'}
                    </p>
                    {isAdminUser && (
                      <button
                        type="button"
                        onClick={onOpenAdd}
                        className="mt-4 px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] cursor-pointer"
                      >
                        Add First Order
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((o) => {
                  const normalizedNo = String(
                    parseInt(o.jerseyNumber.trim(), 10) || o.jerseyNumber.trim()
                  );
                  const isDupNo =
                    o.jerseyNumber !== '-' &&
                    o.jerseyNumber !== '0' &&
                    duplicates.has(`${o.category}::${normalizedNo}`);

                  return (
                    <tr
                      key={o.id}
                      onClick={() => {
                        if (isAdminUser) onSelectOrder(o);
                      }}
                      className={`group transition-colors hover:bg-slate-50 ${
                        isAdminUser ? 'cursor-pointer' : ''
                      } ${
                        o.hasAuditWarning
                          ? 'bg-amber-50/40'
                          : o.isSyncedFromFillUp
                          ? 'bg-blue-50/25'
                          : ''
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-xs text-slate-400">
                        {o.seq}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {o.category}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{o.fullName}</span>
                          {o.isFaculty && (
                            <span className="text-[11px] font-normal text-slate-500">
                              · Faculty
                            </span>
                          )}
                          {o.hasAuditWarning && (
                            <span
                              title={o.auditFlag}
                              className="text-amber-600 inline-flex items-center"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono tabular-nums">
                        <span
                          title={
                            isDupNo
                              ? 'Duplicate jersey # in this category'
                              : o.isCaptain
                              ? 'Team Captain'
                              : undefined
                          }
                          className={`${
                            o.isCaptain ? 'underline decoration-2 font-semibold text-slate-900' : 'text-slate-700'
                          } ${isDupNo ? 'text-amber-700 font-semibold' : ''}`}
                        >
                          {o.jerseyNumber}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 max-w-[230px] truncate" title={o.orderDetails}>
                        {o.orderDetails}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                        {o.qty}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        <div>{formatPHP(o.totalDue)}</div>
                        {isAdminUser && o.qty > 0 && !o.hasSiglakasFee && (
                          <div className="text-[11px] text-slate-400 font-sans">
                            No ₱{siglakasFee} fee
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                        {formatPHP(o.amountPaid)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap font-medium ${
                          o.balance < -0.009
                            ? 'text-blue-700'
                            : o.balance <= 0.009
                            ? 'text-slate-400'
                            : 'text-red-700'
                        }`}
                      >
                        {formatPHP(o.balance)}
                      </td>
                      <td className={`py-2.5 px-3 whitespace-nowrap ${statusTextClass(o.status)}`}>
                        {o.status}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-500 max-w-[220px]">
                        <div className="truncate">
                          {[o.datePaid, o.transferredStatus, o.notes]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                        {o.hasAuditWarning && (
                          <div className="text-[11px] text-amber-700 font-medium truncate">
                            {o.auditFlag}
                          </div>
                        )}
                      </td>
                      {isAdminUser && (
                        <td
                          className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {o.balance > 0.009 && o.status !== 'Pending Size' ? (
                            <button
                              type="button"
                              disabled={markingId === o.id}
                              onClick={async () => {
                                setMarkingId(o.id);
                                try {
                                  await onQuickMarkPaid(o);
                                } finally {
                                  setMarkingId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              Paid
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectOrder(o)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-[#1D4ED8] hover:bg-slate-100 rounded transition-colors cursor-pointer"
                            >
                              Edit
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Legend */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-[#F7F8FA] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            Showing <span className="font-mono tabular-nums text-slate-800">{filtered.length}</span> of{' '}
            <span className="font-mono tabular-nums text-slate-800">{orders.length}</span> orders ·{' '}
            {isAdminUser
              ? 'Click any row to record partial payment or edit details'
              : 'Read-only transparency view · Only the organizer can update Paid / Partial status or delete rows'}
          </div>
          <div>
            Light blue tint = Synced from Fill-Up Sheet · Amber tint = Needs audit review
          </div>
        </div>
      </div>
    </div>
  );
};
