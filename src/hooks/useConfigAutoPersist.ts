import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppConfig } from "../types/config";
import {
  ViewMode,
  StatusFilter,
  SortOption,
  SortDirection,
  GroupByOption
} from "../components/TopNav";
import type { MutableRef } from "./useAppConfig";

export interface UseConfigAutoPersistParams {
  isConfigLoadedRef: MutableRef<boolean>;
  isApplyingRemoteConfigRef: MutableRef<boolean>;
  saveConfigTimeoutRef: MutableRef<number | null>;
  setAppConfig: Dispatch<SetStateAction<AppConfig>>;
  selectedGameId: string | null;
  viewMode: ViewMode;
  cardWidth: number;
  gridWidthPercent: number;
  statusFilter: StatusFilter;
  sortBy: SortOption;
  sortDirection: SortDirection;
  groupBy: GroupByOption;
  showFavoritesOnly: boolean;
  selectedGenres: string[];
  selectedDevelopers: string[];
  selectedSources: string[];
}

/**
 * Debounced persistence of session & layout state into the SQLite app config.
 * Suppressed while the initial config load or a remote (cloud-sync) config apply is in flight.
 */
export function useConfigAutoPersist(params: UseConfigAutoPersistParams): void {
  const {
    isConfigLoadedRef,
    isApplyingRemoteConfigRef,
    saveConfigTimeoutRef,
    setAppConfig,
    selectedGameId,
    viewMode,
    cardWidth,
    gridWidthPercent,
    statusFilter,
    sortBy,
    sortDirection,
    groupBy,
    showFavoritesOnly,
    selectedGenres,
    selectedDevelopers,
    selectedSources
  } = params;

  // Auto-persist session & layout state to SQLite config
  useEffect(() => {
    if (!isConfigLoadedRef.current || isApplyingRemoteConfigRef.current) return;

    if (saveConfigTimeoutRef.current) clearTimeout(saveConfigTimeoutRef.current);
    saveConfigTimeoutRef.current = window.setTimeout(() => {
      setAppConfig((prev) => {
        const updated: AppConfig = {
          ...prev,
          last_selected_game_id: selectedGameId,
          view_mode: viewMode,
          card_width: cardWidth,
          grid_width_percent: gridWidthPercent,
          status_filter: statusFilter,
          sort_by: sortBy,
          sort_direction: sortDirection,
          group_by: groupBy,
          show_favorites_only: showFavoritesOnly,
          selected_genres: selectedGenres,
          selected_developers: selectedDevelopers,
          selected_sources: selectedSources
        };
        invoke("save_app_config", { config: updated }).catch((e) =>
          console.warn("Failed to persist app config:", e)
        );
        return updated;
      });
    }, 500);

    return () => {
      if (saveConfigTimeoutRef.current) clearTimeout(saveConfigTimeoutRef.current);
    };
  }, [
    selectedGameId,
    viewMode,
    cardWidth,
    gridWidthPercent,
    statusFilter,
    sortBy,
    sortDirection,
    groupBy,
    showFavoritesOnly,
    selectedGenres,
    selectedDevelopers,
    selectedSources
  ]);
}
