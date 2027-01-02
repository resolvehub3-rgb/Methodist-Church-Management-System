import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Receipt, RotateCcw, Search, ShieldCheck, X, XCircle } from 'lucide-react';
import type { FinanceReceipt, FinanceWorkspaceData } from '../../../types/finance';
import { hasFinancePermission } from '../../../types/finance';
import { formatGHS } from '../../../utils/financeEngine';
import {
  FinanceCard,
  FinanceEmptyState,
  financeInputClass,
  financeLabelClass,
  FinancePrimaryButton,
  FinanceSecondaryButton,
  FinanceSectionHeader,
  FinanceStatusText,
} from '../FinanceUI';

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function numberToWords(n: number): string {
  if (n === 0) return 'Zero';
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
  if (n < 1000) {
    return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` and ${numberToWords(n % 100)}` : ''}`;
  }
  if (n < 1_000_000) {
    return `${numberToWords(Math.floor(n / 1000))} Thousand${n % 1000 ? `${n % 1000 < 100 ? ' and ' : ' '}${numberToWords(n % 1000)}` : ''}`;
  }
  return `${numberToWords(Math.floor(n / 1_000_000))} Million${n % 1_000_000 ? ` ${numberToWords(n % 1_000_000)}` : ''}`;
}

function amountInWordsGHS(pesewas: number): string {
  const safe = Math.max(0, Math.round(pesewas));
  const cedis = Math.floor(safe / 100);
  const rem = safe % 100;
  const cediLabel = cedis === 1 ? 'Ghana Cedi' : 'Ghana Cedis';
  const pesewaLabel = rem === 1 ? 'Pesewa' : 'Pesewas';
  if (rem === 0) return `${numberToWords(cedis)} ${cediLabel} Only`;
  return `${numberToWords(cedis)} ${cediLabel} and ${numberToWords(rem)} ${pesewaLabel} Only`;
}

function formatReceiptDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

function formatIssuedDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface ReceiptsDocumentsViewProps {
  data: FinanceWorkspaceData;
  onReprintReceipt: (receiptId: string) => Promise<void>;
  onCancelReceipt: (receiptId: string, reason: string) => Promise<void>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function ReceiptsDocumentsView({
  data,
  onReprintReceipt,
  onCancelReceipt,
  onNotify,
}: ReceiptsDocumentsViewProps) {
  const canCancel = hasFinancePermission(data.callerPermissions, 'finance:receipt_cancel');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Internal' | 'Donor'>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Issued' | 'Cancelled'>('All');
  const [previewReceiptId, setPreviewReceiptId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [busy, setBusy] = useState(false);

  // Derive open receipt from live workspace state so reprints/cancellations reflect instantly
  const previewReceipt = useMemo(
    () => (previewReceiptId ? data.receipts.find((r) => r.id === previewReceiptId) ?? null : null),
    [data.receipts, previewReceiptId],
  );

  useEffect(() => {
    if (!previewReceiptId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewReceiptId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewReceiptId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.receipts.filter((r) => {
      if (typeFilter !== 'All' && r.receiptType !== typeFilter) return false;
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.receiptRef.toLowerCase().includes(q) ||
        r.payerOrPayeeName.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    });
  }, [data.receipts, search, typeFilter, statusFilter]);

  const handleReprint = async (receipt: FinanceReceipt) => {
    setBusy(true);
    try {
      await onReprintReceipt(receipt.id);
      onNotify(`Reprint recorded for ${receipt.receiptRef}. Original reference preserved.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to reprint receipt.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (receiptId: string) => {
    if (!cancelReason.trim()) {
      onNotify('Cancellation reason is required.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onCancelReceipt(receiptId, cancelReason.trim());
      setCancellingId(null);
      setCancelReason('');
      if (previewReceiptId === receiptId) setPreviewReceiptId(null);
      onNotify('Receipt cancelled. Record preserved for audit trail.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to cancel receipt.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Receipts & Documents"
        subtitle="Manage numbered Internal and Donor/Member receipts. Reprints preserve references and cancellations retain audit records."
      />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 no-print">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#6B8572] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt ref, payer, or category..."
            className={`${financeInputClass} pl-9`}
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'All' | 'Internal' | 'Donor')}
          className={`${financeInputClass} sm:w-40`}
        >
          <option value="All">All Types</option>
          <option value="Donor">Donor / Member</option>
          <option value="Internal">Internal</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Issued' | 'Cancelled')}
          className={`${financeInputClass} sm:w-40`}
        >
          <option value="All">All Statuses</option>
          <option value="Issued">Issued</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      {/* Cancel Confirmation Panel */}
      {cancellingId && (
        <FinanceCard className="p-4 border-[#F6CCCC] dark:border-[#492A2D] bg-[#FFF6F6] dark:bg-[#23191A] no-print">
          <div className="space-y-3">
            <label className={financeLabelClass}>Reason for Cancelling Receipt (Required for Audit Log)</label>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Entered duplicate amount, replaced by corrected receipt"
              className={financeInputClass}
            />
            <div className="flex justify-end gap-2">
              <FinanceSecondaryButton onClick={() => setCancellingId(null)}>Back</FinanceSecondaryButton>
              <FinancePrimaryButton
                disabled={busy || !cancelReason.trim()}
                onClick={() => handleCancel(cancellingId)}
                className="bg-[#DC2626] hover:bg-[#B91C1C] text-white"
              >
                Confirm Cancellation
              </FinancePrimaryButton>
            </div>
          </div>
        </FinanceCard>
      )}

      {/* Receipts Table */}
      <FinanceCard className="overflow-hidden no-print">
        {filtered.length === 0 ? (
          <FinanceEmptyState
            icon={<Receipt className="w-6 h-6" />}
            title="No Receipts Issued"
            description="Receipts are generated automatically when you record income with receipt issuance enabled."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F5FAF6] dark:bg-[#0D1C12] border-b border-[#E3EFE5] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-3 px-4 font-semibold">Receipt Ref</th>
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">Payer / Payee</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F5FAF6] dark:hover:bg-[#193021]">
                    <td className="py-3 px-4 font-bold text-[#013C12] dark:text-white tabular-nums whitespace-nowrap">
                      {r.receiptRef}
                      {r.reprintCount > 0 && (
                        <span className="ml-1.5 text-[10.5px] font-medium text-[#4B6352] dark:text-[#8FB498]">
                          (×{r.reprintCount} reprint)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[#4B6352] dark:text-[#B9D6C0] tabular-nums whitespace-nowrap">{r.transactionDate}</td>
                    <td className="py-3 px-4 text-[#35523E] dark:text-[#B9D6C0]">{r.receiptType}</td>
                    <td className="py-3 px-4 font-semibold text-[#013C12] dark:text-white">
                      {r.isAnonymous ? 'Anonymous Contributor' : r.payerOrPayeeName}
                    </td>
                    <td className="py-3 px-4 text-[#35523E] dark:text-[#B9D6C0]">{r.category}</td>
                    <td className="py-3 px-4 text-right font-bold text-[#024D18] dark:text-[#12C80D] tabular-nums whitespace-nowrap">
                      {formatGHS(r.amountPesewas)}
                    </td>
                    <td className="py-3 px-4"><FinanceStatusText status={r.status} /></td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewReceiptId(r.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#EAF7EC] dark:bg-[#1B3524] text-[#024D18] dark:text-[#12C80D] font-semibold hover:opacity-85 cursor-pointer"
                        >
                          View
                        </button>
                        {r.status === 'Issued' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReprint(r)}
                            className="p-1.5 rounded-lg text-[#024D18] dark:text-[#12C80D] hover:bg-[#EAF7EC] dark:hover:bg-[#1B3524] cursor-pointer"
                            title="Reprint receipt"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canCancel && r.status === 'Issued' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancellingId(r.id);
                              setCancelReason('');
                            }}
                            className="p-1.5 rounded-lg text-[#B91C1C] dark:text-[#F87171] hover:bg-[#FEE2E2] dark:hover:bg-[#3A1F22] cursor-pointer"
                            title="Cancel receipt"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FinanceCard>

      {/* Official Church Receipt Preview (Live-synced, Print-ready, No bottom Close/Print buttons) */}
      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 sm:p-6 overflow-y-auto receipt-modal-backdrop"
          onClick={() => setPreviewReceiptId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Official Church Receipt"
            onClick={(e) => e.stopPropagation()}
            className="relative receipt-paper bg-white dark:bg-[#0F2015] border border-[#C6DEC9] dark:border-[#24432C] rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden my-auto"
          >
            {/* Subtle top accent rule */}
            <div className="h-1.5 w-full bg-gradient-to-r from-[#013C12] via-[#12C80D] to-[#D9A91F]" />

            {/* Institutional Church Letterhead */}
            <div className="relative bg-gradient-to-br from-[#013C12] via-[#024D18] to-[#01330F] text-white px-6 py-5">
              <button
                type="button"
                onClick={() => setPreviewReceiptId(null)}
                aria-label="Close receipt preview"
                className="no-print absolute top-3.5 right-3.5 p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-4 pr-8">
                <div className="w-14 h-14 rounded-xl bg-white p-1.5 shadow-md shrink-0 flex items-center justify-center">
                  <img
                    src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
                    alt="The Methodist Church Ghana"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#A9E8AF]">
                    The Methodist Church Ghana
                  </div>
                  <h3 className="font-display text-lg sm:text-[19px] font-extrabold tracking-tight leading-snug text-white">
                    Official Church Receipt
                  </h3>
                  <div className="text-[12px] text-[#DCEEE0] font-medium">
                    Nazareth Society — {data.settings.churchLocationName}
                  </div>
                </div>
              </div>
            </div>

            {/* Receipt Document Body */}
            <div className="relative px-6 py-5 space-y-5 text-xs">
              {/* Subtle Cancelled Watermark */}
              {previewReceipt.status === 'Cancelled' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
                >
                  <span className="-rotate-12 text-5xl sm:text-6xl font-black tracking-[0.2em] text-[#DC2626]/12 border-4 border-[#DC2626]/18 px-6 py-2 rounded-xl">
                    CANCELLED
                  </span>
                </div>
              )}

              {/* Reference & Status Strip */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-[#C7DEC9] dark:border-[#24432C] pb-4">
                <div className="space-y-0.5">
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#55705D] dark:text-[#8FB498]">
                    Receipt Reference No.
                  </div>
                  <div className="font-display text-lg font-extrabold text-[#013C12] dark:text-white tabular-nums tracking-tight">
                    {previewReceipt.receiptRef}
                  </div>
                  <div className="text-[11px] text-[#55705D] dark:text-[#9CBBA3] tabular-nums">
                    Issued {formatIssuedDateTime(previewReceipt.issuedAt)}
                  </div>
                </div>

                <div className="text-right space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#024D18] dark:text-[#86EFAC]">
                    {previewReceipt.status === 'Issued' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#12C80D]" />
                    )}
                    <FinanceStatusText status={previewReceipt.status} />
                  </div>
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#4B6352] dark:text-[#A9C9B1]">
                    {previewReceipt.receiptType === 'Donor' ? 'Donor / Member Copy' : 'Internal Accounting Copy'}
                  </div>
                  {previewReceipt.reprintCount > 0 && (
                    <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#B45309] dark:text-[#FBBF24]">
                      Duplicate · Reprint #{previewReceipt.reprintCount}
                    </div>
                  )}
                </div>
              </div>

              {/* Structured Receipt Details Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                <div className="border-b border-[#EEF5EF] dark:border-[#1E3625] pb-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#5B7563] dark:text-[#8FB498]">
                    Received From
                  </div>
                  <div className="mt-0.5 text-[13.5px] font-bold text-[#013C12] dark:text-white">
                    {previewReceipt.isAnonymous ? 'Anonymous Contributor' : previewReceipt.payerOrPayeeName}
                  </div>
                </div>

                <div className="border-b border-[#EEF5EF] dark:border-[#1E3625] pb-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#5B7563] dark:text-[#8FB498]">
                    Transaction Date
                  </div>
                  <div className="mt-0.5 text-[13.5px] font-bold text-[#013C12] dark:text-white tabular-nums">
                    {formatReceiptDate(previewReceipt.transactionDate)}
                  </div>
                </div>

                <div className="border-b border-[#EEF5EF] dark:border-[#1E3625] pb-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#5B7563] dark:text-[#8FB498]">
                    Contribution Category
                  </div>
                  <div className="mt-0.5 text-[13px] font-bold text-[#013C12] dark:text-white">
                    {previewReceipt.category}
                  </div>
                </div>

                <div className="border-b border-[#EEF5EF] dark:border-[#1E3625] pb-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#5B7563] dark:text-[#8FB498]">
                    Payment Method
                  </div>
                  <div className="mt-0.5 text-[13px] font-bold text-[#013C12] dark:text-white">
                    {previewReceipt.paymentMethod}
                  </div>
                </div>

                <div className="border-b border-[#EEF5EF] dark:border-[#1E3625] pb-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#5B7563] dark:text-[#8FB498]">
                    Designated Fund
                  </div>
                  <div className="mt-0.5 text-[13px] font-bold text-[#013C12] dark:text-white">
                    {previewReceipt.fundName || 'General Fund'}
                  </div>
                </div>

                <div className="border-b border-[#EEF5EF] dark:border-[#1E3625] pb-2">
                  <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#5B7563] dark:text-[#8FB498]">
                    {previewReceipt.departmentName ? 'Department / Ministry' : 'Source Register'}
                  </div>
                  <div className="mt-0.5 text-[13px] font-bold text-[#013C12] dark:text-white">
                    {previewReceipt.departmentName || previewReceipt.sourceType}
                  </div>
                </div>
              </div>

              {/* Amount Statement Band */}
              <div className="rounded-xl border border-[#BFE3C4] dark:border-[#294D33] bg-[#F1FAF2] dark:bg-[#13291A] p-4 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#024D18] dark:text-[#A9E8AF]">
                    Total Amount Received
                  </span>
                  <span className="font-display text-2xl sm:text-[26px] font-extrabold text-[#013C12] dark:text-[#4ADE80] tabular-nums tracking-tight">
                    {formatGHS(previewReceipt.amountPesewas)}
                  </span>
                </div>
                <div className="border-t border-[#CBE4CE] dark:border-[#24432C] pt-2 text-[11.5px] leading-snug text-[#2F4F39] dark:text-[#CBE3D0]">
                  <span className="font-bold text-[#013C12] dark:text-white">In words: </span>
                  <span className="italic font-medium">{amountInWordsGHS(previewReceipt.amountPesewas)}</span>
                </div>
              </div>

              {previewReceipt.cancelledReason && (
                <div className="rounded-xl border border-[#F3BDBD] dark:border-[#5D292D] bg-[#FFF5F5] dark:bg-[#2B191B] p-3.5 text-[#991B1B] dark:text-[#FCA5A5] text-[11.5px]">
                  <strong className="uppercase tracking-wider">Cancellation Reason: </strong>
                  {previewReceipt.cancelledReason}
                </div>
              )}

              {/* Formal Signatures & Verification */}
              <div className="grid grid-cols-2 gap-6 pt-5">
                <div className="space-y-1.5">
                  <div className="border-b border-[#9FBAA5] dark:border-[#395F44] h-7" />
                  <div className="text-[11px] font-bold text-[#013C12] dark:text-white truncate">
                    {previewReceipt.issuedBy}
                  </div>
                  <div className="text-[10px] uppercase tracking-[0.1em] text-[#5B7563] dark:text-[#8FB498]">
                    Authorized Officer / Cashier
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="border-b border-[#9FBAA5] dark:border-[#395F44] h-7" />
                  <div className="text-[11px] font-bold text-[#013C12] dark:text-white">
                    Church Treasury Stamp
                  </div>
                  <div className="text-[10px] uppercase tracking-[0.1em] text-[#5B7563] dark:text-[#8FB498]">
                    Finance Manager / Verification
                  </div>
                </div>
              </div>

              {/* Official Footer Note */}
              <div className="pt-3 border-t border-[#E3EFE5] dark:border-[#24432C] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#55705D] dark:text-[#9CBBA3]">
                <div className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#024D18] dark:text-[#12C80D] shrink-0" />
                  <span>Official digital record · Reference preserved for audit compliance.</span>
                </div>
                <span className="font-serif italic text-[12px] text-[#024D18] dark:text-[#86EFAC]">
                  Thank you for your faithful stewardship.
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
