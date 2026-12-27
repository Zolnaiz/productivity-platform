/**
 * Joi schema for the environment: the app refuses to start with a missing or malformed variable.
 */
import * as Joi from 'joi';

const weakSecrets = [
  'dev-secret-change-me',
  'your-super-secret-jwt-key-change-in-production',
  'your-refresh-secret-key-change-in-production',
];

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().default(3000),
  API_HOST: Joi.string().hostname().default('0.0.0.0'),
  CORS_ORIGINS: Joi.string().allow('').default(''),
  RATE_LIMIT_TTL_MS: Joi.number().integer().min(1000).default(60000),
  RATE_LIMIT_LIMIT: Joi.number().integer().min(1).default(120),
  DB_HOST: Joi.string().default('localhost'),
  DB_PORT: Joi.number().default(5432),
  DB_USERNAME: Joi.string().default('postgres'),
  DB_PASSWORD: Joi.string().allow('').default('postgres'),
  DB_DATABASE: Joi.string().default('questionnaire_db'),
  DB_SYNCHRONIZE: Joi.boolean()
    .truthy('true')
    .falsy('false')
    .default(false)
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.boolean().valid(false),
    }),
  DB_LOGGING: Joi.boolean().truthy('true').falsy('false').default(false),
  DB_MIGRATIONS_RUN: Joi.boolean().truthy('true').falsy('false').default(false),
  // TLS to the database and the limits of the connection pool; what each does is in shared/database/connection.ts.
  DB_SSL: Joi.boolean().truthy('true').falsy('false').default(false),
  DB_SSL_CA: Joi.string().allow('').default(''),
  DB_SSL_VERIFY: Joi.boolean().truthy('true').falsy('false').empty('').default(true),
  DB_POOL_MAX: Joi.number().integer().min(2).max(200).default(20),
  DB_STATEMENT_TIMEOUT_MS: Joi.number().integer().min(1000).default(30000),
  /*
    Where attachment bytes live.

    `local` writes to `UPLOAD_DIR`, which is correct for one machine with a
    real volume mounted there and wrong for a container that gets replaced —
    the photographs go and the rows that point at them stay. `s3` keeps them
    in an object store, which is the arrangement that survives a redeploy;
    `S3_ENDPOINT` points it at MinIO or Ceph on a customer's own hardware,
    for a plant that will not send its floor photographs to a public cloud.
  */
  ATTACHMENT_STORE: Joi.string().valid('local', 's3').default('local'),
  // Relative paths resolve from the backend's working directory.
  UPLOAD_DIR: Joi.string().default('./uploads'),
  // Required as soon as the object store is chosen, so a half-configured
  // bucket fails at startup rather than at the first upload.
  S3_BUCKET: Joi.string().allow('').default('').when('ATTACHMENT_STORE', {
    is: 's3',
    then: Joi.string().required(),
  }),
  S3_REGION: Joi.string().default('us-east-1'),
  S3_ENDPOINT: Joi.string().allow('').default(''),
  // MinIO and Ceph address buckets by path. Defaults to on when an endpoint
  // is given, which is the only reason to give one.
  // Empty means unset, so the store's own default applies; compose passes
  // an empty value through when the operator has not chosen.
  S3_FORCE_PATH_STYLE: Joi.boolean().truthy('true').falsy('false').empty(''),
  // Left empty to use the SDK's own credential chain — an instance role or a
  // mounted credentials file — rather than writing a secret down twice.
  S3_ACCESS_KEY_ID: Joi.string().allow('').default(''),
  S3_SECRET_ACCESS_KEY: Joi.string().allow('').default(''),
  /*
    Reaching somebody who is not looking at the application.

    `log` writes the recipient and the subject and sends nothing, which is
    correct for a deployment with no mail server: the in-app inbox is the
    record and an email is an addition to it. `smtp` sends, and then needs
    somewhere to send from and to.

    `APP_BASE_URL` is what makes a link in a message clickable — without it an
    invitation carries a bare code and a notification carries no link at all.
  */
  MAIL_TRANSPORT: Joi.string().valid('log', 'smtp').default('log'),
  APP_BASE_URL: Joi.string().allow('').default(''),
  MAIL_FROM: Joi.string().allow('').default('').when('MAIL_TRANSPORT', {
    is: 'smtp',
    then: Joi.string().required(),
  }),
  SMTP_HOST: Joi.string().allow('').default('').when('MAIL_TRANSPORT', {
    is: 'smtp',
    then: Joi.string().required(),
  }),
  SMTP_PORT: Joi.number().default(587),
  SMTP_SECURE: Joi.boolean().truthy('true').falsy('false').empty(''),
  SMTP_USER: Joi.string().allow('').default(''),
  SMTP_PASSWORD: Joi.string().allow('').default(''),
  // The daily job that raises 5S audits whose frequency has come round. On by
  // default: a zone declaring a weekly audit should get one without anyone
  // remembering to press a button.
  ENABLE_AUDIT_SCHEDULER: Joi.boolean().truthy('true').falsy('false').default(true),
  // The daily job that closes last month's report on the fifth, so the
  // archive fills itself. On by default for the same reason.
  ENABLE_MONTH_CLOSE: Joi.boolean().truthy('true').falsy('false').default(true),
  // The morning reminder of work due today and work already late, sent at the
  // first hourly run after REMINDER_HOUR in APP_TIME_ZONE — the
  // organization's clock, not the container's.
  ENABLE_DAILY_REMINDERS: Joi.boolean().truthy('true').falsy('false').default(true),
  // The organization's clock. Reports count months on it, the reminder is
  // sent by it, and a closed month is "ended" by it — never by the server's,
  // which in a container is UTC.
  APP_TIME_ZONE: Joi.string().default('Asia/Ulaanbaatar'),
  REMINDER_HOUR: Joi.number().integer().min(0).max(11).default(8),
  JWT_SECRET: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.string()
      .min(32)
      .invalid(...weakSecrets)
      .required(),
    otherwise: Joi.string().default('dev-secret-change-me'),
  }),
  JWT_EXPIRES_IN: Joi.string().default('1h'),
  JWT_REFRESH_SECRET: Joi.string()
    .allow('')
    .default('')
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string()
        .allow('')
        .min(32)
        .invalid(...weakSecrets),
    }),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
  // false: POST /auth/register is refused and people join by invitation only.
  ALLOW_REGISTRATION: Joi.boolean().truthy('true').falsy('false').default(true),
  ENABLE_SWAGGER: Joi.boolean().truthy('true').falsy('false').default(false),
  ENABLE_METRICS: Joi.boolean().truthy('true').falsy('false').default(false),
  // Where the operator hears that something broke (shared/alerts): a chat webhook (Telegram sendMessage, Slack,
  // Discord, Mattermost) and/or an address mailed through SMTP. Both empty: alerts are only logged.
  ALERT_WEBHOOK_URL: Joi.string().uri({ scheme: ['https', 'http'] }).allow('').default(''),
  ALERT_EMAIL: Joi.string().email().allow('').default(''),
  // Error tracking and usage counts (shared/telemetry). Empty: off, and nothing is sent.
  SENTRY_DSN: Joi.string()
    .pattern(/^https?:\/\/[0-9a-z]+(:[0-9a-z]+)?@[^/\s]+(\/[^/\s]+)*\/\d+$/i, 'Sentry DSN')
    .allow('')
    .default(''),
  POSTHOG_KEY: Joi.string().pattern(/^phc_\w+$/, 'PostHog project key').allow('').default(''),
  POSTHOG_HOST: Joi.string().uri({ scheme: ['https', 'http'] }).allow('').default(''),
  // Android App Links (app.controller.ts assetlinks): the app a zone label's https link may open, and the SHA-256
  // fingerprints of the certificates its releases are signed with, comma-separated, as `keytool -list` prints them.
  // No fingerprint: the file lists no app, and a label opens in the browser as before.
  ANDROID_APP_PACKAGE: Joi.string()
    .pattern(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i)
    .default('mn.bilzeno.productivity'),
  ANDROID_CERT_SHA256: Joi.string()
    .pattern(/^\s*[0-9A-F]{2}(:[0-9A-F]{2}){31}\s*(,\s*[0-9A-F]{2}(:[0-9A-F]{2}){31}\s*)*$/i)
    .allow('')
    .default(''),
  // What /version tells the phones (mobile-flutter/lib/widgets/app_update_gate.dart): the oldest app this server still
  // works with, the newest one there is, and the page to get it from. Empty: nobody is asked to update.
  APP_MIN_VERSION: Joi.string().pattern(/^\d+\.\d+\.\d+$/).allow('').default(''),
  APP_LATEST_VERSION: Joi.string().pattern(/^\d+\.\d+\.\d+$/).allow('').default(''),
  APP_DOWNLOAD_URL: Joi.string().uri({ scheme: 'https' }).allow('').default(''),
  ALLOW_PUBLIC_OPERATIONS: Joi.boolean()
    .truthy('true')
    .falsy('false')
    .default(false)
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.boolean().valid(false),
    }),
});
