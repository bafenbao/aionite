import React from "react";
import { Trans, useTranslation } from "react-i18next";
import { TFunction } from "i18next";
import { Game } from "../types/game";
import { resolveGridCoverSrc } from "../utils/image";
import { getNextBeatenPromptHours } from "../utils/completionStatus";
import { ShieldCheck, Check, Clock, X, Sparkles } from "lucide-react";
import { PlatformIcon } from "./icons/PlatformIcons";

function formatStoryPlaytime(seconds: number, t: TFunction): string {
  if (!seconds || seconds <= 0) return t("storyBeaten.playtimeNever");

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return minutes > 0
      ? t("storyBeaten.playtimeHoursMinutes", { hours, minutes })
      : t("storyBeaten.playtimeHours", { hours });
  }
  return t("storyBeaten.playtimeMinutes", { count: minutes });
}

interface StoryBeatenModalProps {
  game: Game;
  isOpen: boolean;
  onClose: () => void;
  onConfirmBeaten: () => void;
  onSnooze: () => void;
  onDisablePrompts?: () => void;
}

export const StoryBeatenModal: React.FC<StoryBeatenModalProps> = ({
  game,
  isOpen,
  onClose,
  onConfirmBeaten,
  onSnooze,
  onDisablePrompts
}) => {
  const { t } = useTranslation();

  if (!isOpen) return null;

  const coverSrc = resolveGridCoverSrc(game.cover_image);
  const nextHours = getNextBeatenPromptHours(game);
  const playtimeStr = formatStoryPlaytime(game.playtime_seconds, t);
  const hasHltb = !!(game.hltb_main && game.hltb_main > 0);

  return (
    <div
      data-theme-part="story-beaten-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 theme-modal-backdrop animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        data-theme-part="modal-container"
        data-gamepad-zone="modal"
        className="w-full max-w-md theme-modal-container rounded-3xl p-6 relative animate-in zoom-in-95 duration-150 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Subtle Background Glow Accent */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />
        <div
          className="absolute -bottom-24 -left-24 w-48 h-48 rounded-full blur-3xl pointer-events-none opacity-20"
          style={{ backgroundColor: "var(--app-accent-color, #783efe)" }}
        />

        {/* Close Button */}
        <button
          onClick={onClose}
          data-gamepad-close="true"
          className="absolute top-4 right-4 p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          title={t("storyBeaten.closeAskLater")}
          aria-label={t("storyBeaten.closeAskLater")}
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header with Game artwork & Title */}
        <div className="flex items-center space-x-3.5 mb-5">
          <div className="w-12 h-16 rounded-lg overflow-hidden bg-zinc-800/80 border border-white/10 shrink-0 shadow-md flex items-center justify-center">
            {coverSrc ? (
              <img src={coverSrc} alt={game.title} className="w-full h-full object-cover" />
            ) : (
              <PlatformIcon
                platform={game.platforms?.[0] || game.source}
                className="w-6 h-6 text-zinc-500"
              />
            )}
          </div>
          <div className="min-w-0 pr-6">
            <div className="flex items-center space-x-1.5 text-emerald-400 text-xs font-bold tracking-wide uppercase">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t("storyBeaten.checkpoint")}</span>
            </div>
            <h2 className="text-lg font-black text-white truncate leading-tight mt-0.5">
              {game.title}
            </h2>
            <div className="text-xs text-zinc-400 flex items-center space-x-2 mt-0.5">
              <span>
                {game.playtime_seconds > 0
                  ? t("storyBeaten.logged", { playtime: playtimeStr })
                  : t("storyBeaten.playtimeNever")}
              </span>
              {hasHltb && (
                <>
                  <span>·</span>
                  <span className="text-zinc-300">
                    {t("storyBeaten.storyEstimate", { hours: game.hltb_main })}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Question Prompt */}
        <div className="space-y-3 mb-6">
          <div className="bg-white/[0.04] border border-white/[0.08] rounded-2xl p-4">
            <p className="text-sm text-zinc-200 font-semibold leading-relaxed">
              <Trans
                i18nKey="storyBeaten.question"
                values={{ game: game.title }}
                components={{ game: <span className="text-white font-bold" /> }}
              />
            </p>
          </div>

          {/* Auto Mode Explainer Banner */}
          <div className="flex items-start space-x-2.5 p-3 rounded-xl theme-accent-subtle-bg border border-[var(--app-accent-color)]/20 text-zinc-200 text-xs leading-normal">
            <Sparkles className="w-4 h-4 theme-accent-text shrink-0 mt-0.5" />
            <span>
              <Trans
                i18nKey="storyBeaten.autoModeDescription"
                components={{ strong: <strong />, mastered: <strong /> }}
              />
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2">
          {/* Option 1: Yes, I've Beaten It */}
          <button
            onClick={onConfirmBeaten}
            className="w-full py-2.5 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-white shadow-lg shadow-emerald-500/20 hover:shadow-emerald-500/30 transition-all flex items-center justify-center space-x-2 cursor-pointer"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>{t("storyBeaten.confirmBeaten")}</span>
          </button>

          {/* Option 2: Not Yet (Snooze + 10%) */}
          <button
            onClick={onSnooze}
            className="w-full py-2.5 px-4 rounded-xl font-semibold text-sm bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white border border-white/10 transition-colors flex items-center justify-center space-x-2 cursor-pointer"
          >
            <Clock className="w-4 h-4 text-zinc-400" />
            <span>
              {t("storyBeaten.notYet")}{" "}
              {nextHours
                ? t("storyBeaten.askAgainAt", { hours: nextHours })
                : t("storyBeaten.askAgainLater")}
            </span>
          </button>

          {/* Option 3: Dismiss permanently for this game */}
          {onDisablePrompts && (
            <div className="text-center pt-1">
              <button
                onClick={onDisablePrompts}
                className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors underline underline-offset-2 cursor-pointer"
              >
                {t("storyBeaten.dontAskAgain")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
