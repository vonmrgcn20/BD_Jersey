import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ClipboardPaste,
  Copy,
  ImagePlus,
  Plus,
  Split,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  ComputedOrder,
  FIELD_LIMITS,
  ORDER_CATEGORIES,
  OrderCategory,
  OrderPaymentEntry,
  OrderReceipt,
  OrderReceiptSource,
  PaymentMethod,
  PaymentProof,
  PaymentProofMethod,
} from '../types';
import {
  OrderInput,
  OrderPaymentInput,
  OrderReceiptInput,
} from '../hooks/useTallyStore';
import {
  formatPHP,
  formatTodayShort,
  normalizeNameKey,
} from '../utils/calculations';
import {
  compressImageFile,
  extractImageFromClipboardData,
  readImageFromClipboardApi,
} from '../utils/image';
import { buildSingleOrderMessage } from '../utils/templates';
import { CameraCaptureModal } from './CameraCaptureModal';

interface StagedReceipt {
  tempId: string;
  label: string;
  paymentMethod: PaymentMethod;
  source: OrderReceiptSource;
  receiptDataUrl: string;
}

interface OrderDrawerProps {
  open: boolean;
  editingOrder: ComputedOrder | null;
  existingOrders: ComputedOrder[];
  linkedProofs?: PaymentProof[];
  jerseyPrice: number;
  siglakasFee: number;
  eventTitle: string;
  paymentInstructions: string;
  onClose: () => void;
  onSave: (input: OrderInput, editingId?: string) => Promise<string | undefined>;
  onDelete?: (id: string) => Promise<void>;
  onSubscribeReceipts?: (
    orderId: string,
    onChange: (receipts: OrderReceipt[]) => void
  ) => () => void;
  onAddReceipt?: (input: OrderReceiptInput) => Promise<void>;
  onDeleteReceipt?: (receiptId: string) => Promise<void>;
  paymentEntries?: OrderPaymentEntry[];
  onAddPayment?: (input: OrderPaymentInput) => Promise<void>;
  onSplitPayment?: (
    orderId: string,
    parts: {
      amount: number;
      paymentMethod: PaymentProofMethod;
      datePaid: string;
      notes?: string;
    }[]
  ) => Promise<void>;
  onDeletePayment?: (paymentId: string) => Promise<void>;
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
  linkedProofs = [],
  jerseyPrice,
  siglakasFee,
  eventTitle,
  paymentInstructions,
  onClose,
  onSave,
  onDelete,
  onSubscribeReceipts,
  onAddReceipt,
  onDeleteReceipt,
  paymentEntries = [],
  onAddPayment,
  onSplitPayment,
  onDeletePayment,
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
  const [addPaymentMode, setAddPaymentMode] =
    useState<PaymentProofMethod>('GCASH');
  const [addPaymentDate, setAddPaymentDate] = useState(() =>
    formatTodayShort()
  );
  const [addPaymentNote, setAddPaymentNote] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<
    string | null
  >(null);

