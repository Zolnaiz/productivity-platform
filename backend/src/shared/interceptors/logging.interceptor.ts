/**
 * Two log lines per call, as JSON: who asked for what, and how it ended. What was written in the request stays out
 * (shared/logging/log-safe.ts).
 */
import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { bodyFields, requestIdFrom, safeUrl } from '../logging/log-safe';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const started = Date.now();
    const requestId = requestIdFrom(request.headers?.['x-request-id']);
    const call = { requestId, method: request.method, url: safeUrl(request.url) };

    response.setHeader?.('X-Request-Id', requestId);
    // For the error filter and the alert it sends, which name the request by this id.
    if (request.headers) request.headers['x-request-id'] = requestId;

    this.logger.log(
      JSON.stringify({ event: 'http_request', ...call, userId: request.user?.id || 'anonymous', fields: bodyFields(request.body) }),
    );

    return next.handle().pipe(
      tap({
        next: () =>
          this.logger.log(
            JSON.stringify({ event: 'http_response', ...call, statusCode: response.statusCode, durationMs: Date.now() - started }),
          ),
        // The reason is the error filter's line; a refusal is the caller's and not an error of ours.
        error: (error) => {
          const statusCode = error?.status || 500;
          const line = JSON.stringify({ event: 'http_error', ...call, statusCode, durationMs: Date.now() - started });
          if (statusCode >= 500) this.logger.error(line);
          else this.logger.warn(line);
        },
      }),
    );
  }
}
