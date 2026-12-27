/**
 * Sends one e-mail with the server's own settings, so that a wrong SMTP host or password is found now rather than by
 * the first person who forgot their password:
 *
 *   node dist/cli/mail-test somebody@example.com
 *
 * In production: docker compose --env-file .env.production -f docker-compose.prod.yml exec backend node dist/cli/...
 * It goes through the same mailer as everything else (shared/mail/mailer.ts), and never prints the password.
 */
import { config } from 'dotenv';
import { ConfigService } from '@nestjs/config';
import { envValidationSchema } from '../shared/config/env.validation';
import { createMailer, Mailer } from '../shared/mail/mailer';

export const USAGE = 'Usage: mail-test <e-mail address to send to>';

/** What to look at, by the code nodemailer gives a failure. */
const HINTS: Record<string, string> = {
  EAUTH: 'The server refused SMTP_USER or SMTP_PASSWORD.',
  EDNS: 'SMTP_HOST was not found.',
  ECONNECTION: 'Nothing answered at SMTP_HOST and SMTP_PORT.',
  ETIMEDOUT: 'Nothing answered at SMTP_HOST and SMTP_PORT; the network may block that port.',
  ESOCKET: 'The connection was not made or not encrypted: check SMTP_PORT (465 or 587) and that the certificate is for SMTP_HOST.',
  ETLS: 'The server offers no encryption on this port: use 465, or 587 with STARTTLS.',
  EENVELOPE: 'The server refused MAIL_FROM or the recipient; MAIL_FROM is usually the address of SMTP_USER.',
};

/** Sends the message and returns what to print; throws what went wrong, with what to look at. */
export const sendTestMail = async (mailer: Mailer, transport: string, to?: string): Promise<string> => {
  if (!to || !/^[^\s@]+@[^\s@]+$/.test(to)) throw new Error(USAGE);
  if (transport !== 'smtp') throw new Error('MAIL_TRANSPORT is not "smtp", so this server sends no e-mail.');
  try {
    await mailer.send({
      to,
      subject: 'Туршилтын и-мэйл / Test e-mail',
      body: 'Бүтээмжийн платформын и-мэйл илгээх тохиргоо ажиллаж байна.\n\nThe platform can send e-mail.',
    });
  } catch (error) {
    const { code, message } = error as Error & { code?: string };
    throw new Error([`Not sent (${mailer.describe()}): ${message}`, HINTS[code ?? '']].filter(Boolean).join('\n'));
  }
  return `Handed over: ${mailer.describe()}. Look in the inbox of ${to}, and in its spam folder.`;
};

const main = async () => {
  config();
  // Read as the application reads them: "false" is false, an empty value is no value.
  const { value } = envValidationSchema.validate(process.env, { allowUnknown: true, abortEarly: false });
  const settings = { get: (name: string) => value[name] } as ConfigService;
  console.log(await sendTestMail(createMailer(settings), value.MAIL_TRANSPORT, process.argv[2]));
};

if (require.main === module) {
  main().catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
}
