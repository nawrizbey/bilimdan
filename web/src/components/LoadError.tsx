import { useTranslation } from 'react-i18next';

interface LoadErrorProps {
  /** Server-supplied detail, when there is one worth showing under the
   * generic headline. */
  message?: string | null;
  /** Omit to render without a retry button — for the few screens where the
   * only sensible recovery is navigating away. */
  onRetry?: () => void;
}

/** Terminal state for a screen whose initial load failed.
 *
 * Several screens set an `error` but left their data `null`, and their
 * `if (data === null) return <ContentLoader/>` guard sat above the error
 * banner in the same component — so a failed load spun forever with the
 * message rendered nowhere. Render this instead of the loader whenever the
 * load failed and there is nothing to show. */
export function LoadError({ message, onRetry }: LoadErrorProps) {
  const { t } = useTranslation();
  return (
    <div className="animate-pop max-w-[640px] mx-auto text-center py-20" role="alert">
      <div className="text-[40px] mb-2">😕</div>
      <p className="text-[14px] font-bold text-text-softer">{t('common.loadError')}</p>
      {message && <p className="text-[13px] font-semibold text-text-softer mt-2 break-words">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 bg-primary text-white font-extrabold text-[14px] rounded-[14px] px-5 py-2.5 hover:bg-primary-dark transition-colors"
        >
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}
