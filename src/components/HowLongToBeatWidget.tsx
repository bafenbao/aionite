import React from "react";
import { Clock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { TFunction } from "i18next";
import type { DetailsLayoutMode } from "../utils/detailsLayout";

interface HowLongToBeatWidgetProps {
  mainStoryHours?: number;
  mainExtraHours?: number;
  completionistHours?: number;
  isLoading?: boolean;
  layoutMode?: DetailsLayoutMode;
}

function formatHours(h: number | undefined, t: TFunction): string {
  if (h === undefined || h === null || h <= 0) return "—";
  const hours = Math.floor(h);
  const mins = Math.round((h - hours) * 60);
  return `${t("howLongToBeat.hours", { count: hours })} ${t("howLongToBeat.minutes", { count: mins })}`;
}

export const HowLongToBeatWidget: React.FC<HowLongToBeatWidgetProps> = ({
  mainStoryHours,
  mainExtraHours,
  completionistHours,
  isLoading,
  layoutMode = "wide"
}) => {
  const { t } = useTranslation();
  const main = mainStoryHours || 0;
  const extra = mainExtraHours || 0;
  const complete = completionistHours || 0;

  // Compute proportion percentages for the segmented bar
  const total = Math.max(1, complete || (extra > 0 ? extra : main > 0 ? main : 1));
  const mainPct = Math.min(100, Math.max(15, (main / total) * 100));
  const extraPct = Math.min(100 - mainPct, Math.max(15, ((extra - main) / total) * 100));
  const completePct = Math.max(15, 100 - mainPct - extraPct);

  const metrics = [
    {
      key: "main",
      label: t("howLongToBeat.mainStory"),
      value: formatHours(mainStoryHours, t),
      color: "bg-cyan-400"
    },
    {
      key: "extra",
      label: t("howLongToBeat.mainExtra"),
      value: formatHours(mainExtraHours, t),
      color: "bg-blue-600"
    },
    {
      key: "complete",
      label: t("howLongToBeat.completionist"),
      value: formatHours(completionistHours, t),
      color: "bg-emerald-500"
    }
  ];

  return (
    <div className="game-details-hltb-widget isolated-widget bg-black/25 border border-white/10 rounded-xl p-4 shadow-xl space-y-3 select-none">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
          <span>{t("howLongToBeat.title")}</span>
        </h3>
        {isLoading && (
          <span className="text-[10px] theme-accent-text animate-pulse flex items-center space-x-1">
            <Clock className="w-3 h-3 animate-spin" />
            <span>{t("howLongToBeat.fetching")}</span>
          </span>
        )}
      </div>

      {/* Segmented Timeline Progress Bar */}
      <div className="h-2.5 w-full bg-black/60 rounded-full overflow-hidden flex border border-white/10 shadow-inner">
        <div
          style={{ width: `${mainPct}%` }}
          className="bg-cyan-400 transition-all duration-500 rounded-l-full shadow-sm"
          title={t("howLongToBeat.mainStoryTitle", { duration: formatHours(mainStoryHours, t) })}
        />
        <div
          style={{ width: `${extraPct}%` }}
          className="bg-blue-600 transition-all duration-500 shadow-sm"
          title={t("howLongToBeat.mainExtraTitle", { duration: formatHours(mainExtraHours, t) })}
        />
        <div
          style={{ width: `${completePct}%` }}
          className="bg-emerald-500 transition-all duration-500 rounded-r-full shadow-sm"
          title={t("howLongToBeat.completionistTitle", {
            duration: formatHours(completionistHours, t)
          })}
        />
      </div>

      {layoutMode === "wide" ? (
        <div className="grid grid-cols-3 gap-2.5 pt-0.5 text-center">
          {metrics.map((metric) => (
            <div
              key={metric.key}
              className="bg-black/30 border border-white/15 rounded-xl py-2.5 px-1.5 transition-colors hover:border-white/25"
            >
              <div className="text-[10px] text-slate-400 font-medium">{metric.label}</div>
              <div className="mt-0.5 whitespace-nowrap font-mono text-xs font-bold text-white">
                {metric.value}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2 pt-0.5">
          {metrics.map((metric) => (
            <div
              key={metric.key}
              className="game-details-hltb-metric flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2 text-[11px] text-slate-300">
                <span className={`h-2 w-2 shrink-0 rounded-full ${metric.color}`} />
                <span className="truncate">{metric.label}</span>
              </div>
              <span className="shrink-0 whitespace-nowrap font-mono text-xs font-bold text-white">
                {metric.value}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
