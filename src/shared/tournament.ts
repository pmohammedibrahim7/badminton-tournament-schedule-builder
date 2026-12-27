export interface Team {
  id: string;
  captain: string;
  partner: string;
}

export interface Match {
  id: string;
  matchNumber: number;
  round: number;
  leg: number;
  teamAId: string;
  teamBId: string;
  winnerId: string | null;
  isSaved: boolean;
  isEdited: boolean;
  savedAt: string | null;
  editedAt: string | null;
}

export interface TournamentState {
  captains: string[];
  captainsFinalized: boolean;
  partnerDrafts: string[];
  teams: Team[];
  matchesPerPair: number;
  scheduleGenerated: boolean;
  matches: Match[];
  updatedAt: string;
}

export interface PointsRow {
  teamId: string;
  rank: number;
  teamName: string;
  captain: string;
  partner: string;
  played: number;
  wins: number;
  losses: number;
  points: number;
  editedMatches: number;
}

export const POINTS_PER_WIN = 2;
export const MAX_PLAYERS = 24;
export const MAX_MATCHES_PER_PAIR = 10;
export const MAX_NAME_LENGTH = 40;

export function createEmptyTournament(): TournamentState {
  return {
    captains: [],
    captainsFinalized: false,
    partnerDrafts: [],
    teams: [],
    matchesPerPair: 2,
    scheduleGenerated: false,
    matches: [],
    updatedAt: new Date().toISOString(),
  };
}

export function sanitizeName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

export function formatTeamLabel(team: Pick<Team, 'captain' | 'partner'>): string {
  return `${team.captain} & ${team.partner}`;
}

export function createTeamId(index: number): string {
  return `team-${index + 1}`;
}

export function shufflePartners(
  captains: string[],
  partnerNames: string[],
  rng: () => number = Math.random,
): Team[] {
  if (captains.length < 2) {
    throw new Error('At least 2 captains are required to form teams.');
  }
  if (partnerNames.length !== captains.length) {
    throw new Error('Partner count must match captain count.');
  }

  const cleanedCaptains = captains.map(sanitizeName);
  const cleanedPartners = partnerNames.map(sanitizeName);

  if (cleanedCaptains.some((name) => !name) || cleanedPartners.some((name) => !name)) {
    throw new Error('All captain and partner names must be filled in.');
  }

  const pool = [...cleanedPartners];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return cleanedCaptains.map((captain, idx) => ({
    id: createTeamId(idx),
    captain,
    partner: pool[idx],
  }));
}

export function moveTeam(teams: Team[], index: number, direction: 'up' | 'down'): Team[] {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= teams.length || targetIndex < 0 || targetIndex >= teams.length) {
    return teams;
  }
  const next = [...teams];
  [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
  return next;
}

export function calculateTotalMatches(teamCount: number, matchesPerPair: number): number {
  if (teamCount < 2 || matchesPerPair < 1) {
    return 0;
  }
  return ((teamCount * (teamCount - 1)) / 2) * matchesPerPair;
}

export function generateRoundRobinSchedule(teams: Team[], matchesPerPair: number): Match[] {
  if (teams.length < 2) {
    throw new Error('At least 2 teams are required to generate a schedule.');
  }
  const safeLegs = Math.floor(matchesPerPair);
  if (!Number.isFinite(safeLegs) || safeLegs < 1 || safeLegs > MAX_MATCHES_PER_PAIR) {
    throw new Error(`Matches per team pair must be between 1 and ${MAX_MATCHES_PER_PAIR}.`);
  }

  // Seed circle-method rotation so Round 1 starts in strict sequential order:
  // Match 1: T1 vs T2, Match 2: T3 vs T4, Match 3: T5 vs T6, ...
  // Odd team counts place a bye slot against the last team so T1 vs T2, T3 vs T4 play first.
  const padded: Array<Team | null> = [...teams];
  if (padded.length % 2 === 1) {
    padded.push(null); // bye slot for odd team counts
  }

  const teamOrder = new Map<string, number>();
  teams.forEach((team, idx) => teamOrder.set(team.id, idx));

  const slots = padded.length;
  const half = slots / 2;
  const rotation: Array<Team | null> = new Array(slots).fill(null);
  for (let i = 0; i < half; i += 1) {
    rotation[i] = padded[i * 2];
    rotation[slots - 1 - i] = padded[i * 2 + 1];
  }

  const roundsPerLeg = slots - 1;
  const baseRounds: Array<Array<[Team, Team]>> = [];

  for (let r = 0; r < roundsPerLeg; r += 1) {
    const pairings: Array<[Team, Team]> = [];
    for (let i = 0; i < half; i += 1) {
      const a = rotation[i];
      const b = rotation[slots - 1 - i];
      if (a && b) {
        const orderA = teamOrder.get(a.id) ?? 0;
        const orderB = teamOrder.get(b.id) ?? 0;
        pairings.push(orderA <= orderB ? [a, b] : [b, a]);
      }
    }
    pairings.sort((left, right) => {
      const la = teamOrder.get(left[0].id) ?? 0;
      const ra = teamOrder.get(right[0].id) ?? 0;
      if (la !== ra) return la - ra;
      return (teamOrder.get(left[1].id) ?? 0) - (teamOrder.get(right[1].id) ?? 0);
    });
    baseRounds.push(pairings);

    // Rotate everything except index 0
    const last = rotation.pop()!;
    rotation.splice(1, 0, last);
  }

  const matches: Match[] = [];
  let matchNumber = 1;

  for (let leg = 1; leg <= safeLegs; leg += 1) {
    const flipSides = leg % 2 === 0;
    baseRounds.forEach((pairings, roundIdx) => {
      const globalRound = (leg - 1) * roundsPerLeg + roundIdx + 1;
      pairings.forEach(([teamA, teamB]) => {
        const first = flipSides ? teamB : teamA;
        const second = flipSides ? teamA : teamB;
        matches.push({
          id: `match-${matchNumber}`,
          matchNumber,
          round: globalRound,
          leg,
          teamAId: first.id,
          teamBId: second.id,
          winnerId: null,
          isSaved: false,
          isEdited: false,
          savedAt: null,
          editedAt: null,
        });
        matchNumber += 1;
      });
    });
  }

  return matches;
}

