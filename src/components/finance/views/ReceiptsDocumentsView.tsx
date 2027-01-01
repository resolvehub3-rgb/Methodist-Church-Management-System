import { useMemo, useState } from 'react';
import { Printer, Receipt, RotateCcw, Search, X, XCircle } from 'lucide-react';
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
  const [previewReceipt, setPreviewReceipt] = useState<FinanceReceipt | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [busy, setBusy] = useState(false);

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
      setPreviewReceipt({ ...receipt, reprintCount: receipt.reprintCount + 1 });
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
      if (previewReceipt?.id === receiptId) setPreviewReceipt(null);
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
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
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
        <FinanceCard className="p-4 border-[#F6CCCC] dark:border-[#492A2D] bg-[#FFF6F6] dark:bg-[#23191A]">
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
      <FinanceCard className="overflow-hidden">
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
                          onClick={() => setPreviewReceipt(r)}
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

      {/* Printable Official Receipt Modal */}
      {previewReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4">
          <div className="bg-white dark:bg-[#13251A] border border-[#CBE0CF] dark:border-[#24432C] rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#024D18] text-white">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
                  alt="The Methodist Church Ghana"
                  className="w-8 h-8 object-contain"
                />
                <div className="leading-tight">
                  <div className="font-display text-sm font-bold">Official Church Receipt</div>
                  <div className="text-[10.5px] text-[#B9D6C0]">Nazareth — {data.settings.churchLocationName}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                aria-label="Close receipt preview"
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="flex items-start justify-between border-b border-dashed border-[#CBE0CF] dark:border-[#24432C] pb-3">
                <div>
                  <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Receipt Reference</div>
                  <div className="font-display text-base font-extrabold text-[#013C12] dark:text-white tabular-nums">
                    {previewReceipt.receiptRef}
                  </div>
                </div>
                <div className="text-right">
                  <FinanceStatusText status={previewReceipt.status} />
                  {previewReceipt.reprintCount > 0 && (
                    <div className="text-[10.5px] font-semibold text-[#B45309] dark:text-[#FBBF24] mt-0.5">
                      DUPLICATE / REPRINT #{previewReceipt.reprintCount}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Received From</div>
                  <div className="font-bold text-[#013C12] dark:text-white">
                    {previewReceipt.isAnonymous ? 'Anonymous Contributor' : previewReceipt.payerOrPayeeName}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Transaction Date</div>
                  <div className="font-bold text-[#013C12] dark:text-white tabular-nums">
                    {previewReceipt.transactionDate}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Category</div>
                  <div className="font-bold text-[#013C12] dark:text-white">{previewReceipt.category}</div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Payment Method</div>
                  <div className="font-bold text-[#013C12] dark:text-white">{previewReceipt.paymentMethod}</div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Fund</div>
                  <div className="font-bold text-[#013C12] dark:text-white">{previewReceipt.fundName || 'General Fund'}</div>
                </div>
                <div>
                  <div className="text-[10.5px] text-[#4B6352] dark:text-[#8FB498]">Issued By</div>
                  <div className="font-bold text-[#013C12] dark:text-white">{previewReceipt.issuedBy}</div>
                </div>
              </div>

              <div className="rounded-xl bg-[#EAF7EC] dark:bg-[#0D1C12] p-3.5 flex items-center justify-between">
                <span className="font-semibold text-[#013C12] dark:text-[#B9D6C0]">Amount Received</span>
                <span className="font-display text-xl font-extrabold text-[#024D18] dark:text-[#12C80D] tabular-nums">
                  {formatGHS(previewReceipt.amountPesewas)}
                </span>
              </div>

              {previewReceipt.cancelledReason && (
                <div className="rounded-xl bg-[#FFF3F3] dark:bg-[#2B191B] p-3 text-[#B91C1C] dark:text-[#FCA5A5]">
                  <strong>CANCELLED:</strong> {previewReceipt.cancelledReason}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E3EFE5] dark:border-[#24432C]">
                <FinanceSecondaryButton onClick={() => setPreviewReceipt(null)}>Close</FinanceSecondaryButton>
                <FinancePrimaryButton onClick={() => window.print()}>
                  <Printer className="w-4 h-4" />
                  Print Receipt
                </FinancePrimaryButton>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
