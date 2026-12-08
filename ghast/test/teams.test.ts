// The rules of Ghast for teams (src/core/teams.ts), what it costs
// (src/core/plans.ts) and single sign-on (src/core/oidc.ts): pure, so they
// are tested here without a service.
import { describe, expect, it } from 'vitest';
import { ROLES, can, cleanInvite, cleanRetention, cleanShare, inviteToken, keptSince, mayInvite, mayManage, ownersOf, recordsFor, shareTitle, teamName, teamPathOK, teamSource } from '../src/core/teams';
import { BILLING, PLANS, PRICING_WORDS, TEAM_LIMITS, teamLimits } from '../src/core/plans';
import { SAML_BUILT, authorizeURL, b64url, cleanDiscovery, cleanIssuer, cleanSSO, domainOK, pkceChallenge, unb64url, verifyIdToken } from '../src/core/oidc';
import { buildMemory } from '../src/core/memory';

const rec = (kind: string, id: string, fields: Record<string, unknown>) => ({ kind, id, project: String(fields.project ?? ''), fields });
const ARCHIVE = [
  rec('project', 'p1', { name: 'Atlas', directions: [{ id: 'dnight01', name: 'Night', at: '2026-01-02T00:00:00Z', state: 'abandoned', closedAt: '2026-01-05T00:00:00Z', by: 'X' }, { id: 'dday0001', name: 'Day', at: '2026-01-02T00:00:00Z', state: 'open' }], direction: 'dday0001' }),
  rec('entry', 'A', { project: 'Atlas', kind: 'decision', title: 'Labels', rationale: 'Words over icons, always', createdAt: '2026-01-01T00:00:00Z', tags: ['principle'] }),
  rec('entry', 'B', { project: 'Atlas', kind: 'capture', title: 'Dark', rationale: 'night', createdAt: '2026-01-03T00:00:00Z', direction: 'dnight01' }),
  rec('entry', 'X', { project: 'Atlas', kind: 'decision', title: 'Dead end', rationale: 'Too dark outside', createdAt: '2026-01-05T00:00:00Z', closes: { direction: 'dnight01', how: 'abandoned' } }),
  rec('entry', 'N', { project: 'Atlas', kind: 'note', title: 'Secret', rationale: 'never', createdAt: '2026-01-04T00:00:00Z', neverShare: true }),
  rec('entry', 'E', { project: 'Atlas', kind: 'note', title: 'An example', createdAt: '2026-01-04T00:00:00Z', example: true }),
  rec('entry', 'G', { project: 'Atlas', kind: 'note', title: 'Gone', createdAt: '2026-01-04T00:00:00Z', _gone: true }),
  rec('entry', 'D', { project: 'Diary', kind: 'note', title: 'Mine', createdAt: '2026-01-04T00:00:00Z' }),
  rec('room', 'R', { title: 'Rules', ids: ['A', 'N', 'D', 'missing'] }),
  rec('settings', 'settings', { memory: { struck: ['p:x'] } }),
];

describe('teams: roles', () => {
  it('says who may do what, and a guest least of all', () => {
    expect(ROLES).toEqual(['owner', 'admin', 'member', 'guest']);
    expect(can('owner', 'delete')).toBe(true);
    expect(can('admin', 'delete')).toBe(false);
    expect(can('admin', 'transfer')).toBe(false);
    expect(can('admin', 'tokens')).toBe(true);
    expect(can('member', 'tokens')).toBe(false);
    expect(can('member', 'share')).toBe(true);
    expect(can('guest', 'share')).toBe(false);
    expect(can('guest', 'see-members')).toBe(false);
    expect(can('owner', 'leave')).toBe(false);
    expect(can(null, 'see-space')).toBe(false);
  });
  it('manages roles only downwards, and never the owner', () => {
    expect(mayManage('owner', 'admin', 'member')).toBe(true);
    expect(mayManage('owner', 'member', 'admin')).toBe(true);
    expect(mayManage('owner', 'member', 'owner')).toBe(false);
    expect(mayManage('admin', 'member', 'guest')).toBe(true);
    expect(mayManage('admin', 'member', 'admin')).toBe(false);
    expect(mayManage('admin', 'admin', null)).toBe(false);
    expect(mayManage('admin', 'owner', null)).toBe(false);
    expect(mayManage('member', 'guest', null)).toBe(false);
    expect(mayInvite('admin', 'admin')).toBe(false);
    expect(mayInvite('owner', 'admin')).toBe(true);
    expect(mayInvite('member', 'member')).toBe(false);
  });
});

