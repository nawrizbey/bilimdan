import { Trans, useTranslation } from 'react-i18next';
import { useInstallPrompt } from '../lib/useInstallPrompt';

export function InstallPrompt() {
  const { t } = useTranslation();
  const { kind, promptInstall, dismiss } = useInstallPrompt();

  if (!kind) return null;

  return (
    <div className="bg-white border-b border-border-2 py-3 px-4 flex items-center gap-3 flex-wrap sm:flex-nowrap">
      <span className="text-[22px] flex-none" aria-hidden>
        📲
      </span>
      <div className="flex-1 min-w-[200px]">
        <p className="font-display font-extrabold text-[14px] text-text m-0">
          {t(kind === 'ios' ? 'pwa.iosInstallTitle' : 'pwa.installTitle')}
        </p>
        <p className="text-[12.5px] font-bold text-text-softer m-0">
          {kind === 'ios' ? <Trans i18nKey="pwa.iosInstallBody" values={{ share: '⎋' }} /> : t('pwa.installBody')}
        </p>
      </div>
      <div className="flex gap-2 flex-none">
        {kind === 'native' && (
          <button
            onClick={promptInstall}
            className="bg-primary text-white border-none rounded-[10px] py-[8px] px-[14px] font-display font-extrabold text-[13px] cursor-pointer"
          >
            {t('pwa.installBtn')}
          </button>
        )}
        <button
          onClick={dismiss}
          className="bg-border-3 text-[#475569] border-none rounded-[10px] py-[8px] px-[14px] font-display font-bold text-[13px] cursor-pointer"
        >
          {t('pwa.installDismiss')}
        </button>
      </div>
    </div>
  );
}
