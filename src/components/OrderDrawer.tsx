import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ComputedOrder,
  ORDER_CATEGORIES,
  OrderCategory,
  PaymentMethod,
} from '../types';
import { OrderInput } from '../hooks/useTallyStore';
import {
  formatPHP,
  formatTodayShort,
  normalizeNameKey,
} from '../utils/calculations';
import { buildSingleOrderMessage } from '../utils/templates';

interface OrderDrawerProps {
  open: boolean;
  editingOrder: ComputedOrder | null;
  existingOrders: ComputedOrder[];
  jerseyPrice: number;
  siglakasFee: number;
  eventTitle: string;
  paymentInstructions: string;
  onClose: () => void;
  onSave: (input: OrderInput, editingId?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onToast: (msg: string) => void;
}

const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
const SHIRT_TYPES = [
  'Black Main',
  'White Libero',
  'Black Sando',
  'Collar Jersey w/ Zipper',
];

export const OrderDrawer: React.FC<OrderDrawerProps> = ({
  open,
  editingOrder,
  existingOrders,
  jerseyPrice,
  siglakasFee,
  eventTitle,
  paymentInstructions,
  onClose,
  onSave,
  onDelete,
  onToast,
}) => {
  const [category, setCategory] = useState<OrderCategory>('Magpapasabay / Others');
  const [fullName, setFullName] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('');
  const [isCaptain, setIsCaptain] = useState(false);
  const [isFaculty, setIsFaculty] = useState(false);
  const [orderDetails, setOrderDetails] = useState('');
  const [qty, setQty] = useState(1);
  const [hasSiglakasFee, setHasSiglakasFee] = useState(true);
  const [amountPaid, setAmountPaid] = useState('0');
  const [datePaid, setDatePaid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [transferredStatus, setTransferredStatus] = useState('');
  const [notes, setNotes] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [addPaymentInput, setAddPaymentInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Quick jersey item builder
  const [builderType, setBuilderType] = useState(SHIRT_TYPES[0]);
  const [builderSize, setBuilderSize] = useState('M');

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setAddPaymentInput('');
    if (editingOrder) {
      setCategory(editingOrder.category);
      setFullName(editingOrder.fullName);
      setJerseyNumber(editingOrder.jerseyNumber);
      setIsCaptain(editingOrder.isCaptain);
      setIsFaculty(editingOrder.isFaculty);
      setOrderDetails(editingOrder.orderDetails);
      setQty(editingOrder.qty);
      setHasSiglakasFee(editingOrder.hasSiglakasFee);
      setAmountPaid(String(editingOrder.amountPaid));
      setDatePaid(editingOrder.datePaid);
      setPaymentMethod(editingOrder.paymentMethod || 'CASH');
      setTransferredStatus(editingOrder.transferredStatus);
      setNotes(editingOrder.notes);
      setContactEmail(editingOrder.contactEmail);
    } else {
      setCategory('Magpapasabay / Others');
      setFullName('');
      setJerseyNumber('');
      setIsCaptain(false);
      setIsFaculty(false);
      setOrderDetails('Black Main (M)');
      setQty(1);
      setHasSiglakasFee(true);
      setAmountPaid('0');
      setDatePaid('');
      setPaymentMethod('CASH');
      setTransferredStatus('');
      setNotes('');
      setContactEmail('');
    }
  }, [open, editingOrder]);

  // Detect matching existing player so we warn against double-charging the ₱70 fee
  const matchingExisting = useMemo(() => {
    const key = normalizeNameKey(fullName);
    if (!key || key.length < 4) return null;
    return (
      existingOrders.find(
        (o) =>
          o.id !== editingOrder?.id &&
          o.hasSiglakasFee &&
          normalizeNameKey(o.fullName) === key
      ) || null
    );
  }, [fullName, existingOrders, editingOrder?.id]);

  const parsedPaid = Math.max(0, parseFloat(amountPaid) || 0);
  const previewJerseyCost = qty * jerseyPrice;
  const previewFee = qty > 0 && hasSiglakasFee ? siglakasFee : 0;
  const previewDue = previewJerseyCost + previewFee;
  const previewBalance = previewDue - parsedPaid;

  const handleAppendShirt = () => {
    const piece = `${builderType} (${builderSize})`;
    if (!orderDetails || /pending size/i.test(orderDetails)) {
      setOrderDetails(piece);
      setQty(1);
    } else {
      setOrderDetails(`${orderDetails} + ${piece}`);
      setQty((prev) => prev + 1);
    }
    if (builderType.toLowerCase().includes('collar')) {
      setIsFaculty(true);
    }
  };

  const handleAddPartialPayment = (amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const next = Math.round((parsedPaid + amount) * 100) / 100;
    setAmountPaid(String(next));
    const methodLabel = paymentMethod || 'CASH';
    setDatePaid(`${formatTodayShort()} ${methodLabel}`);
    setAddPaymentInput('');
  };

  const handleCopyReminder = async () => {
    if (!editingOrder) return;
    const msg = buildSingleOrderMessage(
      {
        ...editingOrder,
        fullName: fullName || editingOrder.fullName,
        totalDue: previewDue,
        amountPaid: parsedPaid,
        balance: previewBalance,
        hasSiglakasFee,
        qty,
        orderDetails,
      },
      eventTitle,
      paymentInstructions
    );
    try {
      await navigator.clipboard.writeText(msg);
      onToast('Reminder message copied to clipboard');
    } catch {
      onToast('Unable to copy automatically — please copy from Reminders tab');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      onToast('Please enter a player or buyer name');
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          category,
          fullName: fullName.trim(),
          jerseyNumber: jerseyNumber.trim() || '-',
          isCaptain,
          isFaculty,
          orderDetails: orderDetails.trim() || 'Pending Size / Number',
          qty: Math.max(0, qty),
          hasSiglakasFee: qty > 0 ? hasSiglakasFee : false,
          amountPaid: parsedPaid,
          datePaid: parsedPaid > 0 ? datePaid.trim() : '',
          paymentMethod: parsedPaid > 0 ? paymentMethod || 'CASH' : '',
          transferredStatus: transferredStatus.trim(),
          notes: notes.trim(),
          source: editingOrder
            ? editingOrder.source
            : category === 'Magpapasabay / Others'
            ? 'pasabay'
            : 'manual',
          isSyncedFromFillUp: editingOrder
            ? editingOrder.isSyncedFromFillUp
            : false,
          auditFlag: '',
          contactEmail: contactEmail.trim(),
        },
        editingOrder?.id
      );
      onToast(editingOrder ? 'Order updated' : 'New jersey order added');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {editingOrder
                ? `Edit Order #${editingOrder.seq}`
                : 'Add Jersey Order'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ₱{jerseyPrice}/jersey · ₱{siglakasFee} one-time {eventTitle} fee
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            aria-label="Close panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Calculation Summary Bar */}
        <div className="px-6 py-3 bg-[#F7F8FA] border-b border-slate-200 grid grid-cols-3 gap-4 shrink-0">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Total Due</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatPHP(previewDue)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Paid</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-emerald-700 mt-0.5">
              {formatPHP(parsedPaid)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">Balance</div>
            <div
              className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${
                previewBalance < -0.01
                  ? 'text-blue-700'
                  : previewBalance <= 0.01
                  ? 'text-emerald-700'
                  : 'text-red-700'
              }`}
            >
              {previewBalance < -0.01
                ? `${formatPHP(previewBalance)} (Overpaid)`
                : formatPHP(previewBalance)}
            </div>
          </div>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-5"
        >
          {/* Duplicate Player Fee Guard */}
          {matchingExisting && hasSiglakasFee && (
            <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-medium">
                  Existing order found for {matchingExisting.fullName} (
                  {matchingExisting.category})
                </p>
                <p className="text-amber-800 mt-0.5">
                  The one-time ₱{siglakasFee} fee is already charged on row #
                  {matchingExisting.seq}.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setHasSiglakasFee(false);
                    setNotes((prev) =>
                      prev.includes('fee on main')
                        ? prev
                        : [prev, `₱${siglakasFee} fee on main player row (#${matchingExisting.seq})`]
                            .filter(Boolean)
                            .join(' | ')
                    );
                  }}
                  className="mt-1.5 font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700 cursor-pointer"
                >
                  Waive ₱{siglakasFee} fee for this pasabay row
                </button>
              </div>
            </div>
          )}

          {/* Section 1: Buyer Info */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-900">
              Player / Buyer Details
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Category / Sport
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as OrderCategory)}
                  className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900"
                >
                  {ORDER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Jersey #
                </label>
                <input
                  type="text"
                  value={jerseyNumber}
                  onChange={(e) => setJerseyNumber(e.target.value)}
                  placeholder="e.g. 10 or -"
                  maxLength={16}
                  className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Full Name (SURNAME, First Name)
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. DELA CRUZ, Juan"
                maxLength={160}
                className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-0.5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isCaptain}
                  onChange={(e) => setIsCaptain(e.target.checked)}
                  className="rounded border-slate-300 text-[#1D4ED8]"
                />
                Captain (underlined #)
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
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasSiglakasFee}
                  onChange={(e) => setHasSiglakasFee(e.target.checked)}
                  className="rounded border-slate-300 text-[#1D4ED8]"
                />
                Charge ₱{siglakasFee} fee
              </label>
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Section 2: Jersey Order */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-900">
              Jersey Type, Size & Quantity
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={builderType}
                onChange={(e) => setBuilderType(e.target.value)}
                className="flex-1 min-w-[140px] h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                {SHIRT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={builderSize}
                onChange={(e) => setBuilderSize(e.target.value)}
                className="w-20 h-9 px-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
              >
                {SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAppendShirt}
                className="inline-flex items-center gap-1 h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Shirt
              </button>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <div className="col-span-3">
                <label className="block text-xs text-slate-600 mb-1">
                  Order Details
                </label>
                <input
                  type="text"
                  value={orderDetails}
                  onChange={(e) => setOrderDetails(e.target.value)}
                  maxLength={300}
                  className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Qty</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={qty}
                  onChange={(e) =>
                    setQty(Math.max(0, parseInt(e.target.value, 10) || 0))
                  }
                  className="w-full h-9 px-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md text-slate-900"
                />
              </div>
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Section 3: Payment Logging */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Payment Record
              </span>
              {previewBalance > 0.009 ? (
                <button
                  type="button"
                  onClick={() => handleAddPartialPayment(previewBalance)}
                  className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Pay Remaining ({formatPHP(previewBalance)})
                </button>
              ) : previewBalance < -0.009 ? (
                <button
                  type="button"
                  onClick={() => setAmountPaid(String(previewDue))}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Set to Exact Due ({formatPHP(previewDue)})
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                step="any"
                value={addPaymentInput}
                onChange={(e) => setAddPaymentInput(e.target.value)}
                placeholder="Add new payment (₱)"
                className="flex-1 h-9 px-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
              />
              <button
                type="button"
                onClick={() =>
                  handleAddPartialPayment(parseFloat(addPaymentInput) || 0)
                }
                className="h-9 px-3 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                + Record Payment
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Total Amount Paid (₱)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  step="any"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Payment Mode
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                  className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md"
                >
                  <option value="">None</option>
                  <option value="CASH">CASH</option>
                  <option value="BANK">BANK</option>
                  <option value="GCASH">GCASH</option>
                  <option value="OTHER">OTHER</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Date Paid
                </label>
                <input
                  type="text"
                  value={datePaid}
                  onChange={(e) => setDatePaid(e.target.value)}
                  placeholder="e.g. 12/21 CASH"
                  maxLength={64}
                  className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Transferred / Cashout
                </label>
                <input
                  type="text"
                  value={transferredStatus}
                  onChange={(e) => setTransferredStatus(e.target.value)}
                  placeholder="e.g. CASHOUT"
                  maxLength={64}
                  className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Email (optional, for email reminders)
              </label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="name@example.com"
                maxLength={160}
                className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Notes (e.g. pinasabay ni..., payment proof)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
                className="w-full p-2.5 text-sm bg-white border border-slate-300 rounded-md resize-none"
              />
            </div>
          </div>

          {editingOrder && (
            <div className="pt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleCopyReminder}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-[#1D4ED8] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Payment Reminder
              </button>

              {onDelete &&
                (confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-red-700">Delete row?</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDelete(editingOrder.id);
                        onToast('Order deleted');
                        onClose();
                      }}
                      className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="text-xs text-slate-500 hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                ))}
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Saving...' : editingOrder ? 'Save Changes' : 'Add Order'}
          </button>
        </div>
      </div>
    </div>
  );
};
