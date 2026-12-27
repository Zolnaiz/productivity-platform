/** Unit test for mail-test.ts, and of the mailer against a mail server that offers no encryption. */
import { AddressInfo, createServer, Socket } from 'node:net';
import { createMailer } from '../shared/mail/mailer';
import { sendTestMail, USAGE } from './mail-test';

const mailer = (send: () => Promise<void> = async () => undefined) => ({ send: jest.fn(send), describe: () => 'SMTP at mail.test:465 as a@b.c' });
const failing = (code: string) => mailer(() => Promise.reject(Object.assign(new Error('535 no'), { code })));

describe('trying the mail settings', () => {
  it('sends one message and says where to look', async () => {
    const working = mailer();
    expect(await sendTestMail(working, 'smtp', 'me@plant.mn')).toContain('me@plant.mn');
    expect(working.send).toHaveBeenCalledTimes(1);
  });

  it('refuses without an address, and says so when the server sends no e-mail at all', async () => {
    await expect(sendTestMail(mailer(), 'smtp', undefined)).rejects.toThrow(USAGE);
    await expect(sendTestMail(mailer(), 'log', 'me@plant.mn')).rejects.toThrow(/MAIL_TRANSPORT/);
  });

  it('says what to look at when it fails', async () => {
    await expect(sendTestMail(failing('EAUTH'), 'smtp', 'me@plant.mn')).rejects.toThrow(/SMTP_PASSWORD/);
    await expect(sendTestMail(failing('SOMETHING'), 'smtp', 'me@plant.mn')).rejects.toThrow(/535 no/);
  });

  it('never gives the password to a server without encryption', async () => {
    const heard: string[] = [];
    const sockets: Socket[] = [];
    const server = createServer((socket) => {
      sockets.push(socket);
      socket.write('220 test\r\n');
      socket.on('error', () => undefined);
      socket.on('data', (data) => {
        heard.push(data.toString());
        socket.write(/^EHLO/i.test(data.toString()) ? '250-test\r\n250 AUTH PLAIN LOGIN\r\n' : '502 no\r\n');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const settings: Record<string, unknown> = {
      MAIL_TRANSPORT: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT: (server.address() as AddressInfo).port, MAIL_FROM: 'a@b.c', SMTP_USER: 'a@b.c', SMTP_PASSWORD: 'hunter2',
    };
    try {
      await expect(sendTestMail(createMailer({ get: (name: string) => settings[name] } as never), 'smtp', 'me@plant.mn')).rejects.toThrow(/Not sent/);
      expect(heard.join('')).toMatch(/STARTTLS/i);
      expect(heard.join('')).not.toMatch(/AUTH/i);
    } finally {
      sockets.forEach((socket) => socket.destroy());
      server.close();
    }
  });
});
