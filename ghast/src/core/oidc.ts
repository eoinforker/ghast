// Single sign-on for a team, with OpenID Connect, and the interface SAML
// would take. No library: the authorization code flow with PKCE, and the ID
// token checked with WebCrypto (RS256 or ES256 only), which both Node and
// Cloudflare Workers have.
//
// What SSO means in Ghast: a team can say its people must sign in with the
// company's identity provider. A Ghast account stays the person's own (it
// is free, and it is theirs when they leave); SSO links that account to
// the company's identity for that one team, and a team that requires it
// lets nobody but its owner into its space without a link made recently.
//
// Pure apart from WebCrypto: the service fetches the documents and hands
// them over.

export interface OIDCConfig { kind: 'oidc'; issuer: string; clientId: string; /** Only addresses at this domain may link, when set. */ domain?: string; required: boolean }
/**
 * SAML is not built. A team that asks for it is told so, and nothing pretends to work. What it would take: an XML
 * signature check (exclusive canonicalisation, RSA-SHA256) of the assertion against the IdP's certificate, the
 * audience, recipient, NotBefore/NotOnOrAfter and InResponseTo checked, and the same link this file makes for OIDC.
 */
export interface SAMLConfig { kind: 'saml'; entityId: string; ssoURL: string; certificate: string; required: boolean }
export type SSOConfig = OIDCConfig | SAMLConfig;
export const SAML_BUILT = false;
export const SAML_SAYS = 'SAML isn’t built yet. Use OpenID Connect: every identity provider that offers SAML offers it too.';

/** How long an SSO link lets someone into a team that requires it, before they are asked to sign in with it again. */
export const SSO_DAYS = 30;

export interface Discovery { issuer: string; authorization_endpoint: string; token_endpoint: string; jwks_uri: string }

const okURL = (v: unknown, local = false): v is string => {
  if (typeof v !== 'string' || v.length > 500) return false;
  try {
    const u = new URL(v);
    if (u.username || u.password || u.hash) return false;
    return u.protocol === 'https:' || (local && u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname));
  } catch { return false; }
};
/** An issuer as it may be kept: an https address with no trailing slash (http only on this computer, for trying it). */
export function cleanIssuer(v: unknown, allowLocal = false): string | null {
  const t = typeof v === 'string' ? v.trim().replace(/\/+$/, '') : '';
  return okURL(t, allowLocal) ? t : null;
}
export const discoveryURL = (issuer: string) => `${issuer}/.well-known/openid-configuration`;

/** A team's SSO settings as they may be kept, or why not. */
export function cleanSSO(raw: any, allowLocal = false): OIDCConfig | string {
  const p = raw && typeof raw === 'object' ? raw : {};
  if (p.kind === 'saml') return SAML_SAYS;
  if (p.kind !== 'oidc') return 'Choose OpenID Connect.';
  const issuer = cleanIssuer(p.issuer, allowLocal);
  if (!issuer) return 'The issuer is your identity provider’s https address.';
  const clientId = typeof p.clientId === 'string' ? p.clientId.trim().slice(0, 200) : '';
  if (!clientId || /[\s\x00-\x1f]/.test(clientId)) return 'Give the client ID your identity provider made for Ghast.';
  const domain = typeof p.domain === 'string' ? p.domain.trim().toLowerCase().replace(/^@/, '') : '';
  if (domain && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) return 'The domain is the part of your people’s addresses after the @.';
  return { kind: 'oidc', issuer, clientId, ...(domain ? { domain } : {}), required: p.required === true };
}

/** A provider's discovery document, checked: it must name the issuer it was fetched for, and its endpoints must be https. */
export function cleanDiscovery(raw: any, issuer: string, allowLocal = false): Discovery | string {
  if (!raw || typeof raw !== 'object') return 'The identity provider didn’t answer with its settings.';
  if (String(raw.issuer ?? '').replace(/\/+$/, '') !== issuer) return 'The identity provider says it is a different issuer.';
  for (const k of ['authorization_endpoint', 'token_endpoint', 'jwks_uri'] as const) if (!okURL(raw[k], allowLocal)) return `The identity provider’s ${k} isn’t an https address.`;
  return { issuer, authorization_endpoint: raw.authorization_endpoint, token_endpoint: raw.token_endpoint, jwks_uri: raw.jwks_uri };
}

