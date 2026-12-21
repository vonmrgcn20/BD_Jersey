import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ComputedOrder,
  ORDER_CATEGORIES,
  OrderCategory,
  SummaryStats,
} from '../types';
import { OrderInput } from '../hooks/useTallyStore';
import {
  SheetsApiError,
  SpreadsheetMeta,
  extractSpreadsheetId,
  fetchSheetValues,
  fetchSpreadsheetMeta,
  parseAuditSheetValues,
  parseFillUpSheetValues,
  writeAuditTallyToSheet,
} from '../services/googleSheets';
import { formatPHP, normalizeNameKey } from '../utils/calculations';

export interface LinkedSheetConfig {
  fillUpUrl: string;
  fillUpSpreadsheetId: string;
  fillUpTab: string;
  fillUpCategory: OrderCategory;
  tallyUrl: string;
  tallySpreadsheetId: string;
  tallyTab: string;
  lastFillUpSync: string;
  lastTallySync: string;
  autoSyncEnabled: boolean;
  autoPullFillUp: boolean;
  syncModel?: 'website_primary';
  dismissedFillUpNames?: string[];
}

export const EMPTY_SHEET_CONFIG: LinkedSheetConfig = {
  fillUpUrl: '',
  fillUpSpreadsheetId: '',
  fillUpTab: '',
  fillUpCategory: 'Volleyball - Women',
  tallyUrl: '',
  tallySpreadsheetId: '',
  tallyTab: '',
  lastFillUpSync: '',
  lastTallySync: '',
  autoSyncEnabled: false,
  autoPullFillUp: false,
  syncModel: 'website_primary',
  dismissedFillUpNames: [],
};

