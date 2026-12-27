import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarPlus,
  Lock,
  Plus,
  RotateCcw,
  Shuffle,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  calculateTotalMatches,
  formatTeamLabel,
  MAX_MATCHES_PER_PAIR,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  sanitizeName,
  type Team,
  type TournamentState,
} from '../shared/tournament';

interface PlayersViewProps {
  tournament: TournamentState;
  saving: boolean;
  onAddCaptain: (name: string) => void;
  onRemoveCaptain: (index: number) => void;
  onFinalizeCaptains: () => void;
  onUpdatePartnerDrafts: (drafts: string[]) => void;
  onShufflePartners: (partnerDrafts: string[]) => void;
  onMoveTeam: (index: number, direction: 'up' | 'down') => void;
  onMatchesPerPairChange: (count: number) => void;
  onGenerateSchedule: () => void;
  onRequestReset: () => void;
}

export function PlayersView({
  tournament,
  saving,
  onAddCaptain,
  onRemoveCaptain,
  onFinalizeCaptains,
  onUpdatePartnerDrafts,
  onShufflePartners,
  onMoveTeam,
  onMatchesPerPairChange,
  onGenerateSchedule,
  onRequestReset,
}: PlayersViewProps) {
  const [captainInput, setCaptainInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [localPartnerDrafts, setLocalPartnerDrafts] = useState<string[]>(
    tournament.partnerDrafts,
  );
  const draftDirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const latestDraftsRef = useRef<string[]>(tournament.partnerDrafts);
  const onUpdatePartnerDraftsRef = useRef(onUpdatePartnerDrafts);

  useEffect(() => {
    onUpdatePartnerDraftsRef.current = onUpdatePartnerDrafts;
  }, [onUpdatePartnerDrafts]);

  const flushDrafts = () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (draftDirtyRef.current) {
      draftDirtyRef.current = false;
      onUpdatePartnerDraftsRef.current(latestDraftsRef.current);
    }
  };

  // Sync local partner inputs only when not actively editing (initial load, finalize, reset)
  useEffect(() => {
    if (!tournament.captainsFinalized) {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      draftDirtyRef.current = false;
      latestDraftsRef.current = [];
      setLocalPartnerDrafts([]);
      return;
    }

    if (!draftDirtyRef.current || tournament.partnerDrafts.length !== latestDraftsRef.current.length) {
      latestDraftsRef.current = tournament.partnerDrafts;
      setLocalPartnerDrafts(tournament.partnerDrafts);
    }
  }, [tournament.captainsFinalized, tournament.partnerDrafts]);

  // Flush any pending keystrokes if user switches tabs or unmounts PlayersView
  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (draftDirtyRef.current) {
        draftDirtyRef.current = false;
        onUpdatePartnerDraftsRef.current(latestDraftsRef.current);
      }
    };
  }, []);

  const handlePartnerChange = (index: number, value: string) => {
    const nextDrafts = [...latestDraftsRef.current];
    nextDrafts[index] = value;
    latestDraftsRef.current = nextDrafts;
    draftDirtyRef.current = true;
    setLocalPartnerDrafts(nextDrafts);
    if (formError) setFormError(null);

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      if (draftDirtyRef.current) {
        draftDirtyRef.current = false;
        onUpdatePartnerDraftsRef.current(latestDraftsRef.current);
      }
    }, 350);
  };

  const locked = tournament.scheduleGenerated;
  const captainsLocked = tournament.captainsFinalized || locked;
  const canFinalize = !captainsLocked && tournament.captains.length >= 2;

  const allPartnersFilled =
    tournament.captainsFinalized &&
    localPartnerDrafts.length === tournament.captains.length &&
    localPartnerDrafts.every((p) => sanitizeName(p).length > 0);

  const totalMatchesPreview = calculateTotalMatches(
    tournament.teams.length,
    tournament.matchesPerPair,
  );

  const handleAdd = (e?: FormEvent) => {
    e?.preventDefault();
    if (captainsLocked) return;
    const clean = sanitizeName(captainInput);
    if (!clean) {
      setFormError('Enter a captain name before clicking +.');
      return;
    }
    if (tournament.captains.length >= MAX_PLAYERS) {
      setFormError(`Maximum ${MAX_PLAYERS} captains reached.`);
      return;
    }
    setFormError(null);
    onAddCaptain(clean);
    setCaptainInput('');
  };

  const handleShuffleClick = () => {
    if (locked) return;
    if (!allPartnersFilled) {
      setFormError('Fill in all partner names before shuffling.');
      return;
    }
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    draftDirtyRef.current = false;
    setFormError(null);
    onShufflePartners(latestDraftsRef.current);
  };

  const handleGenerateClick = () => {
    if (locked) return;
    if (tournament.teams.length < 2) {
      setFormError('Shuffle partners to form at least 2 teams first.');
      return;
    }
    setFormError(null);
    onGenerateSchedule();
  };

  return (
    <div className="space-y-6">
      {/* Header row with title + inline reset control */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--court-border)] pb-4">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[var(--chalk)] sm:text-3xl"
            style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
          >
            Players & Teams Setup
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--chalk-muted)]">
            <span>{tournament.captains.length} captains</span>
            <span aria-hidden="true">·</span>
            <span>{tournament.teams.length} teams formed</span>
            {locked && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 text-[#f0c766]">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Roster locked after schedule generation
                </span>
              </>
            )}
          </p>
        </div>

        {(tournament.captains.length > 0 || locked) && (
          <div className="flex items-center gap-2">
            {!confirmingReset ? (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[var(--court-border)] px-3.5 py-2 text-xs font-medium text-[var(--chalk-muted)] transition-colors hover:border-[var(--court-border-strong)] hover:text-[var(--chalk)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6ad3a]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Tournament
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingReset(false);
                    onRequestReset();
                  }}
                  disabled={saving}
                  className="inline-flex min-h-[40px] items-center whitespace-nowrap shrink-0 rounded-lg bg-[#b3392e] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#c84337] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6ad3a] disabled:opacity-50"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="inline-flex min-h-[40px] items-center whitespace-nowrap shrink-0 rounded-lg border border-[var(--court-border)] px-3 py-2 text-xs font-medium text-[var(--chalk-muted)] transition-colors hover:text-[var(--chalk)]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-lg border border-[#e6ad3a]/45 bg-[#3c2d10]/85 px-4 py-2.5 text-sm text-[#fde3a7]"
        >
          {formError}
        </div>
      )}

      {/* Two-column balanced setup grid */}
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        {/* Step 1: Captains */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2
              className="text-lg font-semibold text-[var(--chalk)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              01. Captains
            </h2>
            <span className="text-xs text-[var(--chalk-muted)]">
              {captainsLocked ? 'Locked' : 'Add one by one'}
            </span>
          </div>

          <form onSubmit={handleAdd} className="flex items-center gap-2">
            <label htmlFor="captain-name-input" className="sr-only">
              Captain name
            </label>
            <input
              id="captain-name-input"
              type="text"
              value={captainInput}
              onChange={(e) => {
                setCaptainInput(e.target.value);
                if (formError) setFormError(null);
              }}
              maxLength={MAX_NAME_LENGTH}
              disabled={captainsLocked}
              placeholder={
                captainsLocked ? 'Captain input disabled' : 'Enter captain name'
              }
              className="min-h-[42px] w-full rounded-lg border border-[var(--court-border)] bg-[#061c14] px-3.5 py-2 text-sm text-[var(--chalk)] placeholder:text-[var(--chalk-muted)]/55 focus:border-[#e6ad3a] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={captainsLocked || saving}
              aria-label="Add captain"
              title="Add captain"
              className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-lg bg-[#177b4f] text-white transition-colors hover:bg-[#1d945f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6ad3a] disabled:cursor-not-allowed disabled:bg-[#16382b] disabled:text-white/40"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
            </button>
          </form>

          {tournament.captains.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--chalk-muted)]">
              Add at least 2 captains using the + button above.
            </p>
          ) : (
            <ol className="divide-y divide-[var(--court-border)] border-y border-[var(--court-border)]">
              {tournament.captains.map((name, idx) => (
                <li
                  key={`${name}-${idx}`}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs tabular-nums text-[var(--chalk-muted)] w-6 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="truncate font-medium text-[var(--chalk)]">
                      {name}
                    </span>
                  </div>
                  {!captainsLocked && (
                    <button
                      type="button"
                      onClick={() => onRemoveCaptain(idx)}
                      aria-label={`Remove captain ${name}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--chalk-muted)] transition-colors hover:bg-white/10 hover:text-[#f8b4ac]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ol>
          )}

          <button
            type="button"
            onClick={onFinalizeCaptains}
            disabled={!canFinalize || saving}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[var(--court-border-strong)] bg-[#0f4a32] px-4 py-2 text-sm font-semibold text-[var(--chalk)] transition-colors hover:bg-[#145f41] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6ad3a] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <UserCheck className="h-4 w-4" aria-hidden="true" />
            {captainsLocked ? 'Captains Finalized' : 'Finalize Captains'}
          </button>
        </section>

        {/* Step 2: Partners */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2
              className="text-lg font-semibold text-[var(--chalk)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              02. Partners
            </h2>
            <span className="text-xs text-[var(--chalk-muted)]">
              {tournament.captainsFinalized
                ? `${tournament.captains.length} slots ready`
                : 'Waiting for captains'}
            </span>
          </div>

          {!tournament.captainsFinalized ? (
            <div className="rounded-lg border border-dashed border-[var(--court-border)] px-4 py-10 text-center text-sm text-[var(--chalk-muted)]">
              Click Finalize Captains to unlock matching partner inputs.
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                {localPartnerDrafts.map((value, idx) => (
                  <div key={`partner-slot-${idx}`} className="flex items-center gap-3">
                    <label
                      htmlFor={`partner-input-${idx}`}
                      className="w-16 shrink-0 font-mono text-xs tabular-nums text-[var(--chalk-muted)]"
                    >
                      Player {idx + 1}
                    </label>
                    <input
                      id={`partner-input-${idx}`}
                      type="text"
                      value={value}
                      onChange={(e) => handlePartnerChange(idx, e.target.value)}
                      onBlur={flushDrafts}
                      maxLength={MAX_NAME_LENGTH}
                      disabled={locked}
                      placeholder={`Partner name ${idx + 1}`}
                      className="min-h-[40px] w-full rounded-lg border border-[var(--court-border)] bg-[#061c14] px-3 py-2 text-sm text-[var(--chalk)] placeholder:text-[var(--chalk-muted)]/55 focus:border-[#e6ad3a] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleShuffleClick}
                disabled={locked || saving || !allPartnersFilled}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#e6ad3a] px-4 py-2 text-sm font-semibold text-[#181408] transition-colors hover:bg-[#f0bb52] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Shuffle className="h-4 w-4" aria-hidden="true" />
                {tournament.teams.length > 0 ? 'Shuffle Again' : 'Shuffle & Pair Randomly'}
              </button>
            </>
          )}
        </section>
      </div>

      {/* Step 3: Paired Teams + Reordering + Schedule Generator */}
      {tournament.teams.length > 0 && (
        <section className="space-y-4 border-t border-[var(--court-border)] pt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2
              className="text-lg font-semibold text-[var(--chalk)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              03. Paired Teams Order
            </h2>
            <span className="text-xs text-[var(--chalk-muted)]">
              {locked
                ? 'Order frozen after schedule generation'
                : 'Use Move Up / Down to arrange team order'}
            </span>
          </div>

          <div className="divide-y divide-[var(--court-border)] border-y border-[var(--court-border)]">
            {tournament.teams.map((team: Team, idx: number) => (
              <div
                key={team.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <span className="w-7 shrink-0 font-mono text-xs font-medium tabular-nums text-[var(--chalk-muted)]">
                    T{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--chalk)]">
                      {formatTeamLabel(team)}
                    </div>
                    <div className="text-xs text-[var(--chalk-muted)]">
                      Captain: {team.captain} · Partner: {team.partner}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onMoveTeam(idx, 'up')}
                    disabled={locked || idx === 0 || saving}
                    aria-label={`Move team ${formatTeamLabel(team)} up`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--court-border)] text-[var(--chalk)] transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveTeam(idx, 'down')}
                    disabled={locked || idx === tournament.teams.length - 1 || saving}
                    aria-label={`Move team ${formatTeamLabel(team)} down`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--court-border)] text-[var(--chalk)] transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Schedule Generation Bar */}
          <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <label
                  htmlFor="matches-per-pair"
                  className="block text-xs font-medium text-[var(--chalk-muted)]"
                >
                  Matches each team plays against every other team
                </label>
                <div className="mt-1.5 flex items-center gap-3">
                  <input
                    id="matches-per-pair"
                    type="number"
                    min={1}
                    max={MAX_MATCHES_PER_PAIR}
                    value={tournament.matchesPerPair}
                    disabled={locked}
                    onChange={(e) => {
                      const val = Math.max(
                        1,
                        Math.min(MAX_MATCHES_PER_PAIR, Number(e.target.value) || 1),
                      );
                      onMatchesPerPairChange(val);
                    }}
                    className="min-h-[42px] w-24 rounded-lg border border-[var(--court-border)] bg-[#061c14] px-3 py-2 font-mono text-sm tabular-nums text-[var(--chalk)] focus:border-[#e6ad3a] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  <span className="text-sm text-[var(--chalk-muted)]">
                    Total:{' '}
                    <strong className="font-mono tabular-nums text-[var(--chalk)]">
                      {totalMatchesPreview}
                    </strong>{' '}
                    {totalMatchesPreview === 1 ? 'match' : 'matches'}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateClick}
              disabled={locked || saving || tournament.teams.length < 2}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#177b4f] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1d945f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6ad3a] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              {locked ? 'Schedule Generated' : 'Generate Schedule'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