const enc = new TextEncoder();
export const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function unb64url(s: string): Uint8Array {
  if (!/^[\w-]*$/.test(s)) throw new Error('not base64url');
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(t + '='.repeat((4 - t.length % 4) % 4)), c => c.charCodeAt(0));
}
/** PKCE: the challenge for a verifier (S256). */
export async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
}

/** Where to send the person to sign in. */
export function authorizeURL(d: Discovery, a: { clientId: string; redirect: string; state: string; nonce: string; challenge: string; email?: string }): string {
  const u = new URL(d.authorization_endpoint);
  const q: Record<string, string> = { response_type: 'code', client_id: a.clientId, redirect_uri: a.redirect, scope: 'openid email', state: a.state, nonce: a.nonce, code_challenge: a.challenge, code_challenge_method: 'S256', ...(a.email ? { login_hint: a.email } : {}) };
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return u.toString();
}

export interface Claims { iss: string; sub: string; aud: string | string[]; exp: number; iat: number; nonce?: string; azp?: string; email?: string; email_verified?: boolean; [k: string]: unknown }
export type Checked = { ok: true; claims: Claims } | { ok: false; why: string };

async function keyFor(jwk: any, alg: string): Promise<CryptoKey | null> {
  try {
    if (alg === 'RS256' && jwk.kty === 'RSA') return await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (alg === 'ES256' && jwk.kty === 'EC' && jwk.crv === 'P-256') return await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  } catch { /* below */ }
  return null;
}

/**
 * Checks an ID token: its signature by a key the provider publishes (RS256 or ES256; never "none", never a shared
 * secret), that it was issued by this issuer to this client, for this sign-in (the nonce), and that it is current.
 */
export async function verifyIdToken(token: unknown, jwks: any, want: { issuer: string; clientId: string; nonce: string; now: number; skew?: number }): Promise<Checked> {
  if (typeof token !== 'string' || token.length > 16_000) return { ok: false, why: 'No ID token came back.' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, why: 'The ID token isn’t a signed token.' };
  let header: any, claims: Claims, sig: Uint8Array;
  try { header = JSON.parse(new TextDecoder().decode(unb64url(parts[0]))); claims = JSON.parse(new TextDecoder().decode(unb64url(parts[1]))); sig = unb64url(parts[2]); }
  catch { return { ok: false, why: 'The ID token can’t be read.' }; }
  if (!header || typeof header !== 'object' || !claims || typeof claims !== 'object') return { ok: false, why: 'The ID token can’t be read.' };
  const alg = header.alg;
  if (alg !== 'RS256' && alg !== 'ES256') return { ok: false, why: `Tokens signed with ${String(alg).slice(0, 10)} aren’t accepted.` };
  const keys: any[] = Array.isArray(jwks?.keys) ? jwks.keys.filter((k: any) => k && typeof k === 'object' && (!k.use || k.use === 'sig')) : [];
  const candidates = header.kid ? keys.filter(k => k.kid === header.kid) : keys.length === 1 ? keys : [];
  let good = false;
  for (const jwk of candidates) {
    const key = await keyFor(jwk, alg);
    if (!key) continue;
    const data = enc.encode(`${parts[0]}.${parts[1]}`);
    good = alg === 'RS256'
      ? await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig as BufferSource, data)
      : await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig as BufferSource, data);
    if (good) break;
  }
  if (!good) return { ok: false, why: 'The ID token’s signature isn’t the identity provider’s.' };
  const skew = want.skew ?? 120, now = Math.floor(want.now / 1000);
  if (String(claims.iss).replace(/\/+$/, '') !== want.issuer) return { ok: false, why: 'The ID token is from a different issuer.' };
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(want.clientId) || (aud.length > 1 && claims.azp !== want.clientId)) return { ok: false, why: 'The ID token was made for a different client.' };
  if (typeof claims.exp !== 'number' || claims.exp < now - skew) return { ok: false, why: 'The ID token has expired.' };
  if (typeof claims.iat !== 'number' || claims.iat > now + skew) return { ok: false, why: 'The ID token is dated in the future.' };
  if (claims.nonce !== want.nonce) return { ok: false, why: 'The ID token was made for a different sign-in.' };
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) return { ok: false, why: 'The ID token names nobody.' };
  return { ok: true, claims };
}

/** When a team names a domain: the address must be at it, and the provider must say it checked the address. */
export function domainOK(claims: Claims, domain?: string): boolean {
  if (!domain) return true;
  const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
  return claims.email_verified === true && email.endsWith(`@${domain}`);
}
