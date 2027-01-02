import { Brain } from 'lucide-react';

interface IntelligenceBadgeButtonProps {
  onClick: () => void;
  alertsCount?: number;
  label?: string;
  compact?: boolean;
}

export function IntelligenceBadgeButton({
  onClick,
  alertsCount = 0,
  label = 'Nazareth Intelligence',
  compact = false,
}: IntelligenceBadgeButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={alertsCount > 0 ? `${label} (${alertsCount} alert${alertsCount === 1 ? '' : 's'})` : label}
      title={label}
      className={`relative inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#12C80D]/40 bg-[#024D18] hover:bg-[#013C12] text-white transition-colors cursor-pointer shrink-0 shadow-sm ${
        compact ? 'w-9 h-9' : 'h-9 sm:h-10 px-2.5 sm:px-3'
      }`}
    >
      <Brain className="w-[17px] h-[17px] text-[#12C80D] shrink-0" />
      {!compact && (
        <span className="hidden xl:inline text-[12px] font-bold tracking-tight whitespace-nowrap">
          Intelligence
        </span>
      )}
      {alertsCount > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
          {alertsCount > 9 ? '9+' : alertsCount}
        </span>
      )}
    </button>
  );
}