describe('teams: invitations, names, retention, the door', () => {
  it('cleans an invitation, and a guest must be invited to something', () => {
    expect(cleanInvite({ role: 'member' }, 'admin')).toEqual({ role: 'member', email: '', days: 14, uses: 1, shares: [] });
    expect(cleanInvite({ role: 'member', email: ' Jun@Example.com ', uses: 9 }, 'owner')).toMatchObject({ email: 'jun@example.com', uses: 1 });
    expect(cleanInvite({ role: 'admin' }, 'admin')).toMatch(/Only the owner/);
    expect(cleanInvite({ role: 'guest' }, 'owner')).toMatch(/guest sees only/);
    expect(cleanInvite({ role: 'guest', shares: ['a'.repeat(24), 'nope', 'a'.repeat(24)] }, 'owner')).toMatchObject({ shares: ['a'.repeat(24)] });
    expect(cleanInvite({ role: 'member', days: 31 }, 'owner')).toMatch(/1 to 30 days/);
    expect(cleanInvite({ role: 'member', email: 'not an address' }, 'owner')).toMatch(/doesn’t look right/);
    expect(cleanInvite({ role: 'owner' }, 'owner')).toMatch(/can’t invite/);
    expect(cleanInvite({ role: 'member' }, 'member')).toMatch(/can’t invite/);
  });
  it('keeps a team’s name as words of a sensible length', () => {
    expect(teamName('  Studio\u0000North\n ')).toBe('Studio North');
    expect(teamName('x'.repeat(100))).toHaveLength(60);
    expect(teamName(42)).toBe('');
  });
  it('keeps the record for a chosen time, or always', () => {
    expect(cleanRetention(30)).toBe(30);
    expect(cleanRetention(0)).toBe(0);
    expect(cleanRetention(3)).toBeNull();
    expect(cleanRetention('90')).toBe(90);
    expect(cleanRetention(1.5)).toBeNull();
    expect(keptSince(0, 1000)).toBeNull();
    expect(keptSince(1, Date.parse('2026-01-02T00:00:00Z'))).toBe('2026-01-01T00:00:00.000Z');
  });
  it('lets the app send only team addresses through its door', () => {
    for (const ok of ['/api/teams', '/api/plans', '/api/teams/join', '/api/teams/peek', `/api/teams/${'a'.repeat(24)}`, `/api/teams/${'a'.repeat(24)}/space`, `/api/teams/${'a'.repeat(24)}/memory?project=jun%2FAtlas`, `/api/teams/${'a'.repeat(24)}/members/jun`, `/api/teams/${'a'.repeat(24)}/shares/mine`, `/api/teams/${'a'.repeat(24)}/sso/start`])
      expect(teamPathOK(ok), ok).toBe(true);
    for (const no of ['/api/sync', '/api/teams/../sync', `/api/teams/${'a'.repeat(24)}/../../sync`, '/api/teamsx', `/api/teams/${'a'.repeat(24)}/space/../../../me`, '/api/teams/x', 'https://evil.test/api/teams', `/api/teams/${'a'.repeat(24)}/whatever`])
      expect(teamPathOK(no), no).toBe(false);
  });
  it('finds the token in an invitation link, wherever it was pasted from', () => {
    const t = 'ginv_' + 'a'.repeat(43);
    expect(inviteToken(`https://ghast.test/app/#join=${t}`)).toBe(t);
    expect(inviteToken(`  ${t}\n`)).toBe(t);
    expect(inviteToken('https://ghast.test/app/#join=ginv_short')).toBeNull();
    expect(inviteToken(null)).toBeNull();
  });
});

