import { useTranslation } from 'react-i18next';
import { ModalCard } from './ModalCard';

interface ConfirmDialogProps {
  title: string;
  /** What exactly is about to happen, in full — not "Are you sure?". */
  body: string;
  /** Named subject (the student, the group) so the reader can check they
   * clicked the row they meant to. */
  subject?: string;
  confirmLabel: string;
  /** Shown instead of the confirm button when the action is blocked (a
   * teacher who still owns a group, a group that still has members). */
  blockedReason?: string | null;
  busy?: boolean;
  /** A failure from the attempt itself — a 409 the client could not predict. */
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/** The confirmation surface for every destructive action in the school panel.
 * `window.confirm` is banned by docs/admin-panel-spec.md §5: it renders in the
 * browser's language, not the app's, and it cannot say *what* is being deleted
 * or why the server refused. */
export function ConfirmDialog({
  title,
  body,
  subject,
  confirmLabel,
  blockedReason,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useTranslation();
  const blocked = Boolean(blockedReason);

  return (
    <ModalCard
      title={title}
      subtitle={subject}
      onClose={onCancel}
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            className="py-[11px] px-[18px] rounded-[13px] font-display font-extrabold text-[14px] text-text-soft bg-border-3 border-none cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          {!blocked && (
            <button
              type="button"
              onClick={onConfirm}
              disabled={busy}
              className="py-[11px] px-[18px] rounded-[13px] font-display font-extrabold text-[14px] text-white bg-danger-dark border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy ? t('common.submitting') : confirmLabel}
            </button>
          )}
        </>
      }
    >
      <p className="text-[13.5px] font-bold text-text-soft leading-[1.6]">{body}</p>
      {blockedReason && (
        <div className="mt-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-[14px] px-[13px] py-3 text-[13px] font-bold text-[#92400E] leading-[1.55]">
          {blockedReason}
        </div>
      )}
      {error && (
        <div className="mt-4 bg-danger-light border border-[#FECACA] rounded-[14px] px-[13px] py-3 text-[13px] font-bold text-danger-dark leading-[1.55]">
          {error}
        </div>
      )}
    </ModalCard>
  );
}
