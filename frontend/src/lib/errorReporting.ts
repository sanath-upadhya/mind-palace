/**
 * Makes browser failures visible: every failure goes to the console, and crashes the server cannot
 * see for itself are also posted to the backend, which writes them to its log as `client.error`.
 */
export type ClientErrorKind =
  | 'UNCAUGHT_ERROR'
  | 'UNHANDLED_REJECTION'
  | 'RENDER_CRASH'
  | 'WEBGL_INIT_FAILED'
  | 'INVALID_API_RESPONSE';

const REPORT_PATH = '/api/client-errors';
/** A crash loop must not turn one broken tab into a flood of requests. */
const MAX_REPORTS_PER_PAGE_LOAD = 10;
const MAX_MESSAGE_LENGTH = 300;
const MAX_STACK_LENGTH = 2000;

const reported = new Set<string>();

function describe(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return { message: `${error.name}: ${error.message}`, stack: error.stack };
  }
  return { message: String(error) };
}

export function reportClientError(
  kind: ClientErrorKind,
  error: unknown,
  requestId?: string | null,
): void {
  console.error(`[mind-palace] ${kind}`, error);

  const { message, stack } = describe(error);
  const key = `${kind}|${message}`;
  if (reported.has(key) || reported.size >= MAX_REPORTS_PER_PAGE_LOAD) {
    return;
  }
  reported.add(key);

  const baseUrl = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(
    /\/$/,
    '',
  );
  // Reporting is best effort. A failure here is swallowed so it cannot trigger another report.
  void fetch(`${baseUrl}${REPORT_PATH}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind,
      message: message.slice(0, MAX_MESSAGE_LENGTH),
      stack: stack?.slice(0, MAX_STACK_LENGTH),
      requestId: requestId?.slice(0, 64),
    }),
    keepalive: true,
  }).catch(() => undefined);
}

/** Reports errors that no component or API caller handled. */
export function installGlobalErrorReporting(): void {
  window.addEventListener('error', (event) => {
    reportClientError('UNCAUGHT_ERROR', event.error ?? event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (event.reason instanceof DOMException && event.reason.name === 'AbortError') {
      return;
    }
    reportClientError('UNHANDLED_REJECTION', event.reason);
  });
}

/** Test-only: forget which errors were already reported. */
export function resetErrorReportingForTests(): void {
  reported.clear();
}