  // One-click split existing flat payment (e.g. ₱450 GCASH -> ₱225 CASH + ₱225 GCASH)
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitAmt1, setSplitAmt1] = useState('');
  const [splitMode1, setSplitMode1] = useState<PaymentProofMethod>('CASH');
  const [splitDate1, setSplitDate1] = useState('Previous week');
  const [splitAmt2, setSplitAmt2] = useState('');
  const [splitMode2, setSplitMode2] = useState<PaymentProofMethod>('GCASH');
  const [splitDate2, setSplitDate2] = useState(() => formatTodayShort());
  const [savingSplit, setSavingSplit] = useState(false);

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Payment receipts (upload image / take camera photo)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [receipts, setReceipts] = useState<OrderReceipt[]>([]);
  const [stagedReceipts, setStagedReceipts] = useState<StagedReceipt[]>([]);
  const [receiptLabel, setReceiptLabel] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<{
    src: string;
    title: string;
  } | null>(null);
  const [confirmDeleteReceiptId, setConfirmDeleteReceiptId] = useState<
    string | null
  >(null);

  // Quick jersey item builder
  const [builderType, setBuilderType] = useState(SHIRT_TYPES[0]);
  const [builderSize, setBuilderSize] = useState('M');

  useEffect(() => {
    if (!open) {
      setCameraOpen(false);
      setZoomedImage(null);
      setConfirmDeleteReceiptId(null);
      return;
    }
    setConfirmDelete(false);
    setConfirmDeleteReceiptId(null);
    setConfirmDeletePaymentId(null);
    setSplitOpen(false);
    setAddPaymentInput('');
    setAddPaymentNote('');
    setAddPaymentDate(formatTodayShort());
    setReceiptLabel('');
    setStagedReceipts([]);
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
      setAddPaymentMode(editingOrder.paymentMethod === 'CASH' ? 'GCASH' : 'CASH');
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
      setAddPaymentMode('CASH');
      setTransferredStatus('');
      setNotes('');
      setContactEmail('');
    }
  }, [open, editingOrder]);

  // Keep live amountPaid synced whenever split/installment payment entries change
  const hasSplitEntries = Boolean(editingOrder && paymentEntries.length > 0);
  const entriesTotal = useMemo(
    () =>
      Math.round(paymentEntries.reduce((s, p) => s + p.amount, 0) * 100) / 100,
    [paymentEntries]
  );

  useEffect(() => {
    if (hasSplitEntries && editingOrder) {
      setAmountPaid(String(entriesTotal));
    }
  }, [hasSplitEntries, entriesTotal, editingOrder]);

  useEffect(() => {
    if (!open || !editingOrder || !onSubscribeReceipts) {
      setReceipts([]);
      return;
    }
    return onSubscribeReceipts(editingOrder.id, setReceipts);
  }, [open, editingOrder, onSubscribeReceipts]);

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

  const handleAddPartialPayment = async (amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    if (editingOrder && onAddPayment) {
      setSavingPayment(true);
      try {
        await onAddPayment({
          orderId: editingOrder.id,
          amount: Math.round(amount * 100) / 100,
          paymentMethod: addPaymentMode,
          datePaid: addPaymentDate.trim() || formatTodayShort(),
          notes: addPaymentNote.trim(),
        });
        setAddPaymentInput('');
        setAddPaymentNote('');
        onToast(
          `Added ${formatPHP(amount)} (${addPaymentMode}) payment entry`
        );
      } catch (err) {
        onToast(
          err instanceof Error ? err.message : 'Failed to record payment entry'
        );
      } finally {
        setSavingPayment(false);
      }
      return;
    }

    const next = Math.round((parsedPaid + amount) * 100) / 100;
    setAmountPaid(String(next));
    const methodLabel = paymentMethod || 'CASH';
    setDatePaid(`${formatTodayShort()} ${methodLabel}`);
    setAddPaymentInput('');
  };

  const handleOpenSplit = () => {
    const base = Math.max(0, editingOrder?.amountPaid ?? parsedPaid);
    const half = Math.round((base / 2) * 100) / 100;
    const rest = Math.round((base - half) * 100) / 100;
    setSplitAmt1(String(half));
    setSplitMode1('CASH');
    setSplitDate1('Previous week');
    setSplitAmt2(String(rest));
    setSplitMode2('GCASH');
    setSplitDate2(formatTodayShort());
    setSplitOpen(true);
  };

  const handleSaveSplit = async () => {
    if (!editingOrder || !onSplitPayment) return;
    const a1 = parseFloat(splitAmt1) || 0;
    const a2 = parseFloat(splitAmt2) || 0;
    if (a1 <= 0 || a2 <= 0) {
      onToast('Both split payment amounts must be greater than 0');
      return;
    }
    setSavingSplit(true);
    try {
      await onSplitPayment(editingOrder.id, [
        {
          amount: a1,
          paymentMethod: splitMode1,
          datePaid: splitDate1.trim() || '1st payment',
          notes: 'Split payment 1',
        },
        {
          amount: a2,
          paymentMethod: splitMode2,
          datePaid: splitDate2.trim() || formatTodayShort(),
          notes: 'Split payment 2',
        },
      ]);
      setSplitOpen(false);
      onToast(
        `Split into ${formatPHP(a1)} ${splitMode1} + ${formatPHP(a2)} ${splitMode2}`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to split payment');
    } finally {
      setSavingSplit(false);
    }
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

  const saveReceiptAsset = useCallback(
    async (dataUrl: string, source: OrderReceiptSource, fromPaste = false) => {
      const cleanLabel = receiptLabel.trim();
      if (editingOrder && onAddReceipt) {
        setUploadingReceipt(true);
        try {
          await onAddReceipt({
            orderId: editingOrder.id,
            label: cleanLabel,
            paymentMethod: paymentMethod || '',
            source,
            receiptDataUrl: dataUrl,
          });
          setReceiptLabel('');
          onToast(
            fromPaste
              ? `Pasted receipt saved to ${editingOrder.fullName}`
              : source === 'camera'
              ? `Receipt photo saved to ${editingOrder.fullName}`
              : `Receipt image uploaded to ${editingOrder.fullName}`
          );
        } catch (err) {
          onToast(
            err instanceof Error ? err.message : 'Failed to save receipt image'
          );
        } finally {
          setUploadingReceipt(false);
        }
        return;
      }

      setStagedReceipts((prev) => [
        {
          tempId: `tmp_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          label: cleanLabel,
          paymentMethod: paymentMethod || '',
          source,
          receiptDataUrl: dataUrl,
        },
        ...prev,
      ]);
      setReceiptLabel('');
      onToast(
        fromPaste
          ? 'Receipt pasted — click Add Order to save'
          : 'Receipt attached — click Add Order to save'
      );
    },
    [editingOrder, onAddReceipt, onToast, paymentMethod, receiptLabel]
  );

  const processReceiptFile = useCallback(
    async (file: File, fromPaste = false) => {
      setUploadingReceipt(true);
      try {
        const compressed = await compressImageFile(file, {
          maxDimension: 1280,
          maxDataUrlChars: FIELD_LIMITS.maxDataUrlChars,
          initialQuality: 0.78,
        });
        await saveReceiptAsset(compressed, 'upload', fromPaste);
      } catch (err) {
        onToast(
          err instanceof Error ? err.message : 'Could not process selected image'
        );
        setUploadingReceipt(false);
      }
    },
    [onToast, saveReceiptAsset]
  );

  const handleReceiptFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processReceiptFile(file, false);
  };

  const handlePasteReceiptClick = async () => {
    try {
      const file = await readImageFromClipboardApi();
      await processReceiptFile(file, true);
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : 'Unable to read image from clipboard.'
      );
    }
  };

  useEffect(() => {
    if (!open || cameraOpen) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      const file = extractImageFromClipboardData(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      void processReceiptFile(file, true);
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [open, cameraOpen, processReceiptFile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      onToast('Please enter a player or buyer name');
      return;
    }
    setSaving(true);
    try {
      const savedId = await onSave(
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

      if (!editingOrder && savedId && stagedReceipts.length > 0 && onAddReceipt) {
        for (const sr of stagedReceipts) {
          await onAddReceipt({
            orderId: savedId,
            label: sr.label,
            paymentMethod: sr.paymentMethod,
            source: sr.source,
            receiptDataUrl: sr.receiptDataUrl,
          });
        }
      }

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

          {/* Section 3: Payment Logging (Supports Split / Installment Entries) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Payment Record (Installment / Split)
              </span>
              {previewBalance > 0.009 ? (
                <button
                  type="button"
                  disabled={savingPayment}
                  onClick={() => handleAddPartialPayment(previewBalance)}
                  className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer disabled:opacity-50"
                >
                  Pay Remaining ({formatPHP(previewBalance)})
                </button>
              ) : previewBalance < -0.009 && !hasSplitEntries ? (
                <button
                  type="button"
                  onClick={() => setAmountPaid(String(previewDue))}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Set to Exact Due ({formatPHP(previewDue)})
                </button>
              ) : null}
            </div>

            {/* Individual Recorded Payment Entries */}
            {editingOrder && paymentEntries.length > 0 && (
              <div className="bg-[#F7F8FA] border border-slate-200 rounded-md overflow-hidden">
                <div className="px-3 py-2 border-b border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-700">
                  <span>
                    Recorded Payment Entries ({paymentEntries.length})
                  </span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    Total {formatPHP(entriesTotal)}
                  </span>
                </div>
                <div className="divide-y divide-slate-200">
                  {paymentEntries.map((entry, idx) => (
                    <div
                      key={entry.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-white"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] text-slate-400">
                            #{idx + 1}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-emerald-700">
                            {formatPHP(entry.amount)}
                          </span>
                          <span className="font-medium text-slate-900">
                            {entry.paymentMethod}
                          </span>
                          {entry.datePaid && (
                            <span className="text-[11px] text-slate-500">
                              · {entry.datePaid}
                            </span>
                          )}
                        </div>
                        {(entry.notes || entry.referenceNo) && (
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {[
                              entry.notes,
                              entry.referenceNo ? `Ref ${entry.referenceNo}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                      {onDeletePayment && (
                        confirmDeletePaymentId === entry.id ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeletePayment(entry.id);
                                setConfirmDeletePaymentId(null);
                                onToast('Payment entry removed');
                              }}
                              className="text-red-700 font-semibold hover:underline cursor-pointer"
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePaymentId(null)}
                              className="text-slate-500 hover:underline cursor-pointer"
                            >
                              No
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePaymentId(entry.id)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                            aria-label="Delete payment entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* One-click Split Helper for existing flat payments (e.g. ₱450 -> ₱225 CASH + ₱225 GCASH) */}
            {editingOrder &&
              onSplitPayment &&
              paymentEntries.length === 0 &&
              editingOrder.amountPaid > 0.009 && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-md p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] text-amber-900">
                      Currently recorded as single{' '}
                      <strong className="font-mono">
                        {formatPHP(editingOrder.amountPaid)}
                      </strong>{' '}
                      {editingOrder.paymentMethod || 'payment'}. Paid in 2 parts (e.g. Cash + GCash)?
                    </div>
                    {!splitOpen && (
                      <button
                        type="button"
                        onClick={handleOpenSplit}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Split className="w-3 h-3" />
                        Split Payment
                      </button>
                    )}
                  </div>

                  {splitOpen && (
                    <div className="space-y-2 pt-1 border-t border-amber-200">
                      <div className="grid grid-cols-12 gap-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={splitAmt1}
                          onChange={(e) => setSplitAmt1(e.target.value)}
                          placeholder="₱ Part 1"
                          className="col-span-4 h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded"
                        />
                        <select
                          value={splitMode1}
                          onChange={(e) =>
                            setSplitMode1(e.target.value as PaymentProofMethod)
                          }
                          className="col-span-4 h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                        >
                          <option value="CASH">CASH</option>
                          <option value="GCASH">GCASH</option>
                          <option value="BANK">BANK</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                        <input
                          type="text"
                          value={splitDate1}
                          onChange={(e) => setSplitDate1(e.target.value)}
                          placeholder="Date 1"
                          className="col-span-4 h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                        />
                      </div>
                      <div className="grid grid-cols-12 gap-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={splitAmt2}
                          onChange={(e) => setSplitAmt2(e.target.value)}
                          placeholder="₱ Part 2"
                          className="col-span-4 h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded"
                        />
                        <select
                          value={splitMode2}
                          onChange={(e) =>
                            setSplitMode2(e.target.value as PaymentProofMethod)
                          }
                          className="col-span-4 h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                        >
                          <option value="CASH">CASH</option>
                          <option value="GCASH">GCASH</option>
                          <option value="BANK">BANK</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                        <input
                          type="text"
                          value={splitDate2}
                          onChange={(e) => setSplitDate2(e.target.value)}
                          placeholder="Date 2"
                          className="col-span-4 h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11px] font-mono tabular-nums text-amber-900">
                          Sum:{' '}
                          {formatPHP(
                            (parseFloat(splitAmt1) || 0) +
                              (parseFloat(splitAmt2) || 0)
                          )}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSplitOpen(false)}
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingSplit}
                            onClick={handleSaveSplit}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded cursor-pointer disabled:opacity-50"
                          >
                            {savingSplit ? 'Saving...' : 'Save Split'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

            {/* Add New Separate Payment Entry */}
            {editingOrder && onAddPayment ? (
              <div className="bg-white border border-slate-200 rounded-md p-3 space-y-2">
                <div className="text-[11px] font-medium text-slate-600">
                  Add Separate Payment Entry (keeps previous payments intact)
                </div>
                <div className="grid grid-cols-12 gap-2">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={addPaymentInput}
                    onChange={(e) => setAddPaymentInput(e.target.value)}
                    placeholder="Amount (₱)"
                    className="col-span-4 h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                  />
                  <select
                    value={addPaymentMode}
                    onChange={(e) =>
                      setAddPaymentMode(e.target.value as PaymentProofMethod)
                    }
                    className="col-span-4 h-9 px-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="CASH">CASH</option>
                    <option value="GCASH">GCASH</option>
                    <option value="BANK">BANK</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                  <input
                    type="text"
                    value={addPaymentDate}
                    onChange={(e) => setAddPaymentDate(e.target.value)}
                    placeholder="Date"
                    className="col-span-4 h-9 px-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={addPaymentNote}
                    onChange={(e) => setAddPaymentNote(e.target.value)}
                    placeholder="Optional note / Ref # (e.g. 2nd installment)"
                    className="flex-1 h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    disabled={savingPayment}
                    onClick={() =>
                      handleAddPartialPayment(parseFloat(addPaymentInput) || 0)
                    }
                    className="h-9 px-3 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {savingPayment ? 'Saving...' : '+ Add Entry'}
                  </button>
                </div>
              </div>
            ) : (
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
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Total Amount Paid (₱)
                  {hasSplitEntries && (
                    <span className="text-[10px] text-slate-400 ml-1">
                      (auto-sum)
                    </span>
                  )}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  step="any"
                  readOnly={hasSplitEntries}
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  className={`w-full h-9 px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md ${
                    hasSplitEntries ? 'bg-[#F7F8FA] text-slate-600' : 'bg-white'
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  {hasSplitEntries ? 'Latest Mode' : 'Payment Mode'}
                </label>
                <select
                  value={paymentMethod}
                  disabled={hasSplitEntries}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                  className={`w-full h-9 px-2.5 text-sm border border-slate-300 rounded-md ${
                    hasSplitEntries ? 'bg-[#F7F8FA] text-slate-600' : 'bg-white'
                  }`}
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

          <hr className="border-slate-200" />

          {/* Section 4: Payment Receipts (Upload Image or Camera Capture) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Payment Receipts & Proof
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {editingOrder
                  ? receipts.length + linkedProofs.length
                  : stagedReceipts.length}{' '}
                attached
              </span>
            </div>

            <input
              type="text"
              value={receiptLabel}
              onChange={(e) => setReceiptLabel(e.target.value)}
              maxLength={FIELD_LIMITS.receiptLabel}
              placeholder="Optional note (e.g. GCash to Marvhon, Cash at room)"
              className="w-full h-9 px-2.5 text-xs bg-[#F7F8FA] border border-slate-300 rounded-md text-slate-900"
            />

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleReceiptFileChange}
              className="hidden"
            />

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={uploadingReceipt}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                {uploadingReceipt ? 'Saving...' : 'Upload'}
              </button>
              <button
                type="button"
                disabled={uploadingReceipt}
                onClick={handlePasteReceiptClick}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                Paste
              </button>
              <button
                type="button"
                disabled={uploadingReceipt}
                onClick={() => setCameraOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" />
                Camera
              </button>
            </div>

            {/* Saved Receipts (Admin uploaded / camera captured) */}
            {editingOrder && receipts.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {receipts.map((rec) => (
                  <div
                    key={rec.id}
                    className="border border-slate-200 rounded-md overflow-hidden bg-white"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setZoomedImage({
                          src: rec.receiptDataUrl,
                          title:
                            rec.label ||
                            `${rec.source === 'camera' ? 'Camera photo' : 'Uploaded receipt'} · ${rec.paymentMethod || 'Proof'}`,
                        })
                      }
                      className="relative group block w-full h-28 bg-slate-100 overflow-hidden cursor-pointer"
                    >
                      <img
                        src={rec.receiptDataUrl}
                        alt={rec.label || 'Payment receipt'}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/30 transition-colors flex items-center justify-center">
                        <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                      </span>
                    </button>
                    <div className="p-2 space-y-1">
                      <div className="text-[11px] font-medium text-slate-900 truncate">
                        {rec.label ||
                          (rec.source === 'camera'
                            ? 'Camera photo'
                            : 'Uploaded receipt')}
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500">
                        <span className="truncate font-mono">
                          {rec.paymentMethod || 'PROOF'} ·{' '}
                          {new Date(rec.createdAtMs).toLocaleDateString('en-PH', {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                        {onDeleteReceipt &&
                          (confirmDeleteReceiptId === rec.id ? (
                            <span className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteReceipt(rec.id);
                                  setConfirmDeleteReceiptId(null);
                                  onToast('Receipt removed');
                                }}
                                className="text-red-700 font-semibold hover:underline cursor-pointer"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteReceiptId(null)}
                                className="text-slate-500 hover:underline cursor-pointer"
                              >
                                No
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteReceiptId(rec.id)}
                              className="text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                              aria-label="Delete receipt"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Player-submitted receipts matched to this order */}
            {editingOrder && linkedProofs.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-medium text-slate-500">
                  Submitted by player
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {linkedProofs.map((proof) => (
                    <div
                      key={proof.id}
                      className="border border-blue-200 rounded-md overflow-hidden bg-blue-50/20"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setZoomedImage({
                            src: proof.receiptDataUrl,
                            title: `${proof.surname}, ${proof.firstName} · ${proof.paymentMethod} ${formatPHP(proof.amountSubmitted)}`,
                          })
                        }
                        className="relative group block w-full h-24 bg-slate-100 overflow-hidden cursor-pointer"
                      >
                        <img
                          src={proof.receiptDataUrl}
                          alt="Player submitted payment receipt"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/30 transition-colors flex items-center justify-center">
                          <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                        </span>
                      </button>
                      <div className="p-2">
                        <div className="text-[11px] font-medium text-slate-900 truncate">
                          {proof.paymentMethod} ·{' '}
                          {formatPHP(proof.amountSubmitted)}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {proof.paidDateTime} · {proof.status}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Staged receipts for a brand-new order */}
            {!editingOrder && stagedReceipts.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {stagedReceipts.map((sr) => (
                  <div
                    key={sr.tempId}
                    className="border border-emerald-200 rounded-md overflow-hidden bg-emerald-50/20"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setZoomedImage({
                          src: sr.receiptDataUrl,
                          title: sr.label || 'Pending receipt',
                        })
                      }
                      className="block w-full h-24 bg-slate-100 overflow-hidden cursor-pointer"
                    >
                      <img
                        src={sr.receiptDataUrl}
                        alt={sr.label || 'Staged receipt'}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <div className="p-2 flex items-center justify-between gap-1">
                      <span className="text-[10px] text-slate-700 truncate">
                        {sr.label ||
                          (sr.source === 'camera'
                            ? 'Camera photo'
                            : 'Uploaded image')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setStagedReceipts((prev) =>
                            prev.filter((item) => item.tempId !== sr.tempId)
                          )
                        }
                        className="text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                        aria-label="Remove staged receipt"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {((editingOrder &&
              receipts.length === 0 &&
              linkedProofs.length === 0) ||
              (!editingOrder && stagedReceipts.length === 0)) && (
              <p className="text-[11px] text-slate-500">
                Upload a screenshot, press <strong className="font-semibold text-slate-700">Ctrl+V / Cmd+V</strong> (or tap Paste) from clipboard, or take a camera photo. Private to admin only.
              </p>
            )}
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

      {/* In-app Live Camera Modal */}
      <CameraCaptureModal
        open={cameraOpen}
        playerName={fullName.trim() || editingOrder?.fullName}
        onClose={() => setCameraOpen(false)}
        onCapture={(dataUrl) => {
          void saveReceiptAsset(dataUrl, 'camera');
        }}
      />

      {/* Receipt Lightbox Preview */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-900/80"
          onClick={() => setZoomedImage(null)}
        >
          <div
            className="max-w-2xl w-full bg-white rounded-lg overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {zoomedImage.title}
              </div>
              <button
                type="button"
                onClick={() => setZoomedImage(null)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={zoomedImage.src}
                alt={zoomedImage.title}
                className="max-w-full max-h-[70vh] object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
