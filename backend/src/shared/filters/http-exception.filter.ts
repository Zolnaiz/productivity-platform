import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { ErrorCode, errorMessageFor } from '../errors/api-error';
import { safeUrl } from '../logging/log-safe';

/** Who hears about a request the server failed (AlertService); optional so a test can build the filter alone. */
export interface ServerErrorListener {
  serverError(input: { status: number; method: string; url: string; error: unknown; requestId?: string }): void;
}

/** Fallback classification for exceptions thrown without a code. */
const codeForStatus = (status: number): ErrorCode => {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return ErrorCode.ValidationFailed;
    case HttpStatus.UNAUTHORIZED:
      return ErrorCode.AuthTokenInvalid;
    case HttpStatus.FORBIDDEN:
      return ErrorCode.AccessDenied;
    case HttpStatus.NOT_FOUND:
      return ErrorCode.ResourceNotFound;
    case HttpStatus.TOO_MANY_REQUESTS:
      return ErrorCode.TooManyRequests;
    default:
      return ErrorCode.InternalError;
  }
};

/*
 * PostgreSQL's data exceptions for a value that cannot be what its column is:
 * text that is not a UUID (22P02), a date that does not parse (22007) or
 * overflows (22008), a number out of range (22003). They reach the database
 * only because a caller sent them - a path like /tasks/not-an-id, most often -
 * so they are the caller's mistake (400), not a failure of ours that pages the
 * operator.
 */
const CALLER_DATA_ERRORS = new Set(['22P02', '22007', '22008', '22003']);

const isCallerDataError = (exception: unknown) => {
  const driver = (exception as { driverError?: { code?: unknown } } | null)?.driverError;
  return (
    exception instanceof Error &&
    exception.name === 'QueryFailedError' &&
    typeof driver?.code === 'string' &&
    CALLER_DATA_ERRORS.has(driver.code)
  );
};

/*
 * The body parser's own refusals, raised before any route sees the request
 * (http-errors with an `entity.*` type): a body that is not JSON, or one past
 * REQUEST_BODY_LIMIT (app-config). Both are the caller's; as plain errors they
 * were answered 500 and paged the operator.
 */
const bodyRefusal = (exception: unknown): { status: number; errorCode: ErrorCode } | null => {
  const error = exception as { type?: unknown; status?: unknown } | null;
  if (!(exception instanceof Error) || typeof error?.type !== 'string' || !error.type.startsWith('entity.')) return null;
  return error.status === HttpStatus.PAYLOAD_TOO_LARGE
    ? { status: HttpStatus.PAYLOAD_TOO_LARGE, errorCode: ErrorCode.FileTooLarge }
    : { status: HttpStatus.BAD_REQUEST, errorCode: ErrorCode.ValidationFailed };
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly alerts?: ServerErrorListener) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestIdHeader = request.headers?.['x-request-id'];
    const requestId = Array.isArray(requestIdHeader) ? requestIdHeader[0] : requestIdHeader;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = errorMessageFor(ErrorCode.InternalError);
    let errorCode: ErrorCode = ErrorCode.InternalError;
    let errors: any = null;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const responseData = exception.getResponse();

      if (typeof responseData === 'string') {
        message = responseData;
      } else if (typeof responseData === 'object') {
        message = (responseData as any).message || message;
        errors = (responseData as any).errors;
      }

      // A coded error names its own failure. Anything else — a bare Nest
      // exception, a class-validator rejection — is classified by status, so
      // clients always get a code to translate even from code we do not own.
      errorCode = (responseData as any)?.errorCode ?? codeForStatus(status);
    } else if (bodyRefusal(exception)) {
      ({ status, errorCode } = bodyRefusal(exception)!);
      message = errorMessageFor(errorCode);
    } else if (isCallerDataError(exception)) {
      // Said in general terms: the database's own message names columns and values.
      status = HttpStatus.BAD_REQUEST;
      errorCode = ErrorCode.ValidationFailed;
      message = errorMessageFor(ErrorCode.ValidationFailed);
    }

    // A refusal is one line without a stack: it is the caller's, and a stack for each would bury the failures of ours.
    const line = `HTTP ${status} ${errorCode} - ${request.method} ${safeUrl(request.originalUrl ?? request.url)} - ${requestId ?? 'no id'}`;
    if (status >= 500) this.logger.error(`${line} - ${exception instanceof Error ? exception.message : message}`, exception instanceof Error ? exception.stack : '');
    else this.logger.warn(line);

    // A failure of ours, not the caller's: the operator hears of it (STATUS P1-13). 4xx are the caller's.
    if (status >= 500) {
      this.alerts?.serverError({
        status,
        method: request.method,
        url: request.originalUrl ?? request.url,
        error: exception,
        requestId: typeof requestId === 'string' ? requestId : undefined,
      });
    }

    // Send response
    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message,
      errorCode,
      errors,
      requestId: typeof requestId === 'string' ? requestId : undefined,
    });
  }
}
