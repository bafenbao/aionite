import { useCallback, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { TFunction } from "i18next";
import { getCurrentWindow } from "../utils/ipc";
import { AppConfig } from "../types/config";
import { Game, GameTrailer } from "../types/game";
import { LibraryIntegration } from "../types/integration";
import { CloudSaveSnapshot, PreLaunchSaveCheck } from "../types/saves";
import type { MutableRef } from "./useAppConfig";
import type { ContextMenuState } from "./useConsoleMode";
import { removeSetting } from "../utils/legacyStorage";

export interface ScanResult {
  count: number;
  installed: number;
  uninstalled: number;
}

export interface FullRefreshProgress {
  current: number;
  total: number;
  phase: string;
  message: string;
  game_title?: string;
}

export interface NewerSavePromptState {
  game: Game;
  actionId?: string;
  snapshot: CloudSaveSnapshot;
}

export interface UseLibraryActionsParams {
  t: TFunction;
  appTRef: MutableRef<TFunction>;
  games: Game[];
  setGames: Dispatch<SetStateAction<Game[]>>;
  selectedGameId: string | null;
  setSelectedGameId: Dispatch<SetStateAction<string | null>>;
  selectedGameIdRef: MutableRef<string | null>;
  handleSelectGame: (gameId: string) => void;
  fetchGamesPaginated: () => Promise<Game[]>;
  filteredGames: Game[];
  allMergedGames: Game[];
  appConfig: AppConfig;
  setAppConfig: Dispatch<SetStateAction<AppConfig>>;
  hydratedGamesRef: MutableRef<Record<string, Game>>;
  setHydratedGames: Dispatch<SetStateAction<Record<string, Game>>>;
  editingGame: Game | null;
  setEditingGame: Dispatch<SetStateAction<Game | null>>;
  setContextMenu: Dispatch<SetStateAction<ContextMenuState | null>>;
  setNewerSavePrompt: Dispatch<SetStateAction<NewerSavePromptState | null>>;
  steamGridDBGame: Game | null;
  trailerGame: Game | null;
  setTrailerGame: Dispatch<SetStateAction<Game | null>>;
  setRunningGameIds: Dispatch<SetStateAction<string[]>>;
  setIsLaunchingId: Dispatch<SetStateAction<string | null>>;
  isConsoleModeRef: MutableRef<boolean>;
  loadHunterStats: () => Promise<void>;
}

export interface UseLibraryActionsResult {
  steamIntegration: LibraryIntegration;
  setSteamIntegration: Dispatch<SetStateAction<LibraryIntegration>>;
  epicIntegration: LibraryIntegration;
  setEpicIntegration: Dispatch<SetStateAction<LibraryIntegration>>;
  isScanning: boolean;
  isScanningEpic: boolean;
  isSyncingMetadata: boolean;
  isFullRefreshing: boolean;
  setIsFullRefreshing: Dispatch<SetStateAction<boolean>>;
  fullRefreshProgress: FullRefreshProgress | null;
  setFullRefreshProgress: Dispatch<SetStateAction<FullRefreshProgress | null>>;
  isFetchingMetaId: string | null;
  refreshingGameIds: string[];
  isAuthenticatingSteam: boolean;
  isAuthenticatingEpic: boolean;
  isSyncingRa: boolean;
  handleScanLibrary: () => Promise<ScanResult>;
  handleClearLibrary: () => Promise<void>;
  handleOpenSteamLogin: () => Promise<void>;
  handleAuthenticateSteamManual: (idOrVanity: string) => Promise<void>;
  handleLogoutSteam: () => Promise<void>;
  handleSaveSteamIntegration: (updated: LibraryIntegration) => Promise<void>;
  handleScanEpicLibrary: () => Promise<ScanResult>;
  handleOpenEpicLogin: () => Promise<void>;
  handleAuthenticateEpicManual: (code: string) => Promise<void>;
  handleLogoutEpic: () => Promise<void>;
  handleSaveEpicIntegration: (updated: LibraryIntegration) => Promise<void>;
  handleInstallGame: (game: Game) => Promise<void>;
  handleLaunchGame: (game: Game, actionId?: string, skipSaveCheck?: boolean) => Promise<void>;
  handleToggleHideGame: (game: Game) => Promise<void>;
  handleUnmergeGame: (game: Game) => void;
  handleMergeGame: (game: Game, targetCandidate: Game) => void;
  handleStopGame: (game: Game) => Promise<void>;
  handleRefreshAll: () => Promise<void>;
  handleSyncRetroAchievements: () => Promise<void>;
  handleRefreshAllLibraries: () => Promise<void>;
  handleRefreshAllMetadata: () => Promise<void>;
  handleRefreshInstalledMetadata: () => Promise<void>;
  handleRefreshLibrary: (provider: string) => Promise<void>;
  handleToggleFavorite: (gameId: string) => Promise<void>;
  handleRemoveGame: (game: Game) => Promise<void>;
  handleFetchMetadata: (gameId: string) => Promise<void>;
  handleRefreshGameLive: (gameId: string) => Promise<void>;
  handleOpenEditGame: (game: Game) => Promise<void>;
  handleSaveGame: (updated: Game) => Promise<void>;
  handleOpenContextMenu: (game: Game, x: number, y: number) => void;
  handleCloseContextMenu: () => void;
  handleApplyArtworkGlobal: (updates: any) => Promise<void>;
  handleSaveTrailersGlobal: (trailers: GameTrailer[]) => Promise<void>;
  handleAddGame: (partialGame: Partial<Game>) => Promise<void>;
  handleReloadGames: () => Promise<void>;
  handleSaveNotes: (gameId: string, notes: string) => Promise<void>;
}

/**
 * Every library-side effectful action: provider scans/refreshes, Steam & Epic auth,
 * install/launch/stop, favorite/hide/merge, metadata fetch, save/remove/edit and the
 * context-menu artwork/trailer plumbing, together with the modals' shared loading flags.
 */
export function useLibraryActions(params: UseLibraryActionsParams): UseLibraryActionsResult {
  const {
    t,
    appTRef,
    games,
    setGames,
    selectedGameId,
    setSelectedGameId,
    selectedGameIdRef,
    handleSelectGame,
    fetchGamesPaginated,
    filteredGames,
    allMergedGames,
    appConfig,
    setAppConfig,
    hydratedGamesRef,
    setHydratedGames,
    editingGame,
    setEditingGame,
    setContextMenu,
    setNewerSavePrompt,
    steamGridDBGame,
    trailerGame,
    setTrailerGame,
    setRunningGameIds,
    setIsLaunchingId,
    isConsoleModeRef,
    loadHunterStats
  } = params;

  const [isScanning, setIsScanning] = useState(false);
  const [isSyncingMetadata, setIsSyncingMetadata] = useState(false);
  const [isFullRefreshing, setIsFullRefreshing] = useState(false);
  const [fullRefreshProgress, setFullRefreshProgress] = useState<FullRefreshProgress | null>(null);
  const [isFetchingMetaId, setIsFetchingMetaId] = useState<string | null>(null);
  const [refreshingGameIds, setRefreshingGameIds] = useState<string[]>([]);

  // Steam Integration state
  const [steamIntegration, setSteamIntegration] = useState<LibraryIntegration>({
    provider: "steam",
    is_authenticated: false,
    import_installed: true,
    import_uninstalled: true,
    sync_playtime: true
  });
  const [isAuthenticatingSteam, setIsAuthenticatingSteam] = useState(false);

  // Epic Games Integration state
  const [epicIntegration, setEpicIntegration] = useState<LibraryIntegration>({
    provider: "epic",
    is_authenticated: false,
    import_installed: true,
    import_uninstalled: true,
    sync_playtime: false
  });
  const [isAuthenticatingEpic, setIsAuthenticatingEpic] = useState(false);
  const [isScanningEpic, setIsScanningEpic] = useState(false);
  const [isSyncingRa, setIsSyncingRa] = useState(false);

  // Scan Steam Library with return count
  const handleScanLibrary = async (): Promise<ScanResult> => {
    try {
      setIsScanning(true);
      const res = await invoke<ScanResult>("scan_steam_library");
      const list = await fetchGamesPaginated();
      setGames(list);
      const integration = await invoke<LibraryIntegration>("get_steam_integration");
      if (integration) setSteamIntegration(integration);

      const currentSelected = selectedGameIdRef.current;
      if (list.length > 0 && (!currentSelected || !list.some((g) => g.id === currentSelected))) {
        const retro = list.find((g) => g.title.toLowerCase().includes("retroarch"));
        const fallbackId = retro ? retro.id : list[0].id;
        handleSelectGame(fallbackId);
      }
      return res;
    } catch (err) {
      console.error("Error scanning Steam library:", err);
      throw err;
    } finally {
      setIsScanning(false);
    }
  };

  // Clear all games from database
  const handleClearLibrary = async () => {
    try {
      await invoke("clear_all_games");
      setGames([]);
      setSelectedGameId(null);
      selectedGameIdRef.current = null;
      try {
        removeSetting("aionite_last_selected_game_id");
      } catch {}
    } catch (err) {
      console.error("Error clearing library:", err);
    }
  };

  // Steam Auth Handlers
  const handleOpenSteamLogin = async () => {
    try {
      setIsAuthenticatingSteam(true);
      await invoke("open_steam_login_window");
    } catch (err) {
      console.error("Failed to open Steam login window:", err);
      alert(appTRef.current("app.errors.steamLogin", { error: String(err) }));
    } finally {
      setIsAuthenticatingSteam(false);
    }
  };

  const handleAuthenticateSteamManual = async (idOrVanity: string) => {
    try {
      setIsAuthenticatingSteam(true);
      const updated = await invoke<LibraryIntegration>("authenticate_steam_account", {
        idOrVanity
      });
      setSteamIntegration(updated);
      await handleScanLibrary();
    } catch (err) {
      console.error("Failed to authenticate Steam:", err);
      alert(appTRef.current("app.errors.steamAuthentication", { error: String(err) }));
    } finally {
      setIsAuthenticatingSteam(false);
    }
  };

  const handleLogoutSteam = async () => {
    try {
      const updated = await invoke<LibraryIntegration>("logout_steam");
      setSteamIntegration(updated);
    } catch (err) {
      console.error("Failed to log out of Steam:", err);
    }
  };

  const handleSaveSteamIntegration = async (updated: LibraryIntegration) => {
    try {
      await invoke("save_steam_integration", { integration: updated });
      setSteamIntegration(updated);
    } catch (err) {
      console.error("Failed to save integration settings:", err);
    }
  };

  // Epic Games Auth & Sync Handlers
  const handleScanEpicLibrary = async (): Promise<ScanResult> => {
    try {
      setIsScanningEpic(true);
      const res = await invoke<ScanResult>("scan_epic_library");
      const list = await fetchGamesPaginated();
      setGames(list);
      const integration = await invoke<LibraryIntegration>("get_epic_integration");
      if (integration) setEpicIntegration(integration);

      const currentSelected = selectedGameIdRef.current;
      if (list.length > 0 && (!currentSelected || !list.some((g) => g.id === currentSelected))) {
        const retro = list.find((g) => g.title.toLowerCase().includes("retroarch"));
        const fallbackId = retro ? retro.id : list[0].id;
        handleSelectGame(fallbackId);
      }
      return res;
    } catch (err) {
      console.error("Error scanning Epic library:", err);
      throw err;
    } finally {
      setIsScanningEpic(false);
    }
  };

  const handleOpenEpicLogin = async () => {
    try {
      setIsAuthenticatingEpic(true);
      await invoke("open_epic_login_window");
    } catch (err) {
      console.error("Failed to open Epic login window:", err);
      alert(appTRef.current("app.errors.epicLogin", { error: String(err) }));
    } finally {
      setIsAuthenticatingEpic(false);
    }
  };

  const handleAuthenticateEpicManual = async (code: string) => {
    try {
      setIsAuthenticatingEpic(true);
      const updated = await invoke<LibraryIntegration>("authenticate_epic_code", { code });
      setEpicIntegration(updated);
      await handleScanEpicLibrary();
    } catch (err) {
      console.error("Failed to authenticate Epic code:", err);
      alert(appTRef.current("app.errors.epicAuthentication", { error: String(err) }));
    } finally {
      setIsAuthenticatingEpic(false);
    }
  };

  const handleLogoutEpic = async () => {
    try {
      const updated = await invoke<LibraryIntegration>("logout_epic");
      setEpicIntegration(updated);
    } catch (err) {
      console.error("Failed to log out of Epic:", err);
    }
  };

  const handleSaveEpicIntegration = async (updated: LibraryIntegration) => {
    try {
      await invoke("save_epic_integration", { integration: updated });
      setEpicIntegration(updated);
    } catch (err) {
      console.error("Failed to save Epic integration settings:", err);
    }
  };

  // Install Game (Delegates to native launcher / store protocol without modifying last_played)
  const handleInstallGame = async (game: Game) => {
    try {
      await invoke("install_game", { gameId: game.id });
    } catch (err: any) {
      console.warn("Could not start installation automatically:", err);
      const msg =
        typeof err === "string"
          ? err
          : err?.message || appTRef.current("app.errors.installationUnavailable");
      alert(msg);
    }
  };

  // Launch Game (Supports default action or custom Dual Launch actionId)
  const handleLaunchGame = async (game: Game, actionId?: string, skipSaveCheck = false) => {
    let target = game;
    // If target game is not installed but has an installed sibling, launch that sibling
    if (!target.is_installed && target.sibling_games && target.sibling_games.length > 0) {
      const installedSib = target.sibling_games.find((s) => s.is_installed);
      if (installedSib) target = installedSib;
    }

    // Guard: Uninstalled games cannot be played; trigger install without touching last_played
    if (!target.is_installed) {
      await handleInstallGame(target);
      return;
    }

    if (!skipSaveCheck && target.cloud_save_enabled) {
      try {
        const preCheck = await invoke<PreLaunchSaveCheck>("check_pre_launch_cloud_save", {
          gameId: target.id
        });
        if (preCheck?.status === "newer_peer_available" && preCheck.latest_snapshot) {
          setNewerSavePrompt({
            game: target,
            actionId,
            snapshot: preCheck.latest_snapshot
          });
          return;
        }
      } catch (saveErr) {
        console.warn("Pre-launch cloud save check failed (continuing launch):", saveErr);
      }
    }

    try {
      const now = new Date();
      const pad = (n: number) => n.toString().padStart(2, "0");
      const nowStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

      handleSelectGame(target.id);
      setIsLaunchingId(target.id);

      // Immediately update last_played so UI and sorting reflect it without delay
      setGames((prev) =>
        prev.map((g) =>
          g.id === target.id ? { ...g, last_played: nowStr, played_on_other_device: false } : g
        )
      );

      const res = await invoke<string>("launch_game", {
        gameId: target.id,
        actionId: actionId || null
      });
      if (res && res.includes(":")) {
        setGames((prev) =>
          prev.map((g) =>
            g.id === target.id ? { ...g, last_played: res, played_on_other_device: false } : g
          )
        );
      }

      // In Desktop Mode, honor the user's minimize-on-launch preference.
      // In Console Mode, stay fullscreen behind the game showing the Launching overlay (0% GPU hibernate once focused away)
      // so the desktop wallpaper is never exposed.
      if (appConfig.minimize_on_game_launch && !isConsoleModeRef.current) {
        try {
          await getCurrentWindow().minimize();
        } catch (e) {}
      }

      // Transition to running state
      setRunningGameIds((prev) => (prev.includes(game.id) ? prev : [...prev, game.id]));

      // Keep launching state active for 2.5s before showing Running state
      setTimeout(() => {
        setIsLaunchingId((current) => (current === game.id ? null : current));
      }, 2500);
    } catch (err) {
      console.error("Failed to launch game:", err);
      setIsLaunchingId(null);
      setRunningGameIds((prev) => prev.filter((id) => id !== game.id));
      alert(appTRef.current("app.errors.launch", { error: String(err) }));
    }
  };

  // Toggle Hide / Unhide Game
  const handleToggleHideGame = async (game: Game) => {
    const newHidden = !game.is_hidden;
    try {
      await invoke("set_game_hidden", { id: game.id, hidden: newHidden });
      setGames((prev) => prev.map((g) => (g.id === game.id ? { ...g, is_hidden: newHidden } : g)));
    } catch (err) {
      console.error("Failed to toggle hide game:", err);
    }
  };

  // Duplicate Merger Actions
  const handleUnmergeGame = (game: Game) => {
    const allIds = [game.id, ...(game.sibling_games || []).map((s) => s.id)];
    const existing = appConfig.unmerged_game_ids || [];
    const nextUnmerged = Array.from(new Set([...existing, ...allIds]));
    const nextCfg: AppConfig = { ...appConfig, unmerged_game_ids: nextUnmerged };
    setAppConfig(nextCfg);
    invoke("save_app_config", { config: nextCfg }).catch(console.error);
  };

  const handleMergeGame = (game: Game, targetCandidate: Game) => {
    const removeIds = new Set([
      game.id,
      ...(game.sibling_games || []).map((s) => s.id),
      targetCandidate.id,
      ...(targetCandidate.sibling_games || []).map((s) => s.id)
    ]);
    const existing = appConfig.unmerged_game_ids || [];
    const nextUnmerged = existing.filter((id) => !removeIds.has(id));
    const nextCfg: AppConfig = {
      ...appConfig,
      merge_duplicates: true,
      unmerged_game_ids: nextUnmerged
    };
    setAppConfig(nextCfg);
    invoke("save_app_config", { config: nextCfg }).catch(console.error);
  };

  // Stop / Exit Running Game
  const handleStopGame = async (game: Game) => {
    try {
      await invoke("stop_game", { gameId: game.id });
      setRunningGameIds((prev) => prev.filter((id) => id !== game.id));
      setIsLaunchingId((curr) => (curr === game.id ? null : curr));
    } catch (err) {
      console.error("Failed to stop game:", err);
    }
  };

  // Refresh All (Does the two below: Refresh All libraries + Refresh All Metadata)
  const handleRefreshAll = async () => {
    try {
      setIsFullRefreshing(true);
      await Promise.allSettled([handleScanLibrary(), handleScanEpicLibrary()]);
      await invoke<number>("sync_all_metadata", { installedOnly: false });
      const list = await fetchGamesPaginated();
      setGames(list);
    } catch (err) {
      console.error("Failed Refresh All:", err);
    } finally {
      setIsFullRefreshing(false);
    }
  };

  // Sync RetroAchievements Library
  const handleSyncRetroAchievements = async () => {
    setIsSyncingRa(true);
    try {
      await invoke("sync_retroachievements");
      const list = await fetchGamesPaginated();
      setGames(list);
    } catch (err: any) {
      console.error("Failed to sync RetroAchievements:", err);
      throw err;
    } finally {
      setIsSyncingRa(false);
    }
  };

  // Refresh All Libraries
  const handleRefreshAllLibraries = async () => {
    try {
      setIsScanning(true);
      await invoke("sync_all_libraries", { playtimeOnly: false });
      const list = await fetchGamesPaginated();
      setGames(list);
    } catch (err) {
      console.error("Failed to refresh all libraries:", err);
      await Promise.allSettled([
        handleScanLibrary(),
        handleScanEpicLibrary(),
        handleSyncRetroAchievements()
      ]);
    } finally {
      setIsScanning(false);
    }
  };

  // Refresh All Metadata (Replaces only empty fields from native stores)
  const handleRefreshAllMetadata = async () => {
    try {
      setIsSyncingMetadata(true);
      await invoke<number>("sync_all_metadata", { installedOnly: false });
      const list = await fetchGamesPaginated();
      setGames(list);
    } catch (err) {
      console.error("Failed to refresh all metadata:", err);
    } finally {
      setIsSyncingMetadata(false);
    }
  };

  // Refresh Installed Metadata (Replaces only empty fields for installed games from native stores)
  const handleRefreshInstalledMetadata = async () => {
    try {
      setIsSyncingMetadata(true);
      await invoke<number>("sync_all_metadata", { installedOnly: true });
      const list = await fetchGamesPaginated();
      setGames(list);
    } catch (err) {
      console.error("Failed to refresh installed metadata:", err);
    } finally {
      setIsSyncingMetadata(false);
    }
  };

  // Refresh Specific Library Provider (Stores, Consoles, RetroAchievements)
  const handleRefreshLibrary = async (provider: string) => {
    const p = provider.toLowerCase();
    if (p === "steam") {
      await handleScanLibrary();
    } else if (p === "epic") {
      await handleScanEpicLibrary();
    } else if (p === "retroachievements") {
      await handleSyncRetroAchievements();
    } else if (p.startsWith("console:")) {
      const consoleId = provider.replace("console:", "");
      try {
        setIsScanning(true);
        await invoke<number>("scan_and_import_console_roms", { consoleId });
        const list = await fetchGamesPaginated();
        setGames(list);
      } catch (err) {
        console.error("Failed to rescan console ROMs:", err);
      } finally {
        setIsScanning(false);
      }
    } else {
      try {
        setIsScanning(true);
        await invoke("scan_provider_library", { provider: p });
        const list = await fetchGamesPaginated();
        setGames(list);
      } catch (err) {
        console.error(`Failed to scan provider '${provider}':`, err);
      } finally {
        setIsScanning(false);
      }
    }
  };

  // Toggle Favorite
  const handleToggleFavorite = async (gameId: string) => {
    try {
      const mergedGroup = filteredGames.find(
        (g) => g.id === gameId || g.sibling_games?.some((s) => s.id === gameId)
      );
      const allIds = mergedGroup
        ? [mergedGroup.id, ...(mergedGroup.sibling_games || []).map((s) => s.id)]
        : [gameId];

      const newState = await invoke<boolean>("toggle_favorite", { gameId });

      // Keep all sibling copies in SQLite synchronized
      for (const id of allIds) {
        if (id !== gameId) {
          invoke("set_game_favorite", { gameId: id, isFavorite: newState }).catch(() => {});
        }
      }

      setGames((prev) =>
        prev.map((g) => (allIds.includes(g.id) ? { ...g, is_favorite: newState } : g))
      );
    } catch (err) {
      console.error("Failed to toggle favorite:", err);
    }
  };

  // Remove Game from Library (Local games)
  const handleRemoveGame = async (game: Game) => {
    const confirmed = window.confirm(
      appTRef.current("app.errors.removeConfirm", { title: game.title })
    );
    if (!confirmed) return;

    try {
      await invoke("delete_game", { gameId: game.id });
      setGames((prev) => prev.filter((g) => g.id !== game.id));
      if (selectedGameId === game.id) {
        setSelectedGameId(null);
      }
      if (editingGame?.id === game.id) {
        setEditingGame(null);
      }
    } catch (err) {
      console.error("Failed to remove game:", err);
      alert(appTRef.current("app.errors.remove", { error: String(err) }));
    }
  };

  // Fetch Steam metadata for game
  const handleFetchMetadata = async (gameId: string) => {
    try {
      setIsFetchingMetaId(gameId);
      const updated = await invoke<Game>("fetch_game_metadata", { gameId });
      setGames((prev) => prev.map((g) => (g.id === gameId ? updated : g)));
      setHydratedGames((prev) => ({ ...prev, [updated.id]: updated }));
    } catch (err) {
      console.error("Failed to fetch metadata:", err);
    } finally {
      setIsFetchingMetaId(null);
    }
  };

  // Refresh live game data (HLTB, Achievements, Store Playtime & Last Played)
  const handleRefreshGameLive = useCallback(async (gameId: string) => {
    try {
      setRefreshingGameIds((prev) => (prev.includes(gameId) ? prev : [...prev, gameId]));
      const updated = await invoke<Game>("refresh_game_live_data", { gameId });
      setGames((prev) => prev.map((g) => (g.id === gameId ? { ...g, ...updated } : g)));
      setHydratedGames((prev) =>
        prev[gameId] ? { ...prev, [gameId]: { ...prev[gameId], ...updated } } : prev
      );
      await loadHunterStats();
    } catch (err) {
      console.error("Failed to refresh game live data:", err);
    } finally {
      setRefreshingGameIds((prev) => prev.filter((id) => id !== gameId));
    }
  }, []);

  // Always hydrate the full SQLite record before opening EditGameModal so lean summary rows
  // can never overwrite description, screenshots, trailers, notes, or play_actions on save.
  const handleOpenEditGame = useCallback(async (game: Game) => {
    try {
      const full =
        hydratedGamesRef.current[game.id] ||
        (await invoke<Game | null>("get_game_by_id", { gameId: game.id }));
      if (full) {
        setHydratedGames((prev) => ({ ...prev, [full.id]: full }));
        setEditingGame({ ...game, ...full });
        return;
      }
    } catch {}
    setEditingGame(game);
  }, []);

  // Save edited game
  const handleSaveGame = async (updated: Game) => {
    try {
      const savedPrimary = (await invoke<Game>("save_game", { game: updated })) || updated;

      // Keep hydrated cache in sync immediately
      setHydratedGames((prev) => ({
        ...prev,
        [savedPrimary.id]: savedPrimary
      }));

      // If this game belongs to a merged multi-platform group, sync shared metadata across its siblings
      const mergedGroup = allMergedGames.find(
        (g) => g.id === savedPrimary.id || g.sibling_games?.some((s) => s.id === savedPrimary.id)
      );

      if (mergedGroup && mergedGroup.sibling_games && mergedGroup.sibling_games.length > 0) {
        const allGroupCopies = [mergedGroup, ...mergedGroup.sibling_games];
        const siblingCopies = allGroupCopies.filter((c) => c.id !== savedPrimary.id);
        const savedSiblings: Record<string, Game> = {};

        for (const sib of siblingCopies) {
          // Hydrate sibling first so sibling-specific play_actions / fields are never lost
          const fullSib =
            hydratedGamesRef.current[sib.id] ||
            (await invoke<Game | null>("get_game_by_id", { gameId: sib.id }).catch(() => null)) ||
            sib;

          const syncedSib: Game = {
            ...fullSib,
            title: savedPrimary.title,
            sorting_title: savedPrimary.sorting_title,
            cover_image: savedPrimary.cover_image,
            background_image: savedPrimary.background_image,
            logo_image: savedPrimary.logo_image,
            icon_image: savedPrimary.icon_image,
            description: savedPrimary.description,
            notes: savedPrimary.notes,
            developer: savedPrimary.developer,
            publisher: savedPrimary.publisher,
            series: savedPrimary.series,
            age_rating: savedPrimary.age_rating,
            release_date: savedPrimary.release_date,
            genres: savedPrimary.genres,
            tags: savedPrimary.tags,
            categories: savedPrimary.categories,
            features: savedPrimary.features,
            critic_score: savedPrimary.critic_score,
            community_score: savedPrimary.community_score,
            user_rating: savedPrimary.user_rating,
            completion_status: savedPrimary.completion_status,
            auto_beaten: savedPrimary.auto_beaten,
            is_favorite: savedPrimary.is_favorite,
            is_hidden: savedPrimary.is_hidden,
            hltb_main: savedPrimary.hltb_main,
            hltb_extra: savedPrimary.hltb_extra,
            hltb_completionist: savedPrimary.hltb_completionist,
            links: savedPrimary.links,
            trailers: savedPrimary.trailers,
            screenshots: savedPrimary.screenshots
            // Individual platform fields (playtime_seconds, last_played, install_directory, executable_path, play_actions, is_installed) are untouched!
          };
          savedSiblings[sib.id] = syncedSib;
          invoke("save_game", { game: syncedSib }).catch((e) =>
            console.warn("Failed to sync sibling metadata in SQLite:", e)
          );
        }

        setHydratedGames((prev) => {
          const next = { ...prev, [savedPrimary.id]: savedPrimary };
          for (const [sid, sGame] of Object.entries(savedSiblings)) {
            if (prev[sid]) next[sid] = sGame;
          }
          return next;
        });

        setGames((prev) =>
          prev.map((g) => {
            if (g.id === savedPrimary.id) return savedPrimary;
            if (savedSiblings[g.id]) return savedSiblings[g.id];
            return g;
          })
        );
      } else {
        setGames((prev) => prev.map((g) => (g.id === savedPrimary.id ? savedPrimary : g)));
      }
    } catch (err) {
      console.error("Failed to save game:", err);
    }
  };

  // Context Menu Handlers
  const handleOpenContextMenu = (game: Game, x: number, y: number) => {
    setContextMenu({ game, x, y });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  const handleApplyArtworkGlobal = async (updates: any) => {
    if (!steamGridDBGame) return;
    try {
      const updated = await invoke<Game>("apply_custom_artwork", {
        gameId: steamGridDBGame.id,
        game_id: steamGridDBGame.id,
        coverImage: updates.coverImage ?? updates.cover_image,
        cover_image: updates.coverImage ?? updates.cover_image,
        backgroundImage: updates.backgroundImage ?? updates.background_image,
        background_image: updates.backgroundImage ?? updates.background_image,
        logoImage: updates.logoImage ?? updates.logo_image,
        logo_image: updates.logoImage ?? updates.logo_image,
        iconImage: updates.iconImage ?? updates.icon_image,
        icon_image: updates.iconImage ?? updates.icon_image
      });
      // Keep sibling artwork in sync
      const mergedGroup = filteredGames.find(
        (g) =>
          g.id === steamGridDBGame.id || g.sibling_games?.some((s) => s.id === steamGridDBGame.id)
      );
      if (mergedGroup && mergedGroup.sibling_games && mergedGroup.sibling_games.length > 0) {
        const allGroupIds = [mergedGroup.id, ...mergedGroup.sibling_games.map((s) => s.id)];
        for (const sid of allGroupIds) {
          if (sid !== updated.id) {
            invoke("apply_custom_artwork", {
              gameId: sid,
              game_id: sid,
              coverImage: updated.cover_image,
              cover_image: updated.cover_image,
              backgroundImage: updated.background_image,
              background_image: updated.background_image,
              logoImage: updated.logo_image,
              logo_image: updated.logo_image,
              iconImage: updated.icon_image,
              icon_image: updated.icon_image
            }).catch(() => {});
          }
        }
        setGames((prev) =>
          prev.map((g) =>
            allGroupIds.includes(g.id)
              ? {
                  ...g,
                  cover_image: updated.cover_image,
                  background_image: updated.background_image,
                  logo_image: updated.logo_image,
                  icon_image: updated.icon_image
                }
              : g
          )
        );
      } else {
        setGames((prev) => prev.map((g) => (g.id === updated.id ? { ...g, ...updated } : g)));
      }
    } catch (err: any) {
      console.error("Failed to apply artwork:", err);
    }
  };

  const handleSaveTrailersGlobal = async (trailers: GameTrailer[]) => {
    if (!trailerGame) return;
    const base =
      hydratedGamesRef.current[trailerGame.id] ||
      (await invoke<Game | null>("get_game_by_id", { gameId: trailerGame.id }).catch(() => null)) ||
      trailerGame;
    const updated = {
      ...base,
      trailers
    };
    await handleSaveGame(updated);
    setTrailerGame(updated);
  };

  // Add manual game
  const handleAddGame = async (partialGame: Partial<Game>) => {
    try {
      const newGame: Game = {
        id: partialGame.id || `manual_${Date.now()}`,
        title: partialGame.title || t("app.untitledGame"),
        source: partialGame.source || "Manual",
        is_installed: true,
        is_favorite: false,
        playtime_seconds: 0,
        platforms: ["Windows", "Linux"],
        genres: partialGame.genres || [],
        features: [],
        links: [],
        screenshots: [],
        ...partialGame
      };
      const saved = await invoke<Game>("save_game", { game: newGame });
      const list = await fetchGamesPaginated();
      setGames(list);
      const targetId =
        saved?.id ||
        (list.find((g) => g.title.toLowerCase() === (newGame.title || "").toLowerCase()) || newGame)
          .id;
      handleSelectGame(targetId);
    } catch (err) {
      console.error("Failed to add manual game:", err);
    }
  };

  const handleReloadGames = async () => {
    try {
      const list = await fetchGamesPaginated();
      setGames(list);
      await loadHunterStats();
    } catch (err) {
      console.error("Failed to reload games:", err);
    }
  };

  // Auto-save user notes (always hydrate full record first so description/trailers/screenshots are preserved)
  const handleSaveNotes = async (gameId: string, notes: string) => {
    const base =
      hydratedGamesRef.current[gameId] ||
      (await invoke<Game | null>("get_game_by_id", { gameId }).catch(() => null)) ||
      games.find((g) => g.id === gameId);
    if (!base) return;
    const updated = { ...base, notes };
    await handleSaveGame(updated);
  };

  return {
    steamIntegration,
    setSteamIntegration,
    epicIntegration,
    setEpicIntegration,
    isScanning,
    isScanningEpic,
    isSyncingMetadata,
    isFullRefreshing,
    setIsFullRefreshing,
    fullRefreshProgress,
    setFullRefreshProgress,
    isFetchingMetaId,
    refreshingGameIds,
    isAuthenticatingSteam,
    isAuthenticatingEpic,
    isSyncingRa,
    handleScanLibrary,
    handleClearLibrary,
    handleOpenSteamLogin,
    handleAuthenticateSteamManual,
    handleLogoutSteam,
    handleSaveSteamIntegration,
    handleScanEpicLibrary,
    handleOpenEpicLogin,
    handleAuthenticateEpicManual,
    handleLogoutEpic,
    handleSaveEpicIntegration,
    handleInstallGame,
    handleLaunchGame,
    handleToggleHideGame,
    handleUnmergeGame,
    handleMergeGame,
    handleStopGame,
    handleRefreshAll,
    handleSyncRetroAchievements,
    handleRefreshAllLibraries,
    handleRefreshAllMetadata,
    handleRefreshInstalledMetadata,
    handleRefreshLibrary,
    handleToggleFavorite,
    handleRemoveGame,
    handleFetchMetadata,
    handleRefreshGameLive,
    handleOpenEditGame,
    handleSaveGame,
    handleOpenContextMenu,
    handleCloseContextMenu,
    handleApplyArtworkGlobal,
    handleSaveTrailersGlobal,
    handleAddGame,
    handleReloadGames,
    handleSaveNotes
  };
}
