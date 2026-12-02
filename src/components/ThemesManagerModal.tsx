import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  X,
  Palette,
  Upload,
  FolderOpen,
  Check,
  Trash2,
  Sliders,
  ChevronLeft,
  ChevronRight,
  Eye,
  Search,
  Sparkles,
  AlertCircle,
  Loader2,
  RefreshCw,
  Monitor,
  Tv
} from "lucide-react";
import { ThemeInfo, ThemeMode } from "../types/themes";
import { resolveImageSrc } from "../utils/image";
import { applyTheme } from "../utils/themeEngine";
import { localizeBuiltinTheme, localizeBuiltinThemeCategory } from "../utils/themeI18n";

interface ThemesManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onThemeChanged?: (theme: ThemeInfo, mode: ThemeMode) => void;
  initialMode?: ThemeMode;
  activeAppMode?: ThemeMode;
}

export const ThemesManagerModal: React.FC<ThemesManagerModalProps> = ({
  isOpen,
  onClose,
  onThemeChanged,
  initialMode = "desktop",
  activeAppMode = "desktop"
}) => {
  const { t } = useTranslation();
  const [themes, setThemes] = useState<ThemeInfo[]>([]);
  const [themeModeTab, setThemeModeTab] = useState<ThemeMode>(initialMode);
  const [activeThemeId, setActiveThemeId] = useState<string>("default");
  const [activeConsoleThemeId, setActiveConsoleThemeId] = useState<string>("console-default");
  const [selectedTheme, setSelectedTheme] = useState<ThemeInfo | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Carousel & Lightbox state
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // In-App Config Editor state
  const [editingTheme, setEditingTheme] = useState<ThemeInfo | null>(null);
  const [configForm, setConfigForm] = useState<Record<string, any>>({});
  const [selectedSettingCategory, setSelectedSettingCategory] = useState<string>("All");
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  const getThemeMode = (t: ThemeInfo): ThemeMode =>
    t.manifest.mode === "console" ? "console" : "desktop";

  useEffect(() => {
    if (!isOpen) return;
    setThemeModeTab(initialMode);
    loadThemes(initialMode);
    setErrorMessage(null);
    setSuccessMessage(null);
    const unlisten = listen("cloud-sync-completed", () => {
      loadThemes();
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [isOpen, initialMode]);

  const loadThemes = async (modeOverride?: ThemeMode) => {
    setIsLoading(true);
    try {
      const [list, currentActiveId, currentConsoleActiveId] = await Promise.all([
        invoke<ThemeInfo[]>("get_installed_themes"),
        invoke<string>("get_active_theme_id"),
        invoke<string>("get_active_console_theme_id").catch(() => "console-default")
      ]);
      setThemes(list);
      setActiveThemeId(currentActiveId);
      setActiveConsoleThemeId(currentConsoleActiveId || "console-default");

      const targetMode = modeOverride || themeModeTab;
      const modeThemes = list.filter((t) => getThemeMode(t) === targetMode);
      const targetActiveId = targetMode === "console" ? currentConsoleActiveId : currentActiveId;
      const current =
        modeThemes.find((t) => t.manifest.id === targetActiveId) ||
        modeThemes[0] ||
        list[0] ||
        null;
      setSelectedTheme(current);
      setActiveSlideIndex(0);
    } catch (err: any) {
      console.error("Failed to load themes:", err);
      setErrorMessage(typeof err === "string" ? err : t("themesManager.errors.load"));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSwitchModeTab = (mode: ThemeMode) => {
    setThemeModeTab(mode);
    setSearchQuery("");
    const modeThemes = themes.filter((t) => getThemeMode(t) === mode);
    const activeId = mode === "console" ? activeConsoleThemeId : activeThemeId;
    const next = modeThemes.find((t) => t.manifest.id === activeId) || modeThemes[0] || null;
    setSelectedTheme(next);
    setActiveSlideIndex(0);
  };

  const handleSelectThemeForPreview = (theme: ThemeInfo) => {
    setSelectedTheme(theme);
    setActiveSlideIndex(0);
  };

  const handleApplyTheme = async (theme: ThemeInfo) => {
    try {
      const mode = getThemeMode(theme);
      if (mode === "console") {
        await invoke("set_active_console_theme", { themeId: theme.manifest.id });
        setActiveConsoleThemeId(theme.manifest.id);
      } else {
        await invoke("set_active_theme", { themeId: theme.manifest.id });
        setActiveThemeId(theme.manifest.id);
      }
      if (mode === activeAppMode) {
        applyTheme(theme, mode);
      }
      if (onThemeChanged) onThemeChanged(theme, mode);
      setSuccessMessage(
        t(
          mode === "console"
            ? "themesManager.messages.appliedConsole"
            : "themesManager.messages.appliedDesktop",
          {
            name: localizeBuiltinTheme(theme, t).manifest.name
          }
        )
      );
      setTimeout(() => setSuccessMessage(null), 3000);
      await loadThemes(mode);
    } catch (err: any) {
      setErrorMessage(typeof err === "string" ? err : t("themesManager.errors.apply"));
    }
  };

  const handleImportThemeZip = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const filePath = await invoke<string | null>("select_file", { filter: ".zip" });
      if (!filePath) return;

      setIsImporting(true);
      const imported = await invoke<ThemeInfo>("import_theme_zip", { zipPath: filePath });
      const importedMode = getThemeMode(imported);
      setThemeModeTab(importedMode);
      setSuccessMessage(
        t(
          importedMode === "console"
            ? "themesManager.messages.importedConsole"
            : "themesManager.messages.importedDesktop",
          {
            name: imported.manifest.name,
            version: imported.manifest.version
          }
        )
      );
      await loadThemes(importedMode);
      setSelectedTheme(imported);
      setActiveSlideIndex(0);
    } catch (err: any) {
      console.error("Failed to import theme zip:", err);
      setErrorMessage(typeof err === "string" ? err : t("themesManager.errors.import"));
    } finally {
      setIsImporting(false);
    }
  };

  const handleDeleteTheme = async (theme: ThemeInfo) => {
    if (theme.is_builtin) return;
    const confirm = window.confirm(t("themesManager.confirmDelete", { name: theme.manifest.name }));
    if (!confirm) return;

    try {
      const mode = getThemeMode(theme);
      const wasActive =
        mode === "console"
          ? theme.manifest.id === activeConsoleThemeId
          : theme.manifest.id === activeThemeId;
      await invoke("delete_theme", { themeId: theme.manifest.id });
      setSuccessMessage(t("themesManager.messages.deleted", { name: theme.manifest.name }));
      const [updatedList, currentActiveId, currentConsoleActiveId] = await Promise.all([
        invoke<ThemeInfo[]>("get_installed_themes"),
        invoke<string>("get_active_theme_id"),
        invoke<string>("get_active_console_theme_id").catch(() => "console-default")
      ]);
      setThemes(updatedList);
      setActiveThemeId(currentActiveId);
      setActiveConsoleThemeId(currentConsoleActiveId || "console-default");
      const modeThemes = updatedList.filter((t) => getThemeMode(t) === mode);
      const targetId = mode === "console" ? currentConsoleActiveId : currentActiveId;
      const fallback = modeThemes.find((t) => t.manifest.id === targetId) || modeThemes[0] || null;
      setSelectedTheme(fallback);
      setActiveSlideIndex(0);
      if (wasActive && fallback) {
        if (mode === activeAppMode) {
          applyTheme(fallback, mode);
        }
        if (onThemeChanged) onThemeChanged(fallback, mode);
      }
    } catch (err: any) {
      setErrorMessage(typeof err === "string" ? err : t("themesManager.errors.delete"));
    }
  };

  const handleOpenThemesFolder = async () => {
    try {
      await invoke("open_themes_folder");
    } catch (err: any) {
      console.error("Failed to open themes folder:", err);
    }
  };

  const handleOpenConfigEditor = (theme: ThemeInfo) => {
    setEditingTheme(theme);
    setSelectedSettingCategory("All");
    // Initialize config form with saved values or defaults
    const initialConfig: Record<string, any> = {};
    if (theme.manifest.settings) {
      for (const s of theme.manifest.settings) {
        initialConfig[s.id] =
          theme.config_values[s.id] !== undefined ? theme.config_values[s.id] : s.default;
      }
    }
    setConfigForm(initialConfig);
  };

  const handleSaveConfig = async () => {
    if (!editingTheme) return;
    setIsSavingConfig(true);
    try {
      const json = JSON.stringify(configForm);
      await invoke("save_theme_config", {
        themeId: editingTheme.manifest.id,
        configJson: json
      });

      const mode = getThemeMode(editingTheme);
      // Update in local state
      const updatedTheme: ThemeInfo = {
        ...editingTheme,
        config_values: configForm
      };

      const isCurrentlyActiveForMode =
        mode === "console"
          ? editingTheme.manifest.id === activeConsoleThemeId
          : editingTheme.manifest.id === activeThemeId;

      if (isCurrentlyActiveForMode) {
        if (mode === activeAppMode) {
          applyTheme(updatedTheme, mode);
        }
        if (onThemeChanged) onThemeChanged(updatedTheme, mode);
      }

      setEditingTheme(null);
      setSuccessMessage(
        t("themesManager.messages.saved", {
          name: localizedEditingTheme?.manifest.name ?? editingTheme.manifest.name
        })
      );
      setTimeout(() => setSuccessMessage(null), 3000);
      await loadThemes(mode);
    } catch (err: any) {
      setErrorMessage(typeof err === "string" ? err : t("themesManager.errors.save"));
    } finally {
      setIsSavingConfig(false);
    }
  };

  if (!isOpen) return null;

  const desktopCount = themes.filter((t) => getThemeMode(t) === "desktop").length;
  const consoleCount = themes.filter((t) => getThemeMode(t) === "console").length;
  const currentModeActiveId = themeModeTab === "console" ? activeConsoleThemeId : activeThemeId;

  const filteredThemes = themes.filter((t) => {
    if (getThemeMode(t) !== themeModeTab) return false;
    const q = searchQuery.toLowerCase();
    return (
      t.manifest.name.toLowerCase().includes(q) ||
      t.manifest.author.toLowerCase().includes(q) ||
      t.manifest.description.toLowerCase().includes(q)
    );
  });

  const previewScreenshots = selectedTheme?.resolved_screenshots || [];
  const currentSlide = previewScreenshots[activeSlideIndex] || null;
  const localizedSelectedTheme = selectedTheme ? localizeBuiltinTheme(selectedTheme, t) : null;
  const localizedEditingTheme = editingTheme ? localizeBuiltinTheme(editingTheme, t) : null;

  return (
    <div
      id="openplay-themes-modal"
      onClick={onClose}
      data-theme-part="themes-modal"
      className="openplay-system-modal fixed inset-0 z-50 theme-modal-backdrop flex items-center justify-center p-4 sm:p-6 md:p-8 select-none animate-in fade-in duration-150"
    >
      {/* Main Container */}
      <div
        onClick={(e) => e.stopPropagation()}
        data-theme-part="modal-container"
        data-gamepad-zone="modal"
        className="theme-modal-container rounded-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden text-zinc-100 z-10"
      >
        {/* Top Header */}
        <div className="px-6 py-4 theme-modal-header shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center theme-accent-text">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-bold text-white tracking-wide">
                  {t("themesManager.title")}
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 font-mono">
                  {t("themesManager.themeCount", { count: themes.length })}
                </span>
              </div>
              <p className="text-xs text-zinc-400">{t("themesManager.description")}</p>
            </div>
          </div>

          <div className="flex items-center space-x-2.5">
            {/* Import Theme Button */}
            <button
              onClick={handleImportThemeZip}
              disabled={isImporting}
              className="px-3.5 py-1.5 rounded-xl theme-accent-btn text-white text-xs font-semibold flex items-center space-x-2 transition-all cursor-pointer shadow-md disabled:opacity-50"
              title={t("themesManager.importTitle")}
            >
              {isImporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{t("themesManager.importTheme")}</span>
            </button>

            {/* Open Folder Button */}
            <button
              onClick={handleOpenThemesFolder}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 hover:text-white text-xs font-medium flex items-center space-x-1.5 transition-all cursor-pointer"
              title={t("themesManager.openFolderTitle")}
            >
              <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
              <span>{t("themesManager.openFolder")}</span>
            </button>

            {/* Refresh */}
            <button
              onClick={() => loadThemes()}
              disabled={isLoading}
              className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-400 hover:text-white flex items-center justify-center transition-all cursor-pointer"
              title={t("themesManager.reload")}
              aria-label={t("themesManager.reload")}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            </button>

            {/* Close */}
            <button
              onClick={onClose}
              aria-label={t("themesManager.close")}
              data-gamepad-close="true"
              className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/15 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer border border-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Notifications / Alerts */}
        {errorMessage && (
          <div className="mx-6 mt-3 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs flex items-center justify-between animate-in fade-in">
            <div className="flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={() => setErrorMessage(null)}
              aria-label={t("themesManager.dismissError")}
              className="text-red-400 hover:text-white text-xs cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {successMessage && (
          <div className="mx-6 mt-3 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs flex items-center justify-between animate-in fade-in">
            <div className="flex items-center space-x-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMessage}</span>
            </div>
            <button
              onClick={() => setSuccessMessage(null)}
              aria-label={t("themesManager.dismissSuccess")}
              className="text-emerald-400 hover:text-white text-xs cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Content Body: Left Gallery + Right Showcase */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Side: Mode Switcher, Installed Themes List & Search */}
          <div className="w-full md:w-80 border-r border-white/10 flex flex-col bg-black/20 shrink-0">
            {/* Desktop / Console Mode Switcher */}
            <div className="p-3 pb-2 border-b border-white/10 space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/10">
                <button
                  type="button"
                  onClick={() => handleSwitchModeTab("desktop")}
                  className={`flex items-center justify-center space-x-1.5 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    themeModeTab === "desktop"
                      ? "bg-white/15 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-white/5"
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>{t("themesManager.desktop")}</span>
                  <span className="text-[10px] font-mono opacity-70">{desktopCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchModeTab("console")}
                  className={`flex items-center justify-center space-x-1.5 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    themeModeTab === "console"
                      ? "bg-white/15 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-white/5"
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>{t("themesManager.console")}</span>
                  <span className="text-[10px] font-mono opacity-70">{consoleCount}</span>
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={t(
                    themeModeTab === "console"
                      ? "themesManager.searchConsole"
                      : "themesManager.searchDesktop"
                  )}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-white/5 border border-white/10 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none theme-accent-focus"
                />
              </div>
            </div>

            {/* List of Themes */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filteredThemes.map((theme) => {
                const isSelected = selectedTheme?.manifest.id === theme.manifest.id;
                const isActive = theme.manifest.id === currentModeActiveId;
                const iconSrc = resolveImageSrc(theme.resolved_icon);
                const localizedTheme = localizeBuiltinTheme(theme, t);

                return (
                  <div
                    key={theme.manifest.id}
                    onClick={() => handleSelectThemeForPreview(theme)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between group ${
                      isSelected
                        ? "bg-white/[0.08] border-[var(--app-accent-color)] shadow-md"
                        : "bg-white/[0.02] border-white/5 hover:bg-white/[0.05] hover:border-white/10"
                    }`}
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      {/* Theme Icon */}
                      <div className="w-10 h-10 rounded-xl bg-black/40 border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                        {iconSrc ? (
                          <img
                            src={iconSrc}
                            alt={localizedTheme.manifest.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Palette className="w-5 h-5 text-zinc-500" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center space-x-1.5">
                          <span className="text-xs font-bold text-white truncate">
                            {localizedTheme.manifest.name}
                          </span>
                          {theme.is_builtin && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-white/10 text-zinc-400 font-mono">
                              {t("themesManager.builtIn")}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {t("themesManager.byAuthor", {
                            author: theme.manifest.author,
                            version: theme.manifest.version
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Active Checkmark Pill */}
                    {isActive ? (
                      <span
                        className="w-5 h-5 rounded-full theme-accent-bg flex items-center justify-center text-white shrink-0 shadow-sm"
                        title={t("themesManager.activeTheme")}
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    ) : (
                      <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-zinc-300 transition-colors shrink-0" />
                    )}
                  </div>
                );
              })}

              {filteredThemes.length === 0 && (
                <div className="p-8 text-center text-zinc-500 text-xs">
                  {t("themesManager.noThemesFound")}
                </div>
              )}
            </div>
          </div>

          {/* Right Side: Selected Theme Hero, Carousel & Settings */}
          {selectedTheme && localizedSelectedTheme ? (
            <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-6 space-y-6">
              {/* Header Info Banner */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
                <div className="flex items-start space-x-4">
                  {/* Big Theme Icon */}
                  <div className="w-14 h-14 rounded-2xl bg-black/50 border border-white/15 overflow-hidden flex items-center justify-center shrink-0 shadow-lg">
                    {selectedTheme.resolved_icon ? (
                      <img
                        src={resolveImageSrc(selectedTheme.resolved_icon)}
                        alt={localizedSelectedTheme.manifest.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Palette className="w-7 h-7 theme-accent-text" />
                    )}
                  </div>

                  <div>
                    <div className="flex items-center space-x-2.5">
                      <h3 className="text-lg font-extrabold text-white">
                        {localizedSelectedTheme.manifest.name}
                      </h3>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 font-mono text-zinc-300">
                        v{selectedTheme.manifest.version}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 font-mono uppercase">
                        {getThemeMode(selectedTheme)}
                      </span>
                      {selectedTheme.manifest.id ===
                        (getThemeMode(selectedTheme) === "console"
                          ? activeConsoleThemeId
                          : activeThemeId) && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full theme-accent-pill font-mono font-bold tracking-wider">
                          {t("themesManager.active")}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      {t("themesManager.createdBy")}{" "}
                      <span className="text-zinc-200 font-medium">
                        {selectedTheme.manifest.author}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 mt-2 max-w-2xl leading-relaxed">
                      {localizedSelectedTheme.manifest.description}
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center space-x-2 shrink-0">
                  {selectedTheme.manifest.settings &&
                    selectedTheme.manifest.settings.length > 0 && (
                      <button
                        onClick={() => handleOpenConfigEditor(selectedTheme)}
                        className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{t("themesManager.themeSettings")}</span>
                      </button>
                    )}

                  {selectedTheme.manifest.id !==
                  (getThemeMode(selectedTheme) === "console"
                    ? activeConsoleThemeId
                    : activeThemeId) ? (
                    <button
                      onClick={() => handleApplyTheme(selectedTheme)}
                      className="px-4 py-2 rounded-xl theme-accent-btn text-white text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-md"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {t(
                          getThemeMode(selectedTheme) === "console"
                            ? "themesManager.applyConsoleTheme"
                            : "themesManager.applyTheme"
                        )}
                      </span>
                    </button>
                  ) : (
                    <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center space-x-1.5">
                      <Check className="w-3.5 h-3.5" />
                      <span>{t("themesManager.currentlyActive")}</span>
                    </div>
                  )}

                  {!selectedTheme.is_builtin && (
                    <button
                      onClick={() => handleDeleteTheme(selectedTheme)}
                      className="w-9 h-9 rounded-xl bg-white/5 hover:bg-red-500/20 text-zinc-400 hover:text-red-400 border border-white/10 hover:border-red-500/30 flex items-center justify-center transition-colors cursor-pointer"
                      title={t("themesManager.uninstallTheme")}
                      aria-label={t("themesManager.uninstallTheme")}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Screenshot Carousel Showcase (Enforcing 3+ Images) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center space-x-2">
                    <span>{t("themesManager.themePreviews")}</span>
                    <span className="text-[10px] text-zinc-500 font-mono font-normal">
                      ({t("themesManager.screenshotCount", { count: previewScreenshots.length })})
                    </span>
                  </h4>

                  {previewScreenshots.length > 1 && (
                    <div className="flex items-center space-x-1.5">
                      <button
                        onClick={() =>
                          setActiveSlideIndex((prev) =>
                            prev === 0 ? previewScreenshots.length - 1 : prev - 1
                          )
                        }
                        aria-label={t("themesManager.previousPreview")}
                        className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer border border-white/10"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-mono text-zinc-400 px-2">
                        {activeSlideIndex + 1} / {previewScreenshots.length}
                      </span>
                      <button
                        onClick={() =>
                          setActiveSlideIndex((prev) =>
                            prev === previewScreenshots.length - 1 ? 0 : prev + 1
                          )
                        }
                        aria-label={t("themesManager.nextPreview")}
                        className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer border border-white/10"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Main Large Slide Display */}
                {currentSlide ? (
                  <div className="relative group rounded-2xl overflow-hidden border border-white/10 bg-black/60 aspect-video flex items-center justify-center shadow-xl">
                    <img
                      src={resolveImageSrc(currentSlide)}
                      alt={t("themesManager.previewAlt", { index: activeSlideIndex + 1 })}
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        console.warn("Theme preview failed to load:", currentSlide, e);
                      }}
                    />

                    {/* Expand / Lightbox overlay button */}
                    <button
                      onClick={() => setLightboxImage(resolveImageSrc(currentSlide) || null)}
                      className="absolute bottom-4 right-4 px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 backdrop-blur-md text-white border border-white/20 text-xs font-medium flex items-center space-x-1.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-lg"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{t("themesManager.viewFullResolution")}</span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-12 text-center text-zinc-500 text-xs">
                    {t("themesManager.noPreviews")}
                  </div>
                )}

                {/* Thumbnail Strip */}
                {previewScreenshots.length > 1 && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5 pt-1">
                    {previewScreenshots.map((shot, idx) => {
                      const isThumbActive = idx === activeSlideIndex;
                      const resolved = resolveImageSrc(shot);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveSlideIndex(idx)}
                          className={`relative rounded-xl overflow-hidden aspect-video border transition-all cursor-pointer ${
                            isThumbActive
                              ? "ring-2 ring-[var(--app-accent-color)] border-transparent scale-102 shadow-md"
                              : "border-white/10 opacity-60 hover:opacity-100 hover:border-white/30"
                          }`}
                        >
                          <img
                            src={resolved}
                            alt={t("themesManager.thumbnailAlt", { index: idx + 1 })}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Manifest Metadata Details */}
              <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 space-y-2">
                <h5 className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                  {t("themesManager.packageDetails")}
                </h5>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-[10px] text-zinc-500 block">
                      {t("themesManager.identifier")}
                    </span>
                    <span className="font-mono text-zinc-200">{selectedTheme.manifest.id}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-500 block">
                      {t("themesManager.version")}
                    </span>
                    <span className="font-mono text-zinc-200">
                      {selectedTheme.manifest.version}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-500 block">
                      {t("themesManager.stylesheet")}
                    </span>
                    <span className="font-mono text-zinc-200">
                      {selectedTheme.manifest.css || "theme.css"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-500 block">
                      {t("themesManager.settingsConfigurable")}
                    </span>
                    <span className="font-mono text-zinc-200">
                      {t("themesManager.optionCount", {
                        count: selectedTheme.manifest.settings?.length || 0
                      })}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-12 text-zinc-500 text-sm">
              {t("themesManager.selectTheme")}
            </div>
          )}
        </div>
      </div>

      {/* Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-60 theme-modal-backdrop flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setLightboxImage(null)}
        >
          <div className="relative max-w-6xl max-h-[92vh] w-full flex items-center justify-center">
            <img
              src={lightboxImage}
              alt={t("themesManager.fullResolutionAlt")}
              className="max-w-full max-h-[90vh] object-contain rounded-xl border border-white/10 shadow-2xl"
            />
            <button
              onClick={() => setLightboxImage(null)}
              aria-label={t("themesManager.closePreview")}
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-black/70 hover:bg-black/90 text-white flex items-center justify-center transition-colors cursor-pointer border border-white/20"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* In-App Theme Settings Drawer/Modal */}
      {editingTheme && localizedEditingTheme && (
        <div
          onClick={() => setEditingTheme(null)}
          className="fixed inset-0 z-60 theme-modal-backdrop flex items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            data-theme-part="modal-container"
            className="relative w-full max-w-lg theme-modal-container rounded-2xl p-6 z-10 space-y-5 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center space-x-2.5">
                <Sliders className="w-5 h-5 theme-accent-text" />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {t("themesManager.customizeTitle", {
                      name: localizedEditingTheme.manifest.name
                    })}
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    {t("themesManager.customizeDescription")}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setEditingTheme(null)}
                aria-label={t("themesManager.closeSettings")}
                className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Category Filter Pills (if theme defines categories) */}
            {(() => {
              const cats = Array.from(
                new Set(
                  (editingTheme.manifest.settings || [])
                    .map((s) => s.category?.trim())
                    .filter((c): c is string => Boolean(c))
                )
              );
              if (cats.length <= 1) return null;

              return (
                <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 text-xs">
                  {["All", ...cats].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedSettingCategory(cat)}
                      className={`px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        selectedSettingCategory === cat
                          ? "theme-accent-btn"
                          : "bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white border border-white/5"
                      }`}
                    >
                      {cat === "All"
                        ? t("themesManager.all")
                        : localizeBuiltinThemeCategory(editingTheme, cat, t)}
                    </button>
                  ))}
                </div>
              );
            })()}

            {/* Dynamic Settings Fields */}
            <div className="space-y-4 max-h-[58vh] overflow-y-auto pr-1">
              {localizedEditingTheme.manifest.settings
                ?.filter((setting) => {
                  if (selectedSettingCategory === "All") return true;
                  return (setting.category || "").trim() === selectedSettingCategory;
                })
                .map((setting) => {
                  const currentVal = configForm[setting.id];
                  const originalSetting =
                    editingTheme.manifest.settings?.find((item) => item.id === setting.id) ??
                    setting;

                  return (
                    <div
                      key={setting.id}
                      className="space-y-1.5 p-3 rounded-xl bg-white/[0.03] border border-white/5"
                    >
                      <div>
                        <label className="text-xs font-semibold text-zinc-200 block">
                          {setting.label}
                        </label>
                        {setting.description && (
                          <p className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                            {setting.description}
                          </p>
                        )}
                      </div>

                      {setting.type === "boolean" && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfigForm((prev) => ({
                              ...prev,
                              [setting.id]: !Boolean(currentVal)
                            }))
                          }
                          className={`w-full py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                            currentVal
                              ? "theme-accent-subtle-bg theme-accent-subtle-border text-white"
                              : "bg-white/5 border-white/10 text-zinc-400 hover:text-white"
                          }`}
                        >
                          <span>
                            {currentVal ? t("themesManager.enabled") : t("themesManager.disabled")}
                          </span>
                          {currentVal && <Check className="w-3.5 h-3.5 theme-accent-text" />}
                        </button>
                      )}

                      {setting.type === "select" && setting.options && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                          {setting.options.map((opt, optionIndex) => (
                            <button
                              key={originalSetting.options?.[optionIndex] ?? opt}
                              type="button"
                              onClick={() =>
                                setConfigForm((prev) => ({
                                  ...prev,
                                  [setting.id]: originalSetting.options?.[optionIndex] ?? opt
                                }))
                              }
                              className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium truncate transition-colors cursor-pointer ${
                                currentVal === (originalSetting.options?.[optionIndex] ?? opt)
                                  ? "bg-white text-zinc-950 border-white font-bold"
                                  : "bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10"
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      )}

                      {setting.type === "color" && (
                        <div className="flex items-center space-x-2">
                          <input
                            type="color"
                            value={currentVal || "#783efe"}
                            onChange={(e) =>
                              setConfigForm((prev) => ({
                                ...prev,
                                [setting.id]: e.target.value
                              }))
                            }
                            className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                          />
                          <input
                            type="text"
                            value={currentVal || "#783efe"}
                            onChange={(e) =>
                              setConfigForm((prev) => ({
                                ...prev,
                                [setting.id]: e.target.value
                              }))
                            }
                            className="flex-1 px-3 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs font-mono text-zinc-200 focus:outline-none theme-accent-focus"
                          />
                        </div>
                      )}

                      {setting.type === "number" && (
                        <input
                          type="number"
                          min={setting.min}
                          max={setting.max}
                          step={setting.step || 1}
                          value={currentVal ?? setting.default ?? 0}
                          onChange={(e) =>
                            setConfigForm((prev) => ({
                              ...prev,
                              [setting.id]: Number(e.target.value)
                            }))
                          }
                          className="w-full px-3 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs font-mono text-white focus:outline-none theme-accent-focus"
                        />
                      )}

                      {setting.type === "text" && (
                        <input
                          type="text"
                          value={currentVal || ""}
                          onChange={(e) =>
                            setConfigForm((prev) => ({
                              ...prev,
                              [setting.id]: e.target.value
                            }))
                          }
                          className="w-full px-3 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-white focus:outline-none theme-accent-focus"
                        />
                      )}
                    </div>
                  );
                })}
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end space-x-2.5 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setEditingTheme(null)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 hover:text-white text-xs font-medium transition-colors cursor-pointer"
              >
                {t("themesManager.cancel")}
              </button>
              <button
                type="button"
                onClick={handleSaveConfig}
                disabled={isSavingConfig}
                className="px-5 py-2 rounded-xl theme-accent-btn text-white text-xs font-bold transition-all shadow-md cursor-pointer disabled:opacity-50 flex items-center space-x-1.5"
              >
                {isSavingConfig ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>{t("themesManager.saveChanges")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
