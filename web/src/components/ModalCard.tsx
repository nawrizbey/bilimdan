import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

interface ModalCardProps {
  title: string;
  /** Small caption under the title — who or what the dialog is about. */
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  /** Buttons row, rendered right-aligned under the body. */
  footer?: ReactNode;
  /** Marks the panel as the one surface a print should keep (see the
   * `@media print` block in index.css) — used by the one-time
   * generated-credentials sheet. */
  printable?: boolean;
  widthClass?: string;
}

/** The app's one modal shell: a portal to `document.body` so no ancestor's
 * `overflow`/`transform` can clip it, a scrim that closes on click, Escape to
 * close, and focus moved into the panel on open.
 *
 * It exists because docs/admin-panel-spec.md §5 forbids `window.confirm` —
 * that dialog cannot be localized (TASK.md flags it), cannot show a group's
 * composed name, and cannot carry the print/copy affordances the generated
 * credentials need. */
export function ModalCard({ title, subtitle, onClose, children, footer, printable, widthClass = 'max-w-[460px]' }: ModalCardProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto p-4 ${printable ? 'print-surface' : ''}`}
      style={{ background: 'rgba(15,23,42,.45)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`animate-pop bg-white border border-border-2 rounded-[22px] p-[22px] w-full ${widthClass} my-auto outline-none`}
        style={{ boxShadow: '0 18px 48px rgba(15,23,42,.22)' }}
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="flex-1">
            <div className="font-display font-extrabold text-[18px] text-text">{title}</div>
            {subtitle && <div className="text-[13px] font-bold text-text-softer mt-1">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="no-print flex-none w-8 h-8 rounded-full border-none bg-border-3 text-text-soft font-extrabold text-[15px] cursor-pointer leading-none"
          >
            ×
          </button>
        </div>
        {children}
        {footer && <div className="no-print flex flex-wrap justify-end gap-2 mt-5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
