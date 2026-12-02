import React, { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Clock,
  Calendar,
  Star,
  Type,
  Layers,
  Library,
  CheckCircle2,
  SlidersHorizontal
} from "lucide-react";
import { SortOption, SortDirection, GroupByOption } from "./TopNav";

interface SortDropdownProps {
  sortBy: SortOption;
  onSortByChange: (sort: SortOption) => void;
  sortDirection: SortDirection;
  onToggleSortDirection: () => void;
  onSetSortDirection: (dir: SortDirection) => void;
  groupBy: GroupByOption;
  onGroupByChange: (group: GroupByOption) => void;
  compact?: boolean;
}

type SortLabelKey =
  | "sortDropdown.options.title"
  | "sortDropdown.options.playtime"
  | "sortDropdown.options.lastPlayed"
  | "sortDropdown.options.releaseDate"
  | "sortDropdown.options.rating";
type SortShortLabelKey =
  | "sortDropdown.shortOptions.title"
  | "sortDropdown.shortOptions.playtime"
  | "sortDropdown.shortOptions.lastPlayed"
  | "sortDropdown.shortOptions.releaseDate"
  | "sortDropdown.shortOptions.rating";
type GroupLabelKey =
  | "sortDropdown.groupOptions.none"
  | "sortDropdown.groupOptions.source"
  | "sortDropdown.groupOptions.status"
  | "sortDropdown.groupOptions.firstLetter"
  | "sortDropdown.groupOptions.completionStatus";

const sortOptionsConfig: Array<{
  key: SortOption;
  labelKey: SortLabelKey;
  shortLabelKey: SortShortLabelKey;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: "title",
    labelKey: "sortDropdown.options.title",
    shortLabelKey: "sortDropdown.shortOptions.title",
    icon: Type
  },
  {
    key: "playtime",
    labelKey: "sortDropdown.options.playtime",
    shortLabelKey: "sortDropdown.shortOptions.playtime",
    icon: Clock
  },
  {
    key: "last_played",
    labelKey: "sortDropdown.options.lastPlayed",
    shortLabelKey: "sortDropdown.shortOptions.lastPlayed",
    icon: Calendar
  },
  {
    key: "release_date",
    labelKey: "sortDropdown.options.releaseDate",
    shortLabelKey: "sortDropdown.shortOptions.releaseDate",
    icon: Calendar
  },
  {
    key: "rating",
    labelKey: "sortDropdown.options.rating",
    shortLabelKey: "sortDropdown.shortOptions.rating",
    icon: Star
  }
];

const groupOptionsConfig: Array<{
  key: GroupByOption;
  labelKey: GroupLabelKey;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "none", labelKey: "sortDropdown.groupOptions.none", icon: SlidersHorizontal },
  { key: "source", labelKey: "sortDropdown.groupOptions.source", icon: Library },
  { key: "status", labelKey: "sortDropdown.groupOptions.status", icon: CheckCircle2 },
  { key: "first_letter", labelKey: "sortDropdown.groupOptions.firstLetter", icon: Type },
  { key: "completion_status", labelKey: "sortDropdown.groupOptions.completionStatus", icon: Layers }
];

export const SortDropdown: React.FC<SortDropdownProps> = ({
  sortBy,
  onSortByChange,
  sortDirection,
  onSetSortDirection,
  groupBy,
  onGroupByChange,
  compact = false
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent | PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };

    // Use capture phase so stopPropagation inside other headers or wrappers does not prevent closing
    document.addEventListener("pointerdown", handleClickOutside, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleClickOutside, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const activeSortLabel = sortOptionsConfig.find((o) => o.key === sortBy)?.shortLabelKey;

  return (
    <div className="relative" ref={containerRef}>
      {/* Trigger Button */}
      <button
        type="button"
        data-gamepad-popover-trigger="true"
        onClick={() => setIsOpen((prev) => !prev)}
        title={t("sortDropdown.sortTrigger", {
          label: activeSortLabel ? t(activeSortLabel) : t("sortDropdown.sort")
        })}
        aria-label={t("sortDropdown.sortTrigger", {
          label: activeSortLabel ? t(activeSortLabel) : t("sortDropdown.sort")
        })}
        className={`flex items-center ${compact ? "p-2" : "space-x-2 px-2.5 py-1.5"} rounded-lg border transition-all text-xs cursor-pointer select-none ${
          isOpen
            ? "bg-white/15 text-white border-white/20 shadow-sm"
            : "bg-black/40 hover:bg-white/10 text-zinc-300 hover:text-white border-white/10"
        }`}
      >
        <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400" />
        {!compact && (
          <>
            <span className="font-medium text-xs">
              {t("sortDropdown.sortTrigger", {
                label: activeSortLabel ? t(activeSortLabel) : t("sortDropdown.sort")
              })}
            </span>
            {groupBy !== "none" && (
              <span className="px-1.5 py-0.2 bg-white/10 text-zinc-300 rounded text-[10px] font-mono border border-white/10">
                {t("sortDropdown.grouped")}
              </span>
            )}
            <ChevronDown
              className={`w-3.5 h-3.5 text-zinc-500 transition-transform duration-200 ${
                isOpen ? "rotate-180 text-white" : ""
              }`}
            />
          </>
        )}
      </button>

      {/* Floating Glassmorphic Popover Menu */}
      {isOpen && (
        <div
          data-gamepad-zone="popover"
          className="titlebar-no-drag absolute left-0 top-full mt-2 w-64 theme-panel-surface backdrop-blur-2xl border border-white/10 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-2.5 z-50 text-xs text-zinc-200 animate-in fade-in slide-in-from-top-2 duration-150 select-none space-y-3"
        >
          {/* Section 1: Sort Criteria */}
          <div>
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {t("sortDropdown.sortBy")}
            </div>
            <div className="space-y-0.5">
              {sortOptionsConfig.map((opt) => {
                const Icon = opt.icon;
                const isSelected = sortBy === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onSortByChange(opt.key)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer group ${
                      isSelected
                        ? "bg-white/10 text-white font-semibold"
                        : "text-zinc-300 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-center space-x-2.5">
                      <Icon className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white transition-colors" />
                      <span>{t(opt.labelKey)}</span>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Sort Direction */}
          <div className="pt-2 border-t border-white/10">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              {t("sortDropdown.direction")}
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-black/40 border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => onSetSortDirection("asc")}
                className={`py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  sortDirection === "asc"
                    ? "bg-white/15 text-white font-bold shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t("sortDropdown.ascending")}
              </button>
              <button
                type="button"
                onClick={() => onSetSortDirection("desc")}
                className={`py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  sortDirection === "desc"
                    ? "bg-white/15 text-white font-bold shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t("sortDropdown.descending")}
              </button>
            </div>
          </div>

          {/* Section 3: Grouping Support */}
          <div className="pt-2 border-t border-white/10">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center justify-between">
              <span>{t("sortDropdown.groupLibrary")}</span>
              <Layers className="w-3 h-3 text-zinc-500" />
            </div>
            <div className="space-y-0.5">
              {groupOptionsConfig.map((grp) => {
                const Icon = grp.icon;
                const isSelected = groupBy === grp.key;
                return (
                  <button
                    key={grp.key}
                    type="button"
                    onClick={() => onGroupByChange(grp.key)}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer group ${
                      isSelected
                        ? "bg-white/10 text-white font-semibold"
                        : "text-zinc-300 hover:text-white hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-center space-x-2.5">
                      <Icon className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white transition-colors" />
                      <span>{t(grp.labelKey)}</span>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
