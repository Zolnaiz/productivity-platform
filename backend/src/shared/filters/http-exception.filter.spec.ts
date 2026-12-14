/** Unit test for http-exception.filter.ts: HttpExceptionFilter. */
import { ArgumentsHost, BadRequestException, Logger } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';
import { apiError, ErrorCode } from '../errors/api-error';

const createHost = (headers: Record<string, string> = {}) => {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const request = {
    method: 'GET',
    url: '/api/test',
    headers,
  };
  const response = {
    status,
  };

  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
};

describe('HttpExceptionFilter', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('preserves HttpException messages for client errors', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = createHost({ 'x-request-id': 'request-1' });

    filter.catch(new BadRequestException('Invalid payload'), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        message: 'Invalid payload',
        requestId: 'request-1',
      }),
    );
  });

  it('does not leak unexpected error messages to clients', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = createHost({ 'x-request-id': 'request-2' });

    filter.catch(new Error('database password leaked in stack'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 500,
        message: 'Internal server error',
        errorCode: 'INTERNAL_ERROR',
        requestId: 'request-2',
      }),
    );
  });

  it('answers a value the database cannot read (a malformed id) as the caller’s mistake, without its details', () => {
    const alerts = { serverError: jest.fn() };
    const filter = new HttpExceptionFilter(alerts);
    const { host, status, json } = createHost();
    const malformed = Object.assign(new Error('invalid input syntax for type uuid: "not-an-id"'), {
      name: 'QueryFailedError',
      driverError: { code: '22P02' },
    });

    filter.catch(malformed, host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'VALIDATION_FAILED' }));
    expect(JSON.stringify(json.mock.calls[0][0])).not.toContain('not-an-id');
    expect(alerts.serverError).not.toHaveBeenCalled();
  });

  it('still treats any other database failure as ours', () => {
    const filter = new HttpExceptionFilter();
    const { host, status } = createHost();

    filter.catch(Object.assign(new Error('deadlock'), { name: 'QueryFailedError', driverError: { code: '40P01' } }), host);

    expect(status).toHaveBeenCalledWith(500);
  });

  it('passes a coded error through to the client unchanged', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = createHost();

    filter.catch(apiError(ErrorCode.AuthInvalidCredentials), host);

    expect(status).toHaveBeenCalledWith(401);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 401,
        errorCode: 'AUTH_INVALID_CREDENTIALS',
      }),
    );
  });

  it('classifies uncoded exceptions by status, so every error carries a code', () => {
    const filter = new HttpExceptionFilter();
    const { host, json } = createHost();

    // A class-validator rejection: thrown by Nest, not by our code.
    filter.catch(new BadRequestException(['email must be an email']), host);

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: 'VALIDATION_FAILED' }),
    );
  });

  it('tells the operator about a failure of ours (5xx), not about a caller’s mistake (4xx)', () => {
    const alerts = { serverError: jest.fn() };
    const filter = new HttpExceptionFilter(alerts);

    filter.catch(new BadRequestException('Invalid payload'), createHost().host);
    expect(alerts.serverError).not.toHaveBeenCalled();

    const failure = new Error('boom');
    filter.catch(failure, createHost({ 'x-request-id': 'request-9' }).host);
    expect(alerts.serverError).toHaveBeenCalledWith(expect.objectContaining({ status: 500, error: failure, requestId: 'request-9' }));
  });
});
