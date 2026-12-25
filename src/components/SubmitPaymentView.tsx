import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  ClipboardPaste,
  Clock,
  ImagePlus,
  QrCode,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  PaymentProof,
  PaymentProofMethod,
  PublicAsset,
  WorkspaceSettings,
  FIELD_LIMITS,
} from '../types';
import { PaymentProofInput } from '../hooks/useTallyStore';
import {
  compressImageFile,
  extractImageFromClipboardData,
  readImageFromClipboardApi,
} from '../utils/image';
import { formatPHP } from '../utils/calculations';

interface SubmitPaymentViewProps {
  user: User | null;
  gcashQr: PublicAsset | null;
  settings: WorkspaceSettings;
  myProofs: PaymentProof[];
  onSignInGoogle: () => Promise<User | null>;
  onSubmitProof: (input: PaymentProofInput) => Promise<void>;
  onDeleteProof: (proofId: string) => Promise<void>;
  onToast: (msg: string) => void;
}

const GoogleLogoIcon = () => (
  <svg
    version="1.1"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    className="w-4 h-4 shrink-0"
    aria-hidden="true"
  >
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

function getDefaultDateTimeLocal(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function formatReadableTimestamp(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatPaidInputValue(raw: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const SubmitPaymentView: React.FC<SubmitPaymentViewProps> = ({
  user,
  gcashQr,
  settings,
  myProofs,
  onSignInGoogle,
  onSubmitProof,
  onDeleteProof,
  onToast,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);

  const [surname, setSurname] = useState('');
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [paidForNote, setPaidForNote] = useState('');
  const [amountSubmitted, setAmountSubmitted] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentProofMethod>('GCASH');
  const [referenceNo, setReferenceNo] = useState('');
  const [paidDateTime, setPaidDateTime] = useState(getDefaultDateTimeLocal);
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [processingImg, setProcessingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (user?.email && !email) {
      setEmail(user.email);
    }
    if (user?.displayName && !surname && !firstName) {
      const parts = user.displayName.trim().split(/\s+/);
      if (parts.length >= 2) {
        setSurname(parts[parts.length - 1].toUpperCase());
        setFirstName(parts.slice(0, -1).join(' '));
      } else if (parts.length === 1) {
        setFirstName(parts[0]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const processReceiptFile = useCallback(
    async (file: File, fromPaste = false) => {
      setErrorMsg(null);
      setProcessingImg(true);
      try {
        const compressed = await compressImageFile(file, {
          maxDimension: 1000,
          maxDataUrlChars: FIELD_LIMITS.maxDataUrlChars,
          initialQuality: 0.72,
        });
        setReceiptDataUrl(compressed);
        if (fromPaste) {
          onToast('Receipt image pasted from clipboard!');
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to process image.'
        );
      } finally {
        setProcessingImg(false);
      }
    },
    [onToast]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processReceiptFile(file, false);
  };

  const handlePasteButtonClick = async () => {
    setErrorMsg(null);
    try {
      const file = await readImageFromClipboardApi();
      await processReceiptFile(file, true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to read image from clipboard.'
      );
    }
  };

  useEffect(() => {
    if (!user || !user.emailVerified) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      const file = extractImageFromClipboardData(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      void processReceiptFile(file, true);
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [user, processReceiptFile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!user || !user.emailVerified) {
      setErrorMsg('Please sign in with your Google account first.');
      return;
    }
    if (!surname.trim() || !firstName.trim()) {
      setErrorMsg('Please fill out both your SURNAME and First Name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    const amt = parseFloat(amountSubmitted);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg('Please enter a valid payment amount.');
      return;
    }
    if (!paidForNote.trim()) {
      setErrorMsg('Please add a note specifying who this payment is for.');
      return;
    }
    if (!receiptDataUrl) {
      setErrorMsg('Please upload your payment receipt screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitProof({
        surname: surname.trim(),
        firstName: firstName.trim(),
        email: email.trim(),
        paidForNote: paidForNote.trim(),
        amountSubmitted: amt,
        paymentMethod,
        referenceNo: referenceNo.trim(),
        paidDateTime: formatPaidInputValue(paidDateTime) || new Date().toLocaleString('en-PH'),
        receiptDataUrl,
      });

      setPaidForNote('');
      setAmountSubmitted('');
      setReferenceNo('');
      setReceiptDataUrl('');
      setPaidDateTime(getDefaultDateTimeLocal());
      onToast('Payment receipt uploaded! Waiting for organizer verification.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload receipt.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: GCash QR & Instructions */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <QrCode className="w-4 h-4 text-[#1D4ED8]" />
            <h2 className="text-sm font-semibold text-slate-900">
              {gcashQr?.label || 'Scan to Pay (GCash)'}
            </h2>
          </div>

          {gcashQr?.dataUrl ? (
            <button
              type="button"
              onClick={() => setPreviewUrl(gcashQr.dataUrl)}
              className="mx-auto block w-full max-w-[260px] rounded-md overflow-hidden border border-slate-200 cursor-pointer"
            >
              <img
                src={gcashQr.dataUrl}
                alt={gcashQr.label || 'GCash Payment QR'}
                className="w-full h-auto block"
              />
            </button>
          ) : (
            <div className="min-h-[200px] bg-[#F7F8FA] border border-dashed border-slate-300 rounded-md flex flex-col items-center justify-center p-5 text-center gap-2">
              <QrCode className="w-8 h-8 text-slate-400" />
              <p className="text-xs text-slate-600">
                Organizer GCash QR will appear here once uploaded in Settings.
              </p>
            </div>
          )}

          <div className="bg-[#F7F8FA] border border-slate-200 rounded-md p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Jersey Price</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatPHP(settings.jerseyPrice + settings.siglakasFee)} / pc
              </span>
            </div>
          </div>

          {settings.paymentInstructions && (
            <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
              {settings.paymentInstructions}
            </p>
          )}
        </div>

        {/* Right: Sign-in Gate or Receipt Upload Form */}
        <div className="xl:col-span-8 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-base font-semibold text-slate-900">
                Submit Payment Receipt
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sign in with your Google account, upload your receipt screenshot, and note who the payment is for. Both your payment date and exact upload timestamp are recorded automatically.
              </p>
            </div>

            {!user || !user.emailVerified ? (
              <div className="py-8 flex flex-col items-center justify-center text-center gap-4">
                <div className="max-w-sm space-y-1.5">
                  <p className="text-sm font-semibold text-slate-900">
                    Sign in with Google to upload your receipt
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    We require Google Sign-In so every receipt is tied to a verified account and only you and the organizer can see your submitted email and screenshot.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={async () => {
                    setSigningIn(true);
                    try {
                      await onSignInGoogle();
                    } finally {
                      setSigningIn(false);
                    }
                  }}
                  className="inline-flex items-center gap-2.5 h-10 px-5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer disabled:opacity-60"
                >
                  <GoogleLogoIcon />
                  {signingIn ? 'Signing in...' : 'Sign in with Google'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {errorMsg && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                    {errorMsg}
                  </div>
                )}

                <div className="text-xs text-slate-500">
                  Signed in as{' '}
                  <span className="font-medium text-slate-900">{user.email}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      SURNAME *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={FIELD_LIMITS.surname}
                      value={surname}
                      onChange={(e) => setSurname(e.target.value)}
                      placeholder="DELA CRUZ"
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      First Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={FIELD_LIMITS.firstName}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Juan"
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={FIELD_LIMITS.contactEmail}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Date &amp; Time Paid *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={paidDateTime}
                      onChange={(e) => setPaidDateTime(e.target.value)}
                      className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Amount Paid (₱) *
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={FIELD_LIMITS.maxAmount}
                      step="any"
                      value={amountSubmitted}
                      onChange={(e) => setAmountSubmitted(e.target.value)}
                      placeholder="e.g. 450"
                      className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Payment Mode *
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) =>
                        setPaymentMethod(e.target.value as PaymentProofMethod)
                      }
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
                    >
                      <option value="GCASH">GCASH</option>
                      <option value="BANK">BANK</option>
                      <option value="CASH">CASH</option>
                      <option value="OTHER">OTHER</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Reference # (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.referenceNo}
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      placeholder="e.g. 1029384756"
                      className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Note — Para kanino itong bayad? *
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={FIELD_LIMITS.paidForNote}
                    value={paidForNote}
                    onChange={(e) => setPaidForNote(e.target.value)}
                    placeholder="e.g. Full payment for DELA CRUZ, Juan (#10 Black Main M) + partial for kapatid"
                    className="w-full p-3 text-sm bg-white border border-slate-300 rounded-md resize-y"
                  />
                </div>

                {/* Receipt Upload Dropzone */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Payment Receipt Screenshot *
                  </label>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  {receiptDataUrl ? (
                    <div className="flex flex-wrap items-center gap-4 p-3 bg-[#F7F8FA] border border-slate-200 rounded-md">
                      <button
                        type="button"
                        onClick={() => setPreviewUrl(receiptDataUrl)}
                        className="w-20 h-20 rounded border border-slate-200 overflow-hidden bg-white shrink-0 cursor-pointer"
                      >
                        <img
                          src={receiptDataUrl}
                          alt="Uploaded receipt preview"
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="flex-1 min-w-[160px] text-xs space-y-1">
                        <div className="font-medium text-slate-900">
                          Receipt image attached
                        </div>
                        <div className="text-slate-500">
                          Click thumbnail to preview before submitting.
                        </div>
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => fileRef.current?.click()}
                            className="text-[#1D4ED8] font-medium hover:underline cursor-pointer"
                          >
                            Replace
                          </button>
                          <button
                            type="button"
                            disabled={processingImg}
                            onClick={handlePasteButtonClick}
                            className="text-slate-700 font-medium hover:underline cursor-pointer disabled:opacity-50"
                          >
                            Paste new
                          </button>
                          <button
                            type="button"
                            onClick={() => setReceiptDataUrl('')}
                            className="text-red-600 font-medium hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={processingImg}
                        onClick={() => fileRef.current?.click()}
                        className="w-full py-6 px-4 border border-dashed border-slate-300 bg-[#F7F8FA] hover:bg-slate-100 rounded-md flex flex-col items-center justify-center gap-1.5 text-center transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <ImagePlus className="w-6 h-6 text-slate-500" />
                        <span className="text-xs font-medium text-slate-800">
                          {processingImg
                            ? 'Compressing image...'
                            : 'Click to upload or press Ctrl+V / Cmd+V to paste screenshot'}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          JPG, PNG, or WebP · Automatically compressed for fast upload
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={processingImg}
                        onClick={handlePasteButtonClick}
                        className="inline-flex items-center justify-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 text-[#1D4ED8]" />
                        Paste Image from Clipboard
                      </button>
                    </div>
                  )}
                </div>

                <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
                  <span className="text-[11px] text-slate-500">
                    Exact upload timestamp will be logged automatically.
                  </span>
                  <button
                    type="submit"
                    disabled={submitting || processingImg}
                    className="inline-flex items-center gap-2 h-10 px-5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4" />
                    {submitting ? 'Submitting...' : 'Submit Receipt'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* My Submitted Receipts */}
          {user && user.emailVerified && myProofs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  Your Uploaded Receipts ({myProofs.length})
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {myProofs.map((proof) => (
                  <div
                    key={proof.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center gap-4"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewUrl(proof.receiptDataUrl)}
                      className="w-16 h-16 rounded border border-slate-200 overflow-hidden bg-[#F7F8FA] shrink-0 cursor-pointer"
                    >
                      <img
                        src={proof.receiptDataUrl}
                        alt={`Receipt for ${proof.surname}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <div className="flex-1 min-w-0 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-slate-900">
                          {proof.surname}, {proof.firstName}
                        </span>
                        <span className="font-mono font-semibold text-emerald-700">
                          {formatPHP(proof.amountSubmitted)} · {proof.paymentMethod}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            proof.status === 'Approved'
                              ? 'text-emerald-700'
                              : proof.status === 'Rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {proof.status === 'Approved' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : proof.status === 'Rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          {proof.status}
                        </span>
                      </div>
                      <p className="text-slate-600">{proof.paidForNote}</p>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Paid: {proof.paidDateTime} · Uploaded: {formatReadableTimestamp(proof.uploadedAtMs)}
                      </div>
                      {proof.adminNote && (
                        <div className="text-[11px] text-slate-700">
                          Organizer note: {proof.adminNote}
                        </div>
                      )}
                    </div>
                    {proof.status === 'Pending Review' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteProof(proof.id);
                          onToast('Removed pending receipt submission');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer shrink-0 self-start sm:self-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Withdraw
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Image Preview Modal */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-lg overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                Image Preview
              </span>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#F7F8FA] flex items-center justify-center max-h-[80vh] overflow-auto">
              <img
                src={previewUrl}
                alt="Preview"
                className="max-h-[72vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
