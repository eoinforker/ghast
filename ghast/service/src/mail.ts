// Sending email: a small interface, one real adapter and one that says no.
//
// The real one is Resend (resend.com): a plain HTTPS call, so it works on
// Cloudflare Workers with no SDK. It is switched on by two settings,
// RESEND_API_KEY (a secret) and MAIL_FROM (an address on a domain verified
// with Resend). Without them the service still runs: it just can't verify
// addresses or reset passwords, and its answers say so.

export interface Mail { to: string; subject: string; text: string }
export interface Mailer { readonly configured: boolean; readonly name: string; send(mail: Mail): Promise<void> }

export const noMail: Mailer = { configured: false, name: 'none', send: async () => { throw new Error('No email sender is configured.'); } };

export function resend(key: string, from: string, fetcher: typeof fetch = fetch): Mailer {
  return {
    configured: true, name: 'resend',
    send: async mail => {
      const res = await fetcher('https://api.resend.com/emails', {
        method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text }),
      });
      // Only the status: the body can repeat the address, and this ends up in logs.
      if (!res.ok) throw new Error(`Resend answered ${res.status}.`);
    },
  };
}

export const mailerFrom = (env: { RESEND_API_KEY?: string; MAIL_FROM?: string }, fetcher?: typeof fetch): Mailer =>
  env.RESEND_API_KEY && env.MAIL_FROM ? resend(env.RESEND_API_KEY, env.MAIL_FROM, fetcher) : noMail;
