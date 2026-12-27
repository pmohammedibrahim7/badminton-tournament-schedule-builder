import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTotalMatches,
  computePointsTable,
  generateRoundRobinSchedule,
  moveTeam,
  recordMatchWinner,
  shufflePartners,
  validateRosterLock,
  validateTournamentPayload,
  type TournamentState,
} from './tournament';

test('shufflePartners pairs every captain with one unique partner', () => {
  const captains = ['Arun', 'Bala', 'Chitra', 'Deepak', 'Esha'];
  const partners = ['Kiran', 'Lakshmi', 'Manoj', 'Neha', 'Om'];
  let seed = 0;
  const rng = () => {
    seed = (seed + 0.37) % 1;
    return seed;
  };

  const teams = shufflePartners(captains, partners, rng);
  assert.equal(teams.length, 5);
  assert.deepEqual(
    teams.map((t) => t.captain),
    captains,
  );
  assert.deepEqual(
    teams.map((t) => t.partner).sort(),
    [...partners].sort(),
  );
});

test('moveTeam reorders teams up and down without mutating input', () => {
  const teams = [
    { id: 'team-1', captain: 'A', partner: '1' },
    { id: 'team-2', captain: 'B', partner: '2' },
    { id: 'team-3', captain: 'C', partner: '3' },
  ];

  const movedUp = moveTeam(teams, 2, 'up');
  assert.deepEqual(
    movedUp.map((t) => t.id),
    ['team-1', 'team-3', 'team-2'],
  );
  assert.deepEqual(
    teams.map((t) => t.id),
    ['team-1', 'team-2', 'team-3'],
  );

  const movedDown = moveTeam(movedUp, 0, 'down');
  assert.deepEqual(
    movedDown.map((t) => t.id),
    ['team-3', 'team-1', 'team-2'],
  );
});

test('5 teams with 2 matches per pair generates exactly 20 balanced matches', () => {
  const teams = [
    { id: 'team-1', captain: 'C1', partner: 'P1' },
    { id: 'team-2', captain: 'C2', partner: 'P2' },
    { id: 'team-3', captain: 'C3', partner: 'P3' },
    { id: 'team-4', captain: 'C4', partner: 'P4' },
    { id: 'team-5', captain: 'C5', partner: 'P5' },
  ];

  assert.equal(calculateTotalMatches(5, 2), 20);
  const matches = generateRoundRobinSchedule(teams, 2);
  assert.equal(matches.length, 20);

  // Every pair should meet exactly twice
  const pairCounts = new Map<string, number>();
  for (const m of matches) {
    assert.notEqual(m.teamAId, m.teamBId);
    const key = [m.teamAId, m.teamBId].sort().join('__');
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
  }
  assert.equal(pairCounts.size, 10);
  for (const count of pairCounts.values()) {
    assert.equal(count, 2);
  }

  // Opening round starts in sequential team order: T1 vs T2, T3 vs T4
  assert.deepEqual(
    [matches[0].teamAId, matches[0].teamBId],
    ['team-1', 'team-2'],
  );
  assert.deepEqual(
    [matches[1].teamAId, matches[1].teamBId],
    ['team-3', 'team-4'],
  );

  // No team plays twice in the same round
  const byRound = new Map<number, Set<string>>();
  for (const m of matches) {
    const seen = byRound.get(m.round) ?? new Set<string>();
    assert.equal(seen.has(m.teamAId), false);
    assert.equal(seen.has(m.teamBId), false);
    seen.add(m.teamAId);
    seen.add(m.teamBId);
    byRound.set(m.round, seen);
  }
});

