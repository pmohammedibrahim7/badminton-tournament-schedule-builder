import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Eye, LayoutPanelTop } from 'lucide-react';
import { BadmintonCourtCanvas, type CameraPreset } from './scene/BadmintonCourtCanvas';
import { PlayersView } from './components/PlayersView';
import { ScheduleView } from './components/ScheduleView';
import { PointsTableView } from './components/PointsTableView';
import {
  createEmptyTournament,
  generateRoundRobinSchedule,
  moveTeam,
  shufflePartners,
  type TournamentState,
} from './shared/tournament';

type ActiveTab = 'players' | 'schedule' | 'points';

const CAMERA_OPTIONS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'broadcast', label: 'Broadcast' },
  { id: 'overhead', label: 'Overhead' },
  { id: 'net', label: 'Net Side' },
  { id: 'rackets', label: 'Rackets' },
];

export default function App() {
  const [tournament, setTournament] = useState<TournamentState>(createEmptyTournament);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingMatchId, setSavingMatchId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('players');
  const [panelVisible, setPanelVisible] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('broadcast');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [celebrateCounter, setCelebrateCounter] = useState(0);
  const tournamentRef = useRef<TournamentState>(tournament);
  const persistSeqRef = useRef(0);
  const workspaceScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    workspaceScrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    tournamentRef.current = tournament;
  }, [tournament]);

  // Load persisted tournament state from Express backend
  useEffect(() => {
    let active = true;
    fetch('/api/tournament')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load tournament data.');
        return (await res.json()) as TournamentState;
      })
      .then((data) => {
        if (!active) return;
        setTournament(data);
        if (data.scheduleGenerated) {
          setActiveTab('schedule');
        }
      })
      .catch((err) => {
        if (!active) return;
        setErrorBanner(err instanceof Error ? err.message : 'Unable to reach server.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Keyboard shortcut H to toggle bottom dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const persistState = useCallback(
    async (nextState: TournamentState, options?: { silent?: boolean }) => {
      const seq = ++persistSeqRef.current;
      const silent = Boolean(options?.silent);
      if (!silent) {
        setSaving(true);
      }
      setErrorBanner(null);
      try {
        const res = await fetch('/api/tournament', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextState),
        });
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body?.error || 'Could not save tournament state.');
        }
        // Only apply server snapshot if no newer mutation started while in flight
        if (seq === persistSeqRef.current && !silent) {
          setTournament(body as TournamentState);
        }
      } catch (err) {
        if (seq === persistSeqRef.current) {
          setErrorBanner(err instanceof Error ? err.message : 'Save failed.');
        }
      } finally {
        if (!silent && seq === persistSeqRef.current) {
          setSaving(false);
        }
      }
    },
    [],
  );

  const handleAddCaptain = (name: string) => {
    const next: TournamentState = {
      ...tournament,
      captains: [...tournament.captains, name],
    };
    setTournament(next);
    void persistState(next);
  };

  const handleRemoveCaptain = (index: number) => {
    const next: TournamentState = {
      ...tournament,
      captains: tournament.captains.filter((_, idx) => idx !== index),
    };
    setTournament(next);
    void persistState(next);
  };

  const handleFinalizeCaptains = () => {
    if (tournament.captains.length < 2) return;
    const next: TournamentState = {
      ...tournament,
      captainsFinalized: true,
      partnerDrafts: tournament.captains.map((_, i) => tournament.partnerDrafts[i] ?? ''),
    };
    setTournament(next);
    void persistState(next);
  };

  const handleUpdatePartnerDrafts = useCallback(
    (drafts: string[]) => {
      const current = tournamentRef.current;
      const next: TournamentState = {
        ...current,
        partnerDrafts: drafts,
      };
      tournamentRef.current = next;
      setTournament(next);
      void persistState(next, { silent: true });
    },
    [persistState],
  );

  const handleShufflePartners = (partnerDrafts: string[]) => {
    try {
      const current = tournamentRef.current;
      const teams = shufflePartners(current.captains, partnerDrafts);
      const next: TournamentState = {
        ...current,
        partnerDrafts,
        teams,
      };
      tournamentRef.current = next;
      setTournament(next);
      setCelebrateCounter((c) => c + 1);
      void persistState(next);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not shuffle partners.');
    }
  };

  const handleMoveTeam = (index: number, direction: 'up' | 'down') => {
    const reordered = moveTeam(tournament.teams, index, direction);
    if (reordered === tournament.teams) return;
    const next: TournamentState = {
      ...tournament,
      teams: reordered,
    };
    setTournament(next);
    void persistState(next);
  };

  const handleMatchesPerPairChange = (count: number) => {
    const next: TournamentState = {
      ...tournament,
      matchesPerPair: count,
    };
    setTournament(next);
    void persistState(next);
  };

  const handleGenerateSchedule = () => {
    try {
      const matches = generateRoundRobinSchedule(tournament.teams, tournament.matchesPerPair);
      const next: TournamentState = {
        ...tournament,
        scheduleGenerated: true,
        matches,
      };
      setTournament(next);
      setActiveTab('schedule');
      setCelebrateCounter((c) => c + 1);
      void persistState(next);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not generate schedule.');
    }
  };

  const handleSaveResult = async (matchId: string, winnerId: string) => {
    setSavingMatchId(matchId);
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/tournament/matches/${encodeURIComponent(matchId)}/result`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ winnerId }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Unable to save match winner.');
      }
      setTournament(body as TournamentState);
      setCelebrateCounter((c) => c + 1);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to save match winner.');
    } finally {
      setSavingMatchId(null);
    }
  };

  const handleResetTournament = async () => {
    setSaving(true);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/tournament/reset', { method: 'POST' });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Unable to reset tournament.');
      }
      setTournament(body as TournamentState);
      setActiveTab('players');
      setPanelVisible(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="relative h-screen w-screen overflow-hidden"
      data-state={tournament.scheduleGenerated ? 'scheduled' : 'setup'}
    >
      {/* Full-bleed 3D green badminton court mat scene */}
      <BadmintonCourtCanvas preset={cameraPreset} celebrateCounter={celebrateCounter} />

      {/* Top 3-zone header bar */}
      <header className="pointer-events-auto relative z-20 flex h-16 items-center justify-between gap-2 border-b border-[var(--court-border)] bg-[rgba(7,26,19,0.92)] px-3 sm:gap-8 sm:px-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setPanelVisible(true);
            setActiveTab('players');
          }}
          className="whitespace-nowrap shrink-0 text-base font-semibold tracking-tight text-[var(--chalk)] sm:text-lg"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          CourtGrid
        </a>

        <nav className="flex items-center gap-3 sm:gap-7" aria-label="Tournament views">
          {(
            [
              ['players', 'Players'],
              ['schedule', 'Schedule'],
              ['points', 'Points'],
            ] as Array<[ActiveTab, string]>
          ).map(([tabId, label]) => {
            const active = panelVisible && activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => {
                  setActiveTab(tabId);
                  setPanelVisible(true);
                }}
                aria-current={active ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-xs font-medium transition-colors sm:text-sm ${
                  active
                    ? 'border-[#e6ad3a] text-[var(--chalk)]'
                    : 'border-transparent text-[var(--chalk-muted)] hover:text-[var(--chalk)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => setPanelVisible((v) => !v)}
            className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#177b4f] px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1d945f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6ad3a] sm:min-h-[38px] sm:gap-2 sm:px-3.5 sm:py-2"
          >
            {panelVisible ? (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  <span className="hidden sm:inline">3D </span>Court
                </span>
              </>
            ) : (
              <>
                <LayoutPanelTop className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  <span className="hidden sm:inline">Open </span>Desk
                </span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main tournament workspace card floating over the green 3D court mat */}
      {panelVisible && (
        <main className="pointer-events-none fixed inset-x-0 top-16 bottom-20 z-10 flex items-start justify-center px-3 py-5 sm:px-6 sm:py-6">
          <div
            ref={workspaceScrollRef}
            className="court-scroll pointer-events-auto max-h-full w-full max-w-5xl overflow-y-auto rounded-xl border border-[var(--court-border)] bg-[var(--court-surface)] p-5 shadow-2xl sm:p-7"
          >
            {errorBanner && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-[#e06a5e]/50 bg-[#3a1614]/90 px-4 py-2.5 text-sm text-[#ffd5d0]"
              >
                {errorBanner}
              </div>
            )}

            {loading ? (
              <div className="py-16 text-center text-sm text-[var(--chalk-muted)]">
                Loading tournament data...
              </div>
            ) : activeTab === 'players' ? (
              <PlayersView
                tournament={tournament}
                saving={saving}
                onAddCaptain={handleAddCaptain}
                onRemoveCaptain={handleRemoveCaptain}
                onFinalizeCaptains={handleFinalizeCaptains}
                onUpdatePartnerDrafts={handleUpdatePartnerDrafts}
                onShufflePartners={handleShufflePartners}
                onMoveTeam={handleMoveTeam}
                onMatchesPerPairChange={handleMatchesPerPairChange}
                onGenerateSchedule={handleGenerateSchedule}
                onRequestReset={() => void handleResetTournament()}
              />
            ) : activeTab === 'schedule' ? (
              <ScheduleView
                tournament={tournament}
                savingMatchId={savingMatchId}
                onSaveResult={(matchId, winnerId) => void handleSaveResult(matchId, winnerId)}
                onGoToPlayers={() => setActiveTab('players')}
              />
            ) : (
              <PointsTableView
                tournament={tournament}
                onGoToSchedule={() => setActiveTab('schedule')}
              />
            )}
          </div>
        </main>
      )}

      {/* Collapsible bottom 3D camera control dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center px-3">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          aria-expanded={!dockCollapsed}
          aria-label={dockCollapsed ? 'Show camera controls' : 'Hide camera controls'}
          className="pointer-events-auto mb-1 inline-flex items-center gap-1 whitespace-nowrap rounded-t-md border border-b-0 border-[var(--court-border)] bg-[rgba(7,26,19,0.9)] px-3 py-1 text-[11px] font-medium text-[var(--chalk-muted)] transition-colors hover:text-[var(--chalk)]"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              Camera Controls
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              Hide Controls
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div
            className="pointer-events-auto flex max-w-[94vw] items-center gap-1.5 overflow-x-auto rounded-lg border border-[var(--court-border)] bg-[rgba(7,26,19,0.92)] px-2.5 py-1.5 shadow-xl"
            role="group"
            aria-label="3D court camera angles"
          >
            {CAMERA_OPTIONS.map((opt) => {
              const active = cameraPreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCameraPreset(opt.id)}
                  className={`min-h-[34px] whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#177b4f] text-white'
                      : 'text-[var(--chalk-muted)] hover:bg-white/10 hover:text-[var(--chalk)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
