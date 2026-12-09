// A SisbotError (or anything) -> an ActionFailure in the four languages,
// shown in red by Gladys.

import { ActionFailure, ERRORS, localized } from './i18n.js';
import { SisbotError } from './sisyphus/http.js';

export function failureOf(err) {
  if (err instanceof ActionFailure) {
    return err;
  }
  if (err instanceof SisbotError) {
    const entry = ERRORS[err.code] ?? ERRORS.unreachable;
    return new ActionFailure(localized(entry, err.message));
  }
  return new ActionFailure(localized(ERRORS.unreachable));
}
