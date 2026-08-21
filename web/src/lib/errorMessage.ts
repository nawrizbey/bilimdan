import type { TFunction } from 'i18next';
import type { ApiError } from './api';

/** Maps a backend AppError's `code` to a localized message via the `errors.*`
 * keys in the active i18n resource. Falls back to the server's raw message
 * (always Karakalpak — server-side strings are out of scope for TASK.md B1,
 * see its note) for any code that doesn't have a translation entry yet, so
 * nothing ever renders blank. */
export function getErrorMessage(t: TFunction, err: ApiError): string {
  return t(`errors.${err.code}`, { defaultValue: err.message });
}
