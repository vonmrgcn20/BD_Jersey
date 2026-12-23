import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpFromLine,
  BarChart3,
  Bell,
  Check,
  ClipboardList,
  Cloud,
  Download,
  FileSpreadsheet,
  Home,
  LogOut,
  Menu,
  Plus,
  ReceiptText,
  Settings,
  ShieldCheck,
  Shirt,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { ComputedOrder, SupplierShare } from './types';
import { OrderInput, useTallyStore } from './hooks/useTallyStore';
import { exportAuditCsv } from './utils/csv';
import { formatPHP, normalizeNameKey } from './utils/calculations';
import { HomeShowcaseView } from './components/HomeShowcaseView';
import { AuditTallyView } from './components/AuditTallyView';
import { SubmitPaymentView } from './components/SubmitPaymentView';
import { PaymentProofsAdminView } from './components/PaymentProofsAdminView';
import { FillUpFormView } from './components/FillUpFormView';
import { RemindersView } from './components/RemindersView';
import { SummaryView } from './components/SummaryView';
import { CashflowView } from './components/CashflowView';
import { SupplierRosterView } from './components/SupplierRosterView';
import { SettingsView } from './components/SettingsView';
import { OrderDrawer } from './components/OrderDrawer';
import {
  EMPTY_SHEET_CONFIG,
  LinkedSheetConfig,
} from './components/GoogleSheetsSyncPanel';
import {
  SheetsApiError,
  appendFillUpRowToSheet,
  removeFillUpRowByName,
  updateFillUpRowByName,
  writeAuditTallyToSheet,
} from './services/googleSheets';

type NavView =
  | 'home'
  | 'tally'
  | 'pay'
  | 'summary'
  | 'cashflow'
  | 'fillup'
  | 'proofs'
  | 'reminders'
  | 'settings';

const ADMIN_ONLY_VIEWS: NavView[] = [
  'cashflow',
  'fillup',
  'proofs',
  'reminders',
  'settings',
];

const SHEET_CONFIG_STORAGE_PREFIX = 'siglakas_linked_sheets_';

function loadSheetConfig(uid: string | undefined): LinkedSheetConfig {
  const storageKey = `${SHEET_CONFIG_STORAGE_PREFIX}${uid || 'local'}`;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return EMPTY_SHEET_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LinkedSheetConfig>;
    const migrated: LinkedSheetConfig = {
      ...EMPTY_SHEET_CONFIG,
      ...parsed,
      dismissedFillUpNames: Array.isArray(parsed.dismissedFillUpNames)
        ? parsed.dismissedFillUpNames
        : [],
    };
    // One-time migration: website is now primary, so disable legacy 30s auto-pull
    if (parsed.syncModel !== 'website_primary' || migrated.autoPullFillUp) {
      migrated.syncModel = 'website_primary';
      migrated.autoPullFillUp = false;
      localStorage.setItem(storageKey, JSON.stringify(migrated));
    }
    return migrated;
  } catch {
    return EMPTY_SHEET_CONFIG;
  }
}

