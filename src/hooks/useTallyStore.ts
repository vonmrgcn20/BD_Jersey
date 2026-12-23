import { useCallback, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  GCASH_QR_ASSET_ID,
  GLOBAL_SETTINGS_ID,
  OperationType,
  SHEETS_BACKUP_CONFIG_ID,
  auth,
  clearCachedSheetsAccessToken,
  db,
  getCachedSheetsAccessToken,
  handleFirestoreError,
  signInWithGoogleBasic,
  signInWithGoogleSheets,
  signOutGoogleAuth,
  testConnection,
} from '../firebase';
import {
  ComputedOrder,
  FIELD_LIMITS,
  JerseyOrder,
  MoneyTransfer,
  MoneyTransferType,
  OrderCategory,
  OrderPaymentEntry,
  OrderReceipt,
  OrderReceiptSource,
  PaymentMethod,
  PaymentProof,
  PaymentProofMethod,
  PaymentProofStatus,
  PublicAsset,
  ReminderChannel,
  ReminderLog,
  ReminderTemplateKey,
  SupplierRosterItem,
  SupplierShare,
  WorkspaceSettings,
} from '../types';
import {
  DEFAULT_SETTINGS,
  computeOrder,
  computeSummary,
  formatPaymentSummaryLabel,
  formatTodayShort,
} from '../utils/calculations';
import { getSeedOrders } from '../data/seedData';

function clip(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `id_${Date.now()}`;
}

function timestampToMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number') return value;
  return Date.now();
}

export interface OrderInput {
  category: OrderCategory;
  fullName: string;
  jerseyNumber: string;
  isCaptain: boolean;
  isFaculty: boolean;
  orderDetails: string;
  qty: number;
  hasSiglakasFee: boolean;
  amountPaid: number;
  datePaid: string;
  paymentMethod: PaymentMethod;
  transferredStatus: string;
  notes: string;
  source: JerseyOrder['source'];
  isSyncedFromFillUp: boolean;
  auditFlag: string;
  contactEmail: string;
  seq?: number;
}

export interface PaymentProofInput {
  surname: string;
  firstName: string;
  email: string;
  paidForNote: string;
  amountSubmitted: number;
  paymentMethod: PaymentProofMethod;
  referenceNo: string;
  paidDateTime: string;
  receiptDataUrl: string;
}

export interface SheetBackupConfigData {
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
  dismissedFillUpNames: string[];
}

export interface OrderReceiptInput {
  orderId: string;
  label: string;
  paymentMethod: PaymentMethod;
  source: OrderReceiptSource;
  receiptDataUrl: string;
}

export interface OrderPaymentInput {
  orderId: string;
  amount: number;
  paymentMethod: PaymentProofMethod;
  datePaid: string;
  notes?: string;
  referenceNo?: string;
  proofId?: string;
}

export interface MoneyTransferInput {
  transferType: MoneyTransferType;
  amount: number;
  fromAccount: string;
  toDestination: string;
  dateLabel: string;
  notes: string;
}

