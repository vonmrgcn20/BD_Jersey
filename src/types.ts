export type OrderCategory =
  | 'Volleyball - Women'
  | 'Volleyball - Men'
  | 'Basketball - Men'
  | 'Table Tennis - Men'
  | 'Table Tennis - Women'
  | 'Badminton - Men'
  | 'Badminton - Women'
  | 'Chess - Men'
  | 'Chess - Women'
  | 'Magpapasabay / Others';

export const ORDER_CATEGORIES: OrderCategory[] = [
  'Volleyball - Women',
  'Volleyball - Men',
  'Basketball - Men',
  'Table Tennis - Men',
  'Table Tennis - Women',
  'Badminton - Men',
  'Badminton - Women',
  'Chess - Men',
  'Chess - Women',
  'Magpapasabay / Others',
];

export type PaymentMethod = '' | 'CASH' | 'BANK' | 'GCASH' | 'OTHER';
export type OrderSource = 'master_csv' | 'fillup_sheet' | 'manual' | 'pasabay';
export type PaymentStatus = 'Paid' | 'Overpaid' | 'Partial' | 'Unpaid' | 'Pending Size';
export type ReminderChannel = 'gc_copy' | 'direct_copy' | 'email' | 'messenger';
export type ReminderTemplateKey = 'taglish' | 'formal' | 'short';

export interface JerseyOrder {
  id: string;
  ownerId: string;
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
  source: OrderSource;
  isSyncedFromFillUp: boolean;
  auditFlag: string;
  contactEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ComputedOrder extends JerseyOrder {
  jerseyCost: number;
  siglakasFee: number;
  totalDue: number;
  balance: number;
  status: PaymentStatus;
  hasAuditWarning: boolean;
}

export interface ReminderLog {
  id: string;
  ownerId: string;
  orderIds: string[];
  recipientName: string;
  category: string;
  balanceAtSend: number;
  channel: ReminderChannel;
  templateKey: ReminderTemplateKey;
  messagePreview: string;
  sentAtMs: number;
}

export interface WorkspaceSettings {
  ownerId: string;
  jerseyPrice: number;
  siglakasFee: number;
  eventTitle: string;
  paymentInstructions: string;
  defaultTemplateKey: ReminderTemplateKey;
  customTemplate: string;
  seedCompleted: boolean;
  updatedAtMs: number;
}

export interface SummaryStats {
  totalRows: number;
  totalJerseys: number;
  totalJerseyCost: number;
  totalSiglakasFee: number;
  totalDue: number;
  totalPaid: number;
  totalBalance: number;
  collectionPct: number;
  cashPaid: number;
  bankPaid: number;
  gcashPaid: number;
  otherPaid: number;
  paidCount: number;
  overpaidCount: number;
  partialCount: number;
  unpaidCount: number;
  pendingSizeCount: number;
  auditFlagCount: number;
  cashoutCount: number;
}

export interface GroupedReminderRecipient {
  groupKey: string;
  recipientName: string;
  primaryCategory: OrderCategory;
  categories: OrderCategory[];
  orders: ComputedOrder[];
  totalDue: number;
  totalPaid: number;
  totalBalance: number;
  totalQty: number;
  contactEmail: string;
  hasPendingSize: boolean;
  lastRemindedAtMs: number | null;
  lastReminderChannel: ReminderChannel | null;
}

export type PaymentProofStatus = 'Pending Review' | 'Approved' | 'Rejected';
export type PaymentProofMethod = 'GCASH' | 'BANK' | 'CASH' | 'OTHER';

export interface PaymentProof {
  id: string;
  submitterUid: string;
  submitterGoogleEmail: string;
  surname: string;
  firstName: string;
  email: string;
  paidForNote: string;
  amountSubmitted: number;
  paymentMethod: PaymentProofMethod;
  referenceNo: string;
  paidDateTime: string;
  receiptDataUrl: string;
  status: PaymentProofStatus;
  adminNote: string;
  matchedOrderId: string;
  uploadedAtMs: number;
  updatedAtMs: number;
}

export interface PublicAsset {
  id: string;
  label: string;
  dataUrl: string;
  updatedBy: string;
  updatedAtMs: number;
}

export type OrderReceiptSource = 'upload' | 'camera';

export interface OrderReceipt {
  id: string;
  ownerId: string;
  orderId: string;
  label: string;
  paymentMethod: PaymentMethod;
  source: OrderReceiptSource;
  receiptDataUrl: string;
  createdAtMs: number;
}

export interface OrderPaymentEntry {
  id: string;
  ownerId: string;
  orderId: string;
  amount: number;
  paymentMethod: PaymentProofMethod;
  datePaid: string;
  notes: string;
  referenceNo: string;
  proofId: string;
  createdAtMs: number;
}

export type MoneyTransferType =
  | 'cashout'
  | 'transfer'
  | 'supplier_payment'
  | 'expense';

export interface MoneyTransfer {
  id: string;
  ownerId: string;
  transferType: MoneyTransferType;
  amount: number;
  fromAccount: string;
  toDestination: string;
  dateLabel: string;
  notes: string;
  createdAtMs: number;
}

export interface SupplierRosterItem {
  seq: number;
  category: OrderCategory;
  fullName: string;
  jerseyNumber: string;
  isCaptain: boolean;
  isFaculty: boolean;
  orderDetails: string;
  qty: number;
}

export interface SupplierShare {
  code: string;
  ownerId: string;
  label: string;
  eventTitle: string;
  enabled: boolean;
  items: SupplierRosterItem[];
  updatedAtMs: number;
}

export const FIELD_LIMITS = {
  fullName: 160,
  surname: 80,
  firstName: 80,
  paidForNote: 400,
  referenceNo: 80,
  paidDateTime: 64,
  adminNote: 300,
  receiptLabel: 200,
  maxDataUrlChars: 340000,
  jerseyNumber: 16,
  orderDetails: 300,
  datePaid: 64,
  transferredStatus: 64,
  notes: 500,
  auditFlag: 240,
  contactEmail: 160,
  eventTitle: 120,
  paymentInstructions: 600,
  customTemplate: 1000,
  messagePreview: 1000,
  maxQty: 50,
  maxAmount: 100000,
  maxTransferAmount: 1000000,
  maxOrderIdsPerReminder: 20,
} as const;
