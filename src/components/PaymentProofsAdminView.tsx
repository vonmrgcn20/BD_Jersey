import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Trash2,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { ComputedOrder, PaymentProof, PaymentProofStatus } from '../types';
import { formatPHP, normalizeNameKey } from '../utils/calculations';

interface PaymentProofsAdminViewProps {
  proofs: PaymentProof[];
  orders: ComputedOrder[];
  onReviewProof: (params: {
    proof: PaymentProof;
    status: PaymentProofStatus;
    adminNote: string;
    matchedOrderId: string;
    applyToOrder: boolean;
  }) => Promise<void>;
  onDeleteProof: (proofId: string) => Promise<void>;
  onToast: (msg: string) => void;
}

type FilterStatus = 'All' | PaymentProofStatus;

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

function suggestOrderMatch(
  proof: PaymentProof,
  orders: ComputedOrder[]
): string {
  const fullKey = normalizeNameKey(`${proof.surname}, ${proof.firstName}`);
  const surnameKey = normalizeNameKey(proof.surname);
  const exact = orders.find((o) => normalizeNameKey(o.fullName) === fullKey);
  if (exact) return exact.id;
  if (surnameKey.length >= 3) {
    const partial = orders.find((o) =>
      normalizeNameKey(o.fullName).includes(surnameKey)
    );
    if (partial) return partial.id;
  }
  return '';
}

