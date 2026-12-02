import React, { useState, useRef, useLayoutEffect } from "react";
import { useTranslation } from "react-i18next";
import { WindowControls } from "./WindowControls";
import { FilterPopover, FilterItem } from "./FilterPopover";
import { SortDropdown } from "./SortDropdown";
import { UpdateCheckResult } from "../types/update";
import { getTopNavDensity, type TopNavDensity } from "../utils/topNavLayout";
import {
  Search,
  LayoutGrid,
  Columns2,
  List,
  Settings,
  X,
  ChevronDown,
  Trophy,
  Eye,
  EyeOff,
  Star
} from "lucide-react";

export type ViewMode = "split" | "grid" | "list";
export type SortOption = "title" | "playtime" | "last_played" | "release_date" | "rating";
export type SortDirection = "asc" | "desc";
export type StatusFilter = "all" | "installed" | "uninstalled";
export type GroupByOption = "none" | "source" | "status" | "first_letter" | "completion_status";

interface TopNavProps {
  onToggleDrawer: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  viewMode: ViewMode;
  onViewModeChange: (m: ViewMode) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (s: StatusFilter) => void;
  // Advanced filters
  showFavoritesOnly: boolean;
  onToggleFavoritesOnly: () => void;
  favoritesCount: number;
  showHiddenGames?: boolean;
  onToggleShowHidden?: () => void;
  showHiddenOnly?: boolean;
  onToggleHiddenOnly?: () => void;
  hiddenGamesCount?: number;
  availableGenres: FilterItem[];
  selectedGenres: string[];
  onToggleGenre: (genre: string) => void;
  availableDevelopers: FilterItem[];
  selectedDevelopers: string[];
  onToggleDeveloper: (dev: string) => void;
  availableSources: FilterItem[];
  selectedSources: string[];
  onToggleSource: (source: string) => void;
  onResetFilters: () => void;
  activeFilterCount: number;
  // Sorting & App controls
  sortBy: SortOption;
  onSortByChange: (s: SortOption) => void;
  sortDirection: SortDirection;
  onToggleSortDirection: () => void;
  groupBy: GroupByOption;
  onGroupByChange: (g: GroupByOption) => void;
  onOpenSettings: (tab?: string) => void;
  availableUpdate?: UpdateCheckResult | null;
  onOpenAchievementHub?: () => void;
  hunterLevel?: number;
  hunterScore?: number;
  totalCount: number;
  installedCount: number;
  uninstalledCount: number;
}

