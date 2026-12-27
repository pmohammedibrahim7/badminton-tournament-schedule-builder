import { useMemo, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { formatTeamLabel, type Match, type Team, type TournamentState } from '../shared/tournament';

type ScheduleFilter = 'all' | 'pending' | 'saved' | 'edited';

interface ScheduleViewProps {
  tournament: TournamentState;
  savingMatchId: string | null;
  onSaveResult: (matchId: string, winnerId: string) => void;
  onGoToPlayers: () => void;
}

export function ScheduleView({
  tournament,
  savingMatchId,
  onSaveResult,
  onGoToPlayers,
}: ScheduleViewProps) {
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const [draftWinners, setDraftWinners] = useState<Record<string, string>>({});
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);

  const teamMap = useMemo(() => {
    const map = new Map<string, Team>();
    tournament.teams.forEach((team) => map.set(team.id, team));
    return map;
  }, [tournament.teams]);

  const teamNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    tournament.teams.forEach((team, idx) => map.set(team.id, idx + 1));
    return map;
  }, [tournament.teams]);

  const counts = useMemo(() => {
    let saved = 0;
    let edited = 0;
    for (const m of tournament.matches) {
      if (m.isSaved) saved += 1;
      if (m.isEdited) edited += 1;
    }
    return {
      all: tournament.matches.length,
      pending: tournament.matches.length - saved,
      saved,
      edited,
    };
  }, [tournament.matches]);

  const filteredMatches = useMemo(() => {
    if (filter === 'pending') return tournament.matches.filter((m) => !m.isSaved);
    if (filter === 'saved') return tournament.matches.filter((m) => m.isSaved);
    if (filter === 'edited') return tournament.matches.filter((m) => m.isEdited);
    return tournament.matches;
  }, [tournament.matches, filter]);

  if (!tournament.scheduleGenerated || tournament.matches.length === 0) {
    return (
      <div className="py-16 text-center">
        <h1
          className="text-2xl font-semibold text-[var(--chalk)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          No Schedule Yet
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--chalk-muted)]">
          Add captains, finalize, fill and shuffle partners, choose matches per pair, then generate your round-robin schedule.
        </p>
        <button
          type="button"
          onClick={onGoToPlayers}
          className="mt-6 inline-flex min-h-[42px] items-center whitespace-nowrap rounded-lg bg-[#177b4f] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1d945f]"
        >
          Go to Players Setup
        </button>
      </div>
    );
  }

  const handleSave = (match: Match) => {
    const selected = draftWinners[match.id] ?? match.winnerId ?? '';
    if (!selected) return;
    onSaveResult(match.id, selected);
    setEditingMatchId(null);
  };

  const handleStartEdit = (match: Match) => {
    setDraftWinners((prev) => ({
      ...prev,
      [match.id]: match.winnerId ?? '',
    }));
    setEditingMatchId(match.id);
  };

  const handleCancelEdit = (matchId: string) => {
    setEditingMatchId(null);
    setDraftWinners((prev) => {
      const next = { ...prev };
      delete next[matchId];
      return next;
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--court-border)] pb-4">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[var(--chalk)] sm:text-3xl"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Match Schedule
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--chalk-muted)]">
            <span className="tabular-nums">{counts.all} matches</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{counts.saved} completed</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{counts.pending} pending</span>
            {counts.edited > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-[#f0c766]">{counts.edited} edited</span>
              </>
            )}
          </p>
        </div>

        {/* Interactive segmented filter tabs */}
        <div
          className="inline-flex items-center gap-1 rounded-lg bg-[#061c14] p-1"
          role="group"
          aria-label="Filter matches"
        >
          {(
            [
              ['all', 'All'],
              ['pending', 'Pending'],
              ['saved', 'Saved'],
              ['edited', 'Edited'],
            ] as Array<[ScheduleFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[34px] whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === key
                  ? 'bg-[#177b4f] text-white'
                  : 'text-[var(--chalk-muted)] hover:text-[var(--chalk)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filteredMatches.length === 0 ? (
        <p className="py-12 text-center text-sm text-[var(--chalk-muted)]">
          No matches match the selected filter.
        </p>
      ) : (
        <div className="divide-y divide-[var(--court-border)] border-y border-[var(--court-border)]">
          {filteredMatches.map((match) => {
            const teamA = teamMap.get(match.teamAId);
            const teamB = teamMap.get(match.teamBId);
            if (!teamA || !teamB) return null;

            const labelA = formatTeamLabel(teamA);
            const labelB = formatTeamLabel(teamB);
            const isEditing = editingMatchId === match.id;
            const showForm = !match.isSaved || isEditing;
            const currentSelection = draftWinners[match.id] ?? match.winnerId ?? '';
            const winnerTeam = match.winnerId ? teamMap.get(match.winnerId) : null;
            const isBusy = savingMatchId === match.id;

            return (
              <div
                key={match.id}
                data-testid={`match-row-${match.matchNumber}`}
                className="flex flex-col gap-3 py-3.5 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--chalk-muted)]">
                    <span className="font-mono font-medium tabular-nums text-[var(--chalk)]">
                      Match {match.matchNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Round {match.round}</span>
                    {match.isEdited && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          data-testid={`edited-tag-${match.matchNumber}`}
                          className="font-medium text-[#f0c766]"
                        >
                          Edited
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm sm:text-[15px]">
                    <span
                      className={
                        match.isSaved && match.winnerId === teamA.id
                          ? 'font-semibold text-[#7ae0ae]'
                          : 'font-medium text-[var(--chalk)]'
                      }
                    >
                      <span className="mr-1.5 font-mono text-[11px] font-normal tabular-nums text-[var(--chalk-muted)]">
                        T{teamNumberMap.get(teamA.id) ?? '?'}
                      </span>
                      {labelA}
                    </span>
                    <span className="text-xs text-[var(--chalk-muted)]">vs</span>
                    <span
                      className={
                        match.isSaved && match.winnerId === teamB.id
                          ? 'font-semibold text-[#7ae0ae]'
                          : 'font-medium text-[var(--chalk)]'
                      }
                    >
                      <span className="mr-1.5 font-mono text-[11px] font-normal tabular-nums text-[var(--chalk-muted)]">
                        T{teamNumberMap.get(teamB.id) ?? '?'}
                      </span>
                      {labelB}
                    </span>
                  </div>
                </div>

                {/* Winner selection + Save / Edit pencil */}
                <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                  {showForm ? (
                    <>
                      <label htmlFor={`winner-select-${match.matchNumber}`} className="sr-only">
                        Select winner for Match {match.matchNumber}
                      </label>
                      <select
                        id={`winner-select-${match.matchNumber}`}
                        value={currentSelection}
                        onChange={(e) =>
                          setDraftWinners((prev) => ({
                            ...prev,
                            [match.id]: e.target.value,
                          }))
                        }
                        disabled={isBusy}
                        className="min-h-[40px] min-w-[210px] rounded-lg border border-[var(--court-border)] bg-[#061c14] px-3 py-1.5 text-sm text-[var(--chalk)] focus:border-[#e6ad3a] focus:outline-none disabled:opacity-50"
                      >
                        <option value="">Select winner...</option>
                        <option value={teamA.id}>{labelA}</option>
                        <option value={teamB.id}>{labelB}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleSave(match)}
                        disabled={!currentSelection || isBusy}
                        aria-label={`Save winner for Match ${match.matchNumber}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#177b4f] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1d945f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6ad3a] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Save
                      </button>
                      {isEditing && (
                        <button
                          type="button"
                          onClick={() => handleCancelEdit(match.id)}
                          aria-label={`Cancel editing Match ${match.matchNumber}`}
                          className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-lg border border-[var(--court-border)] text-[var(--chalk-muted)] transition-colors hover:text-[var(--chalk)]"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="flex items-center gap-3">
                      <div className="text-left lg:text-right">
                        <div className="text-[11px] text-[var(--chalk-muted)]">Winner</div>
                        <div className="text-sm font-semibold text-[#7ae0ae]">
                          {winnerTeam ? formatTeamLabel(winnerTeam) : '—'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleStartEdit(match)}
                        aria-label={`Edit result for Match ${match.matchNumber}`}
                        title={`Edit result for Match ${match.matchNumber}`}
                        className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-lg border border-[var(--court-border)] text-[var(--chalk)] transition-colors hover:border-[#e6ad3a] hover:text-[#f0c766] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6ad3a]"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