describe('teams: what a share lets the team see', () => {
  it('a project: its blocks and directions, never never-share, examples or what is gone', () => {
    const got = recordsFor({ what: 'project', ref: 'Atlas' }, ARCHIVE)!;
    expect(got.map(r => r.id).sort()).toEqual(['A', 'B', 'X', 'p1']);
    expect(shareTitle({ what: 'project', ref: 'Atlas' }, ARCHIVE)).toBe('Atlas');
    expect(recordsFor({ what: 'project', ref: 'Nowhere' }, ARCHIVE)).toBeNull();
  });
  it('a room: the room and its blocks, whichever project they are in, never never-share', () => {
    const got = recordsFor({ what: 'room', ref: 'R' }, ARCHIVE)!;
    expect(got.map(r => r.id).sort()).toEqual(['A', 'D', 'R']);
    expect(got.find(r => r.id === 'R')!.fields.ids).toEqual(['A', 'D']);
    expect(shareTitle({ what: 'room', ref: 'R' }, ARCHIVE)).toBe('Rules');
  });
  it('a direction: that direction, the blocks kept on it and what closed it', () => {
    const got = recordsFor({ what: 'direction', ref: 'Atlas', direction: 'dnight01' }, ARCHIVE)!;
    expect(got.map(r => r.id).sort()).toEqual(['B', 'X', 'p1']);
    const p = got.find(r => r.id === 'p1')!;
    expect((p.fields.directions as any[]).map(d => d.name)).toEqual(['Night']);
    expect(p.fields.direction).toBeUndefined();
    expect(shareTitle({ what: 'direction', ref: 'Atlas', direction: 'dnight01' }, ARCHIVE)).toBe('Atlas: Night');
    expect(recordsFor({ what: 'direction', ref: 'Atlas', direction: 'dzzzz000' }, ARCHIVE)).toBeNull();
  });
  it('cleans what is asked to be shared', () => {
    expect(cleanShare({ what: 'project', ref: ' Atlas ' })).toEqual({ what: 'project', ref: 'Atlas' });
    expect(cleanShare({ what: 'direction', ref: 'Atlas', direction: 'dnight01' })).toEqual({ what: 'direction', ref: 'Atlas', direction: 'dnight01' });
    expect(cleanShare({ what: 'direction', ref: 'Atlas', direction: '../x' })).toMatch(/which direction/);
    expect(cleanShare({ what: 'archive', ref: 'x' })).toMatch(/project, a room or a direction/);
    expect(cleanShare({ what: 'room' })).toMatch(/which room/);
    expect(cleanShare(null)).toMatch(/Say what/);
  });
});

describe('teams: the team’s design memory', () => {
  const mira = [rec('project', 'pm', { name: 'Atlas' }), rec('entry', 'M', { project: 'Atlas', kind: 'decision', title: 'Calm', rationale: 'Quiet beats loud, always', createdAt: '2026-01-01T00:00:00Z', tags: ['principle'] }), rec('settings', 'settings', {})];
  const parts = [
    { share: 's1', handle: 'jun', ref: { what: 'project' as const, ref: 'Atlas' }, records: recordsFor({ what: 'project', ref: 'Atlas' }, ARCHIVE)!, struck: ['p:x'] },
    { share: 's2', handle: 'jun', ref: { what: 'room' as const, ref: 'R' }, records: recordsFor({ what: 'room', ref: 'R' }, ARCHIVE)! },
    { share: 's3', handle: 'mira', ref: { what: 'project' as const, ref: 'Atlas' }, records: recordsFor({ what: 'project', ref: 'Atlas' }, mira)! },
  ];
  it('keeps two people’s projects of the same name apart, under their handles, and a block once', () => {
    const src = teamSource(parts, null, 0);
    expect(src.projects.map(p => p.name).sort()).toEqual(['jun/Atlas', 'jun/Diary', 'mira/Atlas']);
    expect(src.entries.filter(e => e.id === 'A')).toHaveLength(1);
    expect(src.owners.get('M')).toBe('mira');
    expect(src.owners.get('D')).toBe('jun');
    expect(src.rooms.map(r => r.title)).toEqual(['jun/Rules']);
    expect((src.edits as any).struck).toEqual(['p:x']);
    expect(src.entries.some(e => e.neverShare || e.id === 'N')).toBe(false);
    expect(ownersOf(['A', 'M', 'A', 'zzz'], src.owners)).toEqual(['jun', 'mira']);
  });
  it('narrows to the projects a token names', () => {
    const src = teamSource(parts, ['mira/Atlas'], 0);
    expect(src.entries.map(e => e.id)).toEqual(['M']);
    const m = buildMemory({ entries: src.entries, projects: src.projects, rooms: src.rooms, edits: src.edits, scope: null, audience: 'agent' });
    expect(JSON.stringify(m)).not.toMatch(/Words over icons/);
  });
  it('a direction shared alone and its whole project make one project', () => {
    const both = teamSource([parts[0], { share: 's4', handle: 'jun', ref: { what: 'direction', ref: 'Atlas', direction: 'dnight01' }, records: recordsFor({ what: 'direction', ref: 'Atlas', direction: 'dnight01' }, ARCHIVE)! }], null, 0);
    expect(both.projects.find(p => p.name === 'jun/Atlas')!.directions!.map(d => d.id).sort()).toEqual(['dday0001', 'dnight01']);
  });
});