export const PaymentProofsAdminView: React.FC<PaymentProofsAdminViewProps> = ({
  proofs,
  orders,
  onReviewProof,
  onDeleteProof,
  onToast,
}) => {
  const [filter, setFilter] = useState<FilterStatus>('Pending Review');
  const [zoomProof, setZoomProof] = useState<PaymentProof | null>(null);
  const [selectedOrderByProof, setSelectedOrderByProof] = useState<
    Record<string, string>
  >({});
  const [noteByProof, setNoteByProof] = useState<Record<string, string>>({});
  const [applyByProof, setApplyByProof] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'All') return proofs;
    return proofs.filter((p) => p.status === filter);
  }, [proofs, filter]);

  const counts = useMemo(
    () => ({
      All: proofs.length,
      'Pending Review': proofs.filter((p) => p.status === 'Pending Review').length,
      Approved: proofs.filter((p) => p.status === 'Approved').length,
      Rejected: proofs.filter((p) => p.status === 'Rejected').length,
    }),
    [proofs]
  );

  const sortedOrders = useMemo(
    () => [...orders].sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [orders]
  );

  return (
    <div className="space-y-5">
      {/* Status Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto">
          {(['Pending Review', 'Approved', 'Rejected', 'All'] as FilterStatus[]).map(
            (tab) => {
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}{' '}
                  <span
                    className={`font-mono tabular-nums ml-1 ${
                      active ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {counts[tab]}
                  </span>
                </button>
              );
            }
          )}
        </div>
        <div className="text-xs text-slate-500">
          Approving with a matched order automatically updates the live tally &amp; Google Sheet.
        </div>
      </div>

      {/* Proof Cards */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            No {filter === 'All' ? '' : filter.toLowerCase()} receipt submissions
          </p>
          <p className="text-xs text-slate-500 mt-1">
            When players sign in with Google and upload a payment receipt, it will appear here with the exact date and upload time.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((proof) => {
            const matchedOrderId =
              selectedOrderByProof[proof.id] ??
              (proof.matchedOrderId || suggestOrderMatch(proof, orders));
            const adminNote = noteByProof[proof.id] ?? proof.adminNote;
            const applyToOrder = applyByProof[proof.id] ?? true;
            const matchedOrder = orders.find((o) => o.id === matchedOrderId);
            const isBusy = busyId === proof.id;

            return (
              <div
                key={proof.id}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row gap-5"
              >
                {/* Receipt Thumbnail */}
                <button
                  type="button"
                  onClick={() => setZoomProof(proof)}
                  className="relative group w-full lg:w-44 h-48 lg:h-44 rounded-md overflow-hidden border border-slate-200 bg-[#F7F8FA] shrink-0 cursor-pointer"
                >
                  <img
                    src={proof.receiptDataUrl}
                    alt={`Receipt by ${proof.surname}, ${proof.firstName}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-900 bg-white/90 rounded">
                    <ZoomIn className="w-3 h-3" />
                    Zoom
                  </span>
                </button>

                {/* Submission Details */}
                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {proof.surname}, {proof.firstName}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium ${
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
                      <div className="text-xs text-slate-500 mt-0.5">
                        Email: <span className="text-slate-800">{proof.email}</span>
                        {proof.submitterGoogleEmail !== proof.email && (
                          <span> · Google: {proof.submitterGoogleEmail}</span>
                        )}
                      </div>
                    </div>

                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-lg font-bold text-emerald-700">
                        {formatPHP(proof.amountSubmitted)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {proof.paymentMethod}
                        {proof.referenceNo ? ` · Ref ${proof.referenceNo}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="bg-[#F7F8FA] border border-slate-200 rounded-md px-3.5 py-2.5 text-xs space-y-1">
                    <div>
                      <span className="text-slate-500">Note (para kanino): </span>
                      <span className="text-slate-900 font-medium">
                        {proof.paidForNote}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-[11px] text-slate-600">
                      Paid: {proof.paidDateTime} · Uploaded: {formatReadableTimestamp(proof.uploadedAtMs)}
                    </div>
                  </div>

                  {/* Admin Controls */}
                  {proof.status === 'Pending Review' ? (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Match to Order in Audit Tally
                          </label>
                          <select
                            value={matchedOrderId}
                            onChange={(e) =>
                              setSelectedOrderByProof((prev) => ({
                                ...prev,
                                [proof.id]: e.target.value,
                              }))
                            }
                            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                          >
                            <option value="">— No order linked —</option>
                            {sortedOrders.map((o) => (
                              <option key={o.id} value={o.id}>
                                #{o.seq} {o.fullName} · Bal {formatPHP(o.balance)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Organizer Note (optional)
                          </label>
                          <input
                            type="text"
                            value={adminNote}
                            onChange={(e) =>
                              setNoteByProof((prev) => ({
                                ...prev,
                                [proof.id]: e.target.value,
                              }))
                            }
                            placeholder="e.g. Verified in GCash history"
                            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                          />
                        </div>
                      </div>

                      {matchedOrder && (
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applyToOrder}
                            onChange={(e) =>
                              setApplyByProof((prev) => ({
                                ...prev,
                                [proof.id]: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-300 text-emerald-700"
                          />
                          Record separate{' '}
                          <span className="font-semibold text-slate-900">
                            {proof.paymentMethod}
                          </span>{' '}
                          payment of {formatPHP(proof.amountSubmitted)} for{' '}
                          <span className="font-semibold text-slate-900">
                            {matchedOrder.fullName}
                          </span>{' '}
                          (keeps previous payments separate · new total:{' '}
                          <span className="font-mono font-semibold text-emerald-700">
                            {formatPHP(
                              matchedOrder.amountPaid + proof.amountSubmitted
                            )}
                          </span>
                          )
                        </label>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(proof.id);
                              try {
                                await onReviewProof({
                                  proof,
                                  status: 'Approved',
                                  adminNote,
                                  matchedOrderId,
                                  applyToOrder: Boolean(
                                    matchedOrder && applyToOrder
                                  ),
                                });
                                onToast(
                                  matchedOrder && applyToOrder
                                    ? `Approved & added ${formatPHP(
                                        proof.amountSubmitted
                                      )} to ${matchedOrder.fullName}`
                                    : 'Receipt approved'
                                );
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve{matchedOrder && applyToOrder ? ' & Apply Payment' : ''}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(proof.id);
                              try {
                                await onReviewProof({
                                  proof,
                                  status: 'Rejected',
                                  adminNote,
                                  matchedOrderId: '',
                                  applyToOrder: false,
                                });
                                onToast('Receipt marked as Rejected');
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md cursor-pointer disabled:opacity-60"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(proof.id);
                            try {
                              await onDeleteProof(proof.id);
                              onToast('Deleted receipt submission');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                      <div>
                        {proof.adminNote && (
                          <span>Note: {proof.adminNote}</span>
                        )}
                        {matchedOrder && (
                          <span>
                            {proof.adminNote ? ' · ' : ''}Linked to #{matchedOrder.seq}{' '}
                            {matchedOrder.fullName}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(proof.id);
                          try {
                            await onDeleteProof(proof.id);
                            onToast('Deleted receipt submission');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Zoom Modal */}
      {zoomProof && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setZoomProof(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-white rounded-lg overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-900">
                {zoomProof.surname}, {zoomProof.firstName} ·{' '}
                <span className="font-mono text-emerald-700">
                  {formatPHP(zoomProof.amountSubmitted)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setZoomProof(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#F7F8FA] flex items-center justify-center max-h-[82vh] overflow-auto">
              <img
                src={zoomProof.receiptDataUrl}
                alt="Receipt full view"
                className="max-h-[75vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
