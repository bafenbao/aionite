import { useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import {
  ViewMode,
  StatusFilter,
  SortOption,
  SortDirection,
  GroupByOption
} from "../components/TopNav";
import { Game } from "../types/game";
import { readSetting, writeSetting } from "../utils/legacyStorage";

export interface CountBucket {
  name: string;
  count: number;
}

export interface UseLibraryFiltersResult {
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  viewMode: ViewMode;
  setViewMode: Dispatch<SetStateAction<ViewMode>>;
  showFavoritesOnly: boolean;
  setShowFavoritesOnly: Dispatch<SetStateAction<boolean>>;
  statusFilter: StatusFilter;
  setStatusFilter: Dispatch<SetStateAction<StatusFilter>>;
  sortBy: SortOption;
  setSortBy: Dispatch<SetStateAction<SortOption>>;
  sortDirection: SortDirection;
  setSortDirection: Dispatch<SetStateAction<SortDirection>>;
  groupBy: GroupByOption;
  setGroupBy: Dispatch<SetStateAction<GroupByOption>>;
  handleGroupByChange: (newGroup: GroupByOption) => void;
  selectedGenres: string[];
  setSelectedGenres: Dispatch<SetStateAction<string[]>>;
  selectedDevelopers: string[];
  setSelectedDevelopers: Dispatch<SetStateAction<string[]>>;
  selectedSources: string[];
  setSelectedSources: Dispatch<SetStateAction<string[]>>;
  showHiddenGames: boolean;
  setShowHiddenGames: Dispatch<SetStateAction<boolean>>;
  showHiddenOnly: boolean;
  setShowHiddenOnly: Dispatch<SetStateAction<boolean>>;
  handleToggleShowHidden: () => void;
  handleToggleHiddenOnly: () => void;
  handleToggleGenre: (genre: string) => void;
  handleToggleDeveloper: (dev: string) => void;
  handleToggleSource: (src: string) => void;
  handleResetFilters: () => void;
  activeFilterCount: number;
  totalCount: number;
  installedCount: number;
  uninstalledCount: number;
  favoritesCount: number;
  hiddenGamesCount: number;
  availableGenres: CountBucket[];
  availableDevelopers: CountBucket[];
  availableSources: CountBucket[];
}

/**
 * Owns every library filter/sort/view control plus the derived badge counts and the
 * genre / developer / source aggregations the filter menus render.
 */
export function useLibraryFilters(games: Game[]): UseLibraryFiltersResult {
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("playtime");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [groupBy, setGroupBy] = useState<GroupByOption>(() => {
    const saved = readSetting("aionite_group_by");
    return (saved as GroupByOption) || "none";
  });

  const handleGroupByChange = (newGroup: GroupByOption) => {
    setGroupBy(newGroup);
    writeSetting("aionite_group_by", newGroup);
  };

  // Advanced Filters state (Tags, Developers, Libraries)
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedDevelopers, setSelectedDevelopers] = useState<string[]>([]);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [showHiddenGames, setShowHiddenGames] = useState(() => {
    return readSetting("aionite_show_hidden") === "true";
  });
  const [showHiddenOnly, setShowHiddenOnly] = useState(false);

  const handleToggleShowHidden = () => {
    setShowHiddenGames((prev) => {
      const next = !prev;
      writeSetting("aionite_show_hidden", String(next));
      return next;
    });
  };

  const handleToggleHiddenOnly = () => {
    setShowHiddenOnly((prev) => !prev);
  };

  // Calculate counts for badges and filters
  const totalCount = games.length;
  const installedCount = useMemo(() => games.filter((g) => g.is_installed).length, [games]);
  const uninstalledCount = useMemo(() => games.filter((g) => !g.is_installed).length, [games]);
  const favoritesCount = useMemo(() => games.filter((g) => g.is_favorite).length, [games]);
  const hiddenGamesCount = useMemo(() => games.filter((g) => g.is_hidden).length, [games]);

  // Aggregate available Genres / Tags with counts
  const availableGenres = useMemo(() => {
    const counts: Record<string, number> = {};
    games.forEach((g) => {
      g.genres.forEach((genre) => {
        const trimmed = genre.trim();
        if (trimmed) counts[trimmed] = (counts[trimmed] || 0) + 1;
      });
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [games]);

  // Aggregate available Developers with counts
  const availableDevelopers = useMemo(() => {
    const counts: Record<string, number> = {};
    games.forEach((g) => {
      const dev = g.developer?.trim();
      if (dev) counts[dev] = (counts[dev] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [games]);

  // Aggregate available Sources / Libraries with counts
  const availableSources = useMemo(() => {
    const counts: Record<string, number> = {};
    games.forEach((g) => {
      const src = g.source?.trim() || "Manual";
      counts[src] = (counts[src] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [games]);

  const handleToggleGenre = (genre: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const handleToggleDeveloper = (dev: string) => {
    setSelectedDevelopers((prev) =>
      prev.includes(dev) ? prev.filter((d) => d !== dev) : [...prev, dev]
    );
  };

  const handleToggleSource = (src: string) => {
    setSelectedSources((prev) =>
      prev.includes(src) ? prev.filter((s) => s !== src) : [...prev, src]
    );
  };

  const handleResetFilters = () => {
    setShowFavoritesOnly(false);
    setShowHiddenOnly(false);
    setSelectedGenres([]);
    setSelectedDevelopers([]);
    setSelectedSources([]);
  };

  const activeFilterCount = useMemo(() => {
    return (
      (showFavoritesOnly ? 1 : 0) +
      (showHiddenOnly ? 1 : 0) +
      selectedGenres.length +
      selectedDevelopers.length +
      selectedSources.length
    );
  }, [showFavoritesOnly, showHiddenOnly, selectedGenres, selectedDevelopers, selectedSources]);

  return {
    searchQuery,
    setSearchQuery,
    viewMode,
    setViewMode,
    showFavoritesOnly,
    setShowFavoritesOnly,
    statusFilter,
    setStatusFilter,
    sortBy,
    setSortBy,
    sortDirection,
    setSortDirection,
    groupBy,
    setGroupBy,
    handleGroupByChange,
    selectedGenres,
    setSelectedGenres,
    selectedDevelopers,
    setSelectedDevelopers,
    selectedSources,
    setSelectedSources,
    showHiddenGames,
    setShowHiddenGames,
    showHiddenOnly,
    setShowHiddenOnly,
    handleToggleShowHidden,
    handleToggleHiddenOnly,
    handleToggleGenre,
    handleToggleDeveloper,
    handleToggleSource,
    handleResetFilters,
    activeFilterCount,
    totalCount,
    installedCount,
    uninstalledCount,
    favoritesCount,
    hiddenGamesCount,
    availableGenres,
    availableDevelopers,
    availableSources
  };
}