test('4 and 6 team schedules open with T1 vs T2, T3 vs T4, T5 vs T6', () => {
  const makeTeams = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: `team-${i + 1}`,
      captain: `C${i + 1}`,
      partner: `P${i + 1}`,
    }));

  const fourTeamMatches = generateRoundRobinSchedule(makeTeams(4), 1);
  assert.equal(fourTeamMatches.length, 6);
  assert.deepEqual([fourTeamMatches[0].teamAId, fourTeamMatches[0].teamBId], ['team-1', 'team-2']);
  assert.deepEqual([fourTeamMatches[1].teamAId, fourTeamMatches[1].teamBId], ['team-3', 'team-4']);

  const sixTeamMatches = generateRoundRobinSchedule(makeTeams(6), 1);
  assert.equal(sixTeamMatches.length, 15);
  assert.deepEqual([sixTeamMatches[0].teamAId, sixTeamMatches[0].teamBId], ['team-1', 'team-2']);
  assert.deepEqual([sixTeamMatches[1].teamAId, sixTeamMatches[1].teamBId], ['team-3', 'team-4']);
  assert.deepEqual([sixTeamMatches[2].teamAId, sixTeamMatches[2].teamBId], ['team-5', 'team-6']);
});

test('saving and editing match results toggles edited flag and updates points table', () => {
  const teams = [
    { id: 'team-1', captain: 'Arun', partner: 'Kiran' },
    { id: 'team-2', captain: 'Bala', partner: 'Manoj' },
  ];
  let matches = generateRoundRobinSchedule(teams, 1);
  assert.equal(matches.length, 1);

  // Initial save -> not edited
  matches = recordMatchWinner(matches, matches[0].id, 'team-1', '2026-12-26T10:00:00.000Z');
  assert.equal(matches[0].isSaved, true);
  assert.equal(matches[0].isEdited, false);

  let table = computePointsTable(teams, matches);
  assert.equal(table[0].teamId, 'team-1');
  assert.equal(table[0].wins, 1);
  assert.equal(table[0].points, 2);
  assert.equal(table[1].losses, 1);
  assert.equal(table[1].points, 0);

  // Re-save same winner -> still not edited
  matches = recordMatchWinner(matches, matches[0].id, 'team-1', '2026-12-26T10:01:00.000Z');
  assert.equal(matches[0].isEdited, false);

  // Edit winner to other team -> marked edited and points swap
  matches = recordMatchWinner(matches, matches[0].id, 'team-2', '2026-12-26T10:02:00.000Z');
  assert.equal(matches[0].isEdited, true);
  assert.equal(matches[0].editedAt, '2026-12-26T10:02:00.000Z');

  table = computePointsTable(teams, matches);
  assert.equal(table[0].teamId, 'team-2');
  assert.equal(table[0].wins, 1);
  assert.equal(table[0].points, 2);
  assert.equal(table[0].editedMatches, 1);
  assert.equal(table[1].teamId, 'team-1');
  assert.equal(table[1].wins, 0);
  assert.equal(table[1].losses, 1);
  assert.equal(table[1].points, 0);
});

test('validateRosterLock blocks roster edits and reordering once schedule is generated', () => {
  const prev: TournamentState = {
    captains: ['Arun', 'Bala'],
    captainsFinalized: true,
    partnerDrafts: ['Kiran', 'Manoj'],
    teams: [
      { id: 'team-1', captain: 'Arun', partner: 'Kiran' },
      { id: 'team-2', captain: 'Bala', partner: 'Manoj' },
    ],
    matchesPerPair: 1,
    scheduleGenerated: true,
    matches: generateRoundRobinSchedule(
      [
        { id: 'team-1', captain: 'Arun', partner: 'Kiran' },
        { id: 'team-2', captain: 'Bala', partner: 'Manoj' },
      ],
      1,
    ),
    updatedAt: '2026-12-26T10:00:00.000Z',
  };

  const reordered: TournamentState = {
    ...prev,
    teams: moveTeam(prev.teams, 0, 'down'),
  };
  assert.ok(validateRosterLock(prev, reordered));

  const editedWinner: TournamentState = {
    ...prev,
    matches: recordMatchWinner(prev.matches, prev.matches[0].id, 'team-2'),
  };
  assert.equal(validateRosterLock(prev, editedWinner), null);

  const validated = validateTournamentPayload(editedWinner);
  assert.equal(validated.error, undefined);
  assert.ok(validated.data);
});
