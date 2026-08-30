import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ModalCard } from '../../components/ModalCard';
import type { GeneratedCredential } from '../../types/api';
import { GHOST_BTN, PRIMARY_BTN, TableScroll, TD_KEY, TH } from './shared';

/** The one-time view of server-generated logins (spec §3.4).
 *
 * Passwords are hashed the moment they are stored, so this dialog is the only
 * moment they exist in readable form — the school has to be able to walk away
 * with them. Hence three exits: copy as tab-separated rows (pastes straight
 * into a spreadsheet), print, and a confirmation-worded close button rather
 * than a bare ×. Losing them is not fatal — a password can be reset from the
 * student row — but it is a trip back through the panel, so the warning says
 * exactly that instead of just "important". */
export function CredentialsDialog({
  credentials,
  groupName,
  onClose,
}: {
  credentials: GeneratedCredential[];
  groupName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'failed'>('idle');

  const asText = [
    [t('school.colName'), t('school.colUsername'), t('school.colPassword')].join('\t'),
    ...credentials.map((c) => [c.fullName, c.username, c.password].join('\t')),
  ].join('\n');

  function copy() {
    navigator.clipboard.writeText(asText).then(
      () => setCopyState('done'),
      // Clipboard access is refused outside a secure context and in some
      // embedded browsers — say so and leave the printable table on screen
      // rather than silently doing nothing.
      () => setCopyState('failed'),
    );
  }

  return (
    <ModalCard
      title={t('school.credentialsTitle', { count: credentials.length })}
      subtitle={groupName}
      onClose={onClose}
      printable
      widthClass="max-w-[620px]"
      footer={
        <>
          <button type="button" onClick={copy} className={GHOST_BTN}>
            {copyState === 'done' ? t('school.credentialsCopied') : t('school.credentialsCopy')}
          </button>
          <button type="button" onClick={() => window.print()} className={GHOST_BTN}>
            {t('school.credentialsPrint')}
          </button>
          <button type="button" onClick={onClose} className={PRIMARY_BTN}>
            {t('school.credentialsDone')}
          </button>
        </>
      }
    >
      <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-[14px] px-[13px] py-3 mb-4 text-[13px] font-bold text-[#92400E] leading-[1.55]">
        {t('school.credentialsWarning')}
      </div>

      <TableScroll minWidth={420}>
        <thead>
          <tr className="border-b border-border-3">
            <th className={TH}>{t('school.colName')}</th>
            <th className={TH}>{t('school.colUsername')}</th>
            <th className={TH}>{t('school.colPassword')}</th>
          </tr>
        </thead>
        <tbody>
          {credentials.map((c) => (
            <tr key={c.id} className="border-b border-border-3 last:border-b-0">
              <td className={TD_KEY}>{c.fullName}</td>
              <td className="py-[11px] pr-3 text-[13.5px] font-bold text-text font-mono">{c.username}</td>
              <td className="py-[11px] pr-3 text-[13.5px] font-bold text-text font-mono">{c.password}</td>
            </tr>
          ))}
        </tbody>
      </TableScroll>

      {copyState === 'failed' && (
        <div className="no-print mt-3 text-[12.5px] font-bold text-danger-dark">{t('school.credentialsCopyFailed')}</div>
      )}
    </ModalCard>
  );
}