interface GoogleSheetsSyncPanelProps {
  accessToken: string | null;
  orders: ComputedOrder[];
  summary: SummaryStats;
  jerseyPrice: number;
  siglakasFee: number;
  unsyncedCount: number;
  isAutoSyncing?: boolean;
  config: LinkedSheetConfig;
  onConfigChange: (
    next: LinkedSheetConfig | ((prev: LinkedSheetConfig) => LinkedSheetConfig)
  ) => void;
  onConnectGoogle: () => Promise<string | null>;
  onTokenExpired: () => void;
  onAddOrdersBatch: (inputs: OrderInput[]) => Promise<number>;
  onPushedToSheet: () => void;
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

function pickPreferredTab(
  sheets: SpreadsheetMeta['sheets'],
  target: 'fillup' | 'tally'
): string {
  if (sheets.length === 0) return '';
  if (target === 'fillup') {
    const match = sheets.find((s) => /fill|form|order|pasabay/i.test(s.title));
    if (match) return match.title;
  } else {
    const match = sheets.find((s) => /audit|tally|payment|master/i.test(s.title));
    if (match) return match.title;
  }
  return sheets[0].title;
}

export const GoogleSheetsSyncPanel: React.FC<GoogleSheetsSyncPanelProps> = ({
  accessToken,
  orders,
  summary,
  jerseyPrice,
  siglakasFee,
  unsyncedCount,
  isAutoSyncing = false,
  config,
  onConfigChange,
  onConnectGoogle,
  onTokenExpired,
  onAddOrdersBatch,
  onPushedToSheet,
  onToast,
}) => {
  const [fillUpMeta, setFillUpMeta] = useState<SpreadsheetMeta | null>(null);
  const [tallyMeta, setTallyMeta] = useState<SpreadsheetMeta | null>(null);
  const [loadingFillUpMeta, setLoadingFillUpMeta] = useState(false);
  const [loadingTallyMeta, setLoadingTallyMeta] = useState(false);
  const [syncingFillUp, setSyncingFillUp] = useState(false);
  const [syncingTallyPull, setSyncingTallyPull] = useState(false);
  const [syncingTallyPush, setSyncingTallyPush] = useState(false);
  const [confirmPushOpen, setConfirmPushOpen] = useState(false);
  const [confirmAutoSyncOpen, setConfirmAutoSyncOpen] = useState(false);
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const lastLoadedFillUpIdRef = useRef<string>('');
  const lastLoadedTallyIdRef = useRef<string>('');

  const handleApiError = (err: unknown) => {
    if (err instanceof SheetsApiError && err.status === 401) {
      onTokenExpired();
      setErrorMsg('Google Sheets session expired. Please reconnect with Google.');
      return;
    }
    const msg = err instanceof Error ? err.message : 'Google Sheets request failed.';
    setErrorMsg(msg);
  };

  const loadMetaFor = async (
    target: 'fillup' | 'tally',
    rawUrl: string,
    token: string,
    silentInvalid = false
  ) => {
    const id = extractSpreadsheetId(rawUrl);
    if (!id) {
      if (!silentInvalid) {
        setErrorMsg('Please paste a valid Google Sheets URL or spreadsheet ID.');
      }
      return;
    }
    setErrorMsg(null);
    if (target === 'fillup') setLoadingFillUpMeta(true);
    else setLoadingTallyMeta(true);

    try {
      const meta = await fetchSpreadsheetMeta(id, token);
      const suggestedTab = pickPreferredTab(meta.sheets, target);
      if (target === 'fillup') {
        lastLoadedFillUpIdRef.current = id;
        setFillUpMeta(meta);
        onConfigChange((prev) => ({
          ...prev,
          fillUpUrl: rawUrl,
          fillUpSpreadsheetId: id,
          fillUpTab:
            prev.fillUpSpreadsheetId === id &&
            meta.sheets.some((s) => s.title === prev.fillUpTab)
              ? prev.fillUpTab
              : suggestedTab,
        }));
      } else {
        lastLoadedTallyIdRef.current = id;
        setTallyMeta(meta);
        onConfigChange((prev) => ({
          ...prev,
          tallyUrl: rawUrl,
          tallySpreadsheetId: id,
          tallyTab:
            prev.tallySpreadsheetId === id &&
            meta.sheets.some((s) => s.title === prev.tallyTab)
              ? prev.tallyTab
              : suggestedTab,
        }));
      }
      onToast(`Connected to "${meta.title}"`);
    } catch (err) {
      handleApiError(err);
    } finally {
      if (target === 'fillup') setLoadingFillUpMeta(false);
      else setLoadingTallyMeta(false);
    }
  };

  // Auto-load Fill-Up sheet tabs as soon as a valid Google Sheets link is pasted
  useEffect(() => {
    if (!accessToken) return;
    const id = extractSpreadsheetId(config.fillUpUrl);
    if (!id) {
      if (!config.fillUpUrl.trim()) {
        setFillUpMeta(null);
        lastLoadedFillUpIdRef.current = '';
      }
      return;
    }
    if (id === lastLoadedFillUpIdRef.current && fillUpMeta?.spreadsheetId === id) {
      return;
    }
    const timer = window.setTimeout(() => {
      void loadMetaFor('fillup', config.fillUpUrl, accessToken, true);
    }, 450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, config.fillUpUrl]);

  // Auto-load Audit Tally sheet tabs as soon as a valid Google Sheets link is pasted
  useEffect(() => {
    if (!accessToken) return;
    const id = extractSpreadsheetId(config.tallyUrl);
    if (!id) {
      if (!config.tallyUrl.trim()) {
        setTallyMeta(null);
        lastLoadedTallyIdRef.current = '';
      }
      return;
    }
    if (id === lastLoadedTallyIdRef.current && tallyMeta?.spreadsheetId === id) {
      return;
    }
    const timer = window.setTimeout(() => {
      void loadMetaFor('tally', config.tallyUrl, accessToken, true);
    }, 450);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, config.tallyUrl]);

  // Restore saved spreadsheet IDs when signing back in if URL was stored
  useEffect(() => {
    if (!accessToken) return;
    if (
      config.fillUpSpreadsheetId &&
      !config.fillUpUrl &&
      lastLoadedFillUpIdRef.current !== config.fillUpSpreadsheetId
    ) {
      void loadMetaFor('fillup', config.fillUpSpreadsheetId, accessToken, true);
    }
    if (
      config.tallySpreadsheetId &&
      !config.tallyUrl &&
      lastLoadedTallyIdRef.current !== config.tallySpreadsheetId
    ) {
      void loadMetaFor('tally', config.tallySpreadsheetId, accessToken, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  const handleConnect = async () => {
    setConnecting(true);
    setErrorMsg(null);
    try {
      await onConnectGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg(msg);
      }
    } finally {
      setConnecting(false);
    }
  };

  const handlePullFillUp = async () => {
    if (!accessToken || !config.fillUpSpreadsheetId || !config.fillUpTab) return;
    setSyncingFillUp(true);
    setErrorMsg(null);
    try {
      const values = await fetchSheetValues(
        config.fillUpSpreadsheetId,
        config.fillUpTab,
        accessToken
      );
      const parsed = parseFillUpSheetValues(values);
      const existingNames = new Set(
        orders.map((o) => normalizeNameKey(o.fullName))
      );
      const dismissedNames = new Set(config.dismissedFillUpNames || []);
      let skippedDismissed = 0;
      const newRows = parsed.filter((r) => {
        const key = normalizeNameKey(r.fullName);
        if (existingNames.has(key)) return false;
        if (dismissedNames.has(key)) {
          skippedDismissed += 1;
          return false;
        }
        return true;
      });

      const nowStr = new Date().toLocaleTimeString('en-PH', {
        hour: 'numeric',
        minute: '2-digit',
      });

      if (newRows.length === 0) {
        onConfigChange((prev) => ({
          ...prev,
          lastFillUpSync: nowStr,
        }));
        onToast(
          skippedDismissed > 0
            ? `Checked ${parsed.length} rows — skipped ${skippedDismissed} deleted on website`
            : `Checked ${parsed.length} rows — no new fill-up entries to import`
        );
        return;
      }

      const inputs: OrderInput[] = newRows.map((r) => ({
        category: config.fillUpCategory,
        fullName: r.fullName,
        jerseyNumber: r.jerseyNumber,
        isCaptain: false,
        isFaculty: /FACULTY|COLLAR/i.test(r.notes),
        orderDetails: r.orderDetails,
        qty: r.qty,
        hasSiglakasFee:
          r.qty > 0 && config.fillUpCategory !== 'Magpapasabay / Others',
        amountPaid: 0,
        datePaid: '',
        paymentMethod: '',
        transferredStatus: '',
        notes: r.notes,
        source: 'fillup_sheet',
        isSyncedFromFillUp: true,
        auditFlag: '',
        contactEmail: '',
      }));

      const added = await onAddOrdersBatch(inputs);
      onConfigChange((prev) => ({
        ...prev,
        lastFillUpSync: nowStr,
      }));
      onToast(`Synced ${added} new entries from "${config.fillUpTab}"`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setSyncingFillUp(false);
    }
  };

  const handlePullTally = async () => {
    if (!accessToken || !config.tallySpreadsheetId || !config.tallyTab) return;
    setSyncingTallyPull(true);
    setErrorMsg(null);
    try {
      const values = await fetchSheetValues(
        config.tallySpreadsheetId,
        config.tallyTab,
        accessToken
      );
      const parsed = parseAuditSheetValues(values, 'sync');
      const existingNames = new Set(
        orders.map((o) => normalizeNameKey(o.fullName))
      );
      const dismissedNames = new Set(config.dismissedFillUpNames || []);
      const newRows = parsed.filter((r) => {
        const key = normalizeNameKey(r.fullName);
        return !existingNames.has(key) && !dismissedNames.has(key);
      });

      if (newRows.length === 0) {
        onToast(
          `Checked ${parsed.length} tally rows — all active players are already synced`
        );
        return;
      }

      const added = await onAddOrdersBatch(
        newRows.map((r) => ({
          category: r.category,
          fullName: r.fullName,
          jerseyNumber: r.jerseyNumber,
          isCaptain: r.isCaptain,
          isFaculty: r.isFaculty,
          orderDetails: r.orderDetails,
          qty: r.qty,
          hasSiglakasFee: r.hasSiglakasFee,
          amountPaid: r.amountPaid,
          datePaid: r.datePaid,
          paymentMethod: r.paymentMethod,
          transferredStatus: r.transferredStatus,
          notes: r.notes,
          source: r.source,
          isSyncedFromFillUp: r.isSyncedFromFillUp,
          auditFlag: r.auditFlag,
          contactEmail: r.contactEmail,
        }))
      );
      onConfigChange((prev) => ({
        ...prev,
        lastTallySync: new Date().toLocaleTimeString('en-PH', {
          hour: 'numeric',
          minute: '2-digit',
        }),
      }));
      onToast(`Imported ${added} missing rows from "${config.tallyTab}"`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setSyncingTallyPull(false);
    }
  };

  const handleConfirmPushTally = async () => {
    if (!accessToken || !config.tallySpreadsheetId || !config.tallyTab) return;
    setSyncingTallyPush(true);
    setConfirmPushOpen(false);
    setErrorMsg(null);
    try {
      const count = await writeAuditTallyToSheet(
        config.tallySpreadsheetId,
        config.tallyTab,
        orders,
        jerseyPrice,
        siglakasFee,
        accessToken
      );
      onConfigChange((prev) => ({
        ...prev,
        lastTallySync: new Date().toLocaleTimeString('en-PH', {
          hour: 'numeric',
          minute: '2-digit',
        }),
      }));
      onPushedToSheet();
      onToast(`Updated ${count} rows in Google Sheet tab "${config.tallyTab}"`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setSyncingTallyPush(false);
    }
  };

  const handleDisconnectAll = () => {
    lastLoadedFillUpIdRef.current = '';
    lastLoadedTallyIdRef.current = '';
    setFillUpMeta(null);
    setTallyMeta(null);
    setConfirmDisconnectOpen(false);
    onConfigChange(EMPTY_SHEET_CONFIG);
    onToast('Removed linked Google Sheet URLs');
  };

  const hasAnyLink = Boolean(
    config.fillUpUrl.trim() ||
      config.tallyUrl.trim() ||
      config.fillUpSpreadsheetId ||
      config.tallySpreadsheetId
  );

  const hasReadyTab = Boolean(config.tallyTab || config.fillUpTab);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-2.5">
          <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Google Sheets Backup Sync
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              This website is your primary Audit Tally and Fill-Up Form. Linked Google Sheets stay updated in real time as a one-way backup — every add, edit, payment update, and delete mirrors automatically.
            </p>
          </div>
        </div>

        {!accessToken ? (
          <button
            type="button"
            disabled={connecting}
            onClick={handleConnect}
            className="inline-flex items-center gap-2.5 h-9 px-4 bg-white border border-slate-300 rounded-md text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <GoogleLogoIcon />
            {connecting ? 'Connecting...' : 'Sign in with Google'}
          </button>
        ) : (
          <span className="text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
            Google Sheets Connected
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-700 hover:text-red-900 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Link inputs remain editable even before signing in so the user can paste links right away */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Jersey Fill-Up Form Sheet */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="gsheet-fillup-url"
              className="text-xs font-semibold text-slate-900"
            >
              1. Fill-Up Form Google Sheet Link
            </label>
            {config.lastFillUpSync && (
              <span className="text-[11px] font-mono text-slate-400">
                Synced {config.lastFillUpSync}
              </span>
            )}
          </div>

          <div className="flex gap-2">
            <input
              id="gsheet-fillup-url"
              type="url"
              value={config.fillUpUrl}
              onChange={(e) => {
                const val = e.target.value;
                const parsedId = extractSpreadsheetId(val);
                onConfigChange((prev) => ({
                  ...prev,
                  fillUpUrl: val,
                  fillUpSpreadsheetId: parsedId || '',
                  ...(parsedId !== prev.fillUpSpreadsheetId
                    ? { fillUpTab: '' }
                    : {}),
                }));
              }}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="flex-1 min-w-0 h-10 px-3 text-xs bg-[#F7F8FA] border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
            {accessToken && (
              <button
                type="button"
                disabled={loadingFillUpMeta || !config.fillUpUrl.trim()}
                onClick={() =>
                  loadMetaFor('fillup', config.fillUpUrl, accessToken)
                }
                className="inline-flex items-center gap-1 h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                {loadingFillUpMeta ? 'Loading...' : 'Reload Tabs'}
              </button>
            )}
          </div>

          {!config.fillUpUrl.trim() && (
            <p className="text-[11px] text-slate-500">
              Backup mirror for Fill-Up entries — adding, editing, or deleting on this website updates this sheet automatically.
            </p>
          )}

          {config.fillUpUrl.trim() && !extractSpreadsheetId(config.fillUpUrl) && (
            <p className="text-[11px] text-amber-700">
              That does not look like a Google Sheets link or spreadsheet ID yet.
            </p>
          )}

          {accessToken && fillUpMeta && (
            <div className="space-y-2.5 pt-1">
              <div className="text-[11px] text-slate-500 truncate">
                Connected file:{' '}
                <span className="font-medium text-slate-900">
                  {fillUpMeta.title}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={config.fillUpTab}
                  onChange={(e) =>
                    onConfigChange((prev) => ({
                      ...prev,
                      fillUpTab: e.target.value,
                    }))
                  }
                  aria-label="Fill-Up sheet tab"
                  className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {fillUpMeta.sheets.map((s) => (
                    <option key={s.sheetId} value={s.title}>
                      Tab: {s.title}
                    </option>
                  ))}
                </select>
                <select
                  value={config.fillUpCategory}
                  onChange={(e) =>
                    onConfigChange((prev) => ({
                      ...prev,
                      fillUpCategory: e.target.value as OrderCategory,
                    }))
                  }
                  aria-label="Default category for pulled fill-up rows"
                  className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {ORDER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={syncingFillUp || !config.fillUpTab}
                onClick={handlePullFillUp}
                className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer disabled:opacity-50"
              >
                {syncingFillUp ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                )}
                {syncingFillUp
                  ? 'Checking Fill-Up Rows...'
                  : 'Manual Import from Fill-Up Sheet'}
              </button>
            </div>
          )}
        </div>

        {/* 2. Payment Audit Tally Sheet */}
        <div className="space-y-3 lg:pl-6 lg:border-l lg:border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="gsheet-tally-url"
              className="text-xs font-semibold text-slate-900"
            >
              2. Payment Audit Tally Google Sheet Link
            </label>
            {config.lastTallySync && (
              <span className="text-[11px] font-mono text-slate-400">
                Synced {config.lastTallySync}
              </span>
            )}
          </div>

          <div className="flex gap-2">
            <input
              id="gsheet-tally-url"
              type="url"
              value={config.tallyUrl}
              onChange={(e) => {
                const val = e.target.value;
                const parsedId = extractSpreadsheetId(val);
                onConfigChange((prev) => ({
                  ...prev,
                  tallyUrl: val,
                  tallySpreadsheetId: parsedId || '',
                  ...(parsedId !== prev.tallySpreadsheetId
                    ? { tallyTab: '' }
                    : {}),
                }));
              }}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="flex-1 min-w-0 h-10 px-3 text-xs bg-[#F7F8FA] border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
            {accessToken && (
              <button
                type="button"
                disabled={loadingTallyMeta || !config.tallyUrl.trim()}
                onClick={() =>
                  loadMetaFor('tally', config.tallyUrl, accessToken)
                }
                className="inline-flex items-center gap-1 h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                {loadingTallyMeta ? 'Loading...' : 'Reload Tabs'}
              </button>
            )}
          </div>

          {!config.tallyUrl.trim() && (
            <p className="text-[11px] text-slate-500">
              Backup mirror updated automatically whenever you log payments, edit amounts (e.g. ₱850 to ₱830), add orders, or delete rows.
            </p>
          )}

          {config.tallyUrl.trim() && !extractSpreadsheetId(config.tallyUrl) && (
            <p className="text-[11px] text-amber-700">
              That does not look like a Google Sheets link or spreadsheet ID yet.
            </p>
          )}

          {accessToken && tallyMeta && (
            <div className="space-y-2.5 pt-1">
              <div className="text-[11px] text-slate-500 truncate">
                Connected file:{' '}
                <span className="font-medium text-slate-900">
                  {tallyMeta.title}
                </span>
              </div>
              <select
                value={config.tallyTab}
                onChange={(e) =>
                  onConfigChange((prev) => ({
                    ...prev,
                    tallyTab: e.target.value,
                  }))
                }
                aria-label="Audit Tally sheet tab"
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                {tallyMeta.sheets.map((s) => (
                  <option key={s.sheetId} value={s.title}>
                    Tab: {s.title}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={syncingTallyPull || !config.tallyTab}
                  onClick={handlePullTally}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer disabled:opacity-50"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  {syncingTallyPull ? 'Pulling...' : 'Pull Missing'}
                </button>
                <button
                  type="button"
                  disabled={syncingTallyPush || !config.tallyTab}
                  onClick={() => setConfirmPushOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer disabled:opacity-50"
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                  {syncingTallyPush
                    ? 'Updating...'
                    : unsyncedCount > 0
                    ? `Push Updates (${unsyncedCount})`
                    : 'Push Tally to Sheet'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Helpful prompt when links are pasted while signed out */}
      {!accessToken && (
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-600 leading-relaxed">
            {hasAnyLink
              ? 'Your Google Sheet links are saved here. Sign in with Google to auto-load your sheet tabs and enable real-time sync.'
              : 'You can paste your links now or sign in with Google first. Your Google session token stays strictly in memory while this tab is open.'}
          </p>
          <button
            type="button"
            disabled={connecting}
            onClick={handleConnect}
            className="inline-flex items-center justify-center gap-2 h-9 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {connecting ? 'Connecting...' : 'Sign in & Load Tabs'}
          </button>
        </div>
      )}

      {/* One-click activation prompt once tabs are detected and auto-sync isn't turned on yet */}
      {accessToken && hasReadyTab && !config.autoSyncEnabled && (
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-700">
            <span className="font-semibold text-slate-900">
              Ready for automatic sync.
            </span>{' '}
            Enable real-time auto-sync so every new order, &ldquo;magpasabay&rdquo;, and payment edit reflects directly in your linked Google Sheet tabs.
          </div>
          <button
            type="button"
            onClick={() => setConfirmAutoSyncOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <Check className="w-3.5 h-3.5" />
            Turn On Auto-Sync
          </button>
        </div>
      )}

      {/* Real-Time Auto-Sync Toggle Bar */}
      {accessToken && hasReadyTab && (
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoSyncEnabled}
                onChange={(e) => {
                  if (e.target.checked) {
                    setConfirmAutoSyncOpen(true);
                  } else {
                    onConfigChange((prev) => ({
                      ...prev,
                      autoSyncEnabled: false,
                      autoPullFillUp: false,
                    }));
                    onToast('Real-time backup sync paused');
                  }
                }}
                className="rounded border-slate-300 text-emerald-700"
              />
              Auto-backup website changes to Google Sheets (one-way)
            </label>
            <p className="text-[11px] text-slate-500 pl-6">
              Website is primary — deleted rows are removed from both sheets and never pulled back automatically.
            </p>
          </div>

          <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            {isAutoSyncing
              ? 'Backing up to Google Sheets...'
              : config.autoSyncEnabled
              ? `Backup sync active${config.lastTallySync ? ` · Last synced ${config.lastTallySync}` : ''}`
              : 'Manual backup mode'}
          </div>
        </div>
      )}

      {/* Footer Disconnect Action */}
      {hasAnyLink && (
        <div className="pt-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={() => setConfirmDisconnectOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-700 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove saved sheet links
          </button>
        </div>
      )}

      {/* Confirmation Modal to enable Real-Time Auto-Sync */}
      {confirmAutoSyncOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
          onClick={() => setConfirmAutoSyncOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h4 className="text-base font-semibold text-slate-900">
                Enable One-Way Backup Sync?
              </h4>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                This website stays your single source of truth. Every time you add an order, update a payment amount (for example, ₱850 to ₱830), edit details, or delete a row, your linked Google Sheets update right away as backup:
              </p>
            </div>
            <div className="bg-[#F7F8FA] border border-slate-200 rounded-md p-3.5 text-xs space-y-1.5">
              {config.tallyTab && (
                <div>
                  <span className="text-slate-500">Audit Tally backup tab: </span>
                  <span className="font-mono font-medium text-slate-900">
                    "{config.tallyTab}"
                  </span>{' '}
                  <span className="text-slate-500">(mirrors A1:O{orders.length + 2})</span>
                </div>
              )}
              {config.fillUpTab && (
                <div>
                  <span className="text-slate-500">Fill-Up backup tab: </span>
                  <span className="font-mono font-medium text-slate-900">
                    "{config.fillUpTab}"
                  </span>{' '}
                  <span className="text-slate-500">(adds, updates, and deletes rows)</span>
                </div>
              )}
              <div className="text-[11px] text-slate-500 pt-1">
                Automatic pulling from Google Sheets stays OFF so deleted test entries never return.
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAutoSyncOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onConfigChange((prev) => ({
                    ...prev,
                    syncModel: 'website_primary',
                    autoSyncEnabled: true,
                    autoPullFillUp: false,
                  }));
                  setConfirmAutoSyncOpen(false);
                  onToast('One-way Google Sheets backup sync enabled');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Enable Backup Sync
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Confirmation Modal before overwriting/mutating user's Google Sheet */}
      {confirmPushOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
          onClick={() => setConfirmPushOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h4 className="text-base font-semibold text-slate-900">
                Update Google Sheet?
              </h4>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                This will overwrite cells <span className="font-mono">A1:O{orders.length + 2}</span> in tab{' '}
                <span className="font-semibold text-slate-900">"{config.tallyTab}"</span> of{' '}
                <span className="font-semibold text-slate-900">
                  "{tallyMeta?.title || config.tallySpreadsheetId}"
                </span>{' '}
                with your latest live tally:
              </p>
            </div>

            <div className="bg-[#F7F8FA] border border-slate-200 rounded-md p-3.5 text-xs space-y-1.5 font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">Orders / Jerseys</span>
                <span className="text-slate-900 font-medium">
                  {orders.length} rows · {summary.totalJerseys} pcs
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">Total Paid</span>
                <span className="text-emerald-700 font-medium">
                  {formatPHP(summary.totalPaid)} ({summary.collectionPct.toFixed(1)}%)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans text-slate-600">Pending Balance</span>
                <span className="text-red-700 font-medium">
                  {formatPHP(summary.totalBalance)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmPushOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPushTally}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Confirm & Update Sheet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Disconnect Modal */}
      {confirmDisconnectOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
          onClick={() => setConfirmDisconnectOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h4 className="text-base font-semibold text-slate-900">
                Remove Saved Google Sheet Links?
              </h4>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                This will unlink both URLs from this browser and pause auto-sync. Your data in this website and in Google Sheets will not be deleted.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDisconnectOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDisconnectAll}
                className="px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md cursor-pointer"
              >
                Remove Links
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
