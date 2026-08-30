import type { TFunction } from 'i18next';
import { ApiError } from './api';

/** Maps a backend AppError's `code` to a localized message via the `errors.*`
 * keys in the active i18n resource. Falls back to the server's raw message
 * (always Karakalpak — server-side strings are out of scope for TASK.md B1,
 * see its note) for any code that doesn't have a translation entry yet, so
 * nothing ever renders blank. */
export function getErrorMessage(t: TFunction, err: ApiError): string {
  return t(`errors.${err.code}`, { defaultValue: err.message });
}

/** Same idea for a `catch (err: unknown)`: anything that isn't an `ApiError`
 * (a dropped connection, a parse failure) has no code to translate, so it
 * reports as a network problem rather than leaking `String(err)` at the user.
 *
 * Screens hold the raw error in state and call this at render time instead of
 * formatting inside the fetch effect — that keeps `t`, whose identity changes
 * on every language switch, out of the effect's dependencies without an
 * eslint suppression, and re-translates a stranded error when the user
 * switches language. */
export function describeError(t: TFunction, err: unknown): string {
  if (err instanceof ApiError) return getErrorMessage(t, err);
  return t('common.networkError');
}

/** The backend `code` of a failure, when there is one — for the few places
 * that branch on a specific 409 rather than just showing the message. */
export function errorCode(err: unknown): string | null {
  return err instanceof ApiError ? err.code : null;
}
