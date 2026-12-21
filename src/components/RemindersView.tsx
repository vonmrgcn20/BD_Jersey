import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Mail,
  MessageSquare,
  Search,
  Send,
} from 'lucide-react';
import {
  ComputedOrder,
  GroupedReminderRecipient,
  ORDER_CATEGORIES,
  OrderCategory,
  ReminderChannel,
  ReminderLog,
  ReminderTemplateKey,
  WorkspaceSettings,
} from '../types';
import {
  formatPHP,
  formatShortDate,
  groupPendingRecipients,
} from '../utils/calculations';
import {
  REMINDER_TEMPLATES,
  buildGroupChatSummary,
  renderReminderMessage,
} from '../utils/templates';

interface RemindersViewProps {
  orders: ComputedOrder[];
  reminderLogs: ReminderLog[];
  settings: WorkspaceSettings;
  onLogReminder: (params: {
    orderIds: string[];
    recipientName: string;
    category: string;
    balanceAtSend: number;
    channel: ReminderChannel;
    templateKey: ReminderTemplateKey;
    messagePreview: string;
  }) => Promise<void>;
  onUpdateSettings: (
    patch: Partial<Omit<WorkspaceSettings, 'ownerId' | 'updatedAtMs'>>
  ) => Promise<void>;
  onToast: (msg: string) => void;
}

