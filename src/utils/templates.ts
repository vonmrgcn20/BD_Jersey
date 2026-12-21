import {
  ComputedOrder,
  GroupedReminderRecipient,
  ReminderTemplateKey,
} from '../types';
import { formatPHP } from './calculations';

export const REMINDER_TEMPLATES: Record<
  ReminderTemplateKey,
  { label: string; description: string; body: string }
> = {
  taglish: {
    label: 'Friendly Taglish',
    description: 'Best for team GC and Messenger reminders',
    body: `Hi {name}! Friendly reminder lang po for your {event} jersey order ({category}):\n\n{orderList}\n\nTotal Due: {totalDue}\nPaid: {paid}\nRemaining Balance: {balance}\n\n{paymentInstructions}\n\nThank you po! Reply na lang if settled na or may correction sa size/number.`,
  },
  formal: {
    label: 'Formal English',
    description: 'Good for faculty, coaches, and email reminders',
    body: `Good day, {name}.\n\nThis is a payment reminder regarding your {event} jersey order under {category}:\n\n{orderList}\n\nTotal Amount Due: {totalDue}\nAmount Paid: {paid}\nOutstanding Balance: {balance}\n\n{paymentInstructions}\n\nKindly confirm once payment has been settled or let us know if any adjustment is needed. Thank you!`,
  },
  short: {
    label: 'Short Notice',
    description: 'Quick copy-paste for follow-ups',
    body: `{event} Jersey Payment Reminder — {name}: Balance {balance} ({orderSummary}). Paid so far: {paid} of {totalDue}. {paymentInstructions}`,
  },
};

export function renderReminderMessage(
  recipient: GroupedReminderRecipient,
  templateKey: ReminderTemplateKey,
  eventTitle: string,
  paymentInstructions: string,
  customTemplate?: string
): string {
  const base =
    customTemplate && customTemplate.trim().length > 0
      ? customTemplate
      : REMINDER_TEMPLATES[templateKey].body;

  const orderLines = recipient.orders
    .map((o) => {
      const jerseyTag = o.jerseyNumber && o.jerseyNumber !== '-' ? `#${o.jerseyNumber}` : 'TBD#';
      const feeNote = o.hasSiglakasFee ? 'incl. ₱70 fee' : 'pasabay / ₱0 fee';
      return `• ${jerseyTag} ${o.orderDetails} (${o.qty} pc, ${feeNote}) — ${formatPHP(o.balance)}`;
    })
    .join('\n');

  const summary = recipient.orders
    .map((o) => `${o.orderDetails}`)
    .join('; ');

  const pendingNote = recipient.hasPendingSize
    ? '\nNote: Size / jersey # is still pending confirmation.'
    : '';

  return base
    .replaceAll('{name}', recipient.recipientName)
    .replaceAll('{event}', eventTitle)
    .replaceAll('{category}', recipient.categories.join(', '))
    .replaceAll('{orderList}', `${orderLines}${pendingNote}`)
    .replaceAll('{orderSummary}', summary)
    .replaceAll('{totalDue}', formatPHP(recipient.totalDue))
    .replaceAll('{paid}', formatPHP(recipient.totalPaid))
    .replaceAll('{balance}', formatPHP(recipient.totalBalance))
    .replaceAll('{paymentInstructions}', paymentInstructions.trim());
}

export function buildGroupChatSummary(
  recipients: GroupedReminderRecipient[],
  eventTitle: string,
  categoryLabel: string,
  paymentInstructions: string
): string {
  const lines = recipients.map((r, idx) => {
    const statusLabel = r.hasPendingSize && r.totalBalance === 0
      ? 'Pending Size / #'
      : r.totalPaid > 0
      ? `Partial · Bal ${formatPHP(r.totalBalance)}`
      : `Unpaid · ${formatPHP(r.totalBalance)}`;
    return `${idx + 1}. ${r.recipientName} — ${statusLabel}`;
  });

  const totalPending = recipients.reduce((s, r) => s + r.totalBalance, 0);

  return [
    `${eventTitle} Jersey Payment Audit — ${categoryLabel}`,
    `Pending Accounts: ${recipients.length} · Total Balance: ${formatPHP(totalPending)}`,
    '',
    ...lines,
    '',
    paymentInstructions.trim(),
    'Please message us once settled so we can update the tally in real time. Salamat!',
  ].join('\n');
}

export function buildSingleOrderMessage(
  order: ComputedOrder,
  eventTitle: string,
  paymentInstructions: string
): string {
  const recipient: GroupedReminderRecipient = {
    groupKey: order.id,
    recipientName: order.fullName,
    primaryCategory: order.category,
    categories: [order.category],
    orders: [order],
    totalDue: order.totalDue,
    totalPaid: order.amountPaid,
    totalBalance: Math.max(0, order.balance),
    totalQty: order.qty,
    contactEmail: order.contactEmail,
    hasPendingSize: order.status === 'Pending Size',
    lastRemindedAtMs: null,
    lastReminderChannel: null,
  };
  return renderReminderMessage(recipient, 'taglish', eventTitle, paymentInstructions);
}