describe('plans: what Ghast costs, said honestly', () => {
  it('individuals are free forever, teams are a free preview with no checkout', () => {
    expect(PLANS.free.price).toBe('Free, forever');
    expect(PLANS.team.preview).toBe(true);
    expect(BILLING).toMatchObject({ state: 'preview', provider: null, checkout: false });
    expect(PRICING_WORDS.teams).toMatch(/nothing is charged/);
    expect(JSON.stringify(PLANS)).not.toMatch(/\$|€|£|per seat|trial/i);
  });
  it('reads limits from settings, and only sensible ones', () => {
    expect(teamLimits({})).toEqual(TEAM_LIMITS);
    expect(teamLimits({ TEAM_MAX_PEOPLE: '200', TEAM_MAX_TEAMS: '-1', TEAM_MAX_SHARES: 'lots' })).toMatchObject({ people: 200, teams: TEAM_LIMITS.teams, shares: TEAM_LIMITS.shares });
  });
});

describe('oidc: single sign-on, checked without a library', () => {
  const ISS = 'https://idp.test', NOW = Date.parse('2026-12-01T09:00:00Z'), T = Math.floor(NOW / 1000);
  const claims = (over: Record<string, unknown> = {}) => ({ iss: ISS, sub: 'u1', aud: 'client', exp: T + 600, iat: T, nonce: 'n1', email: 'a@north.example', email_verified: true, ...over });
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  async function rsa() {
    const k = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const jwk = { ...(await crypto.subtle.exportKey('jwk', k.publicKey)), kid: 'r1' };
    const sign = async (c: unknown, header: Record<string, unknown> = { alg: 'RS256', kid: 'r1' }) => { const d = `${enc(header)}.${enc(c)}`; return `${d}.${b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k.privateKey, new TextEncoder().encode(d))))}`; };
    return { jwks: { keys: [jwk] }, sign };
  }
  const want = { issuer: ISS, clientId: 'client', nonce: 'n1', now: NOW };

  it('accepts a good RS256 token, and an ES256 one', async () => {
    const r = await rsa();
    expect(await verifyIdToken(await r.sign(claims()), r.jwks, want)).toMatchObject({ ok: true, claims: { sub: 'u1' } });
    const e = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const jwk = { ...(await crypto.subtle.exportKey('jwk', e.publicKey)), kid: 'e1' };
    const d = `${enc({ alg: 'ES256', kid: 'e1' })}.${enc(claims())}`;
    const tok = `${d}.${b64url(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, e.privateKey, new TextEncoder().encode(d))))}`;
    expect((await verifyIdToken(tok, { keys: [jwk] }, want)).ok).toBe(true);
  });

  it('refuses every way a token can be wrong', async () => {
    const r = await rsa(), other = await rsa();
    const no = async (tok: string, jwks: unknown = r.jwks, w = want) => { const v = await verifyIdToken(tok, jwks, w); expect(v.ok).toBe(false); return (v as any).why as string; };
    expect(await no(`${enc({ alg: 'none' })}.${enc(claims())}.`)).toMatch(/none/);
    expect(await no(`${enc({ alg: 'HS256', kid: 'r1' })}.${enc(claims())}.${b64url(new Uint8Array(32))}`)).toMatch(/HS256/);
    expect(await no(await other.sign(claims()))).toMatch(/signature/);
    expect(await no(await r.sign(claims(), { alg: 'RS256', kid: 'unknown' }))).toMatch(/signature/);
    // A signature good for other claims: the claims were changed after signing.
    const good = (await r.sign(claims())).split('.');
    expect(await no(`${good[0]}.${enc(claims({ sub: 'admin' }))}.${good[2]}`)).toMatch(/signature/);
    expect(await no(await r.sign(claims({ iss: 'https://evil.test' })))).toMatch(/different issuer/);
    expect(await no(await r.sign(claims({ aud: 'other' })))).toMatch(/different client/);
    expect(await no(await r.sign(claims({ aud: ['client', 'other'] })))).toMatch(/different client/);
    expect((await verifyIdToken(await r.sign(claims({ aud: ['client', 'other'], azp: 'client' })), r.jwks, want)).ok).toBe(true);
    expect(await no(await r.sign(claims({ exp: T - 3600 })))).toMatch(/expired/);
    expect(await no(await r.sign(claims({ iat: T + 3600 })))).toMatch(/future/);
    expect(await no(await r.sign(claims({ nonce: 'other' })))).toMatch(/different sign-in/);
    expect(await no(await r.sign(claims({ sub: '' })))).toMatch(/names nobody/);
    expect(await no('not.a.token!')).toMatch(/can’t be read/);
    expect(await no('x'.repeat(20000))).toMatch(/No ID token/);
    // A key published for encryption is not one to check signatures with.
    expect(await no(await r.sign(claims()), { keys: [{ ...r.jwks.keys[0], use: 'enc' }] })).toMatch(/signature/);
  });

  it('cleans the settings, the provider’s document and the link it sends to', async () => {
    expect(cleanIssuer('https://idp.test/')).toBe('https://idp.test');
    expect(cleanIssuer('http://idp.test')).toBeNull();
    expect(cleanIssuer('http://localhost:9000', true)).toBe('http://localhost:9000');
    expect(cleanIssuer('https://user:pw@idp.test')).toBeNull();
    expect(cleanSSO({ kind: 'oidc', issuer: 'https://idp.test', clientId: 'c', domain: '@North.Example', required: true })).toEqual({ kind: 'oidc', issuer: 'https://idp.test', clientId: 'c', domain: 'north.example', required: true });
    expect(cleanSSO({ kind: 'saml' })).toMatch(/SAML isn’t built/);
    expect(SAML_BUILT).toBe(false);
    expect(cleanSSO({ kind: 'oidc', issuer: 'https://idp.test', clientId: 'has space' })).toMatch(/client ID/);
    expect(cleanDiscovery({ issuer: 'https://other.test', authorization_endpoint: 'https://idp.test/a', token_endpoint: 'https://idp.test/t', jwks_uri: 'https://idp.test/k' }, ISS)).toMatch(/different issuer/);
    expect(cleanDiscovery({ issuer: ISS, authorization_endpoint: 'javascript:alert(1)', token_endpoint: 'https://idp.test/t', jwks_uri: 'https://idp.test/k' }, ISS)).toMatch(/authorization_endpoint/);
    const d = cleanDiscovery({ issuer: ISS, authorization_endpoint: 'https://idp.test/a?x=1', token_endpoint: 'https://idp.test/t', jwks_uri: 'https://idp.test/k' }, ISS);
    expect(typeof d).toBe('object');
    const u = new URL(authorizeURL(d as any, { clientId: 'c', redirect: 'https://ghast.test/sso/callback', state: 's', nonce: 'n', challenge: await pkceChallenge('v') }));
    expect(u.searchParams.get('x')).toBe('1');
    expect(u.searchParams.get('scope')).toBe('openid email');
    expect(u.searchParams.get('code_challenge')).toBe(b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('v')))));
    expect(() => unb64url('a+b')).toThrow();
  });

  it('a team’s domain needs an address the provider checked', () => {
    expect(domainOK({ email: 'a@north.example', email_verified: true } as any, 'north.example')).toBe(true);
    expect(domainOK({ email: 'a@north.example', email_verified: false } as any, 'north.example')).toBe(false);
    expect(domainOK({ email: 'a@evilnorth.example', email_verified: true } as any, 'north.example')).toBe(false);
    expect(domainOK({} as any, undefined)).toBe(true);
  });
});
