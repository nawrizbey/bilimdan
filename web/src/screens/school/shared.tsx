import type { ReactNode } from 'react';

// Presentation primitives shared by the five sections of the school panel.
// They exist so the mockup's card/eyebrow/table rhythm is written once —
// every section is otherwise the same shape: a form card, then a table card.

export const PRIMARY_BTN =
  'py-[11px] px-[18px] rounded-[13px] font-display font-extrabold text-[14px] text-white bg-[#0EA5E9] border-none cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed';

export const GHOST_BTN =
  'py-[11px] px-[16px] rounded-[13px] font-display font-extrabold text-[13.5px] text-[#0369A1] bg-[#F0F9FF] border-2 border-[#BAE6FD] cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed';

export const ROW_LINK = 'text-[12.5px] font-extrabold text-[#0369A1] bg-transparent border-none p-0 cursor-pointer';
export const ROW_DANGER = 'text-[12.5px] font-extrabold text-danger-dark bg-transparent border-none p-0 cursor-pointer';
/** A row action the server would refuse — shown, but visibly inert, with the
 * reason spelled out under the table (mockup: teachers who own a group). */
export const ROW_DISABLED = 'text-[12.5px] font-extrabold text-[#CBD5E1] bg-transparent border-none p-0 cursor-not-allowed';

export const TH = 'text-left py-2 pr-3 text-[11px] font-extrabold text-text-softer tracking-[.04em]';
export const TD = 'py-[11px] pr-3 text-[13.5px] font-bold text-text-softer';
/** The key column of a row — the name you scan for. */
export const TD_KEY = 'py-[11px] pr-3 text-[13.5px] font-bold text-text';
export const TD_MUTED = 'py-[11px] pr-3 text-[13.5px] font-bold text-[#CBD5E1]';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`bg-white border border-border-2 rounded-[22px] p-[18px] mb-5 ${className}`}
      style={{ boxShadow: '0 2px 10px rgba(15,23,42,.04)' }}
    >
      {children}
    </div>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <div className="text-[11px] font-extrabold text-text-softer tracking-[.06em] mb-3">{children}</div>;
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="text-[12px] font-extrabold text-[#475569] mb-[5px] block">{children}</span>;
}

/** The note under a table that explains a rule the table itself can only
 * hint at — why a delete link is greyed out, what the server will refuse. */
export function TableNote({ children }: { children: ReactNode }) {
  return <div className="text-[12.5px] font-bold text-text-softer mt-3 leading-[1.55]">{children}</div>;
}

export function InfoBanner({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) {
  const styles =
    tone === 'warn'
      ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
      : 'bg-[#F0F9FF] border-[#BAE6FD] text-[#075985]';
  return (
    <div className={`border rounded-[22px] px-[18px] py-4 mb-5 text-[13.5px] font-bold leading-[1.55] ${styles}`}>{children}</div>
  );
}

/** What a fresh school sees first: every section is empty on day one, so the
 * empty state carries the next step rather than just saying "nothing here". */
export function EmptyState({ emoji, title, hint }: { emoji: string; title: string; hint?: string }) {
  return (
    <div className="text-center py-10">
      <div className="text-[34px] mb-2">{emoji}</div>
      <div className="text-[14px] font-extrabold text-text-soft">{title}</div>
      {hint && <div className="text-[13px] font-bold text-text-softer mt-1 max-w-[420px] mx-auto leading-[1.55]">{hint}</div>}
    </div>
  );
}

/** An error raised by an action (not by the initial load) — the initial load
 * gets the full-screen `LoadError` with retry instead. */
export function FormError({ message }: { message: string }) {
  return (
    <div className="bg-danger-light border border-[#FECACA] rounded-[14px] px-3 py-2.5 mt-3 text-[12.5px] font-bold text-danger-dark leading-[1.5]" role="alert">
      {message}
    </div>
  );
}

export function FormSuccess({ message }: { message: string }) {
  return (
    <div className="bg-primary-light border border-[#BBF7D0] rounded-[14px] px-3 py-2.5 mt-3 text-[12.5px] font-bold text-primary-darker leading-[1.5]" role="status">
      {message}
    </div>
  );
}

/** Every table in the panel goes through this — the repo's standing mobile
 * rule is that a table never widens the page, it scrolls inside its own box. */
export function TableScroll({ children, minWidth }: { children: ReactNode; minWidth: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse" style={{ minWidth }}>
        {children}
      </table>
    </div>
  );
}

/** The segmented chip row the group form uses for grade / letter / number —
 * three selects in the spec, rendered as tap targets because there are only
 * two-to-four options each and the mockup shows them side by side. */
export function ChipGroup<T extends string | number>({
  options,
  value,
  onChange,
  label,
  renderOption,
  minChipWidth = 46,
}: {
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  label: string;
  renderOption?: (option: T) => string;
  minChipWidth?: number;
}) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex gap-[6px]" role="group" aria-label={label}>
        {options.map((option) => {
          const on = option === value;
          return (
            <button
              key={String(option)}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(option)}
              style={{ minWidth: minChipWidth }}
              className={`h-[42px] px-3 rounded-[12px] border-2 font-display font-extrabold text-[15px] cursor-pointer ${
                on ? 'border-[#0EA5E9] bg-[#F0F9FF] text-[#0369A1]' : 'border-border bg-[#F8FAFC] text-text-soft'
              }`}
            >
              {renderOption ? renderOption(option) : String(option)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