export function generateSupplierCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = (Date.now() + i * 37) % 256;
    }
  }
  let code = 'jersey-';
  for (let i = 0; i < bytes.length; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

function toSupplierRosterItems(orders: JerseyOrder[]): SupplierRosterItem[] {
  return [...orders]
    .sort((a, b) => a.seq - b.seq)
    .map((o) => ({
      seq: o.seq,
      category: o.category,
      fullName: o.fullName,
      jerseyNumber: o.jerseyNumber,
      isCaptain: Boolean(o.isCaptain),
      isFaculty: Boolean(o.isFaculty),
      orderDetails: o.orderDetails,
      qty: o.qty,
    }));
}

function toPublicTallyPayload(payload: {
  seq: number;
  category: OrderCategory;
  fullName: string;
  jerseyNumber: string;
  isCaptain: boolean;
  isFaculty: boolean;
  orderDetails: string;
  qty: number;
  hasSiglakasFee: boolean;
  amountPaid: number;
  datePaid: string;
  paymentMethod: PaymentMethod;
  transferredStatus: string;
  notes: string;
  source: JerseyOrder['source'];
  isSyncedFromFillUp: boolean;
  auditFlag: string;
}) {
  return {
    seq: payload.seq,
    category: payload.category,
    fullName: payload.fullName,
    jerseyNumber: payload.jerseyNumber,
    isCaptain: payload.isCaptain,
    isFaculty: payload.isFaculty,
    orderDetails: payload.orderDetails,
    qty: payload.qty,
    hasSiglakasFee: payload.hasSiglakasFee,
    amountPaid: payload.amountPaid,
    datePaid: payload.datePaid,
    paymentMethod: payload.paymentMethod,
    transferredStatus: payload.transferredStatus,
    notes: payload.notes,
    source: payload.source,
    isSyncedFromFillUp: payload.isSyncedFromFillUp,
    auditFlag: payload.auditFlag,
    updatedAt: serverTimestamp(),
  };
}

export function useTallyStore() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Fallback snapshot shown read-only only if publicTally hasn't been published yet
  const snapshotOrders = useMemo<JerseyOrder[]>(() => getSeedOrders('public'), []);

  const [publicOrders, setPublicOrders] = useState<JerseyOrder[]>([]);
  const [publicLoading, setPublicLoading] = useState(true);
  const [publicSettings, setPublicSettings] = useState<WorkspaceSettings | null>(null);
  const [gcashQr, setGcashQr] = useState<PublicAsset | null>(null);

  const [adminOrders, setAdminOrders] = useState<JerseyOrder[]>([]);
  const [adminReminders, setAdminReminders] = useState<ReminderLog[]>([]);
  const [paymentProofs, setPaymentProofs] = useState<PaymentProof[]>([]);
  const [orderPayments, setOrderPayments] = useState<OrderPaymentEntry[]>([]);
  const [moneyTransfers, setMoneyTransfers] = useState<MoneyTransfer[]>([]);
  const [supplierShare, setSupplierShare] = useState<SupplierShare | null>(null);
  const [sheetBackupConfig, setSheetBackupConfig] =
    useState<SheetBackupConfigData | null>(null);
  const [sheetBackupLoaded, setSheetBackupLoaded] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [cloudSeeded, setCloudSeeded] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [sheetsAccessToken, setSheetsAccessToken] = useState<string | null>(
    () => getCachedSheetsAccessToken()
  );
  const [unsyncedSheetChanges, setUnsyncedSheetChanges] = useState(0);

  const isAdminUser = Boolean(
    user && user.emailVerified && user.email === ADMIN_EMAIL
  );
  const isCloudMode = isAdminUser;

  // Startup connectivity check + auth listener
  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Public read-only listeners (live transparency tally, event pricing, GCash QR)
  useEffect(() => {
    const publicQuery = query(collection(db, 'publicTally'), limit(500));
    const unsubPublic = onSnapshot(
      publicQuery,
      (snap) => {
        const docs: JerseyOrder[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: 'public',
            seq: Number(data.seq || 0),
            category: (data.category as OrderCategory) || 'Magpapasabay / Others',
            fullName: String(data.fullName || ''),
            jerseyNumber: String(data.jerseyNumber ?? '-'),
            isCaptain: Boolean(data.isCaptain),
            isFaculty: Boolean(data.isFaculty),
            orderDetails: String(data.orderDetails || 'Pending Size / Number'),
            qty: Number(data.qty || 0),
            hasSiglakasFee: Boolean(data.hasSiglakasFee),
            amountPaid: Number(data.amountPaid || 0),
            datePaid: String(data.datePaid || ''),
            paymentMethod: (data.paymentMethod as PaymentMethod) || '',
            transferredStatus: String(data.transferredStatus || ''),
            notes: String(data.notes || ''),
            source: (data.source as JerseyOrder['source']) || 'manual',
            isSyncedFromFillUp: Boolean(data.isSyncedFromFillUp),
            auditFlag: String(data.auditFlag || ''),
            contactEmail: '',
            createdAtMs: timestampToMs(data.updatedAt),
            updatedAtMs: timestampToMs(data.updatedAt),
          };
        });
        docs.sort((a, b) => a.seq - b.seq);
        setPublicOrders(docs);
        setPublicLoading(false);
      },
      () => {
        // Gracefully fall back to read-only CSV snapshot if Firestore rules aren't reachable yet
        setPublicLoading(false);
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', GLOBAL_SETTINGS_ID),
      (snap) => {
        if (!snap.exists()) {
          setPublicSettings(null);
          return;
        }
        const data = snap.data();
        setPublicSettings({
          ownerId: String(data.ownerId || ''),
          jerseyPrice: Number(data.jerseyPrice ?? 380),
          siglakasFee: Number(data.siglakasFee ?? 70),
          eventTitle: String(data.eventTitle || 'Siglakas 2027'),
          paymentInstructions: String(data.paymentInstructions || ''),
          defaultTemplateKey:
            (data.defaultTemplateKey as ReminderTemplateKey) || 'taglish',
          customTemplate: String(data.customTemplate || ''),
          seedCompleted: Boolean(data.seedCompleted),
          updatedAtMs: timestampToMs(data.updatedAt),
        });
      },
      () => {
        // Non-blocking fallback
      }
    );

    const unsubQr = onSnapshot(
      doc(db, 'publicAssets', GCASH_QR_ASSET_ID),
      (snap) => {
        if (!snap.exists()) {
          setGcashQr(null);
          return;
        }
        const data = snap.data();
        setGcashQr({
          id: snap.id,
          label: String(data.label || 'GCash InstaPay QR'),
          dataUrl: String(data.dataUrl || ''),
          updatedBy: String(data.updatedBy || ''),
          updatedAtMs: timestampToMs(data.updatedAt),
        });
      },
      () => {
        // Non-blocking
      }
    );

    return () => {
      unsubPublic();
      unsubSettings();
      unsubQr();
    };
  }, []);

  // Admin-only full orders & reminders listeners
  useEffect(() => {
    if (!authReady || !isAdminUser || !user) {
      setAdminOrders([]);
      setAdminReminders([]);
      setOrderPayments([]);
      setMoneyTransfers([]);
      setSupplierShare(null);
      setSheetBackupConfig(null);
      setSheetBackupLoaded(false);
      setAdminLoading(false);
      setSyncError(null);
      return;
    }

    setAdminLoading(true);
    setSyncError(null);

    const ordersQuery = query(collection(db, 'orders'), limit(500));
    const remindersQuery = query(collection(db, 'reminders'), limit(300));

    const unsubOrders = onSnapshot(
      ordersQuery,
      (snap) => {
        const docs: JerseyOrder[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || user.uid),
            seq: Number(data.seq || 0),
            category: (data.category as OrderCategory) || 'Magpapasabay / Others',
            fullName: String(data.fullName || ''),
            jerseyNumber: String(data.jerseyNumber ?? '-'),
            isCaptain: Boolean(data.isCaptain),
            isFaculty: Boolean(data.isFaculty),
            orderDetails: String(data.orderDetails || 'Pending Size / Number'),
            qty: Number(data.qty || 0),
            hasSiglakasFee: Boolean(data.hasSiglakasFee),
            amountPaid: Number(data.amountPaid || 0),
            datePaid: String(data.datePaid || ''),
            paymentMethod: (data.paymentMethod as PaymentMethod) || '',
            transferredStatus: String(data.transferredStatus || ''),
            notes: String(data.notes || ''),
            source: (data.source as JerseyOrder['source']) || 'manual',
            isSyncedFromFillUp: Boolean(data.isSyncedFromFillUp),
            auditFlag: String(data.auditFlag || ''),
            contactEmail: String(data.contactEmail || ''),
            createdAtMs: timestampToMs(data.createdAt),
            updatedAtMs: timestampToMs(data.updatedAt),
          };
        });
        docs.sort((a, b) => a.seq - b.seq);
        setAdminOrders(docs);
        setCloudSeeded(docs.length > 0);
        setAdminLoading(false);
      },
      (err) => {
        setAdminLoading(false);
        setSyncError(err.message);
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );

    const unsubReminders = onSnapshot(
      remindersQuery,
      (snap) => {
        const docs: ReminderLog[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || user.uid),
            orderIds: Array.isArray(data.orderIds)
              ? data.orderIds.map(String)
              : [],
            recipientName: String(data.recipientName || ''),
            category: String(data.category || ''),
            balanceAtSend: Number(data.balanceAtSend || 0),
            channel: (data.channel as ReminderChannel) || 'direct_copy',
            templateKey: (data.templateKey as ReminderTemplateKey) || 'taglish',
            messagePreview: String(data.messagePreview || ''),
            sentAtMs: timestampToMs(data.sentAt),
          };
        });
        docs.sort((a, b) => b.sentAtMs - a.sentAtMs);
        setAdminReminders(docs);
      },
      (err) => {
        setSyncError(err.message);
        handleFirestoreError(err, OperationType.LIST, 'reminders');
      }
    );

    const unsubSheetBackup = onSnapshot(
      doc(db, 'adminConfigs', SHEETS_BACKUP_CONFIG_ID),
      (snap) => {
        if (!snap.exists()) {
          setSheetBackupConfig(null);
          setSheetBackupLoaded(true);
          return;
        }
        const data = snap.data();
        setSheetBackupConfig({
          fillUpUrl: String(data.fillUpUrl || ''),
          fillUpSpreadsheetId: String(data.fillUpSpreadsheetId || ''),
          fillUpTab: String(data.fillUpTab || ''),
          fillUpCategory:
            (data.fillUpCategory as OrderCategory) || 'Volleyball - Women',
          tallyUrl: String(data.tallyUrl || ''),
          tallySpreadsheetId: String(data.tallySpreadsheetId || ''),
          tallyTab: String(data.tallyTab || ''),
          lastFillUpSync: String(data.lastFillUpSync || ''),
          lastTallySync: String(data.lastTallySync || ''),
          autoSyncEnabled: Boolean(data.autoSyncEnabled),
          dismissedFillUpNames: Array.isArray(data.dismissedFillUpNames)
            ? data.dismissedFillUpNames.map(String).slice(-100)
            : [],
        });
        setSheetBackupLoaded(true);
      },
      () => {
        setSheetBackupLoaded(true);
      }
    );

    const unsubTransfers = onSnapshot(
      query(collection(db, 'moneyTransfers'), limit(300)),
      (snap) => {
        const docs: MoneyTransfer[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || ''),
            transferType:
              (data.transferType as MoneyTransferType) || 'transfer',
            amount: Number(data.amount || 0),
            fromAccount: String(data.fromAccount || ''),
            toDestination: String(data.toDestination || ''),
            dateLabel: String(data.dateLabel || ''),
            notes: String(data.notes || ''),
            createdAtMs: timestampToMs(data.createdAt),
          };
        });
        docs.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setMoneyTransfers(docs);
      },
      () => {
        // Non-blocking fallback while rules propagate
      }
    );

    const unsubSupplierShares = onSnapshot(
      query(collection(db, 'supplierShares'), limit(10)),
      (snap) => {
        if (snap.empty) {
          setSupplierShare(null);
          return;
        }
        const sorted = [...snap.docs].sort(
          (a, b) =>
            timestampToMs(b.data().updatedAt) -
            timestampToMs(a.data().updatedAt)
        );
        const top = sorted[0];
        const data = top.data();
        setSupplierShare({
          code: top.id,
          ownerId: String(data.ownerId || ''),
          label: String(data.label || 'Jersey Production List'),
          eventTitle: String(data.eventTitle || 'Siglakas 2027'),
          enabled: Boolean(data.enabled),
          items: Array.isArray(data.items)
            ? (data.items as SupplierRosterItem[])
            : [],
          updatedAtMs: timestampToMs(data.updatedAt),
        });
      },
      () => {
        // Non-blocking fallback while rules propagate
      }
    );

    const unsubOrderPayments = onSnapshot(
      query(collection(db, 'orderPayments'), limit(1000)),
      (snap) => {
        const docs: OrderPaymentEntry[] = snap.docs.map((d) => {
          const data = d.data();
          const rawMode = String(data.paymentMethod || 'CASH').toUpperCase();
          const paymentMethod: PaymentProofMethod =
            rawMode === 'GCASH' || rawMode === 'BANK' || rawMode === 'OTHER'
              ? (rawMode as PaymentProofMethod)
              : 'CASH';
          return {
            id: d.id,
            ownerId: String(data.ownerId || ''),
            orderId: String(data.orderId || ''),
            amount: Number(data.amount || 0),
            paymentMethod,
            datePaid: String(data.datePaid || ''),
            notes: String(data.notes || ''),
            referenceNo: String(data.referenceNo || ''),
            proofId: String(data.proofId || ''),
            createdAtMs: timestampToMs(data.createdAt),
          };
        });
        docs.sort((a, b) => a.createdAtMs - b.createdAtMs);
        setOrderPayments(docs);
      },
      () => {
        // Non-blocking fallback while rules propagate
      }
    );

    return () => {
      unsubOrders();
      unsubReminders();
      unsubSheetBackup();
      unsubTransfers();
      unsubSupplierShares();
      unsubOrderPayments();
    };
  }, [authReady, isAdminUser, user]);

  // Payment Proofs listener (Admin sees all; verified players see only their own submissions)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setPaymentProofs([]);
      return;
    }

    const proofsQuery = isAdminUser
      ? query(collection(db, 'paymentProofs'), limit(200))
      : query(
          collection(db, 'paymentProofs'),
          where('submitterUid', '==', user.uid),
          limit(50)
        );

    const unsubProofs = onSnapshot(
      proofsQuery,
      (snap) => {
        const docs: PaymentProof[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            submitterUid: String(data.submitterUid || ''),
            submitterGoogleEmail: String(data.submitterGoogleEmail || ''),
            surname: String(data.surname || ''),
            firstName: String(data.firstName || ''),
            email: String(data.email || ''),
            paidForNote: String(data.paidForNote || ''),
            amountSubmitted: Number(data.amountSubmitted || 0),
            paymentMethod: (data.paymentMethod as PaymentProofMethod) || 'GCASH',
            referenceNo: String(data.referenceNo || ''),
            paidDateTime: String(data.paidDateTime || ''),
            receiptDataUrl: String(data.receiptDataUrl || ''),
            status: (data.status as PaymentProofStatus) || 'Pending Review',
            adminNote: String(data.adminNote || ''),
            matchedOrderId: String(data.matchedOrderId || ''),
            uploadedAtMs: timestampToMs(data.uploadedAt),
            updatedAtMs: timestampToMs(data.updatedAt),
          };
        });
        docs.sort((a, b) => b.uploadedAtMs - a.uploadedAtMs);
        setPaymentProofs(docs);
      },
      (err) => {
        setSyncError(err.message);
        handleFirestoreError(err, OperationType.LIST, 'paymentProofs');
      }
    );

    return unsubProofs;
  }, [authReady, isAdminUser, user]);

  // Decide which orders to display
  const rawOrders = isAdminUser
    ? adminOrders
    : publicOrders.length > 0
    ? publicOrders
    : snapshotOrders;

  const isPublicTallyLive = publicOrders.length > 0;
  const publicTallyNeedsSync =
    isAdminUser && adminOrders.length > 0 && publicOrders.length === 0;

  const settings: WorkspaceSettings = publicSettings ?? {
    ...DEFAULT_SETTINGS,
    ownerId: user?.uid || 'public',
  };

  const computedOrders: ComputedOrder[] = useMemo(() => {
    return rawOrders.map((o) =>
      computeOrder(o, settings.jerseyPrice, settings.siglakasFee)
    );
  }, [rawOrders, settings.jerseyPrice, settings.siglakasFee]);

  const summary = useMemo(
    () => computeSummary(computedOrders, isAdminUser ? orderPayments : undefined),
    [computedOrders, isAdminUser, orderPayments]
  );

  // Auth actions
  const signInBasic = useCallback(async (): Promise<User | null> => {
    setAuthError(null);
    try {
      return await signInWithGoogleBasic();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      return null;
    }
  }, []);

  const signInGoogle = useCallback(async (): Promise<string | null> => {
    setAuthError(null);
    try {
      const { accessToken } = await signInWithGoogleSheets();
      setSheetsAccessToken(accessToken);
      return accessToken;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      return null;
    }
  }, []);

  const signOutGoogle = useCallback(async () => {
    setAuthError(null);
    setSheetsAccessToken(null);
    await signOutGoogleAuth();
  }, []);

  const clearSheetsToken = useCallback(() => {
    clearCachedSheetsAccessToken();
    setSheetsAccessToken(null);
  }, []);

  const markSheetSynced = useCallback(() => {
    setUnsyncedSheetChanges(0);
  }, []);

  // Admin-only: Publish all current /orders to public /publicTally mirror
  const syncAllToPublicTally = useCallback(async (): Promise<number> => {
    if (!isAdminUser || !user) return 0;
    try {
      const batch = writeBatch(db);
      for (const row of adminOrders) {
        const pubRef = doc(db, 'publicTally', sanitizeId(row.id));
        batch.set(
          pubRef,
          toPublicTallyPayload({
            seq: clampNumber(row.seq, 1, 10000),
            category: row.category,
            fullName: clip(row.fullName, FIELD_LIMITS.fullName),
            jerseyNumber: clip(row.jerseyNumber || '-', FIELD_LIMITS.jerseyNumber),
            isCaptain: Boolean(row.isCaptain),
            isFaculty: Boolean(row.isFaculty),
            orderDetails: clip(
              row.orderDetails || 'Pending Size / Number',
              FIELD_LIMITS.orderDetails
            ),
            qty: clampNumber(Math.round(row.qty), 0, FIELD_LIMITS.maxQty),
            hasSiglakasFee: Boolean(row.hasSiglakasFee),
            amountPaid: clampNumber(row.amountPaid, 0, FIELD_LIMITS.maxAmount),
            datePaid: clip(row.datePaid, FIELD_LIMITS.datePaid),
            paymentMethod: row.paymentMethod,
            transferredStatus: clip(
              row.transferredStatus,
              FIELD_LIMITS.transferredStatus
            ),
            notes: clip(row.notes, FIELD_LIMITS.notes),
            source: row.source,
            isSyncedFromFillUp: Boolean(row.isSyncedFromFillUp),
            auditFlag: clip(row.auditFlag, FIELD_LIMITS.auditFlag),
          })
        );
      }
      await batch.commit();
      return adminOrders.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'publicTally');
    }
  }, [isAdminUser, user, adminOrders]);

  // Admin-only: Import the 82 CSV rows into both /orders and /publicTally
  const seedCloudFromCsv = useCallback(async () => {
    if (!isAdminUser || !user || isSeeding) return;
    setIsSeeding(true);
    try {
      const seedRows = getSeedOrders(user.uid);
      const batch = writeBatch(db);
      for (const row of seedRows) {
        const cleanId = sanitizeId(row.id);
        const core = {
          seq: clampNumber(row.seq, 1, 10000),
          category: row.category,
          fullName: clip(row.fullName, FIELD_LIMITS.fullName),
          jerseyNumber: clip(row.jerseyNumber, FIELD_LIMITS.jerseyNumber),
          isCaptain: Boolean(row.isCaptain),
          isFaculty: Boolean(row.isFaculty),
          orderDetails: clip(row.orderDetails, FIELD_LIMITS.orderDetails),
          qty: clampNumber(row.qty, 0, FIELD_LIMITS.maxQty),
          hasSiglakasFee: Boolean(row.hasSiglakasFee),
          amountPaid: clampNumber(row.amountPaid, 0, FIELD_LIMITS.maxAmount),
          datePaid: clip(row.datePaid, FIELD_LIMITS.datePaid),
          paymentMethod: row.paymentMethod,
          transferredStatus: clip(
            row.transferredStatus,
            FIELD_LIMITS.transferredStatus
          ),
          notes: clip(row.notes, FIELD_LIMITS.notes),
          source: row.source,
          isSyncedFromFillUp: Boolean(row.isSyncedFromFillUp),
          auditFlag: clip(row.auditFlag, FIELD_LIMITS.auditFlag),
        };
        batch.set(doc(db, 'orders', cleanId), {
          ownerId: user.uid,
          ...core,
          contactEmail: clip(row.contactEmail, FIELD_LIMITS.contactEmail),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'publicTally', cleanId), toPublicTallyPayload(core));
      }
      batch.set(doc(db, 'settings', GLOBAL_SETTINGS_ID), {
        ownerId: user.uid,
        jerseyPrice: settings.jerseyPrice,
        siglakasFee: settings.siglakasFee,
        eventTitle: clip(settings.eventTitle, FIELD_LIMITS.eventTitle),
        paymentInstructions: clip(
          settings.paymentInstructions,
          FIELD_LIMITS.paymentInstructions
        ),
        defaultTemplateKey: settings.defaultTemplateKey,
        customTemplate: clip(settings.customTemplate, FIELD_LIMITS.customTemplate),
        seedCompleted: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setCloudSeeded(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'orders');
    } finally {
      setIsSeeding(false);
    }
  }, [isAdminUser, user, isSeeding, settings]);

  // Admin-only: Add single order (writes /orders and mirrors /publicTally atomically)
  const addOrder = useCallback(
    async (input: OrderInput): Promise<string | undefined> => {
      if (!isAdminUser || !user) return undefined;
      const maxSeq = adminOrders.reduce((m, o) => Math.max(m, o.seq), 0);
      const nextSeq = clampNumber(input.seq ?? maxSeq + 1, 1, 10000);
      const id = sanitizeId(`ord_${Date.now()}_${nextSeq}`);
      const cleanName = clip(input.fullName, FIELD_LIMITS.fullName);
      if (!cleanName) return undefined;

      const core = {
        seq: nextSeq,
        category: input.category,
        fullName: cleanName,
        jerseyNumber: clip(input.jerseyNumber || '-', FIELD_LIMITS.jerseyNumber),
        isCaptain: Boolean(input.isCaptain),
        isFaculty: Boolean(input.isFaculty),
        orderDetails: clip(
          input.orderDetails || 'Pending Size / Number',
          FIELD_LIMITS.orderDetails
        ),
        qty: clampNumber(Math.round(input.qty), 0, FIELD_LIMITS.maxQty),
        hasSiglakasFee: Boolean(input.hasSiglakasFee),
        amountPaid: clampNumber(input.amountPaid, 0, FIELD_LIMITS.maxAmount),
        datePaid: clip(input.datePaid, FIELD_LIMITS.datePaid),
        paymentMethod: input.paymentMethod,
        transferredStatus: clip(
          input.transferredStatus,
          FIELD_LIMITS.transferredStatus
        ),
        notes: clip(input.notes, FIELD_LIMITS.notes),
        source: input.source,
        isSyncedFromFillUp: Boolean(input.isSyncedFromFillUp),
        auditFlag: clip(input.auditFlag, FIELD_LIMITS.auditFlag),
      };

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'orders', id), {
          ownerId: user.uid,
          ...core,
          contactEmail: clip(input.contactEmail, FIELD_LIMITS.contactEmail),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'publicTally', id), toPublicTallyPayload(core));
        await batch.commit();
        setUnsyncedSheetChanges((c) => c + 1);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `orders/${id}`);
      }
    },
    [adminOrders, isAdminUser, user]
  );

  // Admin-only: Batch add orders (used by Fill-Up Sheet pull)
  const addOrdersBatch = useCallback(
    async (inputs: OrderInput[]): Promise<number> => {
      if (!isAdminUser || !user || inputs.length === 0) return 0;
      const baseSeq = adminOrders.reduce((m, o) => Math.max(m, o.seq), 0);
      const now = Date.now();

      try {
        const batch = writeBatch(db);
        inputs.forEach((input, idx) => {
          const id = sanitizeId(`ord_${now}_${idx}`);
          const core = {
            seq: clampNumber(baseSeq + idx + 1, 1, 10000),
            category: input.category,
            fullName: clip(input.fullName, FIELD_LIMITS.fullName),
            jerseyNumber: clip(input.jerseyNumber || '-', FIELD_LIMITS.jerseyNumber),
            isCaptain: Boolean(input.isCaptain),
            isFaculty: Boolean(input.isFaculty),
            orderDetails: clip(
              input.orderDetails || 'Pending Size / Number',
              FIELD_LIMITS.orderDetails
            ),
            qty: clampNumber(Math.round(input.qty), 0, FIELD_LIMITS.maxQty),
            hasSiglakasFee: Boolean(input.hasSiglakasFee),
            amountPaid: clampNumber(input.amountPaid, 0, FIELD_LIMITS.maxAmount),
            datePaid: clip(input.datePaid, FIELD_LIMITS.datePaid),
            paymentMethod: input.paymentMethod,
            transferredStatus: clip(
              input.transferredStatus,
              FIELD_LIMITS.transferredStatus
            ),
            notes: clip(input.notes, FIELD_LIMITS.notes),
            source: input.source,
            isSyncedFromFillUp: Boolean(input.isSyncedFromFillUp),
            auditFlag: clip(input.auditFlag, FIELD_LIMITS.auditFlag),
          };
          batch.set(doc(db, 'orders', id), {
            ownerId: user.uid,
            ...core,
            contactEmail: clip(input.contactEmail, FIELD_LIMITS.contactEmail),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'publicTally', id), toPublicTallyPayload(core));
        });
        await batch.commit();
        return inputs.length;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'orders');
      }
    },
    [adminOrders, isAdminUser, user]
  );

  // Admin-only: Update order (writes /orders and mirrors /publicTally atomically)
  const updateOrder = useCallback(
    async (id: string, patch: Partial<OrderInput>): Promise<void> => {
      if (!isAdminUser || !user) return;
      const existing = adminOrders.find((o) => o.id === id);
      if (!existing) return;

      const mergedCore = {
        seq: clampNumber(patch.seq ?? existing.seq, 1, 10000),
        category: patch.category ?? existing.category,
        fullName: clip(patch.fullName ?? existing.fullName, FIELD_LIMITS.fullName),
        jerseyNumber: clip(
          (patch.jerseyNumber ?? existing.jerseyNumber) || '-',
          FIELD_LIMITS.jerseyNumber
        ),
        isCaptain: Boolean(patch.isCaptain ?? existing.isCaptain),
        isFaculty: Boolean(patch.isFaculty ?? existing.isFaculty),
        orderDetails: clip(
          (patch.orderDetails ?? existing.orderDetails) || 'Pending Size / Number',
          FIELD_LIMITS.orderDetails
        ),
        qty: clampNumber(
          Math.round(patch.qty ?? existing.qty),
          0,
          FIELD_LIMITS.maxQty
        ),
        hasSiglakasFee: Boolean(patch.hasSiglakasFee ?? existing.hasSiglakasFee),
        amountPaid: clampNumber(
          patch.amountPaid ?? existing.amountPaid,
          0,
          FIELD_LIMITS.maxAmount
        ),
        datePaid: clip(patch.datePaid ?? existing.datePaid, FIELD_LIMITS.datePaid),
        paymentMethod: patch.paymentMethod ?? existing.paymentMethod,
        transferredStatus: clip(
          patch.transferredStatus ?? existing.transferredStatus,
          FIELD_LIMITS.transferredStatus
        ),
        notes: clip(patch.notes ?? existing.notes, FIELD_LIMITS.notes),
        source: existing.source,
        isSyncedFromFillUp: Boolean(
          patch.isSyncedFromFillUp ?? existing.isSyncedFromFillUp
        ),
        auditFlag: clip(patch.auditFlag ?? existing.auditFlag, FIELD_LIMITS.auditFlag),
      };

      const cleanContactEmail = clip(
        patch.contactEmail ?? existing.contactEmail,
        FIELD_LIMITS.contactEmail
      );

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'orders', id), {
          ...mergedCore,
          contactEmail: cleanContactEmail,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'publicTally', id), toPublicTallyPayload(mergedCore));
        await batch.commit();
        setUnsyncedSheetChanges((c) => c + 1);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${id}`);
      }
    },
    [isAdminUser, user, adminOrders]
  );

  // Admin-only: Quick Mark Fully Paid
  const markOrderFullyPaid = useCallback(
    async (order: ComputedOrder, method: PaymentMethod = 'CASH') => {
      if (!isAdminUser) return;
      const dateStr = `${formatTodayShort()} ${method || 'CASH'}`;
      await updateOrder(order.id, {
        amountPaid: order.totalDue,
        paymentMethod: method,
        datePaid: dateStr,
        auditFlag: '',
      });
    },
    [isAdminUser, updateOrder]
  );

  // Admin-only: Delete order (removes from both /orders and /publicTally, plus any attached receipts)
  const deleteOrder = useCallback(
    async (id: string): Promise<void> => {
      if (!isAdminUser || !user) return;
      try {
        const cleanOrderId = sanitizeId(id);
        const batch = writeBatch(db);
        batch.delete(doc(db, 'orders', cleanOrderId));
        batch.delete(doc(db, 'publicTally', cleanOrderId));
        try {
          const receiptsSnap = await getDocs(
            query(
              collection(db, 'orderReceipts'),
              where('orderId', '==', cleanOrderId),
              limit(30)
            )
          );
          receiptsSnap.docs.forEach((d) => batch.delete(d.ref));
        } catch {
          // Non-fatal if rules are still propagating or none exist
        }
        try {
          const paymentsSnap = await getDocs(
            query(
              collection(db, 'orderPayments'),
              where('orderId', '==', cleanOrderId),
              limit(50)
            )
          );
          paymentsSnap.docs.forEach((d) => batch.delete(d.ref));
        } catch {
          // Non-fatal if rules are still propagating or none exist
        }
        await batch.commit();
        setUnsyncedSheetChanges((c) => c + 1);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `orders/${id}`);
      }
    },
    [isAdminUser, user]
  );

  // Admin-only: Scoped live listener for receipts attached to a single player entry
  const subscribeOrderReceipts = useCallback(
    (
      orderId: string,
      onChange: (receipts: OrderReceipt[]) => void
    ): (() => void) => {
      if (!isAdminUser || !orderId) {
        onChange([]);
        return () => {};
      }
      const cleanOrderId = sanitizeId(orderId);
      const q = query(
        collection(db, 'orderReceipts'),
        where('orderId', '==', cleanOrderId),
        limit(30)
      );
      return onSnapshot(
        q,
        (snap) => {
          const docs: OrderReceipt[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId || ''),
              orderId: String(data.orderId || ''),
              label: String(data.label || ''),
              paymentMethod: (data.paymentMethod as PaymentMethod) || '',
              source:
                data.source === 'camera' ? 'camera' : 'upload',
              receiptDataUrl: String(data.receiptDataUrl || ''),
              createdAtMs: timestampToMs(data.createdAt),
            };
          });
          docs.sort((a, b) => b.createdAtMs - a.createdAtMs);
          onChange(docs);
        },
        () => {
          onChange([]);
        }
      );
    },
    [isAdminUser]
  );

  // Admin-only: Save an uploaded or camera-captured receipt directly to a player entry
  const addOrderReceipt = useCallback(
    async (input: OrderReceiptInput): Promise<void> => {
      if (!isAdminUser || !user) return;
      const cleanOrderId = sanitizeId(input.orderId);
      const id = sanitizeId(
        `rec_${Date.now()}_${Math.floor(Math.random() * 10000)}`
      );
      const dataUrl = input.receiptDataUrl.trim();
      if (dataUrl.length > FIELD_LIMITS.maxDataUrlChars) {
        throw new Error('Receipt image is too large. Please try a smaller photo.');
      }

      try {
        await setDoc(doc(db, 'orderReceipts', id), {
          ownerId: user.uid,
          orderId: cleanOrderId,
          label: clip(input.label, FIELD_LIMITS.receiptLabel),
          paymentMethod: input.paymentMethod,
          source: input.source,
          receiptDataUrl: dataUrl,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `orderReceipts/${id}`);
      }
    },
    [isAdminUser, user]
  );

  // Admin-only: Delete a receipt attached to a player entry
  const deleteOrderReceipt = useCallback(
    async (receiptId: string): Promise<void> => {
      if (!isAdminUser || !user) return;
      try {
        await deleteDoc(doc(db, 'orderReceipts', sanitizeId(receiptId)));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `orderReceipts/${receiptId}`
        );
      }
    },
    [isAdminUser, user]
  );

  // Admin-only: Add an individual split/installment payment entry (auto-preserves prior flat payment!)
  const addOrderPayment = useCallback(
    async (input: OrderPaymentInput): Promise<void> => {
      if (!isAdminUser || !user) return;
      const target = adminOrders.find((o) => o.id === input.orderId);
      if (!target) return;
      const amt = Math.round(clampNumber(input.amount, 0.01, FIELD_LIMITS.maxAmount) * 100) / 100;
      const existingEntries = orderPayments.filter((p) => p.orderId === target.id);
      const now = Date.now();
      const cleanOrderId = sanitizeId(target.id);

      const newDocs: { id: string; entry: OrderPaymentEntry }[] = [];

      // Preserve any legacy flat amountPaid as its own first entry so nothing gets overwritten!
      if (existingEntries.length === 0 && target.amountPaid > 0.009) {
        const legacyMode: PaymentProofMethod =
          target.paymentMethod === 'GCASH' ||
          target.paymentMethod === 'BANK' ||
          target.paymentMethod === 'OTHER'
            ? target.paymentMethod
            : 'CASH';
        const legacyId = sanitizeId(`pay_${now - 1}_${Math.floor(Math.random() * 1000)}`);
        newDocs.push({
          id: legacyId,
          entry: {
            id: legacyId,
            ownerId: user.uid,
            orderId: cleanOrderId,
            amount: Math.round(target.amountPaid * 100) / 100,
            paymentMethod: legacyMode,
            datePaid: clip(target.datePaid || 'Previous payment', FIELD_LIMITS.datePaid),
            notes: 'Previous recorded payment',
            referenceNo: '',
            proofId: '',
            createdAtMs: now - 1,
          },
        });
      }

      const newId = sanitizeId(`pay_${now}_${Math.floor(Math.random() * 10000)}`);
      newDocs.push({
        id: newId,
        entry: {
          id: newId,
          ownerId: user.uid,
          orderId: cleanOrderId,
          amount: amt,
          paymentMethod: input.paymentMethod,
          datePaid: clip(input.datePaid || formatTodayShort(), FIELD_LIMITS.datePaid),
          notes: clip(input.notes || '', 300),
          referenceNo: clip(input.referenceNo || '', FIELD_LIMITS.referenceNo),
          proofId: clip(input.proofId || '', 128),
          createdAtMs: now,
        },
      });

      const nextAllEntries = [...existingEntries, ...newDocs.map((d) => d.entry)];
      const newTotalPaid =
        Math.round(nextAllEntries.reduce((s, e) => s + e.amount, 0) * 100) / 100;
      const summaryDate = formatPaymentSummaryLabel(nextAllEntries);

      const mergedCore = {
        seq: target.seq,
        category: target.category,
        fullName: target.fullName,
        jerseyNumber: target.jerseyNumber || '-',
        isCaptain: Boolean(target.isCaptain),
        isFaculty: Boolean(target.isFaculty),
        orderDetails: target.orderDetails || 'Pending Size / Number',
        qty: target.qty,
        hasSiglakasFee: Boolean(target.hasSiglakasFee),
        amountPaid: clampNumber(newTotalPaid, 0, FIELD_LIMITS.maxAmount),
        datePaid: clip(summaryDate, FIELD_LIMITS.datePaid),
        paymentMethod: input.paymentMethod as PaymentMethod,
        transferredStatus: target.transferredStatus,
        notes: clip(
          input.referenceNo && !target.notes.includes(input.referenceNo)
            ? [target.notes, `Ref: ${input.referenceNo}`].filter(Boolean).join(' | ')
            : target.notes,
          FIELD_LIMITS.notes
        ),
        source: target.source,
        isSyncedFromFillUp: Boolean(target.isSyncedFromFillUp),
        auditFlag: '',
      };

      try {
        const batch = writeBatch(db);
        for (const item of newDocs) {
          batch.set(doc(db, 'orderPayments', item.id), {
            ownerId: user.uid,
            orderId: cleanOrderId,
            amount: item.entry.amount,
            paymentMethod: item.entry.paymentMethod,
            datePaid: item.entry.datePaid,
            notes: item.entry.notes,
            referenceNo: item.entry.referenceNo,
            proofId: item.entry.proofId,
            createdAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'orders', cleanOrderId), {
          ...mergedCore,
          contactEmail: target.contactEmail,
          updatedAt: serverTimestamp(),
        });
        batch.set(
          doc(db, 'publicTally', cleanOrderId),
          toPublicTallyPayload(mergedCore)
        );
        await batch.commit();
        setUnsyncedSheetChanges((c) => c + 1);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `orderPayments/${cleanOrderId}`);
      }
    },
    [isAdminUser, user, adminOrders, orderPayments]
  );

  // Admin-only: Split an existing flat payment (e.g. ₱450 GCASH -> ₱225 CASH + ₱225 GCASH) in one batch
  const splitOrderPayment = useCallback(
    async (
      orderId: string,
      parts: {
        amount: number;
        paymentMethod: PaymentProofMethod;
        datePaid: string;
        notes?: string;
      }[]
    ): Promise<void> => {
      if (!isAdminUser || !user) return;
      const target = adminOrders.find((o) => o.id === orderId);
      if (!target) return;
      const validParts = parts
        .map((p) => ({
          ...p,
          amount: Math.round(clampNumber(p.amount, 0, FIELD_LIMITS.maxAmount) * 100) / 100,
        }))
        .filter((p) => p.amount > 0.009);
      if (validParts.length === 0) return;

      const cleanOrderId = sanitizeId(target.id);
      const existingEntries = orderPayments.filter((p) => p.orderId === target.id);
      const now = Date.now();

      const createdEntries: OrderPaymentEntry[] = validParts.map((p, idx) => ({
        id: sanitizeId(`pay_${now + idx}_${Math.floor(Math.random() * 10000)}`),
        ownerId: user.uid,
        orderId: cleanOrderId,
        amount: p.amount,
        paymentMethod: p.paymentMethod,
        datePaid: clip(p.datePaid || formatTodayShort(), FIELD_LIMITS.datePaid),
        notes: clip(p.notes || '', 300),
        referenceNo: '',
        proofId: '',
        createdAtMs: now + idx,
      }));

      const newTotalPaid =
        Math.round(createdEntries.reduce((s, e) => s + e.amount, 0) * 100) / 100;
      const summaryDate = formatPaymentSummaryLabel(createdEntries);
      const lastMode = createdEntries[createdEntries.length - 1].paymentMethod;

      const mergedCore = {
        seq: target.seq,
        category: target.category,
        fullName: target.fullName,
        jerseyNumber: target.jerseyNumber || '-',
        isCaptain: Boolean(target.isCaptain),
        isFaculty: Boolean(target.isFaculty),
        orderDetails: target.orderDetails || 'Pending Size / Number',
        qty: target.qty,
        hasSiglakasFee: Boolean(target.hasSiglakasFee),
        amountPaid: clampNumber(newTotalPaid, 0, FIELD_LIMITS.maxAmount),
        datePaid: clip(summaryDate, FIELD_LIMITS.datePaid),
        paymentMethod: lastMode as PaymentMethod,
        transferredStatus: target.transferredStatus,
        notes: target.notes,
        source: target.source,
        isSyncedFromFillUp: Boolean(target.isSyncedFromFillUp),
        auditFlag: '',
      };

      try {
        const batch = writeBatch(db);
        // Replace any old entries for this order cleanly
        for (const old of existingEntries) {
          batch.delete(doc(db, 'orderPayments', sanitizeId(old.id)));
        }
        for (const entry of createdEntries) {
          batch.set(doc(db, 'orderPayments', entry.id), {
            ownerId: user.uid,
            orderId: cleanOrderId,
            amount: entry.amount,
            paymentMethod: entry.paymentMethod,
            datePaid: entry.datePaid,
            notes: entry.notes,
            referenceNo: entry.referenceNo,
            proofId: entry.proofId,
            createdAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'orders', cleanOrderId), {
          ...mergedCore,
          contactEmail: target.contactEmail,
          updatedAt: serverTimestamp(),
        });
        batch.set(
          doc(db, 'publicTally', cleanOrderId),
          toPublicTallyPayload(mergedCore)
        );
        await batch.commit();
        setUnsyncedSheetChanges((c) => c + 1);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `orderPayments/${cleanOrderId}`);
      }
    },
    [isAdminUser, user, adminOrders, orderPayments]
  );

  // Admin-only: Delete a single payment entry and recompute parent order total
  const deleteOrderPayment = useCallback(
    async (paymentId: string): Promise<void> => {
      if (!isAdminUser || !user) return;
      const entry = orderPayments.find((p) => p.id === paymentId);
      if (!entry) return;
      const target = adminOrders.find((o) => o.id === entry.orderId);
      const remaining = orderPayments.filter(
        (p) => p.orderId === entry.orderId && p.id !== paymentId
      );

      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'orderPayments', sanitizeId(paymentId)));
        if (target) {
          const newTotalPaid =
            Math.round(remaining.reduce((s, e) => s + e.amount, 0) * 100) / 100;
          const summaryDate = formatPaymentSummaryLabel(remaining);
          const lastMode: PaymentMethod =
            remaining.length > 0
              ? remaining[remaining.length - 1].paymentMethod
              : '';
          const mergedCore = {
            seq: target.seq,
            category: target.category,
            fullName: target.fullName,
            jerseyNumber: target.jerseyNumber || '-',
            isCaptain: Boolean(target.isCaptain),
            isFaculty: Boolean(target.isFaculty),
            orderDetails: target.orderDetails || 'Pending Size / Number',
            qty: target.qty,
            hasSiglakasFee: Boolean(target.hasSiglakasFee),
            amountPaid: clampNumber(newTotalPaid, 0, FIELD_LIMITS.maxAmount),
            datePaid: clip(summaryDate, FIELD_LIMITS.datePaid),
            paymentMethod: lastMode,
            transferredStatus: target.transferredStatus,
            notes: target.notes,
            source: target.source,
            isSyncedFromFillUp: Boolean(target.isSyncedFromFillUp),
            auditFlag: target.auditFlag,
          };
          const cleanOrderId = sanitizeId(target.id);
          batch.update(doc(db, 'orders', cleanOrderId), {
            ...mergedCore,
            contactEmail: target.contactEmail,
            updatedAt: serverTimestamp(),
          });
          batch.set(
            doc(db, 'publicTally', cleanOrderId),
            toPublicTallyPayload(mergedCore)
          );
        }
        await batch.commit();
        setUnsyncedSheetChanges((c) => c + 1);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `orderPayments/${paymentId}`);
      }
    },
    [isAdminUser, user, orderPayments, adminOrders]
  );

  // Google-signed-in player: Submit payment receipt proof
  const submitPaymentProof = useCallback(
    async (input: PaymentProofInput): Promise<void> => {
      if (!user || !user.emailVerified || !user.email) {
        throw new Error('Please sign in with a verified Google account first.');
      }
      const id = sanitizeId(
        `proof_${Date.now()}_${Math.floor(Math.random() * 10000)}`
      );
      const dataUrl = input.receiptDataUrl.trim();
      if (dataUrl.length > FIELD_LIMITS.maxDataUrlChars) {
        throw new Error('Receipt image exceeds maximum allowed size.');
      }

      try {
        await setDoc(doc(db, 'paymentProofs', id), {
          submitterUid: user.uid,
          submitterGoogleEmail: clip(user.email, FIELD_LIMITS.contactEmail),
          surname: clip(input.surname.toUpperCase(), FIELD_LIMITS.surname),
          firstName: clip(input.firstName, FIELD_LIMITS.firstName),
          email: clip(input.email, FIELD_LIMITS.contactEmail),
          paidForNote: clip(input.paidForNote, FIELD_LIMITS.paidForNote),
          amountSubmitted: clampNumber(
            input.amountSubmitted,
            1,
            FIELD_LIMITS.maxAmount
          ),
          paymentMethod: input.paymentMethod,
          referenceNo: clip(input.referenceNo, FIELD_LIMITS.referenceNo),
          paidDateTime: clip(input.paidDateTime, FIELD_LIMITS.paidDateTime),
          receiptDataUrl: dataUrl,
          status: 'Pending Review',
          adminNote: '',
          matchedOrderId: '',
          uploadedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `paymentProofs/${id}`);
      }
    },
    [user]
  );

  // Admin-only: Approve or Reject a payment receipt (optionally credits a matched order!)
  const reviewPaymentProof = useCallback(
    async (params: {
      proof: PaymentProof;
      status: PaymentProofStatus;
      adminNote: string;
      matchedOrderId: string;
      applyToOrder: boolean;
    }): Promise<void> => {
      if (!isAdminUser || !user) return;
      const { proof, status, adminNote, matchedOrderId, applyToOrder } = params;
      try {
        await updateDoc(doc(db, 'paymentProofs', proof.id), {
          status,
          adminNote: clip(adminNote, FIELD_LIMITS.adminNote),
          matchedOrderId: matchedOrderId ? sanitizeId(matchedOrderId) : '',
          updatedAt: serverTimestamp(),
        });

        if (status === 'Approved' && applyToOrder && matchedOrderId) {
          const target = adminOrders.find((o) => o.id === matchedOrderId);
          if (target) {
            const proofTag = proof.referenceNo
              ? `Receipt Ref: ${proof.referenceNo}`
              : `Receipt verified (${proof.paidDateTime})`;
            await addOrderPayment({
              orderId: target.id,
              amount: proof.amountSubmitted,
              paymentMethod: proof.paymentMethod,
              datePaid: clip(proof.paidDateTime || formatTodayShort(), FIELD_LIMITS.datePaid),
              notes: clip(proofTag, 300),
              referenceNo: proof.referenceNo,
              proofId: proof.id,
            });
            if (!target.contactEmail && proof.email) {
              await updateOrder(target.id, { contactEmail: proof.email });
            }
          }
        }
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `paymentProofs/${proof.id}`
        );
      }
    },
    [isAdminUser, user, adminOrders, addOrderPayment, updateOrder]
  );

  // Delete payment proof (admin or submitter while still Pending Review)
  const deletePaymentProof = useCallback(
    async (proofId: string): Promise<void> => {
      if (!user || !user.emailVerified) return;
      try {
        await deleteDoc(doc(db, 'paymentProofs', sanitizeId(proofId)));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `paymentProofs/${proofId}`
        );
      }
    },
    [user]
  );

  // Admin-only: Log payment reminder
  const logReminder = useCallback(
    async (params: {
      orderIds: string[];
      recipientName: string;
      category: string;
      balanceAtSend: number;
      channel: ReminderChannel;
      templateKey: ReminderTemplateKey;
      messagePreview: string;
    }) => {
      if (!isAdminUser || !user) return;
      const boundedOrderIds = params.orderIds
        .slice(0, FIELD_LIMITS.maxOrderIdsPerReminder)
        .map(String);
      if (boundedOrderIds.length === 0) return;

      const id = sanitizeId(
        `rem_${Date.now()}_${Math.floor(Math.random() * 1000)}`
      );
      try {
        await setDoc(doc(db, 'reminders', id), {
          ownerId: user.uid,
          orderIds: boundedOrderIds,
          recipientName: clip(params.recipientName, FIELD_LIMITS.fullName),
          category: clip(params.category, 80),
          balanceAtSend: clampNumber(
            params.balanceAtSend,
            0,
            FIELD_LIMITS.maxAmount
          ),
          channel: params.channel,
          templateKey: params.templateKey,
          messagePreview: clip(
            params.messagePreview,
            FIELD_LIMITS.messagePreview
          ),
          sentAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reminders/${id}`);
      }
    },
    [isAdminUser, user]
  );

  // Admin-only: Update workspace settings
  const updateSettings = useCallback(
    async (
      patch: Partial<Omit<WorkspaceSettings, 'ownerId' | 'updatedAtMs'>>
    ) => {
      if (!isAdminUser || !user) return;
      const merged: WorkspaceSettings = {
        ...settings,
        ...patch,
        jerseyPrice: clampNumber(
          patch.jerseyPrice ?? settings.jerseyPrice,
          1,
          10000
        ),
        siglakasFee: clampNumber(
          patch.siglakasFee ?? settings.siglakasFee,
          0,
          5000
        ),
        eventTitle: clip(
          patch.eventTitle ?? settings.eventTitle,
          FIELD_LIMITS.eventTitle
        ),
        paymentInstructions: clip(
          patch.paymentInstructions ?? settings.paymentInstructions,
          FIELD_LIMITS.paymentInstructions
        ),
        customTemplate: clip(
          patch.customTemplate ?? settings.customTemplate,
          FIELD_LIMITS.customTemplate
        ),
        updatedAtMs: Date.now(),
      };

      try {
        const ref = doc(db, 'settings', GLOBAL_SETTINGS_ID);
        if (publicSettings) {
          await updateDoc(ref, {
            jerseyPrice: merged.jerseyPrice,
            siglakasFee: merged.siglakasFee,
            eventTitle: merged.eventTitle,
            paymentInstructions: merged.paymentInstructions,
            defaultTemplateKey: merged.defaultTemplateKey,
            customTemplate: merged.customTemplate,
            seedCompleted: merged.seedCompleted,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ownerId: user.uid,
            jerseyPrice: merged.jerseyPrice,
            siglakasFee: merged.siglakasFee,
            eventTitle: merged.eventTitle,
            paymentInstructions: merged.paymentInstructions,
            defaultTemplateKey: merged.defaultTemplateKey,
            customTemplate: merged.customTemplate,
            seedCompleted: merged.seedCompleted,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `settings/${GLOBAL_SETTINGS_ID}`
        );
      }
    },
    [settings, isAdminUser, user, publicSettings]
  );

  // Admin-only: Upload/Update GCash QR image displayed to all players
  const saveGcashQr = useCallback(
    async (label: string, dataUrl: string): Promise<void> => {
      if (!isAdminUser || !user) return;
      try {
        await setDoc(doc(db, 'publicAssets', GCASH_QR_ASSET_ID), {
          label: clip(label || 'GCash InstaPay QR', 120),
          dataUrl: dataUrl.trim(),
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `publicAssets/${GCASH_QR_ASSET_ID}`
        );
      }
    },
    [isAdminUser, user]
  );

  const removeGcashQr = useCallback(async (): Promise<void> => {
    if (!isAdminUser || !user) return;
    try {
      await deleteDoc(doc(db, 'publicAssets', GCASH_QR_ASSET_ID));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `publicAssets/${GCASH_QR_ASSET_ID}`
      );
    }
  }, [isAdminUser, user]);

  // Admin-only: Persist Google Sheets backup config (links, tabs, flags — never OAuth tokens)
  const saveSheetBackupConfig = useCallback(
    async (data: SheetBackupConfigData): Promise<void> => {
      if (!isAdminUser || !user) return;
      const sanitized = {
        fillUpUrl: clip(data.fillUpUrl, 400),
        fillUpSpreadsheetId: clip(data.fillUpSpreadsheetId, 128),
        fillUpTab: clip(data.fillUpTab, 120),
        fillUpCategory: data.fillUpCategory,
        tallyUrl: clip(data.tallyUrl, 400),
        tallySpreadsheetId: clip(data.tallySpreadsheetId, 128),
        tallyTab: clip(data.tallyTab, 120),
        lastFillUpSync: clip(data.lastFillUpSync, 64),
        lastTallySync: clip(data.lastTallySync, 64),
        autoSyncEnabled: Boolean(data.autoSyncEnabled),
        dismissedFillUpNames: (data.dismissedFillUpNames || [])
          .map((s) => clip(String(s), 160))
          .filter(Boolean)
          .slice(-100),
        updatedAt: serverTimestamp(),
      };
      try {
        const ref = doc(db, 'adminConfigs', SHEETS_BACKUP_CONFIG_ID);
        if (sheetBackupConfig) {
          await updateDoc(ref, sanitized);
        } else {
          await setDoc(ref, {
            ownerId: user.uid,
            ...sanitized,
          });
        }
      } catch (err) {
        // Non-fatal if rules aren't yet propagated; keep local cache working
        console.warn('Could not save sheet backup config to cloud:', err);
      }
    },
    [isAdminUser, user, sheetBackupConfig]
  );

  // Admin-only: Log cashout / transfer / supplier payment / expense
  const addMoneyTransfer = useCallback(
    async (input: MoneyTransferInput): Promise<void> => {
      if (!isAdminUser || !user) return;
      const id = sanitizeId(
        `trn_${Date.now()}_${Math.floor(Math.random() * 10000)}`
      );
      try {
        await setDoc(doc(db, 'moneyTransfers', id), {
          ownerId: user.uid,
          transferType: input.transferType,
          amount: clampNumber(input.amount, 0.01, FIELD_LIMITS.maxTransferAmount),
          fromAccount: clip(input.fromAccount || 'Cash on Hand', 80),
          toDestination: clip(input.toDestination, 120),
          dateLabel: clip(input.dateLabel || formatTodayShort(), 64),
          notes: clip(input.notes, 400),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `moneyTransfers/${id}`);
      }
    },
    [isAdminUser, user]
  );

  const deleteMoneyTransfer = useCallback(
    async (transferId: string): Promise<void> => {
      if (!isAdminUser || !user) return;
      try {
        await deleteDoc(doc(db, 'moneyTransfers', sanitizeId(transferId)));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `moneyTransfers/${transferId}`
        );
      }
    },
    [isAdminUser, user]
  );

  // Admin-only: Create or update zero-price supplier guest access link
  const saveSupplierShare = useCallback(
    async (params: {
      code: string;
      label: string;
      enabled: boolean;
      previousCode?: string;
    }): Promise<string> => {
      if (!isAdminUser || !user) {
        throw new Error('Admin sign-in required.');
      }
      const cleanCode = params.code
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '');
      if (cleanCode.length < 6) {
        throw new Error(
          'Guest access code must be at least 6 characters (letters, numbers, - or _).'
        );
      }
      const items = toSupplierRosterItems(adminOrders);
      const payload = {
        ownerId: user.uid,
        label: clip(params.label || 'Jersey Production List', 100),
        eventTitle: clip(settings.eventTitle || 'Siglakas 2027', 120),
        enabled: Boolean(params.enabled),
        items,
        updatedAt: serverTimestamp(),
      };
      try {
        const ref = doc(db, 'supplierShares', cleanCode);
        if (supplierShare && supplierShare.code === cleanCode) {
          await updateDoc(ref, {
            label: payload.label,
            eventTitle: payload.eventTitle,
            enabled: payload.enabled,
            items: payload.items,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, payload);
        }
        if (params.previousCode && params.previousCode !== cleanCode) {
          await deleteDoc(doc(db, 'supplierShares', params.previousCode)).catch(
            () => {}
          );
        }
        return cleanCode;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `supplierShares/${cleanCode}`
        );
      }
    },
    [isAdminUser, user, adminOrders, settings.eventTitle, supplierShare]
  );

  const revokeSupplierShare = useCallback(
    async (code: string): Promise<void> => {
      if (!isAdminUser || !user || !code) return;
      try {
        await deleteDoc(doc(db, 'supplierShares', sanitizeId(code)));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `supplierShares/${code}`);
      }
    },
    [isAdminUser, user]
  );

  // Public guest lookup: fetches single doc by exact secret code (no list permission)
  const fetchSupplierShareByCode = useCallback(
    async (rawCode: string): Promise<SupplierShare | null> => {
      const cleanCode = rawCode
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '');
      if (cleanCode.length < 6) return null;
      const snap = await getDoc(doc(db, 'supplierShares', cleanCode));
      if (!snap.exists()) return null;
      const data = snap.data();
      if (!data.enabled && !isAdminUser) return null;
      return {
        code: snap.id,
        ownerId: String(data.ownerId || ''),
        label: String(data.label || 'Jersey Production List'),
        eventTitle: String(data.eventTitle || 'Siglakas 2027'),
        enabled: Boolean(data.enabled),
        items: Array.isArray(data.items)
          ? (data.items as SupplierRosterItem[])
          : [],
        updatedAtMs: timestampToMs(data.updatedAt),
      };
    },
    [isAdminUser]
  );

  // Auto-keep active zero-price supplier roster in sync when admin edits orders
  useEffect(() => {
    if (!isAdminUser || !user || !supplierShare || !supplierShare.enabled) {
      return;
    }
    const items = toSupplierRosterItems(adminOrders);
    const currentSignature = JSON.stringify(items);
    const remoteSignature = JSON.stringify(supplierShare.items);
    if (
      currentSignature === remoteSignature &&
      supplierShare.eventTitle === settings.eventTitle
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void updateDoc(doc(db, 'supplierShares', supplierShare.code), {
        label: supplierShare.label,
        eventTitle: clip(settings.eventTitle || 'Siglakas 2027', 120),
        enabled: supplierShare.enabled,
        items,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdminUser, user, adminOrders, settings.eventTitle, supplierShare?.code, supplierShare?.enabled]);

  const pendingProofsCount = useMemo(
    () => paymentProofs.filter((p) => p.status === 'Pending Review').length,
    [paymentProofs]
  );

  return {
    authReady,
    user,
    authError,
    isAdminUser,
    isCloudMode,
    cloudLoading: isAdminUser ? adminLoading : publicLoading,
    cloudSeeded,
    isPublicTallyLive,
    publicTallyNeedsSync,
    isSeeding,
    syncError,
    orders: computedOrders,
    reminders: adminReminders,
    paymentProofs,
    pendingProofsCount,
    moneyTransfers,
    supplierShare,
    gcashQr,
    sheetBackupConfig,
    sheetBackupLoaded,
    settings,
    summary,
    signInBasic,
    signInGoogle,
    signOutGoogle,
    sheetsAccessToken,
    unsyncedSheetChanges,
    clearSheetsToken,
    markSheetSynced,
    seedCloudFromCsv,
    syncAllToPublicTally,
    addOrder,
    addOrdersBatch,
    updateOrder,
    markOrderFullyPaid,
    deleteOrder,
    subscribeOrderReceipts,
    addOrderReceipt,
    deleteOrderReceipt,
    orderPayments,
    addOrderPayment,
    splitOrderPayment,
    deleteOrderPayment,
    addMoneyTransfer,
    deleteMoneyTransfer,
    saveSupplierShare,
    revokeSupplierShare,
    fetchSupplierShareByCode,
    submitPaymentProof,
    reviewPaymentProof,
    deletePaymentProof,
    logReminder,
    updateSettings,
    saveGcashQr,
    removeGcashQr,
    saveSheetBackupConfig,
  };
}
