import { en } from '../i18n/en';

/** RPC errors carry a machine code as the message (see supabase migrations). */
export type AppError = { code: string; message: string; detail?: string | null };

const known = en.errors as Record<string, string>;

export function toAppError(err: unknown): AppError {
  const e = (err ?? {}) as { message?: string; details?: string | null; detail?: string | null; code?: string };
  const raw = e.message ?? 'unknown';
  const code = raw in known ? raw : e.code && e.code in known ? e.code : 'unknown';
  return { code, message: known[code] ?? known.unknown!, detail: e.details ?? e.detail ?? null };
}

export class AppErrorException extends Error {
  constructor(public readonly appError: AppError) {
    super(appError.message);
  }
}

export function raise(err: unknown): never {
  throw new AppErrorException(toAppError(err));
}

/** The app error code of anything thrown: our own exceptions keep theirs, the rest go through toAppError. */
export function errorCode(err: unknown): string {
  if (err instanceof AppErrorException) return err.appError.code;
  return toAppError(err).code;
}

const NETWORK = /network request failed|failed to fetch|network|timeout|aborted|offline/i;

/**
 * Should this caught error go to Sentry? Known business answers (too far, already rated, order closed…)
 * and lost connections are normal life, not bugs; anything with an unknown code is a bug to look at.
 */
export function isUnexpectedError(err: unknown): boolean {
  const code = errorCode(err);
  if (code !== 'unknown') return false;
  const raw = err instanceof AppErrorException ? (err.appError.detail ?? '') : err instanceof Error ? err.message : String(err ?? '');
  return !NETWORK.test(raw);
}
