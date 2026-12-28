/**
 * The mail that asks whoever registered an organization to confirm the address they typed. A reset link goes nowhere
 * else, so a mistyped address is found out on the first day and not on the day the password is forgotten.
 * Sent by AuthService; the link opens the web app's ConfirmEmailPage.
 */
import { MailLanguage, interpolate } from '../shared/mail/wording';

/** How long the link works; another can be asked for at any time. */
export const CONFIRM_EMAIL_LIFETIME = '3d';

const WORDS: Record<MailLanguage, Record<'subject' | 'intro' | 'open' | 'expiry' | 'ignore', string>> = {
  mn: {
    subject: 'И-мэйл хаягаа баталгаажуулах',
    intro: 'Энэ хаягаар Бүтээмжийн платформд байгууллага бүртгүүллээ.',
    open: 'Хаяг тань зөв болохыг баталгаажуулахын тулд энэ холбоосыг нээнэ үү:\n{{link}}',
    expiry: 'Холбоос 3 хоног ажиллана.',
    ignore: 'Хэрэв та бүртгүүлээгүй бол энэ захидлыг үл тоож болно.',
  },
  en: {
    subject: 'Confirm your email address',
    intro: 'An organization was registered on the Productivity Platform with this address.',
    open: 'Open this link to confirm that the address is right:\n{{link}}',
    expiry: 'The link works for 3 days.',
    ignore: 'If you did not register, ignore this email.',
  },
};

export const confirmEmailMail = (language: MailLanguage, token: string, baseUrl: string) => {
  const words = WORDS[language];
  const link = `${baseUrl.replace(/\/$/, '')}/confirm-email/${token}`;

  return { subject: words.subject, body: [words.intro, interpolate(words.open, { link }), words.expiry, words.ignore].join('\n\n') };
};
