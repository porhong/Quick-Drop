export type AppErrorCode =
  | "not_signed_in"
  | "qr_expired"
  | "session_closed"
  | "session_full"
  | "handshake_rejected"
  | "session_limit"
  | "storage_busy"
  | "too_many"
  | "upload_missing"
  | "extend_limit"
  | "security"
  | "check_failed"
  | "network";

const SERVER_CODES: readonly string[] = [
  "not_signed_in",
  "qr_expired",
  "session_closed",
  "session_full",
  "handshake_rejected",
  "session_limit",
  "storage_busy",
  "too_many",
  "upload_missing",
  "extend_limit",
];

/** The message is only ever a fixed code, so logging one cannot leak file details. */
export class AppError extends Error {
  constructor(readonly code: AppErrorCode) {
    super(code);
    this.name = "AppError";
  }
}

/** Maps a database error to a code. Anything unexpected counts as a connection problem. */
export function fromServer(error: { message: string }): AppError {
  return new AppError(
    SERVER_CODES.includes(error.message) ? (error.message as AppErrorCode) : "network",
  );
}

export function errorCode(error: unknown): AppErrorCode {
  return error instanceof AppError ? error.code : "network";
}
