import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Game } from "../types/game";
import { X, Plus, FolderOpen, FileCode, Sparkles, Loader2 } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { MetadataComparison } from "./MetadataDiffModal";

interface AddGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddGame: (game: Partial<Game>) => void;
}

export const AddGameModal: React.FC<AddGameModalProps> = ({ isOpen, onClose, onAddGame }) => {
  const { t } = useTranslation();
  const [title, setTitle] = useState("");
  const [executablePath, setExecutablePath] = useState("");
  const [installDirectory, setInstallDirectory] = useState("");
  const [launchArguments, setLaunchArguments] = useState("");
  const [coverImage, setCoverImage] = useState("");
  const [backgroundImage, setBackgroundImage] = useState("");
  const [developer, setDeveloper] = useState("");
  const [publisher, setPublisher] = useState("");
  const [genres, setGenres] = useState("");
  const [description, setDescription] = useState("");
  const [isScanningExe, setIsScanningExe] = useState(false);
  const [isFetchingMeta, setIsFetchingMeta] = useState(false);

  if (!isOpen) return null;

  const handleBrowseExe = async () => {
    try {
      const path = await invoke<string | null>("select_file", {
        filter: "Executable (*.exe;*.lnk;*.bat;*.cmd)|*.exe;*.lnk;*.bat;*.cmd|All files (*.*)|*.*"
      });
      if (path) {
        setIsScanningExe(true);
        const candidate = await invoke<Game>("scan_local_executable", { path });
        setExecutablePath(candidate.executable_path || path);
        if (!title.trim()) setTitle(candidate.title);
        if (candidate.install_directory) setInstallDirectory(candidate.install_directory);
      }
    } catch (err) {
      console.warn("Failed to browse executable:", err);
    } finally {
      setIsScanningExe(false);
    }
  };

  const handleBrowseFolder = async () => {
    try {
      const path = await invoke<string | null>("select_directory");
      if (path) {
        setInstallDirectory(path);
      }
    } catch (err) {
      console.warn("Failed to browse folder:", err);
    }
  };

  const handleAutoFetchMeta = async () => {
    const requestedTitle = title.trim();
    if (!requestedTitle) return;
    setIsFetchingMeta(true);
    try {
      const meta = await invoke<MetadataComparison>("fetch_metadata_from_source", {
        title: requestedTitle,
        provider: "steam"
      });
      const localizedTitle = meta.title;
      if (localizedTitle) {
        setTitle((current) => (current.trim() === requestedTitle ? localizedTitle : current));
      }
      if (meta.cover_image && !coverImage) setCoverImage(meta.cover_image);
      if (meta.background_image && !backgroundImage) setBackgroundImage(meta.background_image);
      if (meta.developer && !developer) setDeveloper(meta.developer);
      if (meta.publisher && !publisher) setPublisher(meta.publisher);
      if (meta.genres && meta.genres.length > 0 && !genres) setGenres(meta.genres.join(", "));
      if (meta.description && !description) setDescription(meta.description);
    } catch (err) {
      console.warn("Could not auto-fetch metadata:", err);
    } finally {
      setIsFetchingMeta(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    onAddGame({
      id: `manual_${Date.now()}`,
      title: title.trim(),
      sorting_title: title.trim(),
      source: "Manual",
      executable_path: executablePath.trim() || undefined,
      install_directory: installDirectory.trim() || undefined,
      launch_arguments: launchArguments.trim() || undefined,
      cover_image: coverImage.trim() || undefined,
      background_image: backgroundImage.trim() || undefined,
      developer: developer.trim() || undefined,
      publisher: publisher.trim() || undefined,
      description: description.trim() || undefined,
      genres: genres
        ? genres
            .split(",")
            .map((g) => g.trim())
            .filter(Boolean)
        : [],
      is_installed: true,
      is_favorite: false,
      playtime_seconds: 0,
      platforms: ["Windows"],
      completion_status: "Auto",
      links: [],
      screenshots: [],
      features: []
    });

    onClose();
    setTitle("");
    setExecutablePath("");
    setInstallDirectory("");
    setLaunchArguments("");
    setCoverImage("");
    setBackgroundImage("");
    setDeveloper("");
    setPublisher("");
    setGenres("");
    setDescription("");
  };

  return (
    <div
      onClick={onClose}
      data-theme-part="add-game-modal"
      className="fixed inset-0 z-50 theme-modal-backdrop flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-theme-part="modal-container"
        data-gamepad-zone="modal"
        className="theme-modal-container rounded-2xl w-full max-w-xl overflow-hidden flex flex-col text-zinc-200"
      >
        {/* Header */}
        <div className="px-6 py-4 theme-modal-header">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 theme-accent-subtle-bg theme-accent-text rounded-xl border theme-accent-subtle-border">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-wide">{t("addGame.title")}</h2>
              <p className="text-[11px] text-zinc-400">{t("addGame.description")}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label={t("addGame.close")}
            data-gamepad-close="true"
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto"
        >
          {/* Title & Auto-fetch Button */}
          <div>
            <label className="block text-zinc-300 font-semibold mb-1">
              {t("addGame.gameTitle")}
            </label>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("addGame.titlePlaceholder")}
                className="flex-1 px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-white font-medium focus:outline-none theme-accent-focus"
              />
              <button
                type="button"
                disabled={!title.trim() || isFetchingMeta}
                onClick={handleAutoFetchMeta}
                title={t("addGame.autoFetchTitle")}
                className="px-3 py-2 theme-accent-subtle-bg hover:brightness-110 theme-accent-text border theme-accent-subtle-border rounded-xl font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
              >
                {isFetchingMeta ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 theme-accent-text" />
                )}
                <span>
                  {isFetchingMeta ? t("addGame.fetchingMetadata") : t("addGame.autoFetch")}
                </span>
              </button>
            </div>
          </div>

          {/* Executable Path with Browse Button */}
          <div>
            <label className="block text-zinc-300 font-semibold mb-1">
              {t("addGame.executableFile")}
            </label>
            <div className="flex space-x-2">
              <input
                type="text"
                value={executablePath}
                onChange={(e) => setExecutablePath(e.target.value)}
                placeholder={t("addGame.executablePlaceholder")}
                className="flex-1 px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-zinc-200 font-mono text-[11px] truncate focus:outline-none theme-accent-focus"
              />
              <button
                type="button"
                disabled={isScanningExe}
                onClick={handleBrowseExe}
                className="px-3.5 py-2 bg-white/10 hover:bg-white/15 text-white rounded-xl font-semibold flex items-center space-x-1.5 cursor-pointer border border-white/10 transition-colors shrink-0"
              >
                {isScanningExe ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileCode className="w-3.5 h-3.5 theme-accent-text" />
                )}
                <span>
                  {isScanningExe ? t("addGame.scanningExecutable") : t("addGame.browseExecutable")}
                </span>
              </button>
            </div>
          </div>

          {/* Installation Directory */}
          <div>
            <label className="block text-zinc-300 font-semibold mb-1">
              {t("addGame.installationDirectory")}
            </label>
            <div className="flex space-x-2">
              <input
                type="text"
                value={installDirectory}
                onChange={(e) => setInstallDirectory(e.target.value)}
                placeholder={t("addGame.directoryPlaceholder")}
                className="flex-1 px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-zinc-200 font-mono text-[11px] truncate focus:outline-none theme-accent-focus"
              />
              <button
                type="button"
                onClick={handleBrowseFolder}
                className="px-3.5 py-2 bg-white/10 hover:bg-white/15 text-white rounded-xl font-semibold flex items-center space-x-1.5 cursor-pointer border border-white/10 transition-colors shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
                <span>{t("addGame.browse")}</span>
              </button>
            </div>
          </div>

          {/* Launch Arguments */}
          <div>
            <label className="block text-zinc-300 font-semibold mb-1">
              {t("addGame.launchArguments")}
            </label>
            <input
              type="text"
              value={launchArguments}
              onChange={(e) => setLaunchArguments(e.target.value)}
              placeholder={t("addGame.launchArgumentsPlaceholder")}
              className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-zinc-200 focus:outline-none theme-accent-focus font-mono text-[11px]"
            />
          </div>

          {/* Artwork URLs */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                {t("addGame.coverPoster")}
              </label>
              <input
                type="text"
                value={coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
                placeholder={t("addGame.coverPlaceholder")}
                className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-zinc-200 focus:outline-none theme-accent-focus font-mono text-[11px] truncate"
              />
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                {t("addGame.backgroundHero")}
              </label>
              <input
                type="text"
                value={backgroundImage}
                onChange={(e) => setBackgroundImage(e.target.value)}
                placeholder={t("addGame.backgroundPlaceholder")}
                className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-zinc-200 focus:outline-none theme-accent-focus font-mono text-[11px] truncate"
              />
            </div>
          </div>

          {/* Developer & Genres */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                {t("addGame.developer")}
              </label>
              <input
                type="text"
                value={developer}
                onChange={(e) => setDeveloper(e.target.value)}
                placeholder={t("addGame.developerPlaceholder")}
                className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-zinc-200 focus:outline-none theme-accent-focus"
              />
            </div>

            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                {t("addGame.genres")}
              </label>
              <input
                type="text"
                value={genres}
                onChange={(e) => setGenres(e.target.value)}
                placeholder={t("addGame.genresPlaceholder")}
                className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-zinc-200 focus:outline-none theme-accent-focus"
              />
            </div>
          </div>

          {/* Buttons */}
          <div className="pt-4 flex justify-end space-x-2 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white rounded-xl transition-colors font-medium cursor-pointer"
            >
              {t("addGame.cancel")}
            </button>
            <button
              type="submit"
              className="px-5 py-2 theme-accent-btn font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer"
            >
              {t("addGame.addToLibrary")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
