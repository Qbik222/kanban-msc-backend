export type LlmProviderId = 'gemini' | 'groq';

const RETRYABLE_STATUS_CODES = new Set([403, 404, 429, 503]);
const RETRYABLE_STATUS_NAMES = new Set([
  'NOT_FOUND',
  'PERMISSION_DENIED',
  'RESOURCE_EXHAUSTED',
  'UNAVAILABLE',
  'TOO_MANY_REQUESTS',
]);

export class LlmProviderError extends Error {
  readonly provider: LlmProviderId;
  readonly statusCode?: number;
  readonly retryable: boolean;
  readonly cause?: unknown;

  constructor(options: {
    message: string;
    provider: LlmProviderId;
    statusCode?: number;
    retryable?: boolean;
    cause?: unknown;
  }) {
    super(options.message);
    this.name = 'LlmProviderError';
    this.provider = options.provider;
    this.statusCode = options.statusCode;
    this.retryable = options.retryable ?? false;
    this.cause = options.cause;
  }
}

export function mapProviderError(
  error: unknown,
  provider: LlmProviderId,
): LlmProviderError {
  if (error instanceof LlmProviderError) {
    return error;
  }

  const statusCode = extractStatusCode(error);
  const statusName = extractStatusName(error);
  const message =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === 'string'
        ? ((error as { message: string }).message)
        : 'LLM provider request failed';

  const errorName = error instanceof Error ? error.name : '';

  const retryable =
    (statusCode !== undefined && RETRYABLE_STATUS_CODES.has(statusCode)) ||
    (statusName !== undefined && RETRYABLE_STATUS_NAMES.has(statusName)) ||
    isNetworkOrTimeout(message) ||
    isSchemaMismatch(message) ||
    errorName === 'ZodError' ||
    /no longer available/i.test(message) ||
    /model.+not found/i.test(message) ||
    /models\/.+ is not found/i.test(message);

  return new LlmProviderError({
    message,
    provider,
    statusCode,
    retryable,
    cause: error,
  });
}

function extractStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;

  const direct = (error as { statusCode?: unknown }).statusCode;
  if (typeof direct === 'number') return direct;

  const status = (error as { status?: unknown }).status;
  if (typeof status === 'number') return status;

  const responseStatus = (error as { response?: { status?: unknown } }).response
    ?.status;
  if (typeof responseStatus === 'number') return responseStatus;

  return undefined;
}

function extractStatusName(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;

  const dataStatus = (error as { data?: { error?: { status?: unknown } } }).data
    ?.error?.status;
  if (typeof dataStatus === 'string') return dataStatus;

  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string') return code;

  return undefined;
}

function isNetworkOrTimeout(message: string): boolean {
  return (
    /timeout/i.test(message) ||
    /ECONNREFUSED/i.test(message) ||
    /ENOTFOUND/i.test(message) ||
    /fetch failed/i.test(message) ||
    /network/i.test(message) ||
    /socket hang up/i.test(message)
  );
}

function isSchemaMismatch(message: string): boolean {
  return (
    /does not match the expected schema/i.test(message) ||
    /expected object, but got array/i.test(message) ||
    /failed_generation/i.test(message) ||
    /AI_StreamProviderError/i.test(message) ||
    /Generated JSON does not match/i.test(message) ||
    /invalid JSON schema/i.test(message) ||
    /unsupported_propertyNames/i.test(message) ||
    /unsupported_keyword/i.test(message) ||
    /propertyNames is not supported/i.test(message)
  );
}
