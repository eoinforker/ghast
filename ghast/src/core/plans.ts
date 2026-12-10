// What Ghast costs, said plainly. There are two plans and no payment
// provider is connected:
//
//   Ghast         every individual, free forever, with everything a person
//                 has now: the archive, the private copy, sharing, design
//                 memory, directions, the verified process.
//   Ghast for     shared decision logs and brand memory, roles, invitations,
//   teams         an org-wide memory API, the record of reads, retention and
//                 single sign-on. In free preview: teams can be made and used,
//                 nothing is charged, no card is asked for, and no checkout
//                 exists anywhere in Ghast.
//
// The limits are configuration only (the service reads them from its
// settings), there to stop misuse, never sold against. The service README
// says what connecting a real payment provider would take.

export type PlanID = 'free' | 'team';
export interface Plan { id: PlanID; name: string; who: string; price: string; preview: boolean; has: string[] }

export const PLANS: Record<PlanID, Plan> = {
  free: {
    id: 'free', name: 'Ghast', who: 'Every individual', price: 'Free, forever', preview: false,
    has: ['Your whole archive, on your computer and privately in your account', 'Design memory for your agents, with tokens you can revoke', 'Directions, the decision log and the verified process', 'Rooms and projects shared by link or publicly'],
  },
  team: {
    id: 'team', name: 'Ghast for teams', who: 'Companies and studios', price: 'Free while in preview', preview: true,
    has: ['Team spaces: projects, rooms and directions members choose to bring in', 'The team’s design memory, read by agents with scoped, revocable tokens', 'Owner, admins, members and guests; invitations by link or email', 'A record of every read, kept as long as the team chooses', 'Single sign-on with OIDC'],
  },
};

/** Transparent storage price past the free 10 GB sync allowance, billed at cost with nothing on top. */
export const STORAGE_PRICE = {
  freeGB: 10,
  perGBUsd: 0.05,
  label: '$0.05 / GB / month',
  summary: '10 GB free. Extra synced storage is $0.05 / GB / month — billed at cost, with nothing on top.',
} as const;

/** The words every place that mentions price uses. */
export const PRICING_WORDS = {
  free: 'Free, for everyone. Every individual keeps everything Ghast does for them, free, forever.',
  storage: STORAGE_PRICE.summary,
  teams: 'Ghast for teams is in free preview. Teams can be made and used now; nothing is charged and no card is asked for. The only thing Ghast will charge for is storage beyond the free amount, at what it costs, shown before anyone pays.',
};

export interface TeamLimits {
  /** Teams one person may own. */ teams: number;
  /** People in a team, guests included. */ people: number;
  /** Shares in one team. */ shares: number;
  /** Live agent tokens a team may hold. */ tokens: number;
  /** Open invitations a team may have. */ invites: number;
}
export const TEAM_LIMITS: TeamLimits = { teams: 5, people: 50, shares: 500, tokens: 20, invites: 50 };

/** The limits for this service: the defaults, with any whole number its settings give (TEAM_MAX_TEAMS, TEAM_MAX_PEOPLE, TEAM_MAX_SHARES, TEAM_MAX_TOKENS, TEAM_MAX_INVITES). */
export function teamLimits(env: Record<string, unknown>): TeamLimits {
  const n = (k: string, d: number) => { const v = Number(env[k]); return Number.isInteger(v) && v > 0 && v <= 100_000 ? v : d; };
  return { teams: n('TEAM_MAX_TEAMS', TEAM_LIMITS.teams), people: n('TEAM_MAX_PEOPLE', TEAM_LIMITS.people), shares: n('TEAM_MAX_SHARES', TEAM_LIMITS.shares), tokens: n('TEAM_MAX_TOKENS', TEAM_LIMITS.tokens), invites: n('TEAM_MAX_INVITES', TEAM_LIMITS.invites) };
}

/** Where a team's billing stands. With no provider connected, always the preview: there is nothing to pay and nothing to pay with. */
export interface Billing { state: 'preview'; provider: null; checkout: false; says: string }
export const BILLING: Billing = { state: 'preview', provider: null, checkout: false, says: PRICING_WORDS.teams };