export function recordMatchWinner(
  matches: Match[],
  matchId: string,
  winnerId: string,
  nowIso: string = new Date().toISOString(),
): Match[] {
  return matches.map((match) => {
    if (match.id !== matchId) {
      return match;
    }
    if (winnerId !== match.teamAId && winnerId !== match.teamBId) {
      throw new Error('Winner must be one of the two competing teams.');
    }

    if (!match.isSaved) {
      return {
        ...match,
        winnerId,
        isSaved: true,
        isEdited: false,
        savedAt: nowIso,
        editedAt: null,
      };
    }

    const didChange = match.winnerId !== winnerId;
    return {
      ...match,
      winnerId,
      isSaved: true,
      isEdited: didChange ? true : match.isEdited,
      editedAt: didChange ? nowIso : match.editedAt,
    };
  });
}

export function computePointsTable(
  teams: Team[],
  matches: Match[],
  pointsPerWin: number = POINTS_PER_WIN,
): PointsRow[] {
  const indexMap = new Map<string, number>();
  const rows = new Map<string, PointsRow>();

  teams.forEach((team, idx) => {
    indexMap.set(team.id, idx);
    rows.set(team.id, {
      teamId: team.id,
      rank: idx + 1,
      teamName: formatTeamLabel(team),
      captain: team.captain,
      partner: team.partner,
      played: 0,
      wins: 0,
      losses: 0,
      points: 0,
      editedMatches: 0,
    });
  });

  matches.forEach((match) => {
    if (!match.isSaved || !match.winnerId) {
      return;
    }
    const rowA = rows.get(match.teamAId);
    const rowB = rows.get(match.teamBId);
    if (!rowA || !rowB) {
      return;
    }

    rowA.played += 1;
    rowB.played += 1;

    if (match.isEdited) {
      rowA.editedMatches += 1;
      rowB.editedMatches += 1;
    }

    if (match.winnerId === match.teamAId) {
      rowA.wins += 1;
      rowA.points += pointsPerWin;
      rowB.losses += 1;
    } else if (match.winnerId === match.teamBId) {
      rowB.wins += 1;
      rowB.points += pointsPerWin;
      rowA.losses += 1;
    }
  });

  const sorted = Array.from(rows.values()).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (a.losses !== b.losses) return a.losses - b.losses;
    return (indexMap.get(a.teamId) ?? 0) - (indexMap.get(b.teamId) ?? 0);
  });

  return sorted.map((row, idx) => {
    const prev = sorted[idx - 1];
    const rank =
      prev && prev.points === row.points && prev.wins === row.wins && prev.losses === row.losses
        ? prev.rank
        : idx + 1;
    row.rank = rank;
    return row;
  });
}

function sameStringArray(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

function sameTeams(a: Team[], b: Team[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (team, idx) =>
        team.id === b[idx].id && team.captain === b[idx].captain && team.partner === b[idx].partner,
    )
  );
}

