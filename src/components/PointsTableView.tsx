import { useMemo } from 'react';
import { computePointsTable, POINTS_PER_WIN, type TournamentState } from '../shared/tournament';

interface PointsTableViewProps {
  tournament: TournamentState;
  onGoToSchedule: () => void;
}

export function PointsTableView({ tournament, onGoToSchedule }: PointsTableViewProps) {
  const rows = useMemo(
    () => computePointsTable(tournament.teams, tournament.matches, POINTS_PER_WIN),
    [tournament.teams, tournament.matches],
  );

  const savedCount = useMemo(
    () => tournament.matches.filter((m) => m.isSaved).length,
    [tournament.matches],
  );

  const editedCount = useMemo(
    () => tournament.matches.filter((m) => m.isEdited).length,
    [tournament.matches],
  );

  if (tournament.teams.length === 0) {
    return (
      <div className="py-16 text-center">
        <h1
          className="text-2xl font-semibold text-[var(--chalk)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Points Table Unavailable
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--chalk-muted)]">
          Form your teams and generate a match schedule to track live wins, losses, and total points.
        </p>
      </div>
    );
  }

  const leader = savedCount > 0 ? rows[0] : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--court-border)] pb-4">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[var(--chalk)] sm:text-3xl"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Points Table
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--chalk-muted)]">
            <span>{POINTS_PER_WIN} points per win</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {savedCount} / {tournament.matches.length} matches saved
            </span>
            {leader && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#7ae0ae]">Leading: {leader.teamName}</span>
              </>
            )}
            {editedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-[#f0c766]">{editedCount} edited</span>
              </>
            )}
          </p>
        </div>

        {tournament.scheduleGenerated && (
          <button
            type="button"
            onClick={onGoToSchedule}
            className="inline-flex min-h-[38px] items-center whitespace-nowrap rounded-lg border border-[var(--court-border)] px-3.5 py-1.5 text-xs font-medium text-[var(--chalk)] transition-colors hover:border-[var(--court-border-strong)] hover:bg-white/5"
          >
            Update Match Results
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--court-border-strong)] text-xs font-medium text-[var(--chalk-muted)]">
              <th scope="col" className="py-3 pr-4 w-16">Rank</th>
              <th scope="col" className="py-3 pr-4">Team</th>
              <th scope="col" className="py-3 px-3 text-right w-20">Played</th>
              <th scope="col" className="py-3 px-3 text-right w-20">Wins</th>
              <th scope="col" className="py-3 px-3 text-right w-20">Losses</th>
              <th scope="col" className="py-3 pl-3 text-right w-24">Points</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--court-border)]">
            {rows.map((row) => {
              const isLeader = savedCount > 0 && row.rank === 1;
              return (
                <tr
                  key={row.teamId}
                  data-testid={`points-row-${row.teamId}`}
                  className={isLeader ? 'bg-[#177b4f]/22' : 'hover:bg-white/[0.03]'}
                >
                  <td className="py-3.5 pr-4 font-mono text-sm tabular-nums text-[var(--chalk-muted)]">
                    {row.rank}
                  </td>
                  <td className="py-3.5 pr-4">
                    <div className="font-semibold text-[var(--chalk)]">{row.teamName}</div>
                    <div className="text-xs text-[var(--chalk-muted)]">
                      {row.captain} · {row.partner}
                    </div>
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[var(--chalk)]">
                    {row.played}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#7ae0ae]">
                    {row.wins}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#f2a69c]">
                    {row.losses}
                  </td>
                  <td className="py-3.5 pl-3 text-right font-mono text-base font-semibold tabular-nums text-[var(--chalk)]">
                    {row.points}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
