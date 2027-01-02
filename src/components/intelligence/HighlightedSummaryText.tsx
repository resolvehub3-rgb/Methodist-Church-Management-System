import type { ReactNode } from 'react';

const NUMERIC_TOKEN_REGEX = /(GH₵\s?\d[\d,]*(?:\.\d+)?|GHS\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?%?)/g;

/**
 * Renders summary text safely as React nodes with numbers, currency figures,
 * and percentages emphasized in bold, tabular, high-contrast typography.
 */
export function HighlightedSummaryText({ text }: { text: string }): ReactNode {
  if (!text) return null;
  const parts = text.split(NUMERIC_TOKEN_REGEX);
  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <strong
            key={`${idx}-${part}`}
            className="font-extrabold text-[1.08em] tabular-nums tracking-tight text-[#013C12] dark:text-[#4ADE80]"
          >
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}