export function validateTournamentPayload(input: unknown): {
  data?: TournamentState;
  error?: string;
} {
  if (!input || typeof input !== 'object') {
    return { error: 'Tournament payload must be an object.' };
  }
  const obj = input as Record<string, unknown>;

  if (!Array.isArray(obj.captains) || obj.captains.length > MAX_PLAYERS) {
    return { error: 'Invalid captains list.' };
  }
  const captains: string[] = [];
  for (const c of obj.captains) {
    if (typeof c !== 'string') return { error: 'Captain names must be strings.' };
    const clean = sanitizeName(c);
    if (!clean) return { error: 'Captain names cannot be empty.' };
    captains.push(clean);
  }

  const captainsFinalized = Boolean(obj.captainsFinalized);
  if (!Array.isArray(obj.partnerDrafts) || obj.partnerDrafts.length > MAX_PLAYERS) {
    return { error: 'Invalid partner drafts list.' };
  }
  const partnerDrafts: string[] = [];
  for (const p of obj.partnerDrafts) {
    if (typeof p !== 'string') return { error: 'Partner names must be strings.' };
    partnerDrafts.push(p.slice(0, MAX_NAME_LENGTH));
  }

  if (!Array.isArray(obj.teams) || obj.teams.length > MAX_PLAYERS) {
    return { error: 'Invalid teams list.' };
  }
  const teamIds = new Set<string>();
  const teams: Team[] = [];
  for (const rawTeam of obj.teams) {
    if (!rawTeam || typeof rawTeam !== 'object') {
      return { error: 'Each team must be an object.' };
    }
    const t = rawTeam as Record<string, unknown>;
    if (typeof t.id !== 'string' || typeof t.captain !== 'string' || typeof t.partner !== 'string') {
      return { error: 'Each team requires id, captain, and partner strings.' };
    }
    const id = t.id.trim();
    const captain = sanitizeName(t.captain);
    const partner = sanitizeName(t.partner);
    if (!id || !captain || !partner || teamIds.has(id)) {
      return { error: 'Teams must have unique IDs and non-empty player names.' };
    }
    teamIds.add(id);
    teams.push({ id, captain, partner });
  }

  const matchesPerPair = Number(obj.matchesPerPair);
  if (
    !Number.isInteger(matchesPerPair) ||
    matchesPerPair < 1 ||
    matchesPerPair > MAX_MATCHES_PER_PAIR
  ) {
    return { error: `Matches per pair must be an integer between 1 and ${MAX_MATCHES_PER_PAIR}.` };
  }

  const scheduleGenerated = Boolean(obj.scheduleGenerated);
  if (!Array.isArray(obj.matches) || obj.matches.length > 5000) {
    return { error: 'Invalid matches list.' };
  }

  const matches: Match[] = [];
  for (const rawMatch of obj.matches) {
    if (!rawMatch || typeof rawMatch !== 'object') {
      return { error: 'Each match must be an object.' };
    }
    const m = rawMatch as Record<string, unknown>;
    if (
      typeof m.id !== 'string' ||
      typeof m.teamAId !== 'string' ||
      typeof m.teamBId !== 'string' ||
      !Number.isInteger(m.matchNumber) ||
      !Number.isInteger(m.round) ||
      !Number.isInteger(m.leg)
    ) {
      return { error: 'Match record is missing required fields.' };
    }
    if (!teamIds.has(m.teamAId) || !teamIds.has(m.teamBId) || m.teamAId === m.teamBId) {
      return { error: 'Match references invalid teams.' };
    }
    let winnerId: string | null = null;
    if (m.winnerId !== null && m.winnerId !== undefined) {
      if (typeof m.winnerId !== 'string' || (m.winnerId !== m.teamAId && m.winnerId !== m.teamBId)) {
        return { error: 'Match winner must be one of the competing teams.' };
      }
      winnerId = m.winnerId;
    }

    matches.push({
      id: m.id,
      matchNumber: m.matchNumber as number,
      round: m.round as number,
      leg: m.leg as number,
      teamAId: m.teamAId,
      teamBId: m.teamBId,
      winnerId,
      isSaved: Boolean(m.isSaved && winnerId),
      isEdited: Boolean(m.isEdited && winnerId),
      savedAt: typeof m.savedAt === 'string' ? m.savedAt : null,
      editedAt: typeof m.editedAt === 'string' ? m.editedAt : null,
    });
  }

  return {
    data: {
      captains,
      captainsFinalized,
      partnerDrafts,
      teams,
      matchesPerPair,
      scheduleGenerated,
      matches,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function validateRosterLock(prev: TournamentState, next: TournamentState): string | null {
  if (!prev.scheduleGenerated) {
    return null;
  }
  if (!next.scheduleGenerated) {
    return 'Roster and schedule are locked. Use Reset Tournament to start over.';
  }
  if (!sameStringArray(prev.captains, next.captains)) {
    return 'Captains cannot be modified after schedule generation.';
  }
  if (!sameTeams(prev.teams, next.teams)) {
    return 'Teams cannot be modified or reordered after schedule generation.';
  }
  if (prev.matches.length !== next.matches.length) {
    return 'Schedule pairings cannot be changed after generation.';
  }
  return null;
}