export default function App() {
  const store = useTallyStore();
  const [activeView, setActiveView] = useState<NavView>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<ComputedOrder | null>(null);

  const [sheetConfig, setSheetConfig] = useState<LinkedSheetConfig>(() =>
    loadSheetConfig(undefined)
  );
  const [confirmQuickPush, setConfirmQuickPush] = useState(false);
  const [quickPushing, setQuickPushing] = useState(false);
  const [isAutoSyncing, setIsAutoSyncing] = useState(false);

  // Jersey maker guest mode (zero prices)
  const [activeGuestShare, setActiveGuestShare] = useState<SupplierShare | null>(
    null
  );
  const [guestLoading, setGuestLoading] = useState(false);
  const [guestModalOpen, setGuestModalOpen] = useState(false);
  const [guestCodeInput, setGuestCodeInput] = useState('');
  const [guestError, setGuestError] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  const ordersRef = useRef(store.orders);
  const settingsRef = useRef(store.settings);
  const sheetConfigRef = useRef(sheetConfig);
  ordersRef.current = store.orders;
  settingsRef.current = store.settings;
  sheetConfigRef.current = sheetConfig;

  const migratedLocalToCloudRef = useRef(false);

  useEffect(() => {
    setSheetConfig(loadSheetConfig(store.user?.uid));
    migratedLocalToCloudRef.current = false;
  }, [store.user?.uid]);

  // Hydrate Google Sheets backup config from admin's Firestore account (cross-device!)
  useEffect(() => {
    if (!store.isAdminUser || !store.sheetBackupLoaded) return;

    if (store.sheetBackupConfig) {
      const merged: LinkedSheetConfig = {
        ...EMPTY_SHEET_CONFIG,
        ...store.sheetBackupConfig,
        syncModel: 'website_primary',
        autoPullFillUp: false,
      };
      setSheetConfig(merged);
      sheetConfigRef.current = merged;
      try {
        localStorage.setItem(
          `${SHEET_CONFIG_STORAGE_PREFIX}${store.user?.uid || 'local'}`,
          JSON.stringify(merged)
        );
      } catch {
        // Ignore storage errors
      }
      return;
    }

    // One-time migration: push existing local browser sheet links up to the admin's cloud account
    const localCfg = sheetConfigRef.current;
    const hasLocalLinks = Boolean(
      localCfg.fillUpUrl.trim() ||
        localCfg.tallyUrl.trim() ||
        localCfg.fillUpSpreadsheetId ||
        localCfg.tallySpreadsheetId
    );
    if (hasLocalLinks && !migratedLocalToCloudRef.current) {
      migratedLocalToCloudRef.current = true;
      void store.saveSheetBackupConfig({
        fillUpUrl: localCfg.fillUpUrl,
        fillUpSpreadsheetId: localCfg.fillUpSpreadsheetId,
        fillUpTab: localCfg.fillUpTab,
        fillUpCategory: localCfg.fillUpCategory,
        tallyUrl: localCfg.tallyUrl,
        tallySpreadsheetId: localCfg.tallySpreadsheetId,
        tallyTab: localCfg.tallyTab,
        lastFillUpSync: localCfg.lastFillUpSync,
        lastTallySync: localCfg.lastTallySync,
        autoSyncEnabled: localCfg.autoSyncEnabled,
        dismissedFillUpNames: localCfg.dismissedFillUpNames || [],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.isAdminUser, store.sheetBackupLoaded, store.sheetBackupConfig]);

  // Guard admin-only routes if signed out or non-admin
  useEffect(() => {
    if (!store.isAdminUser && ADMIN_ONLY_VIEWS.includes(activeView)) {
      setActiveView('home');
    }
  }, [store.isAdminUser, activeView]);

  const handleSheetConfigChange = useCallback(
    (
      next:
        | LinkedSheetConfig
        | ((prev: LinkedSheetConfig) => LinkedSheetConfig)
    ) => {
      const prev = sheetConfigRef.current;
      const resolvedRaw = typeof next === 'function' ? next(prev) : next;
      const resolved: LinkedSheetConfig = {
        ...resolvedRaw,
        syncModel: 'website_primary',
        autoPullFillUp: false,
      };
      sheetConfigRef.current = resolved;
      setSheetConfig(resolved);
      try {
        localStorage.setItem(
          `${SHEET_CONFIG_STORAGE_PREFIX}${store.user?.uid || 'local'}`,
          JSON.stringify(resolved)
        );
      } catch {
        // Ignore storage errors
      }
      if (store.isAdminUser) {
        void store.saveSheetBackupConfig({
          fillUpUrl: resolved.fillUpUrl,
          fillUpSpreadsheetId: resolved.fillUpSpreadsheetId,
          fillUpTab: resolved.fillUpTab,
          fillUpCategory: resolved.fillUpCategory,
          tallyUrl: resolved.tallyUrl,
          tallySpreadsheetId: resolved.tallySpreadsheetId,
          tallyTab: resolved.tallyTab,
          lastFillUpSync: resolved.lastFillUpSync,
          lastTallySync: resolved.lastTallySync,
          autoSyncEnabled: resolved.autoSyncEnabled,
          dismissedFillUpNames: resolved.dismissedFillUpNames || [],
        });
      }
    },
    [store]
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Auto-open Jersey Maker Guest View when link contains ?guest=<code>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('guest');
    if (!code) return;
    let cancelled = false;
    setGuestLoading(true);
    setGuestError(null);
    void store
      .fetchSupplierShareByCode(code)
      .then((share) => {
        if (cancelled) return;
        if (share) {
          setActiveGuestShare(share);
        } else {
          setGuestError('This guest access link is invalid or disabled.');
          setGuestModalOpen(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGuestError('Could not load guest list. Please check your code.');
          setGuestModalOpen(true);
        }
      })
      .finally(() => {
        if (!cancelled) setGuestLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navItems = useMemo(() => {
    const base: { id: NavView; label: string; icon: React.ReactNode }[] = [
      { id: 'home', label: 'Jersey Lineup', icon: <Home className="w-4 h-4" /> },
      {
        id: 'tally',
        label: 'Audit Tally',
        icon: <ClipboardList className="w-4 h-4" />,
      },
      {
        id: 'pay',
        label: 'Submit Payment',
        icon: <Upload className="w-4 h-4" />,
      },
      {
        id: 'summary',
        label: 'Summary',
        icon: <BarChart3 className="w-4 h-4" />,
      },
    ];
    if (store.isAdminUser) {
      base.push(
        {
          id: 'cashflow',
          label: 'Cashflow',
          icon: <Wallet className="w-4 h-4" />,
        },
        {
          id: 'proofs',
          label: 'Receipts',
          icon: <ReceiptText className="w-4 h-4" />,
        },
        {
          id: 'fillup',
          label: 'Fill-Up Form',
          icon: <FileSpreadsheet className="w-4 h-4" />,
        },
        {
          id: 'reminders',
          label: 'Reminders',
          icon: <Bell className="w-4 h-4" />,
        },
        {
          id: 'settings',
          label: 'Settings',
          icon: <Settings className="w-4 h-4" />,
        }
      );
    }
    return base;
  }, [store.isAdminUser]);

  const handleOpenAdd = () => {
    if (!store.isAdminUser) return;
    setEditingOrder(null);
    setDrawerOpen(true);
  };

  const handleSelectOrder = (order: ComputedOrder) => {
    if (!store.isAdminUser) return;
    setEditingOrder(order);
    setDrawerOpen(true);
  };

  const handleAddOrderWithSync = useCallback(
    async (input: OrderInput): Promise<string | undefined> => {
      const createdId = await store.addOrder(input);
      const addedKey = normalizeNameKey(input.fullName);
      if (addedKey) {
        handleSheetConfigChange((prev) => {
          const existing = prev.dismissedFillUpNames || [];
          if (!existing.includes(addedKey)) return prev;
          return {
            ...prev,
            dismissedFillUpNames: existing.filter((k) => k !== addedKey),
          };
        });
      }
      const cfg = sheetConfigRef.current;
      if (
        store.isAdminUser &&
        cfg.autoSyncEnabled &&
        store.sheetsAccessToken &&
        cfg.fillUpSpreadsheetId &&
        cfg.fillUpTab
      ) {
        const nextSeq =
          ordersRef.current.reduce((m, o) => Math.max(m, o.seq), 0) + 1;
        try {
          await appendFillUpRowToSheet(
            cfg.fillUpSpreadsheetId,
            cfg.fillUpTab,
            {
              seq: input.seq ?? nextSeq,
              fullName: input.fullName,
              jerseyNumber: input.jerseyNumber,
              orderDetails: input.orderDetails,
              notes: input.notes,
            },
            store.sheetsAccessToken
          );
          handleSheetConfigChange((prev) => ({
            ...prev,
            lastFillUpSync: new Date().toLocaleTimeString('en-PH', {
              hour: 'numeric',
              minute: '2-digit',
            }),
          }));
        } catch (err) {
          if (err instanceof SheetsApiError && err.status === 401) {
            store.clearSheetsToken();
            showToast('Google Sheets session expired — reconnect in Settings');
          }
        }
      }
      return createdId;
    },
    [store, handleSheetConfigChange, showToast]
  );

  const handleSaveOrder = async (
    input: OrderInput,
    editingId?: string
  ): Promise<string | undefined> => {
    if (!store.isAdminUser) return undefined;
    if (editingId) {
      const previous = ordersRef.current.find((o) => o.id === editingId);
      await store.updateOrder(editingId, input);
      const newKey = normalizeNameKey(input.fullName);
      if (newKey) {
        handleSheetConfigChange((prev) => {
          const existing = prev.dismissedFillUpNames || [];
          if (!existing.includes(newKey)) return prev;
          return {
            ...prev,
            dismissedFillUpNames: existing.filter((k) => k !== newKey),
          };
        });
      }
      const cfg = sheetConfigRef.current;
      if (
        previous &&
        cfg.autoSyncEnabled &&
        store.sheetsAccessToken &&
        cfg.fillUpSpreadsheetId &&
        cfg.fillUpTab
      ) {
        try {
          const updated = await updateFillUpRowByName(
            cfg.fillUpSpreadsheetId,
            cfg.fillUpTab,
            previous.fullName,
            {
              seq: input.seq ?? previous.seq,
              fullName: input.fullName,
              jerseyNumber: input.jerseyNumber,
              orderDetails: input.orderDetails,
              notes: input.notes,
            },
            store.sheetsAccessToken
          );
          if (updated) {
            handleSheetConfigChange((prev) => ({
              ...prev,
              lastFillUpSync: new Date().toLocaleTimeString('en-PH', {
                hour: 'numeric',
                minute: '2-digit',
              }),
            }));
          }
        } catch (err) {
          if (err instanceof SheetsApiError && err.status === 401) {
            store.clearSheetsToken();
            showToast('Google Sheets session expired — reconnect in Settings');
          }
        }
      }
      return editingId;
    }
    return handleAddOrderWithSync(input);
  };

  const handleDeleteOrderWithSync = useCallback(
    async (id: string) => {
      if (!store.isAdminUser) return;
      const target = ordersRef.current.find((o) => o.id === id);
      if (target) {
        const deletedKey = normalizeNameKey(target.fullName);
        if (deletedKey) {
          handleSheetConfigChange((prev) => {
            const list = (prev.dismissedFillUpNames || []).filter(
              (k) => k !== deletedKey
            );
            return {
              ...prev,
              dismissedFillUpNames: [...list, deletedKey].slice(-100),
            };
          });
        }
      }

      await store.deleteOrder(id);

      const cfg = sheetConfigRef.current;
      if (
        target &&
        cfg.autoSyncEnabled &&
        store.sheetsAccessToken &&
        cfg.fillUpSpreadsheetId &&
        cfg.fillUpTab
      ) {
        try {
          const removedCount = await removeFillUpRowByName(
            cfg.fillUpSpreadsheetId,
            cfg.fillUpTab,
            target.fullName,
            store.sheetsAccessToken
          );
          if (removedCount > 0) {
            handleSheetConfigChange((prev) => ({
              ...prev,
              lastFillUpSync: new Date().toLocaleTimeString('en-PH', {
                hour: 'numeric',
                minute: '2-digit',
              }),
            }));
            showToast(
              `Deleted ${target.fullName} from website and Fill-Up backup sheet`
            );
          }
        } catch (err) {
          if (err instanceof SheetsApiError && err.status === 401) {
            store.clearSheetsToken();
            showToast('Google Sheets session expired — reconnect in Settings');
          } else {
            showToast(
              err instanceof Error
                ? `Deleted on website; Fill-Up sheet cleanup failed: ${err.message}`
                : 'Deleted on website; Fill-Up sheet cleanup failed'
            );
          }
        }
      }
    },
    [store, handleSheetConfigChange, showToast]
  );

  // Real-time debounced auto-sync (Admin only)
  useEffect(() => {
    if (
      !store.isAdminUser ||
      !sheetConfig.autoSyncEnabled ||
      !store.sheetsAccessToken ||
      !sheetConfig.tallySpreadsheetId ||
      !sheetConfig.tallyTab ||
      store.unsyncedSheetChanges <= 0 ||
      isAutoSyncing
    ) {
      return;
    }

    const token = store.sheetsAccessToken;
    const timer = window.setTimeout(async () => {
      const cfg = sheetConfigRef.current;
      const latestOrders = ordersRef.current;
      const latestSettings = settingsRef.current;
      if (!cfg.tallySpreadsheetId || !cfg.tallyTab || !cfg.autoSyncEnabled) {
        return;
      }
      setIsAutoSyncing(true);
      try {
        await writeAuditTallyToSheet(
          cfg.tallySpreadsheetId,
          cfg.tallyTab,
          latestOrders,
          latestSettings.jerseyPrice,
          latestSettings.siglakasFee,
          token
        );
        handleSheetConfigChange((prev) => ({
          ...prev,
          lastTallySync: new Date().toLocaleTimeString('en-PH', {
            hour: 'numeric',
            minute: '2-digit',
          }),
        }));
        store.markSheetSynced();
        showToast(`Auto-synced to Google Sheet "${cfg.tallyTab}"`);
      } catch (err) {
        if (err instanceof SheetsApiError && err.status === 401) {
          store.clearSheetsToken();
          showToast('Google Sheets session expired — reconnect in Settings');
        } else {
          showToast(
            err instanceof Error
              ? `Auto-sync failed: ${err.message}`
              : 'Auto-sync failed'
          );
        }
      } finally {
        setIsAutoSyncing(false);
      }
    }, 700);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    store.isAdminUser,
    store.unsyncedSheetChanges,
    sheetConfig.autoSyncEnabled,
    store.sheetsAccessToken,
    sheetConfig.tallySpreadsheetId,
    sheetConfig.tallyTab,
  ]);

  // One-way backup architecture: Website is primary, Google Sheets is backup.
  // Automatic 30s Fill-Up pulling is intentionally disabled so deleted rows never return.

  const handleQuickMarkPaid = async (order: ComputedOrder) => {
    if (!store.isAdminUser) return;
    await store.markOrderFullyPaid(order, order.paymentMethod || 'CASH');
    showToast(`Marked ${order.fullName} as Paid`);
  };

  const handleQuickPushToSheet = async () => {
    const cfg = sheetConfigRef.current;
    if (!store.isAdminUser || !cfg.tallySpreadsheetId || !cfg.tallyTab) return;
    const token = store.sheetsAccessToken;
    if (!token) {
      setConfirmQuickPush(false);
      setActiveView('settings');
      showToast('Reconnect Google Sheets in Settings to push live updates');
      return;
    }
    setQuickPushing(true);
    setConfirmQuickPush(false);
    try {
      const count = await writeAuditTallyToSheet(
        cfg.tallySpreadsheetId,
        cfg.tallyTab,
        ordersRef.current,
        settingsRef.current.jerseyPrice,
        settingsRef.current.siglakasFee,
        token
      );
      handleSheetConfigChange((prev) => ({
        ...prev,
        lastTallySync: new Date().toLocaleTimeString('en-PH', {
          hour: 'numeric',
          minute: '2-digit',
        }),
      }));
      store.markSheetSynced();
      showToast(`Pushed ${count} rows to "${cfg.tallyTab}"`);
    } catch (err) {
      if (err instanceof SheetsApiError && err.status === 401) {
        store.clearSheetsToken();
        showToast('Session expired — reconnect Google Sheets in Settings');
      } else {
        showToast(
          err instanceof Error ? err.message : 'Failed to update Google Sheet'
        );
      }
    } finally {
      setQuickPushing(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportAuditCsv(
      store.orders,
      store.settings.jerseyPrice,
      store.settings.siglakasFee
    );
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Siglakas_2027_Payment_Audit_Tally.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported updated Payment Audit Tally CSV');
  };

  const activeLabel =
    navItems.find((n) => n.id === activeView)?.label || 'Jersey Lineup';

  const pendingCount = store.summary.unpaidCount + store.summary.partialCount;
  const hasLinkedTallySheet = Boolean(
    sheetConfig.tallySpreadsheetId && sheetConfig.tallyTab
  );

  if (guestLoading) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6 text-xs text-slate-600">
        Loading jersey production list...
      </div>
    );
  }

  if (activeGuestShare) {
    return (
      <SupplierRosterView
        eventTitle={activeGuestShare.eventTitle}
        label={activeGuestShare.label}
        updatedAtMs={activeGuestShare.updatedAtMs}
        items={activeGuestShare.items}
        isGuestMode
        onExitGuest={() => {
          setActiveGuestShare(null);
          if (window.location.search.includes('guest=')) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
      />
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-[240px]">
      {/* Brand Wordmark */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveView('home');
            setMobileMenuOpen(false);
          }}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap cursor-pointer"
        >
          Siglakas Tally
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Nav Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#1D4ED8]/10 text-[#1D4ED8]'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {item.id === 'reminders' && pendingCount > 0 && (
                <span className="font-mono tabular-nums text-xs text-slate-500">
                  {pendingCount}
                </span>
              )}
              {item.id === 'proofs' && store.pendingProofsCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] text-[#1D4ED8] font-semibold">
                  {store.pendingProofsCount}
                </span>
              )}
              {item.id === 'settings' && store.unsyncedSheetChanges > 0 && (
                <span className="font-mono tabular-nums text-[11px] text-amber-700 font-semibold">
                  {store.unsyncedSheetChanges}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
        {store.user ? (
          <div className="space-y-2.5">
            <div className="flex items-start gap-2">
              {store.isAdminUser ? (
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <Cloud className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-900 truncate">
                  {store.user.displayName || store.user.email}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {store.isAdminUser
                    ? store.sheetsAccessToken
                      ? 'Organizer · Sheets Connected'
                      : 'Organizer (Full Access)'
                    : 'Player · View Only'}
                </div>
              </div>
            </div>
            {store.isAdminUser && !store.sheetsAccessToken && (
              <button
                type="button"
                onClick={async () => {
                  const tok = await store.signInGoogle();
                  if (tok) showToast('Google Sheets connected');
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                Connect Google Sheets
              </button>
            )}
            <button
              type="button"
              onClick={store.signOutGoogle}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="text-[11px] text-slate-500 leading-relaxed">
              Viewing live transparency tally. Sign in with Google to upload your payment receipt (or manage as organizer).
            </div>
            <button
              type="button"
              onClick={async () => {
                const u = await store.signInBasic();
                if (u) showToast(`Signed in as ${u.email}`);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
            >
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
              Sign in with Google
            </button>
            <button
              type="button"
              onClick={async () => {
                const tok = await store.signInGoogle();
                if (tok) {
                  showToast('Signed in with Google Sheets Backup connected');
                }
              }}
              className="w-full text-[11px] font-medium text-slate-500 hover:text-emerald-700 text-center py-0.5 transition-colors cursor-pointer"
            >
              Organizer Sign-In (with Sheets Backup)
            </button>
            <button
              type="button"
              onClick={() => {
                setGuestError(null);
                setGuestModalOpen(true);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-900 text-center py-0.5 transition-colors cursor-pointer"
            >
              <Shirt className="w-3 h-3" />
              Jersey Maker Guest View
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 z-30 w-[240px]">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-slate-900/30"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div onClick={(e) => e.stopPropagation()} className="h-full">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 lg:pl-[240px] flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                {store.settings.eventTitle}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 whitespace-nowrap truncate">
                {activeLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {store.isAdminUser ? (
              <>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Order
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView('pay')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Submit Payment
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {store.authError && (
            <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              Sign-in error: {store.authError}
            </div>
          )}

          {/* Admin-only: Seed Cloud DB if empty */}
          {store.isAdminUser && !store.cloudLoading && !store.cloudSeeded && (
            <div className="px-5 py-4 bg-white border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Your cloud database is ready
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Import all 82 jersey orders from the attached Siglakas 2027 CSV and publish the live transparency tally.
                </p>
              </div>
              <button
                type="button"
                disabled={store.isSeeding}
                onClick={async () => {
                  await store.seedCloudFromCsv();
                  showToast('Imported 82 Siglakas 2027 records to Cloud');
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {store.isSeeding
                  ? 'Importing 82 rows...'
                  : 'Import 82 CSV Orders to Cloud'}
              </button>
            </div>
          )}

          {/* Admin-only: Publish existing /orders to public /publicTally */}
          {store.isAdminUser && store.publicTallyNeedsSync && (
            <div className="px-5 py-3.5 bg-white border border-blue-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-700">
                <span className="font-semibold text-slate-900">
                  Public transparency tally needs publishing.
                </span>{' '}
                Sync your {store.orders.length} orders so other players can view the live tally (read-only, no emails).
              </div>
              <button
                type="button"
                onClick={async () => {
                  const n = await store.syncAllToPublicTally();
                  showToast(`Published ${n} rows for player transparency`);
                }}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                Publish Now
              </button>
            </div>
          )}

          {/* Admin-only: Quick one-click reconnect when account backup sync is enabled but browser session token cleared */}
          {store.isAdminUser &&
            sheetConfig.autoSyncEnabled &&
            (hasLinkedTallySheet ||
              Boolean(sheetConfig.fillUpSpreadsheetId && sheetConfig.fillUpTab)) &&
            !store.sheetsAccessToken && (
              <div className="px-4 py-2.5 bg-white border border-emerald-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-slate-700">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    <span className="font-semibold text-slate-900">
                      Google Sheets backup is saved on your account.
                    </span>{' '}
                    Reconnect once for this browser session to resume automatic backup sync.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const tok = await store.signInGoogle();
                    if (tok) {
                      showToast('Google Sheets backup sync connected');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Reconnect Sheets
                </button>
              </div>
            )}

          {/* Admin-only: Live Google Sheets Sync Banner on Audit Tally */}
          {store.isAdminUser &&
            activeView === 'tally' &&
            (sheetConfig.autoSyncEnabled &&
            store.sheetsAccessToken &&
            hasLinkedTallySheet ? (
              <div className="px-4 py-2.5 bg-white border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-700">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    <span className="font-medium text-emerald-800">
                      {isAutoSyncing
                        ? 'Syncing changes to Google Sheets...'
                        : 'Real-time Google Sheets sync active'}
                    </span>{' '}
                    · Tab{' '}
                    <span className="font-mono text-slate-900">
                      "{sheetConfig.tallyTab}"
                    </span>
                    {sheetConfig.lastTallySync
                      ? ` · Last synced ${sheetConfig.lastTallySync}`
                      : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveView('settings')}
                  className="text-slate-600 hover:text-[#1D4ED8] font-medium cursor-pointer"
                >
                  Settings
                </button>
              </div>
            ) : hasLinkedTallySheet && store.unsyncedSheetChanges > 0 ? (
              <div className="px-4 py-3 bg-white border border-emerald-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">
                    {store.unsyncedSheetChanges} update
                    {store.unsyncedSheetChanges === 1 ? '' : 's'}
                  </span>{' '}
                  ready to reflect in Google Sheet tab{' '}
                  <span className="font-mono font-medium text-slate-900">
                    "{sheetConfig.tallyTab}"
                  </span>
                </div>
                <button
                  type="button"
                  disabled={quickPushing}
                  onClick={() => setConfirmQuickPush(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <ArrowUpFromLine className="w-3.5 h-3.5" />
                  {quickPushing ? 'Syncing...' : 'Push to Google Sheet'}
                </button>
              </div>
            ) : null)}

          {/* Read-only transparency notice on Audit Tally for players */}
          {!store.isAdminUser && activeView === 'tally' && (
            <div className="px-4 py-2.5 bg-white border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <span className="font-medium text-slate-900">
                    Read-only transparency view.
                  </span>{' '}
                  Only the organizer can mark entries Paid / Partial or delete records.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('pay')}
                className="text-[#1D4ED8] font-medium hover:underline cursor-pointer whitespace-nowrap"
              >
                Upload payment receipt
              </button>
            </div>
          )}

          {store.cloudLoading ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
              <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
              <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
            </div>
          ) : (
            <>
              {activeView === 'home' && (
                <HomeShowcaseView
                  summary={store.summary}
                  settings={store.settings}
                  gcashQr={store.gcashQr}
                  isPublicTallyLive={store.isPublicTallyLive}
                  isAdminUser={store.isAdminUser}
                  onNavigateTally={() => setActiveView('tally')}
                  onNavigateSubmitPayment={() => setActiveView('pay')}
                  onNavigateSettings={() => setActiveView('settings')}
                />
              )}

              {activeView === 'tally' && (
                <AuditTallyView
                  orders={store.orders}
                  summary={store.summary}
                  jerseyPrice={store.settings.jerseyPrice}
                  siglakasFee={store.settings.siglakasFee}
                  isAdminUser={store.isAdminUser}
                  onSelectOrder={handleSelectOrder}
                  onQuickMarkPaid={handleQuickMarkPaid}
                  onOpenAdd={handleOpenAdd}
                />
              )}

              {activeView === 'pay' && (
                <SubmitPaymentView
                  user={store.user}
                  gcashQr={store.gcashQr}
                  settings={store.settings}
                  myProofs={
                    store.isAdminUser
                      ? store.paymentProofs.filter(
                          (p) => p.submitterUid === store.user?.uid
                        )
                      : store.paymentProofs
                  }
                  onSignInGoogle={store.signInBasic}
                  onSubmitProof={store.submitPaymentProof}
                  onDeleteProof={store.deletePaymentProof}
                  onToast={showToast}
                />
              )}

              {activeView === 'summary' && (
                <SummaryView
                  orders={store.orders}
                  summary={store.summary}
                  settings={store.settings}
                  isAdminUser={store.isAdminUser}
                  onUpdateSettings={store.updateSettings}
                  onToast={showToast}
                />
              )}

              {store.isAdminUser && activeView === 'cashflow' && (
                <CashflowView
                  orders={store.orders}
                  orderPayments={store.orderPayments}
                  summary={store.summary}
                  transfers={store.moneyTransfers}
                  onAddTransfer={store.addMoneyTransfer}
                  onDeleteTransfer={store.deleteMoneyTransfer}
                  onUpdateOrderTransferred={async (orderId, status) => {
                    await store.updateOrder(orderId, {
                      transferredStatus: status,
                    });
                  }}
                  onSelectOrder={handleSelectOrder}
                  onToast={showToast}
                />
              )}

              {store.isAdminUser && activeView === 'proofs' && (
                <PaymentProofsAdminView
                  proofs={store.paymentProofs}
                  orders={store.orders}
                  onReviewProof={store.reviewPaymentProof}
                  onDeleteProof={store.deletePaymentProof}
                  onToast={showToast}
                />
              )}

              {store.isAdminUser && activeView === 'fillup' && (
                <FillUpFormView
                  orders={store.orders}
                  jerseyPrice={store.settings.jerseyPrice}
                  siglakasFee={store.settings.siglakasFee}
                  sheetsAccessToken={store.sheetsAccessToken}
                  isAutoSyncing={isAutoSyncing}
                  sheetConfig={sheetConfig}
                  onOpenSettings={() => setActiveView('settings')}
                  onAddOrder={async (input) => {
                    await handleAddOrderWithSync(input);
                  }}
                  onToast={showToast}
                />
              )}

              {store.isAdminUser && activeView === 'reminders' && (
                <RemindersView
                  orders={store.orders}
                  reminderLogs={store.reminders}
                  settings={store.settings}
                  onLogReminder={store.logReminder}
                  onUpdateSettings={store.updateSettings}
                  onToast={showToast}
                />
              )}

              {store.isAdminUser && activeView === 'settings' && (
                <SettingsView
                  orders={store.orders}
                  summary={store.summary}
                  settings={store.settings}
                  gcashQr={store.gcashQr}
                  publicTallyNeedsSync={store.publicTallyNeedsSync}
                  sheetsAccessToken={store.sheetsAccessToken}
                  unsyncedSheetChanges={store.unsyncedSheetChanges}
                  isAutoSyncing={isAutoSyncing}
                  sheetConfig={sheetConfig}
                  onSheetConfigChange={handleSheetConfigChange}
                  onConnectGoogle={store.signInGoogle}
                  onTokenExpired={store.clearSheetsToken}
                  onAddOrdersBatch={store.addOrdersBatch}
                  onPushedToSheet={store.markSheetSynced}
                  onSyncAllPublicTally={store.syncAllToPublicTally}
                  onSaveGcashQr={store.saveGcashQr}
                  onRemoveGcashQr={store.removeGcashQr}
                  supplierShare={store.supplierShare}
                  onSaveSupplierShare={store.saveSupplierShare}
                  onRevokeSupplierShare={store.revokeSupplierShare}
                  onPreviewSupplierView={() => {
                    if (store.supplierShare) {
                      setActiveGuestShare(store.supplierShare);
                    }
                  }}
                  onUpdateSettings={store.updateSettings}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Add / Edit Order Slide-Over Drawer (Admin only) */}
      {store.isAdminUser && (
        <OrderDrawer
          open={drawerOpen}
          editingOrder={
            editingOrder
              ? store.orders.find((o) => o.id === editingOrder.id) ?? editingOrder
              : null
          }
          existingOrders={store.orders}
          linkedProofs={
            editingOrder
              ? store.paymentProofs.filter(
                  (p) => p.matchedOrderId === editingOrder.id
                )
              : []
          }
          paymentEntries={
            editingOrder
              ? store.orderPayments.filter((p) => p.orderId === editingOrder.id)
              : []
          }
          jerseyPrice={store.settings.jerseyPrice}
          siglakasFee={store.settings.siglakasFee}
          eventTitle={store.settings.eventTitle}
          paymentInstructions={store.settings.paymentInstructions}
          onClose={() => setDrawerOpen(false)}
          onSave={handleSaveOrder}
          onDelete={handleDeleteOrderWithSync}
          onSubscribeReceipts={store.subscribeOrderReceipts}
          onAddReceipt={store.addOrderReceipt}
          onDeleteReceipt={store.deleteOrderReceipt}
          onAddPayment={store.addOrderPayment}
          onSplitPayment={store.splitOrderPayment}
          onDeletePayment={store.deleteOrderPayment}
          onToast={showToast}
        />
      )}

      {/* Quick Push Confirmation Modal (Admin only) */}
      {store.isAdminUser && confirmQuickPush && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
          onClick={() => setConfirmQuickPush(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h4 className="text-base font-semibold text-slate-900">
                Push Live Tally to Google Sheet?
              </h4>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                This will overwrite cells{' '}
                <span className="font-mono">A1:O{store.orders.length + 2}</span>{' '}
                in tab{' '}
                <span className="font-semibold text-slate-900">
                  "{sheetConfig.tallyTab}"
                </span>{' '}
                with your latest payment updates (
                {formatPHP(store.summary.totalPaid)} collected,{' '}
                {formatPHP(store.summary.totalBalance)} remaining balance).
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmQuickPush(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleQuickPushToSheet}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Confirm Sync
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Jersey Maker Guest Access Code Modal */}
      {guestModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
          onClick={() => setGuestModalOpen(false)}
        >
          <form
            className="w-full max-w-sm bg-white border border-slate-200 rounded-lg p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              setGuestError(null);
              const trimmed = guestCodeInput.trim();
              if (trimmed.length < 6) {
                setGuestError('Enter the access code provided by the organizer.');
                return;
              }
              try {
                const share = await store.fetchSupplierShareByCode(trimmed);
                if (!share) {
                  setGuestError('Invalid or disabled guest access code.');
                  return;
                }
                setGuestModalOpen(false);
                setGuestCodeInput('');
                setActiveGuestShare(share);
              } catch {
                setGuestError('Could not verify code. Please try again.');
              }
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-base font-semibold text-slate-900">
                  Jersey Maker Guest Access
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  Enter the guest code from the organizer to view names, numbers, and sizes only (no prices).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGuestModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <input
                type="text"
                autoFocus
                value={guestCodeInput}
                onChange={(e) =>
                  setGuestCodeInput(
                    e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '')
                  )
                }
                placeholder="e.g. jersey-xxxxxx"
                className="w-full h-10 px-3 text-sm font-mono bg-[#F7F8FA] border border-slate-300 rounded-md"
              />
              {guestError && (
                <p className="text-xs text-red-700 mt-1.5">{guestError}</p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setGuestModalOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
              >
                Open Production List
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Transient Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-slate-900 text-white text-xs font-medium rounded-md">
          {toast}
        </div>
      )}
    </div>
  );
}
