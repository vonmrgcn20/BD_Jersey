import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  FileSpreadsheet,
  Plus,
  Settings,
} from 'lucide-react';
import {
  ComputedOrder,
  ORDER_CATEGORIES,
  OrderCategory,
} from '../types';
import { OrderInput } from '../hooks/useTallyStore';
import { INITIAL_FILL_UP_ROWS } from '../data/seedData';
import {
  formatPHP,
  normalizeNameKey,
} from '../utils/calculations';
import { LinkedSheetConfig } from './GoogleSheetsSyncPanel';

interface FillUpFormViewProps {
  orders: ComputedOrder[];
  jerseyPrice: number;
  siglakasFee: number;
  sheetsAccessToken: string | null;
  isAutoSyncing?: boolean;
  sheetConfig: LinkedSheetConfig;
  onOpenSettings: () => void;
  onAddOrder: (input: OrderInput) => Promise<void>;
  onToast: (msg: string) => void;
}

const SIZES = ['', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];

export const FillUpFormView: React.FC<FillUpFormViewProps> = ({
  orders,
  jerseyPrice,
  siglakasFee,
  sheetsAccessToken,
  isAutoSyncing = false,
  sheetConfig,
  onOpenSettings,
  onAddOrder,
  onToast,
}) => {
  // Quick Fill-Up Form state ("Magpasabay ng Jersey")
  const [category, setCategory] = useState<OrderCategory>('Magpapasabay / Others');
  const [surname, setSurname] = useState('');
  const [firstName, setFirstName] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('');
  const [blackMainSize, setBlackMainSize] = useState('');
  const [whiteLiberoSize, setWhiteLiberoSize] = useState('');
  const [blackSandoSize, setBlackSandoSize] = useState('');
  const [isFaculty, setIsFaculty] = useState(false);
  const [hasSiglakasFee, setHasSiglakasFee] = useState(true);
  const [note, setNote] = useState('');
  const [initialPayment, setInitialPayment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const combinedName = [surname.trim().toUpperCase(), firstName.trim()]
    .filter(Boolean)
    .join(', ');

  const duplicateMainPlayer = useMemo(() => {
    const key = normalizeNameKey(combinedName);
    if (!key || key.length < 4) return null;
    return (
      orders.find(
        (o) => o.hasSiglakasFee && normalizeNameKey(o.fullName) === key
      ) || null
    );
  }, [combinedName, orders]);

  const orderParts = useMemo(() => {
    const list: string[] = [];
    if (blackMainSize) list.push(`Black Main (${blackMainSize})`);
    if (whiteLiberoSize) list.push(`White Libero (${whiteLiberoSize})`);
    if (blackSandoSize) list.push(`Black Sando (${blackSandoSize})`);
    return list;
  }, [blackMainSize, whiteLiberoSize, blackSandoSize]);

  const qty = orderParts.length;
  const effectiveFee = qty > 0 && hasSiglakasFee ? siglakasFee : 0;
  const totalDue = qty * jerseyPrice + effectiveFee;

  // Match attached Fill-Up sheet rows against current live tally
  const syncedRows = useMemo(() => {
    return INITIAL_FILL_UP_ROWS.map((row) => {
      const match = orders.find(
        (o) => normalizeNameKey(o.fullName) === normalizeNameKey(row.fullName)
      );
      return { row, match };
    });
  }, [orders]);

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!surname.trim()) {
      onToast('Please enter a surname');
      return;
    }
    setSubmitting(true);
    try {
      const paidVal = Math.max(0, parseFloat(initialPayment) || 0);
      const notesList = [
        isFaculty ? 'FACULTY | COLLAR JERSEY W/ ZIPPER' : '',
        !hasSiglakasFee && duplicateMainPlayer
          ? `₱${siglakasFee} fee on main player row (#${duplicateMainPlayer.seq})`
          : '',
        note.trim(),
      ].filter(Boolean);

      await onAddOrder({
        category,
        fullName: combinedName,
        jerseyNumber: jerseyNumber.trim() || '-',
        isCaptain: false,
        isFaculty,
        orderDetails:
          qty > 0 ? orderParts.join(' + ') : 'Pending Size / Number',
        qty,
        hasSiglakasFee: qty > 0 ? hasSiglakasFee : false,
        amountPaid: paidVal,
        datePaid: paidVal > 0 ? 'CASH' : '',
        paymentMethod: paidVal > 0 ? 'CASH' : '',
        transferredStatus: '',
        notes: notesList.join(' | '),
        source: category === 'Magpapasabay / Others' ? 'pasabay' : 'fillup_sheet',
        isSyncedFromFillUp: true,
        auditFlag: '',
        contactEmail: '',
      });

      setSurname('');
      setFirstName('');
      setJerseyNumber('');
      setBlackMainSize('');
      setWhiteLiberoSize('');
      setBlackSandoSize('');
      setIsFaculty(false);
      setHasSiglakasFee(true);
      setNote('');
      setInitialPayment('');
      onToast(`Added ${combinedName} to the live tally`);
    } finally {
      setSubmitting(false);
    }
  };

  const hasLinkedSheets = Boolean(
    sheetConfig.fillUpSpreadsheetId || sheetConfig.tallySpreadsheetId
  );

  return (
    <div className="space-y-6">
      <div className="px-4 py-3 bg-white border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-700 min-w-0">
          <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
          {sheetConfig.autoSyncEnabled && sheetsAccessToken && hasLinkedSheets ? (
            <span className="truncate">
              <span className="font-medium text-emerald-800">
                {isAutoSyncing
                  ? 'Backing up to Google Sheets...'
                  : 'Google Sheets Backup active (Website is primary)'}
              </span>
              {sheetConfig.fillUpTab
                ? ` · Fill-Up tab "${sheetConfig.fillUpTab}"`
                : ''}
              {sheetConfig.tallyTab
                ? ` · Tally tab "${sheetConfig.tallyTab}"`
                : ''}
            </span>
          ) : hasLinkedSheets ? (
            <span className="truncate">
              Google Sheet backup links saved —{' '}
              {sheetsAccessToken
                ? 'open Settings to turn on one-way backup sync.'
                : 'sign in via Settings to resume one-way backup sync.'}
            </span>
          ) : (
            <span className="truncate">
              This website is your primary Fill-Up Form. Link your Google Sheets in Settings to keep live backups updated automatically.
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Settings className="w-3.5 h-3.5" />
          Manage in Settings
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live "Magpasabay ng Jersey" Fill-Up Form */}
        <form
          onSubmit={handleSubmitForm}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Magpasabay ng Jersey
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Entries calculate automatically and sync straight to the audit tally.
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] text-slate-500">Total Due</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-[#1D4ED8]">
                {formatPHP(totalDue)}
              </div>
            </div>
          </div>

          {duplicateMainPlayer && hasSiglakasFee && (
            <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">
                  {duplicateMainPlayer.fullName} already has the ₱{siglakasFee} fee on row #
                  {duplicateMainPlayer.seq}.
                </p>
                <button
                  type="button"
                  onClick={() => setHasSiglakasFee(false)}
                  className="mt-1 font-semibold underline underline-offset-2 cursor-pointer"
                >
                  Uncheck ₱{siglakasFee} one-time fee
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Category / Sport
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as OrderCategory)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
            >
              {ORDER_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Surname *
              </label>
              <input
                type="text"
                required
                value={surname}
                onChange={(e) => setSurname(e.target.value)}
                placeholder="REYES"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                First Name
              </label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="John"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jersey #
              </label>
              <input
                type="text"
                value={jerseyNumber}
                onChange={(e) => setJerseyNumber(e.target.value)}
                placeholder="e.g. 12"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 mb-2">
              Select Sizes (Leave blank if not ordering that shirt)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Black (Main Shirt)
                </label>
                <select
                  value={blackMainSize}
                  onChange={(e) => setBlackMainSize(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-300 rounded-md"
                >
                  {SIZES.map((s) => (
                    <option key={s || 'none'} value={s}>
                      {s || '— None —'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  White (Libero)
                </label>
                <select
                  value={whiteLiberoSize}
                  onChange={(e) => setWhiteLiberoSize(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-300 rounded-md"
                >
                  {SIZES.map((s) => (
                    <option key={s || 'none'} value={s}>
                      {s || '— None —'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Black (Sando)
                </label>
                <select
                  value={blackSandoSize}
                  onChange={(e) => setBlackSandoSize(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-300 rounded-md"
                >
                  {SIZES.map((s) => (
                    <option key={s || 'none'} value={s}>
                      {s || '— None —'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={hasSiglakasFee}
                onChange={(e) => setHasSiglakasFee(e.target.checked)}
                className="rounded border-slate-300 text-[#1D4ED8]"
              />
              Include ₱{siglakasFee} one-time fee
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isFaculty}
                onChange={(e) => setIsFaculty(e.target.checked)}
                className="rounded border-slate-300 text-[#1D4ED8]"
              />
              Faculty (Collar w/ Zipper)
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initial Payment (₱, optional)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={initialPayment}
                onChange={(e) => setInitialPayment(e.target.value)}
                placeholder="0.00"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Note / Pinasabay ni
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. kapatid ni Marvhon"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between text-xs text-slate-500 border-t border-slate-100">
            <span className="font-mono tabular-nums">
              {qty} pc × ₱{jerseyPrice} + ₱{effectiveFee} fee
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Adding...' : 'Add to Tally'}
            </button>
          </div>
        </form>

        {/* Right: Attached Fill-Up Form Snapshot Verification Table */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Attached Fill-Up Form Sheet
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                JERSEY_FILL_UP · {syncedRows.length} entries cross-checked with the audit tally
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F7F8FA] border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2 pl-4 pr-2">Seq</th>
                  <th className="py-2 px-3">Name</th>
                  <th className="py-2 px-2 text-center">No.</th>
                  <th className="py-2 px-3">Black</th>
                  <th className="py-2 px-3">White</th>
                  <th className="py-2 pl-3 pr-4 text-right">Audit Tally Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {syncedRows.map(({ row, match }) => (
                  <tr key={row.seq} className="hover:bg-slate-50">
                    <td className="py-2 pl-4 pr-2 font-mono tabular-nums text-xs text-slate-400">
                      {row.seq}
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                      {row.fullName}
                    </td>
                    <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-700">
                      {row.jerseyNumber}
                    </td>
                    <td className="py-2 px-3 font-mono text-xs text-slate-600">
                      {row.blackSize || '—'}
                    </td>
                    <td className="py-2 px-3 font-mono text-xs text-slate-600">
                      {row.whiteSize || '—'}
                    </td>
                    <td className="py-2 pl-3 pr-4 text-right text-xs whitespace-nowrap">
                      {match ? (
                        <span
                          className={
                            match.status === 'Paid' || match.status === 'Overpaid'
                              ? 'text-emerald-700 font-medium'
                              : match.status === 'Partial'
                              ? 'text-amber-700 font-medium'
                              : match.status === 'Pending Size'
                              ? 'text-slate-500'
                              : 'text-red-700 font-medium'
                          }
                        >
                          Synced · {match.status}
                          {match.balance > 0 ? ` (${formatPHP(match.balance)})` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-400">Not matched</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
