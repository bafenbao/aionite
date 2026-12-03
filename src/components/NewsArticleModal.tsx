import React from "react";
import { useTranslation } from "react-i18next";
import { X, ExternalLink, Calendar, User } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getNewsCategoryLabel } from "../utils/news";
import { renderSteamNewsHtml } from "../utils/sanitizeHtml";

export interface SteamNewsItem {
  gid: string;
  title: string;
  url: string;
  author: string;
  contents: string;
  date: number;
  feedlabel?: string;
  banner_image?: string;
  image_url?: string;
  category?: string;
  /** Where the item came from ("Steam", "3DM", …). Absent means Steam. */
  source?: string;
}

interface NewsArticleModalProps {
  article: SteamNewsItem | null;
  gameTitle: string;
  onClose: () => void;
}

// Steam BBCode → HTML. Escaping, tag/attribute filtering and URL scheme checks all live in
// utils/sanitizeHtml: the article body comes from Steam's news feed and is rendered with
// dangerouslySetInnerHTML inside a Tauri webview that exposes privileged IPC commands.
const renderFormattedBBCode = renderSteamNewsHtml;

export const NewsArticleModal: React.FC<NewsArticleModalProps> = ({
  article,
  gameTitle,
  onClose
}) => {
  const { t } = useTranslation();

  if (!article) return null;

  const handleOpenExternal = async (url: string) => {
    try {
      await openUrl(url);
    } catch {
      window.open(url, "_blank");
    }
  };

  const formattedDate = new Date(article.date * 1000).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric"
  });

  const isPatchCategory = article.title.toLowerCase().includes("patch");
  const categoryKey = article.category || (isPatchCategory ? "PATCH NOTES" : "NEWS");
  const category = getNewsCategoryLabel(categoryKey, t);

  return (
    <div
      onClick={onClose}
      data-theme-part="news-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none animate-in fade-in duration-150 theme-modal-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-theme-part="modal-container"
        data-gamepad-zone="modal"
        className="w-full max-w-3xl max-h-[88vh] theme-modal-container rounded-2xl flex flex-col overflow-hidden text-xs text-zinc-200 animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-white/[0.02] shrink-0">
          <div className="flex items-center space-x-2.5 truncate pr-4">
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase border ${
                categoryKey === "MAJOR UPDATE"
                  ? "theme-accent-pill"
                  : categoryKey === "PATCH NOTES"
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                    : "bg-white/10 text-zinc-300 border-white/15"
              }`}
            >
              {category}
            </span>
            <span className="text-zinc-400 font-mono text-[11px] flex items-center space-x-1">
              <Calendar className="w-3 h-3 text-zinc-500" />
              <span>{formattedDate}</span>
            </span>
            <span className="text-zinc-500 text-[11px] truncate">· {gameTitle}</span>
          </div>

          <button
            onClick={onClose}
            aria-label={t("newsArticle.close")}
            data-gamepad-close="true"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div
          data-gamepad-scroll="news-article"
          className="flex-1 overflow-y-auto p-6 space-y-4 select-text"
        >
          {/* Banner image if present */}
          {(article.banner_image || article.image_url) && (
            <div className="rounded-xl overflow-hidden border border-white/10 shadow-2xl max-h-[300px]">
              <img
                src={article.banner_image || article.image_url}
                alt=""
                onError={(e) => {
                  const el = e.currentTarget;
                  el.style.display = "none";
                  const parent = el.parentElement;
                  if (parent) parent.style.display = "none";
                }}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {/* Title */}
          <h2 className="text-xl font-black text-white tracking-tight leading-snug">
            {article.title}
          </h2>

          <div className="flex items-center space-x-3 text-[11px] text-zinc-400 pb-2 border-b border-white/5">
            <span className="flex items-center space-x-1">
              <User className="w-3 h-3 text-zinc-500" />
              <span>{t("newsArticle.byAuthor", { author: article.author })}</span>
            </span>
            {article.feedlabel && <span>{t("newsArticle.feed", { feed: article.feedlabel })}</span>}
          </div>

          {/* Formatted Article Content */}
          <div
            className="text-xs text-zinc-300 leading-relaxed space-y-2 prose-invert"
            dangerouslySetInnerHTML={{
              __html: renderFormattedBBCode(article.contents)
            }}
          />
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-white/10 bg-white/[0.02] flex items-center justify-between shrink-0">
          <span className="text-[11px] text-zinc-500">{t("newsArticle.source")}</span>

          <div className="flex items-center space-x-3">
            {article.url && (
              <button
                onClick={() => handleOpenExternal(article.url)}
                className="px-3.5 py-1.5 bg-white/10 hover:bg-white/15 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer border border-white/10 transition-colors"
              >
                <span>{t("newsArticle.openInSteam")}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={onClose}
              className="px-4 py-1.5 bg-white text-zinc-950 hover:bg-zinc-200 rounded-xl text-xs font-bold cursor-pointer transition-colors"
            >
              {t("newsArticle.closeButton")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
