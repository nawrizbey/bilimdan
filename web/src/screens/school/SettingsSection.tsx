import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContentLoader } from '../../components/ContentLoader';
import { LoadError } from '../../components/LoadError';
import { describeError } from '../../lib/errorMessage';
import { inputClass } from '../../lib/formStyles';
import { ADMIN_CREATED_PASSWORD_MIN } from '../../lib/groups';
import { getSchoolSettings, updateSchoolSettings } from '../../lib/schoolApi';
import { useAppStore } from '../../store/useAppStore';
import type { SchoolSettings } from '../../types/api';
import { Card, Eyebrow, FieldLabel, FormError, FormSuccess, InfoBanner, PRIMARY_BTN, TableNote } from './shared';

const READ_ONLY_FIELD =
  'w-full py-[11px] px-[13px] border-2 border-border-3 rounded-[12px] font-sans font-bold text-[14px] text-text-soft bg-[#F8FAFC]';

export function SettingsSection() {
  const { t } = useTranslation();
  const loadSession = useAppStore((s) => s.loadSession);

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [fullName, setFullName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getSchoolSettings()
      .then((data) => {
        if (cancelled) return;
        setSettings(data);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  if (settings === null && loadError !== null) {
    return <LoadError message={describeError(t, loadError)} onRetry={() => setReloadKey((k) => k + 1)} />;
  }
  if (settings === null) return <ContentLoader />;

  // The edited name starts as the loaded one and is only stored once the
  // admin actually types — no effect copying server state into a field, so a
  // reload after saving cannot clobber what is being typed.
  const nameValue = fullName ?? settings.admin.fullName;

  const passwordTooShort = password.length > 0 && password.length < ADMIN_CREATED_PASSWORD_MIN;
  const passwordMismatch = password.length > 0 && repeat.length > 0 && password !== repeat;
  const nameChanged = nameValue.trim() !== settings.admin.fullName && nameValue.trim().length > 0;
  const wantsPassword = password.length > 0;
  const canSave =
    !saving && (nameChanged || wantsPassword) && !passwordTooShort && !passwordMismatch && (!wantsPassword || repeat.length > 0);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      const next = await updateSchoolSettings({
        ...(nameChanged ? { fullName: nameValue.trim() } : {}),
        ...(wantsPassword ? { password } : {}),
      });
      setSettings(next);
      setFullName(null);
      setPassword('');
      setRepeat('');
      setSaveError(null);
      setSaved(true);
      // The admin's own name is on the topbar; refresh the session so it does
      // not keep showing the old one until the next reload.
      await loadSession();
    } catch (err) {
      setSaveError(err);
      setSaved(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card>
        <Eyebrow>{t('school.schoolInfoTitle')}</Eyebrow>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <FieldLabel>{t('school.fieldSchool')}</FieldLabel>
            <div className={READ_ONLY_FIELD}>{settings.school.name}</div>
          </div>
          <div className="flex-1">
            <FieldLabel>{t('school.fieldDistrict')}</FieldLabel>
            <div className={READ_ONLY_FIELD}>{settings.school.district}</div>
          </div>
          <div className="flex-1">
            <FieldLabel>{t('school.fieldRegion')}</FieldLabel>
            <div className={READ_ONLY_FIELD}>{settings.school.region}</div>
          </div>
        </div>
        <TableNote>{t('school.schoolInfoReadOnly')}</TableNote>
      </Card>

      <Card>
        <Eyebrow>{t('school.accountTitle')}</Eyebrow>
        <form onSubmit={save}>
          <div className="flex flex-col sm:flex-row gap-3 mb-[14px]">
            <div className="flex-1">
              <FieldLabel>{t('school.fieldUsername')}</FieldLabel>
              <div className={READ_ONLY_FIELD}>{settings.admin.username}</div>
            </div>
            <div className="flex-1">
              <FieldLabel>{t('school.fieldFullName')}</FieldLabel>
              <input value={nameValue} onChange={(e) => setFullName(e.target.value)} className={inputClass(false, 'compact')} />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1">
              <FieldLabel>{t('school.fieldNewPassword', { min: ADMIN_CREATED_PASSWORD_MIN })}</FieldLabel>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                className={inputClass(passwordTooShort, 'compact')}
                placeholder="••••••••"
              />
            </div>
            <div className="flex-1">
              <FieldLabel>{t('school.fieldRepeatPassword')}</FieldLabel>
              <input
                type="password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                autoComplete="new-password"
                className={inputClass(passwordMismatch, 'compact')}
                placeholder="••••••••"
              />
            </div>
            <button type="submit" disabled={!canSave} className={PRIMARY_BTN}>
              {saving ? t('common.submitting') : t('common.save')}
            </button>
          </div>
        </form>
        {passwordTooShort && <FormError message={t('school.passwordTooShort', { min: ADMIN_CREATED_PASSWORD_MIN })} />}
        {passwordMismatch && <FormError message={t('school.passwordMismatch')} />}
        {saveError !== null && <FormError message={describeError(t, saveError)} />}
        {saved && <FormSuccess message={t('school.settingsSaved')} />}
      </Card>

      <InfoBanner tone="warn">
        <div className="font-display font-extrabold text-[15px] mb-1">{t('school.oneAccountTitle')}</div>
        {t('school.oneAccountBody')}
      </InfoBanner>
    </>
  );
}
