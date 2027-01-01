import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Upload } from 'lucide-react';
import type { FinanceMigrationRow, FinanceWorkspaceData } from '../../../types/finance';
import { hasFinancePermission } from '../../../types/finance';
import { buildCsvContent, formatGHS, validateMigrationCsv } from '../../../utils/financeEngine';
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

interface DataMigrationViewProps {
  data: FinanceWorkspaceData;
  onImportBatch: (fileName: string, rows: FinanceMigrationRow[], notes?: string) => Promise<{ importedCount: number }>;
  onNotify: (msg: string, variant?: 'success' | 'error' | 'info') => void;
}

export function DataMigrationView({ data, onImportBatch, onNotify }: DataMigrationViewProps) {
  const canMigrate = hasFinancePermission(data.callerPermissions, 'finance:migration_run');
  const [fileName, setFileName] = useState('');
  const [csvText, setCsvText] = useState('');
  const [notes, setNotes] = useState('');
  const [previewRows, setPreviewRows] = useState<FinanceMigrationRow[]>([]);
  const [importing, setImporting] = useState(false);

  const existingRefs = useMemo(() => {
    const refs = new Set<string>();
    for (const r of data.incomeRecords) if (r.referenceNo) refs.add(r.referenceNo.toLowerCase());
    for (const e of data.expenseRequests) if (e.referenceNo) refs.add(e.referenceNo.toLowerCase());
    for (const rc of data.receipts) if (rc.receiptRef) refs.add(rc.receiptRef.toLowerCase());
    return refs;
  }, [data.incomeRecords, data.expenseRequests, data.receipts]);

  const stats = useMemo(() => {
    const valid = previewRows.filter((r) => r.errors.length === 0 && !r.isDuplicate).length;
    const errors = previewRows.filter((r) => r.errors.length > 0 && !r.isDuplicate).length;
    const dupes = previewRows.filter((r) => r.isDuplicate).length;
    const selected = previewRows.filter((r) => r.selected).length;
    return { total: previewRows.length, valid, errors, dupes, selected };
  }, [previewRows]);

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setCsvText(content);
      const parsed = validateMigrationCsv(content, existingRefs);
      setPreviewRows(parsed);
      if (parsed.length === 0) {
        onNotify('No data rows found in CSV file.', 'error');
      } else {
        onNotify(`Validated ${parsed.length} row(s). Review before importing.`, 'info');
      }
    };
    reader.readAsText(file);
  };

  const handleValidatePaste = () => {
    if (!csvText.trim()) {
      onNotify('Upload a CSV file or paste CSV data first.', 'error');
      return;
    }
    const parsed = validateMigrationCsv(csvText, existingRefs);
    setPreviewRows(parsed);
    if (!fileName) setFileName('manual-csv-import.csv');
    if (parsed.length === 0) onNotify('Ensure the first line is a header row with date, description, amount.', 'error');
  };

  const handleDownloadTemplate = () => {
    const template = buildCsvContent(
      ['date', 'description', 'category', 'type', 'amount', 'payment_method', 'reference_no', 'department', 'fund', 'contributor_or_payee'],
      [],
    );
    const blob = new Blob([template], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nazareth-finance-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    const selected = previewRows.filter((r) => r.selected && r.errors.length === 0 && !r.isDuplicate);
    if (selected.length === 0) {
      onNotify('Select at least one valid, non-duplicate row to import.', 'error');
      return;
    }
    setImporting(true);
    try {
      const res = await onImportBatch(fileName || 'csv-import.csv', selected, notes.trim() || undefined);
      setPreviewRows([]);
      setCsvText('');
      setFileName('');
      setNotes('');
      onNotify(`Imported ${res.importedCount} record(s) without overwriting existing data.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Migration import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <FinanceSectionHeader
        title="Data Migration"
        subtitle="Safely import historical financial records from CSV with duplicate detection and row-level validation."
        action={
          <FinanceSecondaryButton onClick={handleDownloadTemplate}>
            <FileUp className="w-4 h-4" />
            Download Blank CSV Template
          </FinanceSecondaryButton>
        }
      />

      {!canMigrate ? (
        <FinanceCard>
          <FinanceEmptyState
            icon={<Upload className="w-6 h-6" />}
            title="Restricted Module"
            description="Only Finance Managers, Accountants, or System Administrators can import historical financial data."
          />
        </FinanceCard>
      ) : (
        <FinanceCard className="p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className={financeLabelClass}>Upload CSV File</label>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
                className="block w-full text-xs text-[#35523E] dark:text-[#B9D6C0] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-[#12C80D] file:text-[#01240B] file:font-semibold file:cursor-pointer"
              />
              <p className="text-[11px] text-[#4B6352] dark:text-[#8FB498] mt-1.5">
                Expected columns: <code>date, description, category, type, amount, payment_method, reference_no, department, fund, contributor_or_payee</code>.
                Existing records are never overwritten.
              </p>
            </div>
            <div>
              <label className={financeLabelClass}>Batch Notes (optional)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Q4 2026 audited cashbook migration"
                className={financeInputClass}
              />
            </div>
          </div>

          <div>
            <label className={financeLabelClass}>Or Paste CSV Content</label>
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="date,description,category,type,amount,payment_method,reference_no"
              className="w-full p-3 rounded-xl bg-white dark:bg-[#0D1C12] border border-[#CBE0CF] dark:border-[#24432C] text-xs font-mono text-[#013C12] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#12C80D]/40"
            />
          </div>

          <div className="flex justify-end gap-2">
            <FinanceSecondaryButton onClick={handleValidatePaste}>Validate CSV Rows</FinanceSecondaryButton>
            {stats.selected > 0 && (
              <FinancePrimaryButton disabled={importing} onClick={handleImport}>
                <Upload className="w-4 h-4" />
                {importing ? 'Importing...' : `Import ${stats.selected} Valid Row(s)`}
              </FinancePrimaryButton>
            )}
          </div>
        </FinanceCard>
      )}

      {/* Validation Preview */}
      {previewRows.length > 0 && (
        <FinanceCard className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E3EFE5] dark:border-[#24432C] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-display font-bold text-[#013C12] dark:text-white">
              Preview: {fileName || 'CSV Upload'}
            </div>
            <div className="flex items-center gap-4 tabular-nums">
              <span>Total: <strong>{stats.total}</strong></span>
              <span className="text-[#024D18] dark:text-[#12C80D]">Valid: <strong>{stats.valid}</strong></span>
              <span className="text-[#B45309] dark:text-[#FBBF24]">Duplicates: <strong>{stats.dupes}</strong></span>
              <span className="text-[#B91C1C] dark:text-[#F87171]">Errors: <strong>{stats.errors}</strong></span>
            </div>
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F5FAF6] dark:bg-[#0D1C12] border-b border-[#E3EFE5] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-2.5 px-3">Use</th>
                  <th className="py-2.5 px-3">Row</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Reference</th>
                  <th className="py-2.5 px-3">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {previewRows.map((row) => {
                  const hasIssue = row.errors.length > 0 || row.isDuplicate;
                  return (
                    <tr key={row.rowIndex} className={hasIssue ? 'bg-[#FFF9F2] dark:bg-[#231D15]' : ''}>
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          disabled={hasIssue}
                          checked={row.selected}
                          onChange={(e) =>
                            setPreviewRows((prev) =>
                              prev.map((r) => (r.rowIndex === row.rowIndex ? { ...r, selected: e.target.checked } : r)),
                            )
                          }
                        />
                      </td>
                      <td className="py-2 px-3 tabular-nums">{row.rowIndex}</td>
                      <td className="py-2 px-3 tabular-nums whitespace-nowrap">{row.date || '—'}</td>
                      <td className="py-2 px-3">{row.type}</td>
                      <td className="py-2 px-3 max-w-[200px] truncate">{row.description || '—'}</td>
                      <td className="py-2 px-3 text-right tabular-nums font-semibold">
                        {formatGHS(row.amountPesewas)}
                      </td>
                      <td className="py-2 px-3 tabular-nums">{row.referenceNo || 'Auto'}</td>
                      <td className="py-2 px-3">
                        {hasIssue ? (
                          <span className="inline-flex items-center gap-1 text-[#B91C1C] dark:text-[#F87171]">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            {row.errors.join(' ')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#024D18] dark:text-[#12C80D] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </FinanceCard>
      )}

      {/* Import History */}
      <FinanceCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E3EFE5] dark:border-[#24432C]">
          <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white">
            Migration Batch History
          </h3>
        </div>
        {data.migrationBatches.length === 0 ? (
          <FinanceEmptyState
            icon={<Upload className="w-6 h-6" />}
            title="No Migration Batches Yet"
            description="Completed CSV import batches will appear here for full accountability."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[#F5FAF6] dark:bg-[#0D1C12] border-b border-[#E3EFE5] dark:border-[#24432C] text-[#4B6352] dark:text-[#B9D6C0]">
                  <th className="py-3 px-4 font-semibold">File</th>
                  <th className="py-3 px-4 font-semibold">Imported</th>
                  <th className="py-3 px-4 font-semibold">Duplicates</th>
                  <th className="py-3 px-4 font-semibold">Errors</th>
                  <th className="py-3 px-4 font-semibold">Uploaded By</th>
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5EF] dark:divide-[#1E3625]">
                {data.migrationBatches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 px-4 font-semibold text-[#013C12] dark:text-white">{b.fileName}</td>
                    <td className="py-2.5 px-4 tabular-nums">{b.importedRows} / {b.totalRows}</td>
                    <td className="py-2.5 px-4 tabular-nums">{b.duplicateRows}</td>
                    <td className="py-2.5 px-4 tabular-nums">{b.errorRows}</td>
                    <td className="py-2.5 px-4">{b.uploadedBy}</td>
                    <td className="py-2.5 px-4 tabular-nums">{b.createdAt.slice(0, 10)}</td>
                    <td className="py-2.5 px-4"><FinanceStatusText status={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FinanceCard>
    </div>
  );
}
