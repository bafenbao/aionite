import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "../utils/ipc";
import { Game } from "../types/game";
import type { MutableRef } from "./useAppConfig";

export interface UseLiveLibrarySyncParams {
  games: Game[];
  selectedGameId: string | null;
  isLoading: boolean;
  minimizeOnLaunchRef: MutableRef<boolean>;
  isConsoleModeRef: MutableRef<boolean>;
  loadHunterStats: () => Promise<void>;
}

export interface UseLiveLibrarySyncResult {
  runningGameIds: string[];
  setRunningGameIds: Dispatch<SetStateAction<string[]>>;
  isLaunchingId: string | null;
  setIsLaunchingId: Dispatch<SetStateAction<string | null>>;
  isWindowFocused: boolean;
}

/**
 * Window-focus tracking, running-game reconciliation, GPU hibernation while a game is running,
 * and the "Living Library" auto-freshness pulses (playtime / achievement revalidation).
 */
export function useLiveLibrarySync(params: UseLiveLibrarySyncParams): UseLiveLibrarySyncResult {
  const {
    games,
    selectedGameId,
    isLoading,
    minimizeOnLaunchRef,
    isConsoleModeRef,
    loadHunterStats
  } = params;

  const [runningGameIds, setRunningGameIds] = useState<string[]>([]);
  const [isLaunchingId, setIsLaunchingId] = useState<string | null>(null);
  const lastLiveSyncRef = useRef<number>(0);
  const revalidatedGamesRef = useRef<Map<string, number>>(new Map());

  const [isWindowFocused, setIsWindowFocused] = useState<boolean>(() =>
    typeof document !== "undefined" ? document.hasFocus() : true
  );

  useEffect(() => {
    const onFocus = () => setIsWindowFocused(true);
    const onBlur = () => setIsWindowFocused(false);
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // Zero-GPU In-Game Hibernate: pause all background videos immediately when launching/playing,
  // and freeze all CSS animations & blur shaders once the game is running on top (or window loses focus).
  useEffect(() => {
    const isGameSessionActive = runningGameIds.length > 0 || isLaunchingId !== null;
    const shouldFreezeAnimations =
      runningGameIds.length > 0 && (!isLaunchingId || !isWindowFocused);

    if (shouldFreezeAnimations) {
      document.documentElement.dataset.gameRunning = "true";
    } else {
      delete document.documentElement.dataset.gameRunning;
    }

    if (isGameSessionActive) {
      document.querySelectorAll<HTMLVideoElement>("video").forEach((v) => {
        if (!v.paused) {
          v.dataset.pausedForGame = "true";
          v.pause();
        }
      });
    } else {
      document
        .querySelectorAll<HTMLVideoElement>('video[data-paused-for-game="true"]')
        .forEach((v) => {
          delete v.dataset.pausedForGame;
          if (v.dataset.inView !== "false") {
            v.play().catch(() => {});
          }
        });
    }
  }, [runningGameIds.length, isLaunchingId, isWindowFocused]);

  // Periodic sync of running games to guarantee immediate state reconciliation
  useEffect(() => {
    if (runningGameIds.length === 0) return;

    const interval = setInterval(async () => {
      try {
        const activeIds = await invoke<string[]>("get_running_games");
        setRunningGameIds((prev) => {
          const filtered = prev.filter((id) => activeIds.includes(id));
          if (filtered.length !== prev.length) {
            if (
              filtered.length === 0 &&
              (minimizeOnLaunchRef.current || isConsoleModeRef.current)
            ) {
              getCurrentWindow()
                .restore()
                .catch(() => {});
            }
            return filtered;
          }
          return prev;
        });
      } catch (err) {
        console.error("Failed to sync running games:", err);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [runningGameIds]);

  // "Living Library" Smart Auto-Freshness (Zero 24/7 Polling)
  // 1) Startup + Window Focus Throttled Live Pulse (playtimes & last_played across Steam & Epic, 15m cooldown)
  // 2) One-Time Active Library Achievement Warmup (installed or played Steam/Epic games)
  useEffect(() => {
    if (isLoading) return;

    const LIVE_PULSE_COOLDOWN_MS = 15 * 60 * 1000;

    const pulseLivePlaytimes = async () => {
      const now = Date.now();
      if (now - lastLiveSyncRef.current < LIVE_PULSE_COOLDOWN_MS) return;
      lastLiveSyncRef.current = now;
      try {
        await invoke<number>("sync_live_playtimes");
      } catch (e) {
        // Non-fatal silent background pulse
      }
    };

    const artworkOptimizeTimer = window.setTimeout(() => {
      invoke<number>("optimize_animated_artwork").catch(() => {});
    }, 1000);

    const startupPulseTimer = window.setTimeout(() => {
      pulseLivePlaytimes();
    }, 2500);

    const warmupTimer = window.setTimeout(() => {
      invoke<number>("warmup_active_achievements")
        .then((indexed) => {
          if (indexed > 0) {
            loadHunterStats();
          }
        })
        .catch(() => {});
    }, 3500);

    const handleWindowFocus = () => {
      if (document.visibilityState === "visible") {
        pulseLivePlaytimes();
      }
    };

    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleWindowFocus);

    return () => {
      clearTimeout(artworkOptimizeTimer);
      clearTimeout(startupPulseTimer);
      clearTimeout(warmupTimer);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleWindowFocus);
    };
  }, [isLoading]);

  // 3) Debounced On-Select Stale-While-Revalidate (900ms settle, 30m TTL per game)
  const gamesRef = useRef<Game[]>(games);
  gamesRef.current = games;

  useEffect(() => {
    if (!selectedGameId || isLoading) return;
    const game = gamesRef.current.find((g) => g.id === selectedGameId);
    if (!game) return;

    const src = game.source.toLowerCase();
    if (src !== "steam" && src !== "epic") return;
    if (!game.is_installed && (game.playtime_seconds || 0) === 0) return;

    const REVALIDATE_TTL_MS = 30 * 60 * 1000;
    const lastChecked = revalidatedGamesRef.current.get(game.id) || 0;
    if (Date.now() - lastChecked < REVALIDATE_TTL_MS) return;

    const timer = window.setTimeout(() => {
      revalidatedGamesRef.current.set(game.id, Date.now());
      invoke("sync_game_achievements", { gameId: game.id })
        .then(() => loadHunterStats())
        .catch(() => {});
    }, 900);

    return () => clearTimeout(timer);
  }, [selectedGameId, isLoading]);

  return {
    runningGameIds,
    setRunningGameIds,
    isLaunchingId,
    setIsLaunchingId,
    isWindowFocused
  };
}
