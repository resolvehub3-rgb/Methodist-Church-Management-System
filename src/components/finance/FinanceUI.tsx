import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Clock, Inbox, XCircle } from 'lucide-react';

export function FinanceCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white dark:bg-[#13251A] border border-[#D9E7DC] dark:border-[#24432C] rounded-2xl shadow-[0_1px_2px_rgba(1,60,18,0.04)] ${className}`}
    >
      {children}
    </div>
  );
}

export function FinanceSectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
      <div>
        <h2 className="font-display text-xl font-bold text-[#013C12] dark:text-white tracking-tight">
          {title}
        </h2>
        {subtitle && (
          <p className="text-sm text-[#4B6352] dark:text-[#B9D6C0] mt-0.5">{subtitle}</p>
        )}
      </div>
      {action && <div className="flex items-center gap-2 shrink-0 flex-wrap">{action}</div>}
    </div>
  );
}

export function FinancePrimaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#12C80D] hover:bg-[#0FB20B] text-[#01240B] font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${className}`}
    >
      {children}
    </button>
  );
}

export function FinanceSecondaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-white dark:bg-[#13251A] hover:bg-[#EFF6F0] dark:hover:bg-[#1B3524] border border-[#CBE0CF] dark:border-[#24432C] text-[#013C12] dark:text-white font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${className}`}
    >
      {children}
    </button>
  );
}

export function FinanceEmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6">
      <div className="w-12 h-12 rounded-2xl bg-[#ECF7EE] dark:bg-[#1B3524] flex items-center justify-center text-[#024D18] dark:text-[#12C80D] mb-3">
        {icon || <Inbox className="w-6 h-6" />}
      </div>
      <h3 className="font-display text-sm font-bold text-[#013C12] dark:text-white">{title}</h3>
      <p className="text-xs text-[#4B6352] dark:text-[#B9D6C0] max-w-sm mt-1 leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function FinanceStatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  if (['posted', 'paid', 'approved', 'issued', 'open', 'active', 'completed', 'settled', 'under budget', 'imported'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#024D18] dark:text-[#12C80D] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        {status}
      </span>
    );
  }
  if (['pending approval', 'manager approved', 'draft', 'approaching limit', 'partial', 'invited', 'validated'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24] whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        {status}
      </span>
    );
  }
  if (['rejected', 'cancelled', 'voided', 'exceeded', 'suspended', 'revoked', 'reversed', 'closed'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171] whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B6352] dark:text-[#B9D6C0] whitespace-nowrap">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      {status}
    </span>
  );
}

export const financeInputClass =
  'w-full h-10 px-3 rounded-xl bg-white dark:bg-[#0D1C12] border border-[#CBE0CF] dark:border-[#24432C] text-sm text-[#013C12] dark:text-white placeholder:text-[#6B8572] dark:placeholder:text-[#789980] focus:outline-none focus:ring-2 focus:ring-[#12C80D]/40 focus:border-[#12C80D]';

export const financeLabelClass =
  'block text-xs font-semibold text-[#23412B] dark:text-[#B9D6C0] mb-1.5';