export const TopNav: React.FC<TopNavProps> = ({
  onToggleDrawer,
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  statusFilter,
  onStatusFilterChange,
  showFavoritesOnly,
  onToggleFavoritesOnly,
  favoritesCount,
  showHiddenGames = false,
  onToggleShowHidden,
  showHiddenOnly = false,
  onToggleHiddenOnly,
  hiddenGamesCount = 0,
  availableGenres,
  selectedGenres,
  onToggleGenre,
  availableDevelopers,
  selectedDevelopers,
  onToggleDeveloper,
  availableSources,
  selectedSources,
  onToggleSource,
  onResetFilters,
  activeFilterCount,
  sortBy,
  onSortByChange,
  sortDirection,
  onToggleSortDirection,
  groupBy,
  onGroupByChange,
  onOpenSettings,
  availableUpdate,
  onOpenAchievementHub,
  hunterLevel,
  hunterScore,
  totalCount,
  installedCount,
  uninstalledCount
}) => {
  const { t } = useTranslation();
  const [isFilterPopoverOpen, setIsFilterPopoverOpen] = useState(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [density, setDensity] = useState<TopNavDensity>("full");
  const filterContainerRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const element = navRef.current;
    if (!element) return;

    const updateDensity = (width: number) => {
      const nextDensity = getTopNavDensity(width);
      setDensity((current) => (current === nextDensity ? current : nextDensity));
    };

    updateDensity(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) updateDensity(entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width);
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return (
    <header
      ref={navRef}
      data-theme-part="top-nav"
      data-gamepad-zone="top-nav"
      data-tauri-drag-region
      data-density={density}
      className={`titlebar-drag-region h-14 bg-black/25 backdrop-blur-xl border-b border-white/10 flex items-center justify-between select-none z-30 shadow-lg ${
        density === "compact" ? "px-3 gap-2" : "px-4 gap-3"
      }`}
    >
      {/* Top Left: OpenPlay Menu, Filters, Sort, Search */}
      <div
        className={`titlebar-no-drag flex items-center ${
          density === "compact" ? "shrink-0 min-w-0 gap-2" : "space-x-3 shrink-0"
        }`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          onClick={onToggleDrawer}
          data-theme-part="nav-brand"
          title={t("topNav.openMenu")}
          className="flex items-center space-x-2 px-2.5 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-slate-200 hover:text-white transition-all group shadow-sm cursor-pointer"
        >
          <img
            src="/OpenPlayIcon.svg"
            alt={t("topNav.brandAlt")}
            className="w-4 h-4 invert group-hover:scale-110 transition-transform filter drop-shadow-[0_0_6px_rgba(168,85,247,0.4)]"
          />
          <span
            className={`font-bold text-xs tracking-wider uppercase text-white ${density === "compact" ? "hidden" : "hidden sm:inline"}`}
          >
            {t("app.title")}
          </span>
        </button>

        {/* 1. Filters (All / Installed / Uninstalled / Down Arrow dropdown) */}
        <div ref={filterContainerRef} data-theme-part="nav-filters" className="relative">
          <div className="flex items-center bg-black/40 rounded-lg p-0.5 border border-white/10 text-xs">
            <button
              onClick={() => onStatusFilterChange("all")}
              className={`px-2.5 py-1 rounded-md transition-all font-medium text-xs cursor-pointer ${
                statusFilter === "all"
                  ? "bg-white/15 text-white shadow-sm font-bold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {t("topNav.all")}{" "}
              <span
                className={`opacity-70 text-[10px] ${density === "compact" ? "hidden" : "inline"}`}
              >
                ({totalCount})
              </span>
            </button>

            <button
              onClick={() => onStatusFilterChange("installed")}
              className={`px-2.5 py-1 rounded-md transition-all font-medium text-xs cursor-pointer ${
                statusFilter === "installed"
                  ? "bg-white/15 text-white shadow-sm font-bold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {t("topNav.installed")}{" "}
              <span
                className={`opacity-70 text-[10px] ${density === "compact" ? "hidden" : "inline"}`}
              >
                ({installedCount})
              </span>
            </button>

            <button
              onClick={() => onStatusFilterChange("uninstalled")}
              className={`px-2.5 py-1 rounded-md transition-all font-medium text-xs cursor-pointer ${
                statusFilter === "uninstalled"
                  ? "bg-white/15 text-white shadow-sm font-bold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {t("topNav.uninstalled")}{" "}
              <span
                className={`opacity-70 text-[10px] ${density === "compact" ? "hidden" : "inline"}`}
              >
                ({uninstalledCount})
              </span>
            </button>

            {/* Down Arrow: Advanced Filter Dropdown Access with subtle active indicator */}
            <button
              data-gamepad-popover-trigger="true"
              onClick={() => setIsFilterPopoverOpen((prev) => !prev)}
              title={
                activeFilterCount > 0
                  ? t(activeFilterCount === 1 ? "topNav.activeFilter" : "topNav.activeFilters", {
                      count: activeFilterCount
                    })
                  : t("topNav.advancedFilters")
              }
              className={`relative px-2 py-1.5 rounded-md transition-all flex items-center justify-center cursor-pointer ${
                isFilterPopoverOpen
                  ? "bg-white/20 text-white shadow-sm font-bold border border-white/25"
                  : "text-slate-400 hover:text-slate-200 hover:bg-white/5"
              }`}
            >
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  isFilterPopoverOpen ? "rotate-180 text-white" : ""
                }`}
              />
              {/* Small white circle in the down arrow's top right corner indicating active filters */}
              {activeFilterCount > 0 && (
                <span
                  className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-white shadow-[0_0_5px_rgba(255,255,255,0.9)] ring-1 ring-black/80"
                  title={t("topNav.activeFilterHint", { count: activeFilterCount })}
                />
              )}
            </button>

            {/* Active Favorites Indicator Pill */}
            {showFavoritesOnly && (
              <button
                onClick={onToggleFavoritesOnly}
                title={t("topNav.favoritesOnlyHint")}
                className="ml-1 px-2 py-0.5 rounded-md border font-bold text-[10px] tracking-wider uppercase flex items-center space-x-1 cursor-pointer transition-all shadow-sm bg-amber-500/20 border-amber-500/40 text-amber-300 hover:bg-amber-500/30"
              >
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                <span>{t("topNav.favoritesPill", { count: favoritesCount })}</span>
                <X className="w-2.5 h-2.5 ml-0.5 opacity-70 hover:opacity-100" />
              </button>
            )}

            {/* Active Hidden Games Indicator Pill */}
            {showHiddenOnly ? (
              <button
                onClick={onToggleHiddenOnly}
                title={t("topNav.hiddenOnlyHint")}
                className="ml-1 px-2 py-0.5 rounded-md border font-bold text-[10px] tracking-wider uppercase flex items-center space-x-1 cursor-pointer transition-all shadow-sm"
                style={{
                  backgroundColor:
                    "color-mix(in srgb, var(--app-accent-color, #783efe) 22%, transparent)",
                  borderColor:
                    "color-mix(in srgb, var(--app-accent-color, #783efe) 45%, transparent)",
                  color: "var(--app-accent-color, #783efe)"
                }}
              >
                <EyeOff className="w-3 h-3" />
                <span>{t("topNav.hiddenOnlyPill", { count: hiddenGamesCount })}</span>
                <X className="w-2.5 h-2.5 ml-0.5 opacity-70 hover:opacity-100" />
              </button>
            ) : showHiddenGames ? (
              <button
                onClick={onToggleShowHidden}
                title={t("topNav.hiddenVisibleHint")}
                className="ml-1 px-2 py-0.5 rounded-md border font-bold text-[10px] tracking-wider uppercase flex items-center space-x-1 cursor-pointer transition-all"
                style={{
                  backgroundColor:
                    "color-mix(in srgb, var(--app-accent-color, #783efe) 20%, transparent)",
                  borderColor:
                    "color-mix(in srgb, var(--app-accent-color, #783efe) 40%, transparent)",
                  color: "var(--app-accent-color, #783efe)"
                }}
              >
                <Eye className="w-3 h-3" />
                <span>{t("topNav.hiddenPill", { count: hiddenGamesCount })}</span>
              </button>
            ) : null}
          </div>

          {/* Filter Popover Panel */}
          <FilterPopover
            isOpen={isFilterPopoverOpen}
            onClose={() => setIsFilterPopoverOpen(false)}
            containerRef={filterContainerRef}
            showFavoritesOnly={showFavoritesOnly}
            onToggleFavoritesOnly={onToggleFavoritesOnly}
            favoritesCount={favoritesCount}
            showHiddenGames={showHiddenGames}
            onToggleShowHidden={onToggleShowHidden}
            showHiddenOnly={showHiddenOnly}
            onToggleHiddenOnly={onToggleHiddenOnly}
            hiddenGamesCount={hiddenGamesCount}
            availableGenres={availableGenres}
            selectedGenres={selectedGenres}
            onToggleGenre={onToggleGenre}
            availableDevelopers={availableDevelopers}
            selectedDevelopers={selectedDevelopers}
            onToggleDeveloper={onToggleDeveloper}
            availableSources={availableSources}
            selectedSources={selectedSources}
            onToggleSource={onToggleSource}
            onResetFilters={onResetFilters}
            activeFilterCount={activeFilterCount}
          />
        </div>

        {/* 2. Sort & Group Dropdown */}
        <SortDropdown
          compact={density === "compact"}
          sortBy={sortBy}
          onSortByChange={onSortByChange}
          sortDirection={sortDirection}
          onToggleSortDirection={onToggleSortDirection}
          onSetSortDirection={(dir) => {
            if (dir !== sortDirection) onToggleSortDirection();
          }}
          groupBy={groupBy}
          onGroupByChange={onGroupByChange}
        />

        {/* 3. Search Input Box */}
        <div data-theme-part="nav-search" className="relative shrink-0">
          {density === "compact" && !isSearchExpanded ? (
            <button
              type="button"
              data-gamepad-search-trigger="true"
              onClick={() => setIsSearchExpanded(true)}
              title={t("topNav.searchAria")}
              aria-label={t("topNav.searchAria")}
              className="p-2 rounded-lg bg-black/40 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
          ) : (
            <>
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-gamepad-search-input="true"
                data-gamepad-live-input="true"
                aria-label={t("topNav.searchAria")}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && density === "compact") {
                    setIsSearchExpanded(false);
                    e.currentTarget.blur();
                  }
                }}
                placeholder={t("topNav.searchPlaceholder")}
                autoFocus={density === "compact"}
                className={`${density === "compact" ? "w-36 pl-8 pr-14" : "w-40 md:w-52 pl-8 pr-8"} py-1.5 text-xs bg-black/40 text-slate-100 border border-white/10 rounded-full focus:outline-none focus:border-white/30 focus:ring-1 focus:ring-white/20 placeholder-slate-500 transition-all font-sans`}
              />
              {searchQuery && (
                <button
                  onClick={() => onSearchChange("")}
                  title={t("topNav.clearSearch")}
                  className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer ${density === "compact" ? "right-7" : "right-2.5"}`}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
              {density === "compact" && (
                <button
                  type="button"
                  onClick={() => setIsSearchExpanded(false)}
                  title={t("topNav.collapseSearch")}
                  aria-label={t("topNav.collapseSearch")}
                  className="absolute right-1 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Draggable Center Window Area */}
      <div data-tauri-drag-region className="flex-1 h-full min-w-8 cursor-default" />

      {/* Right: View Mode Toggle, Settings & Windows Controls */}
      <div
        data-theme-part="nav-controls"
        className="titlebar-no-drag flex items-center space-x-2 shrink-0"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Subtle Update Available Pill */}
        {availableUpdate?.is_update_available && (
          <button
            onClick={() => onOpenSettings("about")}
            title={t("topNav.updateAvailable", { version: availableUpdate.latest_version })}
            className={`flex items-center justify-center ${density === "compact" ? "p-2" : "space-x-1.5 px-2.5 py-1.5"} rounded-lg border text-xs font-bold cursor-pointer transition-all shadow-xs hover:scale-102 active:scale-98 animate-in fade-in`}
            style={{
              backgroundColor:
                "color-mix(in srgb, var(--app-accent-color, #783efe) 18%, transparent)",
              borderColor: "color-mix(in srgb, var(--app-accent-color, #783efe) 45%, transparent)",
              color: "white"
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span
              className={`text-[11px] font-bold tracking-tight ${density === "compact" ? "hidden" : ""}`}
            >
              {t("topNav.updatePill", { version: availableUpdate.latest_version })}
            </span>
          </button>
        )}

        {/* Achievement Hunter Button */}
        {onOpenAchievementHub && (
          <button
            onClick={onOpenAchievementHub}
            title={t("topNav.achievementHub")}
            className={`flex items-center ${density === "compact" ? "p-2" : "space-x-1.5 px-2.5 py-1.5"} rounded-lg bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 border border-amber-400/30 transition-all cursor-pointer text-xs font-bold shadow-xs group`}
          >
            <Trophy className="w-3.5 h-3.5 text-amber-400 group-hover:scale-110 transition-transform shrink-0" />
            <span
              className={`leading-none flex items-center ${density === "compact" ? "hidden" : ""}`}
            >
              {t("topNav.level", { level: hunterLevel || 1 })}
            </span>
            <span
              className={`text-[10px] text-amber-200/70 font-mono font-normal leading-none flex items-center pt-[1.5px] ${density === "compact" ? "hidden" : ""}`}
            >
              {t("topNav.points", { points: hunterScore ? hunterScore.toLocaleString() : 0 })}
            </span>
          </button>
        )}

        {/* View Mode Switcher */}
        <div className="flex items-center bg-black/40 rounded-lg p-0.5 border border-white/10">
          <button
            onClick={() => onViewModeChange("split")}
            title={t("topNav.splitView")}
            className={`p-1.5 rounded-md transition-all cursor-pointer ${
              viewMode === "split"
                ? "bg-white/15 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Columns2 className="w-4 h-4" />
          </button>

          <button
            onClick={() => onViewModeChange("grid")}
            title={t("topNav.gridView")}
            className={`p-1.5 rounded-md transition-all cursor-pointer ${
              viewMode === "grid"
                ? "bg-white/15 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>

          <button
            onClick={() => onViewModeChange("list")}
            title={t("topNav.listView")}
            className={`p-1.5 rounded-md transition-all cursor-pointer ${
              viewMode === "list"
                ? "bg-white/15 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <List className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Button */}
        <button
          onClick={() => onOpenSettings()}
          title={t("topNav.settings")}
          className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* Subtle Glass Divider */}
        <div className={`h-5 w-px bg-white/15 mx-1 ${density === "compact" ? "hidden" : ""}`} />

        {/* Windows Caption Controls */}
        <WindowControls className="top-nav-window-controls" />
      </div>
    </header>
  );
};
