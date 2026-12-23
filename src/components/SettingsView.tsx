import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  QrCode,
  RefreshCw,
  Shirt,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ComputedOrder,
  FIELD_LIMITS,
  PublicAsset,
  ReminderTemplateKey,
  SummaryStats,
  SupplierShare,
  WorkspaceSettings,
} from '../types';
import { OrderInput, generateSupplierCode } from '../hooks/useTallyStore';
import {
  GoogleSheetsSyncPanel,
  LinkedSheetConfig,
} from './GoogleSheetsSyncPanel';
import { compressImageFile } from '../utils/image';

interface SettingsViewProps {
  orders: ComputedOrder[];
  summary: SummaryStats;
  settings: WorkspaceSettings;
  gcashQr: PublicAsset | null;
  publicTallyNeedsSync: boolean;
  sheetsAccessToken: string | null;
  unsyncedSheetChanges: number;
  isAutoSyncing: boolean;
  sheetConfig: LinkedSheetConfig;
  onSheetConfigChange: (
    next: LinkedSheetConfig | ((prev: LinkedSheetConfig) => LinkedSheetConfig)
  ) => void;
  onConnectGoogle: () => Promise<string | null>;
  onTokenExpired: () => void;
  onAddOrdersBatch: (inputs: OrderInput[]) => Promise<number>;
  onPushedToSheet: () => void;
  onSyncAllPublicTally: () => Promise<number>;
  onSaveGcashQr: (label: string, dataUrl: string) => Promise<void>;
  onRemoveGcashQr: () => Promise<void>;
  supplierShare: SupplierShare | null;
  onSaveSupplierShare: (params: {
    code: string;
    label: string;
    enabled: boolean;
    previousCode?: string;
  }) => Promise<string>;
  onRevokeSupplierShare: (code: string) => Promise<void>;
  onPreviewSupplierView: () => void;
  onUpdateSettings: (
    patch: Partial<Omit<WorkspaceSettings, 'ownerId' | 'updatedAtMs'>>
  ) => Promise<void>;
  onToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  orders,
  summary,
  settings,
  gcashQr,
  publicTallyNeedsSync,
  sheetsAccessToken,
  unsyncedSheetChanges,
  isAutoSyncing,
  sheetConfig,
  onSheetConfigChange,
  onConnectGoogle,
  onTokenExpired,
  onAddOrdersBatch,
  onPushedToSheet,
  onSyncAllPublicTally,
  onSaveGcashQr,
  onRemoveGcashQr,
  supplierShare,
  onSaveSupplierShare,
  onRevokeSupplierShare,
  onPreviewSupplierView,
  onUpdateSettings,
  onToast,
}) => {
  const qrInputRef = useRef<HTMLInputElement>(null);

  const [guestCode, setGuestCode] = useState(
    () => supplierShare?.code || generateSupplierCode()
  );
  const [guestLabel, setGuestLabel] = useState(
    () => supplierShare?.label || 'Jersey Supplier Guest'
  );
  const [savingGuest, setSavingGuest] = useState(false);
  const [confirmRevokeGuest, setConfirmRevokeGuest] = useState(false);

  const [eventTitle, setEventTitle] = useState(settings.eventTitle);
  const [jerseyPrice, setJerseyPrice] = useState(String(settings.jerseyPrice));
  const [siglakasFee, setSiglakasFee] = useState(String(settings.siglakasFee));
  const [paymentInstructions, setPaymentInstructions] = useState(
    settings.paymentInstructions
  );
  const [defaultTemplateKey, setDefaultTemplateKey] =
    useState<ReminderTemplateKey>(settings.defaultTemplateKey);
  const [qrLabel, setQrLabel] = useState(gcashQr?.label || 'GCash InstaPay QR');
  const [savingPricing, setSavingPricing] = useState(false);
  const [savingReminders, setSavingReminders] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [syncingPublic, setSyncingPublic] = useState(false);

  useEffect(() => {
    setEventTitle(settings.eventTitle);
    setJerseyPrice(String(settings.jerseyPrice));
    setSiglakasFee(String(settings.siglakasFee));
    setPaymentInstructions(settings.paymentInstructions);
    setDefaultTemplateKey(settings.defaultTemplateKey);
  }, [settings]);

  useEffect(() => {
    if (gcashQr?.label) setQrLabel(gcashQr.label);
  }, [gcashQr?.label]);

  useEffect(() => {
    if (supplierShare) {
      setGuestCode(supplierShare.code);
      setGuestLabel(supplierShare.label);
    }
  }, [supplierShare?.code, supplierShare?.label]);

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPricing(true);
    try {
      await onUpdateSettings({
        eventTitle: eventTitle.trim() || 'Siglakas 2027',
        jerseyPrice: Math.max(1, parseFloat(jerseyPrice) || 380),
        siglakasFee: Math.max(0, parseFloat(siglakasFee) || 0),
      });
      onToast('Saved event title and pricing rules');
    } finally {
      setSavingPricing(false);
    }
  };

  const handleSaveReminders = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingReminders(true);
    try {
      await onUpdateSettings({
        paymentInstructions: paymentInstructions.trim(),
        defaultTemplateKey,
      });
      onToast('Saved payment instructions & default template');
    } finally {
      setSavingReminders(false);
    }
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingQr(true);
    try {
      const dataUrl = await compressImageFile(file, {
        maxDimension: 680,
        maxDataUrlChars: FIELD_LIMITS.maxDataUrlChars,
        initialQuality: 0.88,
        format: 'image/png',
      });
      await onSaveGcashQr(qrLabel.trim() || 'GCash InstaPay QR', dataUrl);
      onToast('Published GCash QR code to Home & Submit Payment pages');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to upload QR image');
    } finally {
      setUploadingQr(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Public Transparency Mirror Sync Banner */}
      {publicTallyNeedsSync && (
        <div className="bg-white border border-blue-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Publish Live Transparency Tally for Players
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Push your {orders.length} orders to the read-only public transparency ledger (no emails included) so other players can view the live tally.
            </p>
          </div>
          <button
            type="button"
            disabled={syncingPublic}
            onClick={async () => {
              setSyncingPublic(true);
              try {
                const count = await onSyncAllPublicTally();
                onToast(`Published ${count} rows to public transparency tally`);
              } finally {
                setSyncingPublic(false);
              }
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {syncingPublic ? 'Publishing...' : 'Publish Tally Now'}
          </button>
        </div>
      )}

      {/* Primary: Google Sheets Links & Real-Time Auto-Sync */}
      <GoogleSheetsSyncPanel
        accessToken={sheetsAccessToken}
        orders={orders}
        summary={summary}
        jerseyPrice={settings.jerseyPrice}
        siglakasFee={settings.siglakasFee}
        unsyncedCount={unsyncedSheetChanges}
        isAutoSyncing={isAutoSyncing}
        config={sheetConfig}
        onConfigChange={onSheetConfigChange}
        onConnectGoogle={onConnectGoogle}
        onTokenExpired={onTokenExpired}
        onAddOrdersBatch={onAddOrdersBatch}
        onPushedToSheet={onPushedToSheet}
        onToast={onToast}
      />

      {/* GCash Payment QR Manager */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-start gap-2.5">
            <QrCode className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Official GCash / InstaPay QR Code
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload your exact GCash QR image so every player sees it on the main page and the Submit Payment page.
              </p>
            </div>
          </div>
          {gcashQr && (
            <button
              type="button"
              onClick={async () => {
                await onRemoveGcashQr();
                onToast('Removed GCash QR image');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="w-36 h-36 bg-[#F7F8FA] border border-slate-200 rounded-md overflow-hidden flex items-center justify-center shrink-0">
            {gcashQr?.dataUrl ? (
              <img
                src={gcashQr.dataUrl}
                alt={gcashQr.label}
                className="w-full h-full object-contain"
              />
            ) : (
              <QrCode className="w-10 h-10 text-slate-300" />
            )}
          </div>

          <div className="flex-1 space-y-3 max-w-md">
            <div>
              <label
                htmlFor="settings-qr-label"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                QR Display Label
              </label>
              <input
                id="settings-qr-label"
                type="text"
                value={qrLabel}
                onChange={(e) => setQrLabel(e.target.value)}
                placeholder="GCash InstaPay QR"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md"
              />
            </div>

            <input
              ref={qrInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleQrFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingQr}
              onClick={() => qrInputRef.current?.click()}
              className="inline-flex items-center gap-2 h-9 px-4 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadingQr
                ? 'Uploading QR...'
                : gcashQr
                ? 'Replace GCash QR Image'
                : 'Upload GCash QR Image'}
            </button>
          </div>
        </div>
      </div>

      {/* Jersey Maker Guest Access (Zero Prices) */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-start gap-2.5">
            <Shirt className="w-5 h-5 text-slate-900 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Jersey Maker Guest Access (Pagawaan ng Jersey)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Share a private read-only list containing only names, jersey numbers, shirt types, and sizes — zero prices, balances, payments, or emails.
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-medium whitespace-nowrap shrink-0 ${
              supplierShare?.enabled ? 'text-emerald-700' : 'text-slate-400'
            }`}
          >
            {supplierShare?.enabled ? 'Guest Link Active' : 'Not Active'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="guest-label"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Guest Label
            </label>
            <input
              id="guest-label"
              type="text"
              value={guestLabel}
              onChange={(e) => setGuestLabel(e.target.value)}
              maxLength={100}
              placeholder="Jersey Supplier Guest"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label
              htmlFor="guest-code"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Guest Access Code (min 6 chars)
            </label>
            <div className="flex gap-2">
              <input
                id="guest-code"
                type="text"
                value={guestCode}
                onChange={(e) =>
                  setGuestCode(
                    e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '')
                  )
                }
                maxLength={64}
                placeholder="jersey-xxxxxx"
                className="flex-1 min-w-0 h-9 px-3 text-xs font-mono bg-[#F7F8FA] border border-slate-300 rounded-md"
              />
              <button
                type="button"
                onClick={() => setGuestCode(generateSupplierCode())}
                className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer shrink-0"
                title="Generate new random code"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                New
              </button>
            </div>
          </div>
        </div>

        {supplierShare?.enabled && (
          <div className="bg-[#F7F8FA] border border-slate-200 rounded-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-slate-700 truncate">
              {`${window.location.origin}/?guest=${supplierShare.code}`}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `${window.location.origin}/?guest=${supplierShare.code}`
                    );
                    onToast('Copied guest link for jersey maker');
                  } catch {
                    onToast('Copy the link shown above');
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Copy Link
              </button>
              <button
                type="button"
                onClick={onPreviewSupplierView}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
              >
                <Eye className="w-3 h-3" />
                Preview
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            {supplierShare &&
              (confirmRevokeGuest ? (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-red-700">Disable guest link?</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await onRevokeSupplierShare(supplierShare.code);
                      setConfirmRevokeGuest(false);
                      onToast('Guest link disabled and removed');
                    }}
                    className="font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRevokeGuest(false)}
                    className="text-slate-500 hover:underline cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmRevokeGuest(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Disable Guest Link
                </button>
              ))}
          </div>

          <button
            type="button"
            disabled={savingGuest || guestCode.trim().length < 6}
            onClick={async () => {
              setSavingGuest(true);
              try {
                await onSaveSupplierShare({
                  code: guestCode,
                  label: guestLabel.trim() || 'Jersey Supplier Guest',
                  enabled: true,
                  previousCode: supplierShare?.code,
                });
                onToast('Jersey maker guest link saved & synced (no prices)');
              } catch (err) {
                onToast(
                  err instanceof Error
                    ? err.message
                    : 'Failed to save guest link'
                );
              } finally {
                setSavingGuest(false);
              }
            }}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            {savingGuest
              ? 'Saving...'
              : supplierShare?.enabled
              ? 'Update & Sync Guest Link'
              : 'Enable Guest Link'}
          </button>
        </div>
      </div>

      {/* Secondary: Pricing Rules & Reminder Defaults */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <form
          onSubmit={handleSavePricing}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Pricing &amp; Event Rules
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Changing unit prices recalculates every order, balance, and synced sheet row immediately.
            </p>
          </div>

          <div>
            <label
              htmlFor="settings-event-title"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Event Title
            </label>
            <input
              id="settings-event-title"
              type="text"
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="Siglakas 2027"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="settings-jersey-price"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Price per Jersey (₱)
              </label>
              <input
                id="settings-jersey-price"
                type="number"
                min={1}
                step="any"
                value={jerseyPrice}
                onChange={(e) => setJerseyPrice(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label
                htmlFor="settings-siglakas-fee"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                One-Time Fee (₱)
              </label>
              <input
                id="settings-siglakas-fee"
                type="number"
                min={0}
                step="any"
                value={siglakasFee}
                onChange={(e) => setSiglakasFee(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              disabled={savingPricing}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-60"
            >
              <Check className="w-3.5 h-3.5" />
              {savingPricing ? 'Saving...' : 'Save Pricing'}
            </button>
          </div>
        </form>

        <form
          onSubmit={handleSaveReminders}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Reminder Defaults
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Payment instructions appended automatically to copied GC and direct reminder messages.
            </p>
          </div>

          <div>
            <label
              htmlFor="settings-template-key"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Default Message Tone
            </label>
            <select
              id="settings-template-key"
              value={defaultTemplateKey}
              onChange={(e) =>
                setDefaultTemplateKey(e.target.value as ReminderTemplateKey)
              }
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md"
            >
              <option value="taglish">Taglish (Friendly)</option>
              <option value="formal">Formal</option>
              <option value="short">Short</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-payment-instructions"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Payment Instructions (GCash / Bank / Meetup)
            </label>
            <textarea
              id="settings-payment-instructions"
              rows={3}
              value={paymentInstructions}
              onChange={(e) => setPaymentInstructions(e.target.value)}
              placeholder="e.g. GCash 09XX-XXX-XXXX (Name) or cash on training day"
              className="w-full p-3 text-xs bg-white border border-slate-300 rounded-md resize-y"
            />
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              disabled={savingReminders}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer disabled:opacity-60"
            >
              <Check className="w-3.5 h-3.5" />
              {savingReminders ? 'Saving...' : 'Save Instructions'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
