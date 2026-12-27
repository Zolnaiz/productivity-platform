/** Unit test for env.validation.ts: envValidationSchema. */
import { envValidationSchema } from './env.validation';

describe('envValidationSchema', () => {
  it('allows development defaults', () => {
    const result = envValidationSchema.validate({});

    expect(result.error).toBeUndefined();
    expect(result.value.NODE_ENV).toBe('development');
    expect(result.value.API_HOST).toBe('0.0.0.0');
    expect(result.value.JWT_SECRET).toBe('dev-secret-change-me');
    expect(result.value.JWT_EXPIRES_IN).toBe('1h');
    expect(result.value.JWT_REFRESH_EXPIRES_IN).toBe('7d');
    expect(result.value.RATE_LIMIT_TTL_MS).toBe(60000);
    expect(result.value.RATE_LIMIT_LIMIT).toBe(120);
    expect(result.value.ENABLE_METRICS).toBe(false);
  });

  it.each(['127.0.0.1', '::1', 'localhost'])('accepts explicit loopback API_HOST %s', (host) => {
    const result = envValidationSchema.validate({ API_HOST: host });

    expect(result.error).toBeUndefined();
    expect(result.value.API_HOST).toBe(host);
  });

  it.each(['http://127.0.0.1', '127.0.0.1:3300', ''])('refuses invalid API_HOST %j', (host) => {
    expect(envValidationSchema.validate({ API_HOST: host }).error).toBeDefined();
  });

  it.each([
    { APP_MIN_VERSION: '1.1' },
    { APP_LATEST_VERSION: 'v1.2.0' },
    { APP_DOWNLOAD_URL: 'http://example.com/app.apk' },
  ])('refuses %j, which the phones could not read or should not follow', (settings) => {
    expect(envValidationSchema.validate(settings).error).toBeDefined();
  });

  it('requires a strong JWT secret in production', () => {
    const result = envValidationSchema.validate({
      NODE_ENV: 'production',
      JWT_SECRET: 'dev-secret-change-me',
    });

    expect(result.error).toBeDefined();
  });

  it('accepts a strong JWT secret in production', () => {
    const result = envValidationSchema.validate({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-long-production-secret-with-at-least-32-chars',
    });

    expect(result.error).toBeUndefined();
  });

  it('rejects weak refresh secrets in production when explicitly configured', () => {
    const result = envValidationSchema.validate({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-long-production-secret-with-at-least-32-chars',
      JWT_REFRESH_SECRET: 'your-refresh-secret-key-change-in-production',
    });

    expect(result.error).toBeDefined();
  });

  it('allows an empty refresh secret in production so it can derive from JWT_SECRET', () => {
    const result = envValidationSchema.validate({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-long-production-secret-with-at-least-32-chars',
      JWT_REFRESH_SECRET: '',
    });

    expect(result.error).toBeUndefined();
  });

  it('rejects public operations access in production', () => {
    const result = envValidationSchema.validate({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-long-production-secret-with-at-least-32-chars',
      ALLOW_PUBLIC_OPERATIONS: 'true',
    });

    expect(result.error).toBeDefined();
  });

  it('rejects database synchronize in production', () => {
    const result = envValidationSchema.validate({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-long-production-secret-with-at-least-32-chars',
      DB_SYNCHRONIZE: 'true',
    });

    expect(result.error).toBeDefined();
  });

  it('rejects invalid rate limit settings', () => {
    const result = envValidationSchema.validate({
      RATE_LIMIT_TTL_MS: 999,
      RATE_LIMIT_LIMIT: 0,
    });

    expect(result.error).toBeDefined();
  });

  it('keeps attachments on local disk when nothing says otherwise', () => {
    const result = envValidationSchema.validate({});

    expect(result.error).toBeUndefined();
    expect(result.value.ATTACHMENT_STORE).toBe('local');
    expect(result.value.UPLOAD_DIR).toBe('./uploads');
  });

  it('refuses an object store with no bucket named', () => {
    // A half-configured store has to fail at startup. The alternative is a
    // deployment that looks healthy until somebody photographs a red tag.
    const result = envValidationSchema.validate({ ATTACHMENT_STORE: 's3' });

    expect(result.error).toBeDefined();
  });

  it("accepts an object store on a customer's own hardware", () => {
    const result = envValidationSchema.validate({
      ATTACHMENT_STORE: 's3',
      S3_BUCKET: 'evidence',
      S3_ENDPOINT: 'https://minio.plant.local',
    });

    expect(result.error).toBeUndefined();
  });

  it('refuses a store nobody has written', () => {
    const result = envValidationSchema.validate({ ATTACHMENT_STORE: 'dropbox' });

    expect(result.error).toBeDefined();
  });

  it('sends no mail unless a deployment asks for it', () => {
    const result = envValidationSchema.validate({});

    expect(result.error).toBeUndefined();
    expect(result.value.MAIL_TRANSPORT).toBe('log');
  });

  it('refuses SMTP with nowhere to send from or to', () => {
    expect(envValidationSchema.validate({ MAIL_TRANSPORT: 'smtp' }).error).toBeDefined();
    expect(
      envValidationSchema.validate({ MAIL_TRANSPORT: 'smtp', SMTP_HOST: 'mail.local' }).error,
    ).toBeDefined();
    expect(
      envValidationSchema.validate({
        MAIL_TRANSPORT: 'smtp',
        SMTP_HOST: 'mail.local',
        MAIL_FROM: 'platform@plant.local',
      }).error,
    ).toBeUndefined();
  });
  it('takes Android signing fingerprints only in the form keytool prints them', () => {
    const fingerprint = Array.from({ length: 32 }, () => 'AB').join(':');
    expect(envValidationSchema.validate({ ANDROID_CERT_SHA256: fingerprint }).error).toBeUndefined();
    expect(envValidationSchema.validate({ ANDROID_CERT_SHA256: `${fingerprint}, ${fingerprint}` }).error).toBeUndefined();
    expect(envValidationSchema.validate({ ANDROID_CERT_SHA256: 'AB:CD' }).error).toBeDefined();
    expect(envValidationSchema.validate({ ANDROID_APP_PACKAGE: 'not a package' }).error).toBeDefined();
    expect(envValidationSchema.validate({}).value.ANDROID_APP_PACKAGE).toBe('mn.bilzeno.productivity');
  });
});
