import type { Game, GameTrailer } from "../types/game";

export type TrailerPlaybackMode = "grid_panel" | "fullscreen" | "disabled";

export interface TrailerPlaybackPolicy {
  mode: TrailerPlaybackMode;
  delayMs: number;
}

export function isHlsSource(src: string): boolean {
  return src.includes(".m3u8") || src.includes("hls_264");
}

export function getTrailerPlaybackPolicy(
  configValues: Record<string, unknown>
): TrailerPlaybackPolicy {
  const location = String(configValues.trailer_playback_location ?? "")
    .trim()
    .toLowerCase();
  let mode: TrailerPlaybackMode = "grid_panel";

  if (location === "fullscreen background" || location === "fullscreen") {
    mode = "fullscreen";
  } else if (location === "disabled") {
    mode = "disabled";
  }

  const rawWait = configValues.trailer_playback_wait_seconds;
  const configuredSeconds =
    typeof rawWait === "number" ||
    (typeof rawWait === "string" && rawWait.trim().length > 0)
      ? Number(rawWait)
      : NaN;
  const seconds = Number.isFinite(configuredSeconds)
    ? Math.min(10, Math.max(1, Math.round(configuredSeconds)))
    : 3;

  return { mode, delayMs: seconds * 1000 };
}

export function canPlayTrailerBackground(
  mode: TrailerPlaybackMode,
  isOverlayActive: boolean,
  runningGameId: string | null,
  launchingGameId: string | null
): boolean {
  return mode === "fullscreen" && !isOverlayActive && !runningGameId && !launchingGameId;
}

function isYouTubeUrl(url: string): boolean {
  return /(?:youtube\.com|youtu\.be)/i.test(url);
}

export function getPrimaryGameTrailer(
  game: Pick<Game, "trailers"> | null | undefined
): GameTrailer | null {
  return (
    game?.trailers?.find(
      (trailer) => trailer.url.trim().length > 0 && !isYouTubeUrl(trailer.url)
    ) ?? null
  );
}

export function scheduleTrailerPlayback(
  policy: TrailerPlaybackPolicy,
  gameId: string | null,
  trailer: GameTrailer | null | undefined,
  onPlayback: (gameId: string, trailer: GameTrailer) => void
): () => void {
  if (policy.mode !== "fullscreen" || !gameId || !trailer) {
    return () => {};
  }

  const timer = globalThis.setTimeout(() => {
    onPlayback(gameId, trailer);
  }, policy.delayMs);

  return () => globalThis.clearTimeout(timer);
}
