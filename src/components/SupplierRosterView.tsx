import React, { useMemo, useState } from 'react';
import {
  Download,
  LogOut,
  Printer,
  Search,
  Shirt,
} from 'lucide-react';
import { ORDER_CATEGORIES, OrderCategory, SupplierRosterItem } from '../types';

interface SupplierRosterViewProps {
  eventTitle: string;
  label: string;
  updatedAtMs?: number;
  items: SupplierRosterItem[];
  isGuestMode?: boolean;
  onExitGuest?: () => void;
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];

function csvEscape(v: string | number): string {
  const s = String(v ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export const SupplierRosterView: React.FC<SupplierRosterViewProps> = ({
  eventTitle,
  label,
  updatedAtMs,
  items,
  isGuestMode = false,
  onExitGuest,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | OrderCategory>(
    'All'
  );
  const [onlyPendingSize, setOnlyPendingSize] = useState(false);

  const sortedItems = useMemo(
    () => [...items].sort((a, b) => a.seq - b.seq),
    [items]
  );

  // Automatic Shirt Type x Size production matrix
  const sizeMatrix = useMemo(() => {
    const map = new Map<string, Record<string, number>>();
    const allSizes = new Set<string>();

    for (const item of sortedItems) {
      if (!item.orderDetails || /pending size/i.test(item.orderDetails)) continue;
      const parts = item.orderDetails.split(/\s*\+\s*/);
      for (const rawPart of parts) {
        const match = rawPart.trim().match(/^(.+?)\s*\(([^)]+)\)$/);
        if (!match) continue;
        const shirtType = match[1].trim();
        const size = match[2].trim().toUpperCase();
        if (!shirtType || !size || size === '-') continue;
        allSizes.add(size);
        const existing = map.get(shirtType) || {};
        existing[size] = (existing[size] || 0) + 1;
        map.set(shirtType, existing);
      }
    }

    const orderedSizes = [...allSizes].sort((a, b) => {
      const ia = SIZE_ORDER.indexOf(a);
      const ib = SIZE_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    const rows = [...map.entries()].map(([shirtType, counts]) => {
      const total = Object.values(counts).reduce((s, n) => s + n, 0);
      return { shirtType, counts, total };
    });

    return { sizes: orderedSizes, rows };
  }, [sortedItems]);

  const productionStats = useMemo(() => {
    const totalPcs = sortedItems.reduce((s, i) => s + i.qty, 0);
    const pendingRows = sortedItems.filter(
      (i) => i.qty === 0 || /pending size/i.test(i.orderDetails)
    ).length;
    const facultyRows = sortedItems.filter((i) => i.isFaculty).length;
    return {
      totalRows: sortedItems.length,
      totalPcs,
      pendingRows,
      facultyRows,
    };
  }, [sortedItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedItems.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (
        onlyPendingSize &&
        !(item.qty === 0 || /pending size/i.test(item.orderDetails))
      ) {
        return false;
      }
      if (q) {
        const hay = `${item.seq} ${item.fullName} ${item.category} ${item.jerseyNumber} ${item.orderDetails}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedItems, search, categoryFilter, onlyPendingSize]);

  const handleExportCsv = () => {
    const header = [
      '#',
      'Category / Sport',
      'Full Name',
      'Jersey #',
      'Captain',
      'Faculty (Collar w/ Zipper)',
      'Order Details (Type & Size)',
      'Qty',
    ];
    const rows = sortedItems.map((i) => [
      i.seq,
      i.category,
      i.fullName,
      i.jerseyNumber,
      i.isCaptain ? 'YES' : '',
      i.isFaculty ? 'YES' : '',
      i.orderDetails,
      i.qty,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map(csvEscape).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${eventTitle.replace(/\s+/g, '_')}_Production_List.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A]">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-3 print:border-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <Shirt className="w-5 h-5 text-slate-900 shrink-0" />
          <div className="min-w-0 flex items-center gap-2 text-sm">
            <span className="font-bold text-slate-900 whitespace-nowrap">
              {eventTitle}
            </span>
            <span className="text-slate-300 hidden sm:inline">/</span>
            <span className="text-slate-600 truncate hidden sm:inline">
              {label || 'Jersey Production List'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 print:hidden">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export List</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Print</span>
          </button>
          {isGuestMode && onExitGuest && (
            <button
              type="button"
              onClick={onExitGuest}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Exit
            </button>
          )}
        </div>
      </header>

      <main className="max-w-[1320px] mx-auto p-4 sm:p-6 space-y-6">
        {/* Notice */}
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            <strong className="text-slate-900">
              Supplier Production List (Read-Only).
            </strong>{' '}
            Names, jersey numbers, shirt types, and sizes only — no pricing or payment details shown.
          </span>
          {updatedAtMs ? (
            <span className="font-mono text-[11px] text-slate-400">
              Updated{' '}
              {new Date(updatedAtMs).toLocaleDateString('en-PH', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </span>
          ) : null}
        </div>

        {/* Production KPI Bar */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="px-5 py-4">
              <div className="text-xs text-slate-500">Total Jerseys</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {productionStats.totalPcs} pcs
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-slate-500">Total Entries</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {productionStats.totalRows} rows
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-slate-500">Faculty (Collar w/ Zipper)</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {productionStats.facultyRows}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-slate-500">Pending Size / Details</div>
              <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-700">
                {productionStats.pendingRows}
              </div>
            </div>
          </div>
        </div>

        {/* Automatic Size Tally Matrix */}
        {sizeMatrix.rows.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Size Summary by Shirt Type
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8FA] border-b border-slate-200 font-semibold text-slate-600">
                    <th className="py-2 pl-5 pr-3">Shirt Type</th>
                    {sizeMatrix.sizes.map((size) => (
                      <th
                        key={size}
                        className="py-2 px-2.5 text-center font-mono"
                      >
                        {size}
                      </th>
                    ))}
                    <th className="py-2 pl-3 pr-5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {sizeMatrix.rows.map((row) => (
                    <tr key={row.shirtType}>
                      <td className="py-2 pl-5 pr-3 font-sans font-medium text-slate-900 whitespace-nowrap">
                        {row.shirtType}
                      </td>
                      {sizeMatrix.sizes.map((size) => (
                        <td
                          key={size}
                          className={`py-2 px-2.5 text-center ${
                            row.counts[size]
                              ? 'text-slate-900 font-semibold'
                              : 'text-slate-300'
                          }`}
                        >
                          {row.counts[size] || '—'}
                        </td>
                      ))}
                      <td className="py-2 pl-3 pr-5 text-right font-semibold text-[#1D4ED8]">
                        {row.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 print:hidden">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, jersey #, size, or sport..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'All' | OrderCategory)
            }
            className="h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
          >
            <option value="All">All Categories ({sortedItems.length})</option>
            {ORDER_CATEGORIES.map((c) => {
              const count = sortedItems.filter((i) => i.category === c).length;
              if (count === 0) return null;
              return (
                <option key={c} value={c}>
                  {c} ({count})
                </option>
              );
            })}
          </select>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap px-2">
            <input
              type="checkbox"
              checked={onlyPendingSize}
              onChange={(e) => setOnlyPendingSize(e.target.checked)}
              className="rounded border-slate-300 text-amber-600"
            />
            Pending size only
          </label>
        </div>

        {/* Production Roster Table (Zero Prices!) */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F7F8FA] border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 pl-4 pr-2 w-12">#</th>
                  <th className="py-2.5 px-3">Category / Sport</th>
                  <th className="py-2.5 px-3">Name (Surname, First Name)</th>
                  <th className="py-2.5 px-2 text-center w-20">Jersey #</th>
                  <th className="py-2.5 px-3">Order Details (Type & Size)</th>
                  <th className="py-2.5 px-3 text-right w-16">Qty</th>
                  <th className="py-2.5 pl-3 pr-4">Spec</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-10 text-center text-xs text-slate-500"
                    >
                      No matching jersey entries found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const isPending =
                      item.qty === 0 || /pending size/i.test(item.orderDetails);
                    const specs = [
                      item.isCaptain ? 'Captain (underlined #)' : '',
                      item.isFaculty ? 'Faculty · Collar w/ Zipper' : '',
                      isPending ? 'Pending size' : '',
                    ].filter(Boolean);
                    return (
                      <tr
                        key={`${item.seq}_${item.fullName}`}
                        className={isPending ? 'bg-amber-50/40' : 'hover:bg-slate-50'}
                      >
                        <td className="py-2.5 pl-4 pr-2 font-mono text-xs text-slate-400">
                          {item.seq}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {item.category}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                          {item.fullName}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono tabular-nums">
                          <span
                            className={
                              item.isCaptain
                                ? 'underline decoration-2 font-semibold text-slate-900'
                                : 'text-slate-700'
                            }
                          >
                            {item.jerseyNumber}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">
                          {item.orderDetails}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {item.qty}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-xs text-slate-600 whitespace-nowrap">
                          {specs.join(' · ') || 'Standard'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-slate-200 bg-[#F7F8FA] text-xs text-slate-500 flex flex-wrap justify-between gap-2">
            <span>
              Showing <span className="font-mono text-slate-800">{filtered.length}</span> of{' '}
              <span className="font-mono text-slate-800">{sortedItems.length}</span> entries
            </span>
            <span>Underlined # = Team Captain</span>
          </div>
        </div>
      </main>
    </div>
  );
};