export const RemindersView: React.FC<RemindersViewProps> = ({
  orders,
  reminderLogs,
  settings,
  onLogReminder,
  onUpdateSettings,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | OrderCategory>('All');
  const [onlyUnreminded, setOnlyUnreminded] = useState(false);
  const [templateKey, setTemplateKey] = useState<ReminderTemplateKey>(
    settings.defaultTemplateKey || 'taglish'
  );
  const [instructionsDraft, setInstructionsDraft] = useState(
    settings.paymentInstructions
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  const recipients = useMemo(
    () => groupPendingRecipients(orders, reminderLogs),
    [orders, reminderLogs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    return recipients.filter((r) => {
      if (
        categoryFilter !== 'All' &&
        !r.categories.includes(categoryFilter)
      ) {
        return false;
      }
      if (
        onlyUnreminded &&
        r.lastRemindedAtMs &&
        r.lastRemindedAtMs >= todayStart.getTime()
      ) {
        return false;
      }
      if (q) {
        const hay = `${r.recipientName} ${r.categories.join(' ')} ${r.orders
          .map((o) => o.orderDetails)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recipients, categoryFilter, onlyUnreminded, search]);

  const totalPendingBalance = useMemo(
    () => filtered.reduce((s, r) => s + r.totalBalance, 0),
    [filtered]
  );

  const activePreviewRecipient = useMemo(() => {
    if (!filtered.length) return null;
    if (previewKey) {
      const found = filtered.find((r) => r.groupKey === previewKey);
      if (found) return found;
    }
    return filtered[0];
  }, [filtered, previewKey]);

  const handleSaveInstructions = async () => {
    setSavingSettings(true);
    try {
      await onUpdateSettings({
        paymentInstructions: instructionsDraft,
        defaultTemplateKey: templateKey,
      });
      onToast('Reminder settings saved');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCopyRecipient = async (r: GroupedReminderRecipient) => {
    const msg = renderReminderMessage(
      r,
      templateKey,
      settings.eventTitle,
      instructionsDraft
    );
    try {
      await navigator.clipboard.writeText(msg);
      await onLogReminder({
        orderIds: r.orders.map((o) => o.id),
        recipientName: r.recipientName,
        category: r.primaryCategory,
        balanceAtSend: r.totalBalance,
        channel: 'direct_copy',
        templateKey,
        messagePreview: msg.slice(0, 900),
      });
      onToast(`Copied & logged reminder for ${r.recipientName}`);
    } catch {
      onToast('Clipboard unavailable — select text in the preview panel');
    }
  };

  const handleMarkReminded = async (r: GroupedReminderRecipient) => {
    const msg = renderReminderMessage(
      r,
      templateKey,
      settings.eventTitle,
      instructionsDraft
    );
    await onLogReminder({
      orderIds: r.orders.map((o) => o.id),
      recipientName: r.recipientName,
      category: r.primaryCategory,
      balanceAtSend: r.totalBalance,
      channel: 'messenger',
      templateKey,
      messagePreview: msg.slice(0, 900),
    });
    onToast(`Marked ${r.recipientName} as reminded`);
  };

  const handleCopyGroupChatList = async () => {
    if (filtered.length === 0) return;
    const label = categoryFilter === 'All' ? 'All Teams' : categoryFilter;
    const summary = buildGroupChatSummary(
      filtered,
      settings.eventTitle,
      label,
      instructionsDraft
    );
    try {
      await navigator.clipboard.writeText(summary);
      await onLogReminder({
        orderIds: filtered.flatMap((r) => r.orders.map((o) => o.id)).slice(0, 20),
        recipientName: `Group Summary (${filtered.length} accounts)`,
        category: label,
        balanceAtSend: totalPendingBalance,
        channel: 'gc_copy',
        templateKey,
        messagePreview: summary.slice(0, 900),
      });
      onToast(`Copied GC reminder list for ${label}`);
    } catch {
      onToast('Could not copy group summary');
    }
  };

  const handleEmailRecipient = async (r: GroupedReminderRecipient) => {
    const msg = renderReminderMessage(
      r,
      templateKey,
      settings.eventTitle,
      instructionsDraft
    );
    const subject = encodeURIComponent(
      `${settings.eventTitle} Jersey Payment Reminder — Balance ${formatPHP(r.totalBalance)}`
    );
    const body = encodeURIComponent(msg);
    const link = document.createElement('a');
    link.href = `mailto:${r.contactEmail}?subject=${subject}&body=${body}`;
    link.click();
    await onLogReminder({
      orderIds: r.orders.map((o) => o.id),
      recipientName: r.recipientName,
      category: r.primaryCategory,
      balanceAtSend: r.totalBalance,
      channel: 'email',
      templateKey,
      messagePreview: msg.slice(0, 900),
    });
    onToast(`Opened email draft for ${r.recipientName}`);
  };

  return (
    <div className="space-y-6">
      {/* Top Controls + Bulk GC Summary */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Pending Balance Reminders
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            <span className="font-mono font-medium text-slate-900">
              {filtered.length}
            </span>{' '}
            grouped accounts ·{' '}
            <span className="font-mono font-medium text-red-700">
              {formatPHP(totalPendingBalance)}
            </span>{' '}
            total remaining (main + pasabay orders combined per person)
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyGroupChatList}
          disabled={filtered.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <MessageSquare className="w-4 h-4" />
          Copy Team GC List ({filtered.length})
        </button>
      </div>

      {/* Main Split: Recipients Queue + Message Composer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Recipient List */}
        <div className="xl:col-span-7 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search pending buyer..."
                className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-md"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'All' | OrderCategory)
              }
              aria-label="Filter reminders by category"
              className="h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md"
            >
              <option value="All">All Categories</option>
              {ORDER_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap px-1 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyUnreminded}
                onChange={(e) => setOnlyUnreminded(e.target.checked)}
                className="rounded border-slate-300 text-[#1D4ED8]"
              />
              Hide reminded today
            </label>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
            {filtered.length === 0 ? (
              <div className="py-12 px-6 text-center text-sm text-slate-500">
                All caught up! No pending balances match this filter.
              </div>
            ) : (
              filtered.map((r) => {
                const isSelected = activePreviewRecipient?.groupKey === r.groupKey;
                return (
                  <div
                    key={r.groupKey}
                    onClick={() => setPreviewKey(r.groupKey)}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/45' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {r.recipientName}
                        </span>
                        <span className="text-xs text-slate-500">
                          {r.categories.join(' · ')}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-600 truncate">
                        {r.orders.length > 1
                          ? `${r.orders.length} combined orders (${r.totalQty} jerseys) · `
                          : ''}
                        {r.orders.map((o) => o.orderDetails).join(' + ')}
                      </div>
                      <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                        Paid {formatPHP(r.totalPaid)} of {formatPHP(r.totalDue)}
                        {r.lastRemindedAtMs && (
                          <span className="font-sans text-emerald-700 ml-2">
                            · Reminded {formatShortDate(r.lastRemindedAtMs)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="font-mono tabular-nums text-sm font-semibold text-red-700 mr-1">
                        {r.hasPendingSize && r.totalBalance === 0
                          ? 'Size TBD'
                          : formatPHP(r.totalBalance)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyRecipient(r)}
                        title="Copy reminder message & log"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </button>
                      {r.contactEmail && (
                        <button
                          type="button"
                          onClick={() => handleEmailRecipient(r)}
                          title={`Send email to ${r.contactEmail}`}
                          className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleMarkReminded(r)}
                        title="Mark reminder as sent"
                        className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Template Settings & Live Message Preview */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Message Template
              </h3>
              <div className="mt-2.5 flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                {(Object.keys(REMINDER_TEMPLATES) as ReminderTemplateKey[]).map(
                  (key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTemplateKey(key)}
                      className={`flex-1 py-1.5 px-2 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                        templateKey === key
                          ? 'bg-white text-slate-900'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {REMINDER_TEMPLATES[key].label}
                    </button>
                  )
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">
                  Payment Instructions
                </label>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={handleSaveInstructions}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3 h-3" />
                  {savingSettings ? 'Saving...' : 'Save'}
                </button>
              </div>
              <textarea
                rows={3}
                value={instructionsDraft}
                onChange={(e) => setInstructionsDraft(e.target.value)}
                maxLength={600}
                className="w-full p-2.5 text-xs bg-[#F7F8FA] border border-slate-300 rounded-md resize-none text-slate-800"
              />
            </div>

            {activePreviewRecipient && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">
                    Preview for {activePreviewRecipient.recipientName}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyRecipient(activePreviewRecipient)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Message
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 bg-[#F7F8FA] border border-slate-200 rounded-md p-3.5 max-h-[280px] overflow-y-auto">
                  {renderReminderMessage(
                    activePreviewRecipient,
                    templateKey,
                    settings.eventTitle,
                    instructionsDraft
                  )}
                </pre>
              </div>
            )}
          </div>

          {/* Reminder History Log */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Reminders Sent
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {reminderLogs.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[260px] overflow-y-auto">
              {reminderLogs.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 text-center">
                  No reminders logged yet. Click Copy or Send on any pending buyer above to track follow-ups.
                </div>
              ) : (
                reminderLogs.slice(0, 20).map((log) => (
                  <div
                    key={log.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">
                        {log.recipientName}
                      </div>
                      <div className="text-slate-500 mt-0.5">
                        {log.category} · {log.channel.replace('_', ' ')}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-slate-800">
                        {formatPHP(log.balanceAtSend)}
                      </div>
                      <div className="text-[11px] text-slate-400 font-sans">
                        {formatShortDate(log.sentAtMs)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
