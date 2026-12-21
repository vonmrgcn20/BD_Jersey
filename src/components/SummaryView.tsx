import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check } from 'lucide-react';
import { ComputedOrder, SummaryStats, WorkspaceSettings } from '../types';
import {
  computeCategoryBreakdown,
  computeSizeBreakdown,
  formatPHP,
} from '../utils/calculations';

interface SummaryViewProps {
  orders: ComputedOrder[];
  summary: SummaryStats;
  settings: WorkspaceSettings;
  isAdminUser: boolean;
  onUpdateSettings: (
    patch: Partial<Omit<WorkspaceSettings, 'ownerId' | 'updatedAtMs'>>
  ) => Promise<void>;
  onToast: (msg: string) => void;
}

export const SummaryView: React.FC<SummaryViewProps> = ({
  orders,
  summary,
  settings,
  isAdminUser,
  onUpdateSettings,
  onToast,
}) => {
  const [priceInput, setPriceInput] = useState(String(settings.jerseyPrice));
  const [feeInput, setFeeInput] = useState(String(settings.siglakasFee));
  const [saving, setSaving] = useState(false);

  const categoryBreakdown = useMemo(
    () => computeCategoryBreakdown(orders),
    [orders]
  );
  const sizeBreakdown = useMemo(() => computeSizeBreakdown(orders), [orders]);
  const facultyOrders = useMemo(
    () => orders.filter((o) => o.isFaculty),
    [orders]
  );

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextPrice = parseFloat(priceInput);
    const nextFee = parseFloat(feeInput);
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
      onToast('Enter a valid jersey price');
      return;
    }
    setSaving(true);
    try {
      await onUpdateSettings({
        jerseyPrice: nextPrice,
        siglakasFee: Number.isFinite(nextFee) && nextFee >= 0 ? nextFee : 0,
      });
      onToast('Pricing rules updated — all balances recalculated');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Collection by Sport */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Collection Progress by Category
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Amount paid vs pending balance (PHP)
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-emerald-600 rounded-[2px]" />
                Paid
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-slate-200 rounded-[2px]" />
                Balance
              </span>
            </div>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={categoryBreakdown}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => `₱${(v / 1000).toFixed(0)}k`}
                />
                <YAxis
                  dataKey="shortLabel"
                  type="category"
                  width={108}
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <Tooltip
                  formatter={(value, name) => [
                    formatPHP(Number(value ?? 0)),
                    name === 'totalPaid' ? 'Paid' : 'Balance',
                  ]}
                  contentStyle={{
                    borderRadius: 6,
                    border: '1px solid #E2E8F0',
                    fontSize: 12,
                  }}
                />
                <Bar
                  dataKey="totalPaid"
                  stackId="a"
                  fill="#059669"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="totalBalance"
                  stackId="a"
                  fill="#E2E8F0"
                  radius={[0, 3, 3, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Supplier Size Tally */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Jersey Size Tally
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Counts parsed from all {summary.totalJerseys} ordered shirts
          </p>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sizeBreakdown}
                margin={{ top: 4, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="size"
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                <Tooltip
                  formatter={(value) => [`${Number(value ?? 0)} pcs`, 'Count']}
                  contentStyle={{
                    borderRadius: 6,
                    border: '1px solid #E2E8F0',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-4 gap-2 text-center text-xs font-mono tabular-nums">
            {sizeBreakdown.map((item) => (
              <div key={item.size} className="py-1">
                <div className="text-slate-500 font-sans text-[11px]">{item.size}</div>
                <div className="font-semibold text-slate-900">{item.count}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Category Audit Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Team Collection Breakdown
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="bg-[#F7F8FA] border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 pl-5 pr-3">Category / Sport</th>
                <th className="py-2.5 px-3 text-right">Rows</th>
                <th className="py-2.5 px-3 text-right">Jerseys</th>
                <th className="py-2.5 px-3 text-right">Total Due</th>
                <th className="py-2.5 px-3 text-right">Paid</th>
                <th className="py-2.5 px-3 text-right">Balance</th>
                <th className="py-2.5 pl-3 pr-5 text-right">% Paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {categoryBreakdown.map((item) => (
                <tr key={item.category} className="hover:bg-slate-50">
                  <td className="py-2.5 pl-5 pr-3 font-sans font-medium text-slate-900">
                    {item.category}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-600">
                    {item.count}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-700">
                    {item.jerseys}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-900">
                    {formatPHP(item.totalDue)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-emerald-700">
                    {formatPHP(item.totalPaid)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-red-700">
                    {formatPHP(item.totalBalance)}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right text-slate-700">
                    {item.paidPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Split: Faculty Orders + Pricing Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            Faculty Orders (Collar Jersey w/ Zipper)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Special cut tracked separately for supplier production
          </p>
          {facultyOrders.length === 0 ? (
            <p className="text-xs text-slate-500">No faculty orders marked.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-[13px]">
              {facultyOrders.map((o) => (
                <div
                  key={o.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {o.fullName} · #{o.jerseyNumber}
                    </div>
                    <div className="text-xs text-slate-500">
                      {o.orderDetails}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums text-xs">
                    <div
                      className={
                        o.balance <= 0 ? 'text-emerald-700' : 'text-red-700'
                      }
                    >
                      {o.status}
                    </div>
                    <div className="text-slate-500">{formatPHP(o.balance)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {isAdminUser ? (
          <form
            onSubmit={handleSavePricing}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pricing Configuration
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Updating rates recalculates every total due and pending balance in real time.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Price per Jersey (₱)
                </label>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  One-Time Siglakas Fee (₱)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={feeInput}
                  onChange={(e) => setFeeInput(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer disabled:opacity-60"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Updating...' : 'Apply Pricing'}
            </button>
          </form>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Official Pricing
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Standard rates applied to every order in this transparency tally.
              </p>
            </div>
            <div className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-slate-600">Jersey Price</span>
                <span className="font-mono font-semibold text-slate-900">
                  {formatPHP(settings.jerseyPrice + settings.siglakasFee)} / pc
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
