import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Game, GameLink, GameAction } from "../types/game";
import { GameSaveState } from "../types/saves";
import { ConfiguredConsole, EmulatorProfile } from "../types/emulator";
import { resolveImageSrc, formatFileSize, isVideoSrc } from "../utils/image";
import { MetadataDiffModal, MetadataComparison } from "./MetadataDiffModal";
import { normalizeCompletionStatus } from "../utils/completionStatus";
import { getSourceDisplayName } from "../i18n";
import { PlatformIcon } from "./icons/PlatformIcons";
import {
  X,
  Save,
  Info,
  Tag,
  Trophy,
  HardDrive,
  FileText,
  Image,
  Link2,
  FolderOpen,
  FileCode,
  Plus,
  Trash2,
  Copy,
  Check,
  Sparkles,
  Clock,
  Calendar,
  Hash,
  Building,
  Building2,
  Globe,
  ShieldAlert,
  Star,
  Award,
  Users,
  Repeat,
  Monitor,
  MonitorSmartphone,
  Layers,
  Terminal,
  CheckCircle2,
  ShieldCheck,
  ArrowUpDown,
  PenTool,
  Upload,
  Search,
  Loader2,
  Cloud,
  RefreshCw
} from "lucide-react";

interface EditGameModalProps {
  game: Game | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updated: Game) => void;
  onOpenSteamGridDB?: (game: Game) => void;
  onOpenSaveManager?: (game: Game) => void;
  onRemoveGame?: (game: Game) => void;
}

type TabKey =
  "general" | "installation" | "actions" | "tags" | "scores" | "description" | "artwork" | "links";

interface ArtworkPreviewItemProps {
  label: string;
  recommendedSize: string;
  value: string;
  onChange: (val: string) => void;
  aspectRatio: "poster" | "hero" | "logo" | "icon";
  onBrowse: () => void;
  placeholderText: string;
}

const ArtworkPreviewItem: React.FC<ArtworkPreviewItemProps> = ({
  label,
  recommendedSize,
  value,
  onChange,
  aspectRatio,
  onBrowse,
  placeholderText
}) => {
  const { t } = useTranslation();
  const [imgError, setImgError] = useState(false);
  const resolved = resolveImageSrc(value);

  useEffect(() => {
    setImgError(false);
  }, [value]);

  const isVideo = Boolean(value && (isVideoSrc(value) || isVideoSrc(resolved)));

  return (
    <div className="p-3.5 bg-white/[0.03] border border-white/10 rounded-2xl space-y-2.5 transition-colors hover:border-white/15">
      <div className="flex items-center justify-between">
        <label className="text-zinc-300 font-medium text-xs flex items-center space-x-1.5">
          <Image className="w-3.5 h-3.5 text-zinc-400" />
          <span>{label}</span>
          <span className="text-[10px] text-zinc-500 font-normal">({recommendedSize})</span>
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-[10px] text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
          >
            {t("editGame.clearArt")}
          </button>
        )}
      </div>

      <div className="flex items-start space-x-3.5">
        {/* Preview Container */}
        <div
          className={`shrink-0 rounded-xl overflow-hidden border border-white/10 bg-black/50 flex items-center justify-center relative shadow-sm ${
            aspectRatio === "poster"
              ? "w-16 h-24"
              : aspectRatio === "hero"
                ? "w-32 h-18"
                : aspectRatio === "logo"
                  ? "w-28 h-14 bg-[radial-gradient(#ffffff20_1px,transparent_1px)] [background-size:6px_6px]"
                  : "w-12 h-12 bg-[radial-gradient(#ffffff20_1px,transparent_1px)] [background-size:6px_6px]"
          }`}
        >
          {value && resolved && !imgError ? (
            isVideo ? (
              <video
                src={resolved}
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={resolved}
                alt={label}
                onError={() => setImgError(true)}
                className={`w-full h-full ${
                  aspectRatio === "logo" || aspectRatio === "icon"
                    ? "object-contain p-1"
                    : "object-cover"
                }`}
              />
            )
          ) : (
            <div className="flex flex-col items-center justify-center text-zinc-500 text-[10px] p-1 text-center">
              {imgError ? (
                <span className="text-rose-400/80 text-[9px] font-medium leading-tight">
                  {t("editGame.loadError")}
                </span>
              ) : (
                <span className="opacity-40 text-[10px]">{placeholderText}</span>
              )}
            </div>
          )}
        </div>

        {/* Input & Browse Button */}
        <div className="flex-1 space-y-1.5 min-w-0">
          <div className="flex items-center space-x-2">
            <input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className="flex-1 px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono text-[11px] focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all truncate"
              placeholder={t("editGame.artworkPathPlaceholder")}
            />
            <button
              type="button"
              onClick={onBrowse}
              title={t("editGame.browseArtworkTitle")}
              className="px-3 py-2 bg-white/10 hover:bg-white/15 text-white rounded-xl text-xs font-medium flex items-center space-x-1.5 cursor-pointer shrink-0 border border-white/10 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-zinc-300" />
              <span>{t("editGame.browse")}</span>
            </button>
          </div>
          <span className="text-[10px] text-zinc-500 block truncate">
            {t("editGame.artworkFormats")}
          </span>
        </div>
      </div>
    </div>
  );
};

export const EditGameModal: React.FC<EditGameModalProps> = (props) => {
  if (!props.isOpen || !props.game) return null;
  return <EditGameModalContent key={props.game.id} {...props} game={props.game} />;
};

const EditGameModalContent: React.FC<EditGameModalProps & { game: Game }> = ({
  game,
  onClose,
  onSave,
  onOpenSteamGridDB,
  onOpenSaveManager,
  onRemoveGame
}) => {
  const { t } = useTranslation();

  const [activeTab, setActiveTab] = useState<TabKey>("general");

  // Tab 1: General Form State
  const [title, setTitle] = useState(game.title || "");
  const [sortingTitle, setSortingTitle] = useState(game.sorting_title || "");
  const [developer, setDeveloper] = useState(game.developer || "");
  const [publisher, setPublisher] = useState(game.publisher || "");
  const [releaseDate, setReleaseDate] = useState(game.release_date || "");
  const [series, setSeries] = useState(game.series || "");
  const [ageRating, setAgeRating] = useState(game.age_rating || "");
  const [region, setRegion] = useState(game.region || "");
  const [isHidden, setIsHidden] = useState<boolean>(game.is_hidden || false);

  // Tab 2: Installation & Execution
  const [source, setSource] = useState(game.source || "Manual");
  const [sourceId, setSourceId] = useState(game.source_id || "");
  const [emulatorId, setEmulatorId] = useState<string>(game.emulator_id || "");
  const [configuredConsoles, setConfiguredConsoles] = useState<ConfiguredConsole[]>([]);
  const [emulatorProfiles, setEmulatorProfiles] = useState<EmulatorProfile[]>([]);
  const [saveState, setSaveState] = useState<GameSaveState | null>(null);
  const [isDetectingSaves, setIsDetectingSaves] = useState(false);
  const [isInstalled, setIsInstalled] = useState(game.is_installed ?? true);
  const [installDirectory, setInstallDirectory] = useState(game.install_directory || "");
  const [executablePath, setExecutablePath] = useState(game.executable_path || "");
  const [launchArguments, setLaunchArguments] = useState(game.launch_arguments || "");

  useEffect(() => {
    invoke<ConfiguredConsole[]>("get_configured_consoles")
      .then((c) => setConfiguredConsoles(c || []))
      .catch((err) => console.warn("Failed to load configured consoles in EditGameModal:", err));

    invoke<EmulatorProfile[]>("get_emulator_profiles")
      .then((profs) => setEmulatorProfiles(profs || []))
      .catch((err) => console.warn("Failed to load emulator profiles in EditGameModal:", err));

    invoke<GameSaveState>("get_game_save_state", {
      gameId: game.id,
      forceRefreshDetection: false
    })
      .then((res) => setSaveState(res))
      .catch((err) => console.warn("Failed to load save state in EditGameModal:", err));
  }, [game.id]);

  // Tab 3: Play Actions (Dual Launch & Alternate Executables)
  const [playActions, setPlayActions] = useState<GameAction[]>(game.play_actions || []);

  // Scores & Playtime: Completion Status & Auto Beaten
  const [completionStatus, setCompletionStatus] = useState<string>(
    normalizeCompletionStatus(game.completion_status)
  );
  const [autoBeaten, setAutoBeaten] = useState(!!game.auto_beaten);
  const [genres, setGenres] = useState<string[]>(game.genres || []);
  const [categories, setCategories] = useState<string[]>(game.categories || []);
  const [features, setFeatures] = useState<string[]>(game.features || []);
  const [tags, setTags] = useState<string[]>(game.tags || []);
  const [platforms, setPlatforms] = useState<string[]>(game.platforms || []);

  // Tab 4: Scores & Playtime
  const [userRating, setUserRating] = useState<number | "">(
    game.user_rating !== undefined ? game.user_rating : ""
  );
  const [criticScore, setCriticScore] = useState<number | "">(
    game.critic_score !== undefined ? game.critic_score : ""
  );
  const [communityScore, setCommunityScore] = useState<number | "">(
    game.community_score !== undefined ? game.community_score : ""
  );
  const [playtimeHours, setPlaytimeHours] = useState(
    Math.floor((game.playtime_seconds || 0) / 3600)
  );
  const [playtimeMins, setPlaytimeMins] = useState(
    Math.floor(((game.playtime_seconds || 0) % 3600) / 60)
  );
  const [playCount, setPlayCount] = useState<number>(game.play_count || 0);
  const [lastPlayed, setLastPlayed] = useState(game.last_played || "");
  const [playedOnOtherDevice, setPlayedOnOtherDevice] = useState(
    Boolean(game.played_on_other_device)
  );
  const [dateAdded, setDateAdded] = useState(game.date_added || "");
  const [copiedId, setCopiedId] = useState(false);

  // Tab 5: Description & Notes
  const [description, setDescription] = useState(game.description || "");
  const [notes, setNotes] = useState(game.notes || "");

  // Tab 6: Artwork & Media
  const [coverImage, setCoverImage] = useState(game.cover_image || "");
  const [backgroundImage, setBackgroundImage] = useState(game.background_image || "");
  const [logoImage, setLogoImage] = useState(game.logo_image || "");
  const [iconImage, setIconImage] = useState(game.icon_image || "");

  // Tab 7: Links
  const [links, setLinks] = useState<GameLink[]>(game.links || []);
  const [newLinkTitle, setNewLinkTitle] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");

  // Metadata Downloader & Diff State
  const [isProviderPickerOpen, setIsProviderPickerOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<"steam" | "epic" | "igdb" | "3dm">("steam");
  const [searchTitle, setSearchTitle] = useState("");
  const [isFetchingProviderMeta, setIsFetchingProviderMeta] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [metadataDiff, setMetadataDiff] = useState<MetadataComparison | null>(null);

  const handleFetchMetadataFromProvider = async () => {
    try {
      setIsFetchingProviderMeta(true);
      setFetchError(null);
      const res = await invoke<MetadataComparison>("fetch_metadata_from_source", {
        title: searchTitle.trim() || title.trim(),
        provider: selectedProvider,
        gameId: game.id
      });
      setMetadataDiff(res);
      setIsProviderPickerOpen(false);
    } catch (err: any) {
      setFetchError(
        typeof err === "string" ? err : err.message || t("editGame.fetchMetadataFailed")
      );
    } finally {
      setIsFetchingProviderMeta(false);
    }
  };

  const handleApplyMetadataDiff = (applied: Partial<Game>) => {
    if (applied.title !== undefined) setTitle(applied.title);
    if (applied.description !== undefined) setDescription(applied.description);
    if (applied.developer !== undefined) setDeveloper(applied.developer);
    if (applied.publisher !== undefined) setPublisher(applied.publisher);
    if (applied.release_date !== undefined) setReleaseDate(applied.release_date);
    if (applied.genres !== undefined) setGenres(applied.genres);
    if (applied.features !== undefined) setFeatures(applied.features);
    if (applied.critic_score !== undefined) setCriticScore(applied.critic_score);
    if (applied.community_score !== undefined) setCommunityScore(applied.community_score);
    if (applied.age_rating !== undefined) setAgeRating(applied.age_rating);
    if (applied.series !== undefined) setSeries(applied.series);
    if (applied.cover_image !== undefined) setCoverImage(applied.cover_image);
    if (applied.background_image !== undefined) setBackgroundImage(applied.background_image);
    if (applied.links !== undefined) setLinks(applied.links);
  };

  // Tag input temporary buffer
  const [tagInput, setTagInput] = useState<{ [key: string]: string }>({});

  const handleCopyId = () => {
    navigator.clipboard.writeText(game.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleBrowseDirectory = async () => {
    try {
      const selected = await invoke<string | null>("select_directory");
      if (selected) {
        setInstallDirectory(selected);
      }
    } catch (e) {
      console.warn("Browse directory error:", e);
    }
  };

  const handleBrowseFile = async () => {
    try {
      const selected = await invoke<string | null>("select_file", {
        filter: "Executable (*.exe)|*.exe|All files (*.*)|*.*"
      });
      if (selected) {
        setExecutablePath(selected);
      }
    } catch (e) {
      console.warn("Browse file error:", e);
    }
  };

  const handleBrowseRom = async () => {
    try {
      const selected = await invoke<string | null>("select_file", {
        filter:
          "ROM and Disc Images (*.iso;*.cue;*.chd;*.rvz;*.wbfs;*.cso;*.gba;*.gbc;*.gb;*.nes;*.sfc;*.smc;*.n64;*.z64;*.v64;*.nds;*.3ds;*.cia;*.nsp;*.xci;*.pkg;*.bin;*.zip;*.7z)|*.iso;*.cue;*.chd;*.rvz;*.wbfs;*.cso;*.gba;*.gbc;*.gb;*.nes;*.sfc;*.smc;*.n64;*.z64;*.v64;*.nds;*.3ds;*.cia;*.nsp;*.xci;*.pkg;*.bin;*.zip;*.7z|All files (*.*)|*.*"
      });
      if (selected) {
        setExecutablePath(selected);
      }
    } catch (e) {
      console.warn("Browse ROM file error:", e);
    }
  };

  const handleBrowseArtwork = async (onSelected: (path: string) => void) => {
    try {
      const selected = await invoke<string | null>("select_file", {
        filter:
          "Artwork Files (*.png;*.jpg;*.jpeg;*.webp;*.gif;*.webm;*.mp4)|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.webm;*.mp4|All files (*.*)|*.*"
      });
      if (selected) {
        onSelected(selected);
      }
    } catch (e) {
      console.warn("Browse artwork error:", e);
    }
  };

  const handleAddPlayAction = () => {
    const newAction: GameAction = {
      id: crypto.randomUUID(),
      name: t("editGame.playWithMods"),
      path: "",
      arguments: "",
      working_dir: "",
      is_primary: playActions.length === 0
    };
    setPlayActions([...playActions, newAction]);
  };

  const handleUpdatePlayAction = (id: string, updates: Partial<GameAction>) => {
    setPlayActions((prev) =>
      prev.map((act) => {
        if (act.id === id) {
          return { ...act, ...updates };
        }
        if (updates.is_primary && act.id !== id) {
          return { ...act, is_primary: false };
        }
        return act;
      })
    );
  };

  const handleRemovePlayAction = (id: string) => {
    setPlayActions((prev) => prev.filter((act) => act.id !== id));
  };

  const handleBrowseActionFile = async (actionId: string) => {
    try {
      const selected = await invoke<string | null>("select_file", {
        filter: "Executables & Scripts (*.exe;*.bat;*.cmd)|*.exe;*.bat;*.cmd|All files (*.*)|*.*"
      });
      if (selected) {
        handleUpdatePlayAction(actionId, { path: selected });
      }
    } catch (e) {
      console.warn("Browse action file error:", e);
    }
  };

  const handleBrowseActionDirectory = async (actionId: string) => {
    try {
      const selected = await invoke<string | null>("select_directory");
      if (selected) {
        handleUpdatePlayAction(actionId, { working_dir: selected });
      }
    } catch (e) {
      console.warn("Browse action directory error:", e);
    }
  };

  const handleOpenFolder = async (path: string) => {
    if (!path.trim()) return;
    try {
      await openUrl(`file:///${path}`);
    } catch (e) {
      console.warn("Failed to open folder:", e);
    }
  };

  const handleAddLink = () => {
    if (!newLinkUrl.trim()) return;
    setLinks([
      ...links,
      {
        title: newLinkTitle.trim() || t("editGame.defaultLinkTitle"),
        url: newLinkUrl.trim()
      }
    ]);
    setNewLinkTitle("");
    setNewLinkUrl("");
  };

  const handleRemoveLink = (idx: number) => {
    setLinks(links.filter((_, i) => i !== idx));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    const totalSecs = Math.max(0, (playtimeHours * 60 + playtimeMins) * 60);

    const updated: Game = {
      ...game,
      title: title.trim(),
      sorting_title: sortingTitle.trim() || undefined,
      developer: developer.trim() || undefined,
      publisher: publisher.trim() || undefined,
      release_date: releaseDate.trim() || undefined,
      series: series.trim() || undefined,
      age_rating: ageRating.trim() || undefined,
      region: region.trim() || undefined,

      source: source.trim() || "Manual",
      source_id: sourceId.trim() || undefined,
      emulator_id: emulatorId.trim() || undefined,
      is_installed: isInstalled,
      install_directory: installDirectory.trim() || undefined,
      executable_path: executablePath.trim() || undefined,
      launch_arguments: launchArguments.trim() || undefined,
      size_on_disk: game.size_on_disk,

      completion_status: completionStatus,
      genres,
      categories,
      features,
      tags,
      platforms,

      user_rating: userRating !== "" ? Number(userRating) : undefined,
      critic_score: criticScore !== "" ? Number(criticScore) : undefined,
      community_score: communityScore !== "" ? Number(communityScore) : undefined,
      playtime_seconds: totalSecs,
      play_count: playCount > 0 ? playCount : undefined,
      last_played: lastPlayed.trim() || undefined,
      date_added: dateAdded.trim() || undefined,

      description: description.trim() || undefined,
      notes: notes.trim() || undefined,

      cover_image: coverImage.trim() || undefined,
      background_image: backgroundImage.trim() || undefined,
      logo_image: logoImage.trim() || undefined,
      icon_image: iconImage.trim() || undefined,

      links,
      is_hidden: isHidden,
      play_actions: playActions,
      auto_beaten: autoBeaten,
      beaten_prompt_playtime: game.beaten_prompt_playtime,
      cloud_save_enabled: game.cloud_save_enabled,
      cloud_save_retention_override: game.cloud_save_retention_override,
      played_on_other_device: playedOnOtherDevice,
      last_played_device_id: playedOnOtherDevice ? game.last_played_device_id : undefined
    };

    onSave(updated);
    onClose();
  };

  const addTagItem = (
    field: "genres" | "categories" | "features" | "tags" | "platforms",
    value: string
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (field === "genres" && !genres.includes(trimmed)) setGenres([...genres, trimmed]);
    if (field === "categories" && !categories.includes(trimmed))
      setCategories([...categories, trimmed]);
    if (field === "features" && !features.includes(trimmed)) setFeatures([...features, trimmed]);
    if (field === "tags" && !tags.includes(trimmed)) setTags([...tags, trimmed]);
    if (field === "platforms" && !platforms.includes(trimmed))
      setPlatforms([...platforms, trimmed]);
    setTagInput((prev) => ({ ...prev, [field]: "" }));
  };

  const removeTagItem = (
    field: "genres" | "categories" | "features" | "tags" | "platforms",
    value: string
  ) => {
    if (field === "genres") setGenres(genres.filter((x) => x !== value));
    if (field === "categories") setCategories(categories.filter((x) => x !== value));
    if (field === "features") setFeatures(features.filter((x) => x !== value));
    if (field === "tags") setTags(tags.filter((x) => x !== value));
    if (field === "platforms") setPlatforms(platforms.filter((x) => x !== value));
  };

  const resolvedHeaderCover = resolveImageSrc(coverImage);

  // Tabs configuration - subtle monochrome icons and clean glass active state
  const tabs: Array<{
    key: TabKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: "general", label: t("editGame.tabs.general"), icon: Info },
    { key: "installation", label: t("editGame.tabs.installation"), icon: HardDrive },
    { key: "actions", label: t("editGame.tabs.actions"), icon: Layers },
    { key: "tags", label: t("editGame.tabs.tags"), icon: Tag },
    { key: "scores", label: t("editGame.tabs.scores"), icon: Trophy },
    { key: "description", label: t("editGame.tabs.description"), icon: FileText },
    { key: "artwork", label: t("editGame.tabs.artwork"), icon: Image },
    { key: "links", label: t("editGame.tabs.links"), icon: Link2 }
  ];

  return (
    <div
      onClick={onClose}
      data-theme-part="edit-game-modal"
      className="fixed inset-0 z-50 theme-modal-backdrop flex items-center justify-center p-4 select-none animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-theme-part="modal-container"
        data-gamepad-zone="modal"
        className="theme-modal-container rounded-2xl w-full max-w-4xl h-[720px] max-h-[92vh] flex flex-col overflow-hidden text-xs text-zinc-200"
      >
        {/* Top Header */}
        <div className="px-6 py-3.5 theme-modal-header flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3.5 min-w-0">
            <div className="w-9 h-12 rounded-lg bg-black/40 border border-white/10 overflow-hidden shrink-0 shadow-sm flex items-center justify-center">
              {coverImage && resolvedHeaderCover ? (
                isVideoSrc(resolvedHeaderCover) ? (
                  <video
                    src={resolvedHeaderCover}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="w-full h-full object-cover pointer-events-none"
                  />
                ) : (
                  <img src={resolvedHeaderCover} alt="" className="w-full h-full object-cover" />
                )
              ) : (
                <PlatformIcon platform={platforms[0] || source} className="w-5 h-5 text-zinc-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-bold text-white truncate max-w-md">
                  {title || t("editGame.untitledGame")}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 text-[10px] font-medium border border-white/10">
                  {getSourceDisplayName(source, t)}
                </span>
                {isInstalled && (
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 text-[10px] font-medium border border-white/10">
                    {t("editGame.installed")}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400">{t("editGame.subtitle")}</p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label={t("editGame.close")}
            data-gamepad-close="true"
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer border border-white/5"
          >
            <X className="w-4 h-4 text-zinc-400" />
          </button>
        </div>

        {/* Modal Body: Left Sidebar Tabs + Right Scrollable Form Pane */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Tabs Sidebar (~210px) */}
          <div
            data-gamepad-tabs="true"
            className="w-52 border-r border-white/10 bg-white/[0.02] p-2.5 space-y-1 shrink-0 overflow-y-auto"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-gamepad-tab-active={isActive ? "true" : undefined}
                  onClick={() => setActiveTab(tab.key)}
                  className={`w-full flex items-center space-x-2.5 px-3 py-2.5 rounded-xl text-left text-xs transition-all cursor-pointer ${
                    isActive
                      ? "bg-white/15 text-white font-semibold border border-white/15 shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05]"
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isActive ? "text-white" : "text-zinc-400"
                    }`}
                  />
                  <span className="font-medium">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Right Content Pane */}
          <form
            id="edit-game-form"
            onSubmit={handleSave}
            className="flex-1 overflow-y-auto p-6 space-y-6 bg-transparent"
          >
            {/* TAB 1: GENERAL */}
            {activeTab === "general" && (
              <div className="space-y-4 animate-in fade-in duration-100">
                <div className="border-b border-white/10 pb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                    <Info className="w-4 h-4 text-zinc-400" />
                    <span>{t("editGame.generalMetadata")}</span>
                  </h3>
                  <span className="text-[11px] text-zinc-400">
                    {t("editGame.generalDescription")}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Title */}
                  <div className="sm:col-span-2">
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <FileText className="w-3.5 h-3.5 text-zinc-400" />
                      <span>
                        {t("editGame.title")} <span className="text-rose-400">*</span>
                      </span>
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all"
                      placeholder={t("editGame.titlePlaceholder")}
                    />
                  </div>

                  {/* Sorting Title */}
                  <div className="sm:col-span-2">
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.sortingTitle")}</span>
                    </label>
                    <input
                      type="text"
                      value={sortingTitle}
                      onChange={(e) => setSortingTitle(e.target.value)}
                      className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all"
                      placeholder={t("editGame.sortingTitlePlaceholder")}
                    />
                  </div>

                  {/* Developer */}
                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Building className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.developer")}</span>
                    </label>
                    <input
                      type="text"
                      value={developer}
                      onChange={(e) => setDeveloper(e.target.value)}
                      className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all"
                      placeholder={t("editGame.developerPlaceholder")}
                    />
                  </div>

                  {/* Publisher */}
                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Building2 className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.publisher")}</span>
                    </label>
                    <input
                      type="text"
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                      className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all"
                      placeholder={t("editGame.publisherPlaceholder")}
                    />
                  </div>

                  {/* Release Date */}
                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.releaseDate")}</span>
                    </label>
                    <input
                      type="text"
                      value={releaseDate}
                      onChange={(e) => setReleaseDate(e.target.value)}
                      className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all font-mono"
                      placeholder={t("editGame.releaseDatePlaceholder")}
                    />
                  </div>

                  {/* Series */}
                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Layers className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.series")}</span>
                    </label>
                    <input
                      type="text"
                      value={series}
                      onChange={(e) => setSeries(e.target.value)}
                      className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all"
                      placeholder={t("editGame.seriesPlaceholder")}
                    />
                  </div>

                  {/* Age Rating */}
                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.ageRating")}</span>
                    </label>
                    <select
                      value={ageRating}
                      onChange={(e) => setAgeRating(e.target.value)}
                      className="w-full px-3 py-2 bg-[#18181b] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 transition-all cursor-pointer"
                    >
                      <option value="">{t("editGame.ageRatingOptions.notRated")}</option>
                      <option value="ESRB Everyone">
                        {t("editGame.ageRatingOptions.esrbEveryone")}
                      </option>
                      <option value="ESRB Everyone 10+">
                        {t("editGame.ageRatingOptions.esrbEveryone10")}
                      </option>
                      <option value="ESRB Teen">{t("editGame.ageRatingOptions.esrbTeen")}</option>
                      <option value="ESRB Mature 17+">
                        {t("editGame.ageRatingOptions.esrbMature")}
                      </option>
                      <option value="PEGI 3">PEGI 3</option>
                      <option value="PEGI 7">PEGI 7</option>
                      <option value="PEGI 12">PEGI 12</option>
                      <option value="PEGI 16">PEGI 16</option>
                      <option value="PEGI 18">PEGI 18</option>
                    </select>
                  </div>

                  {/* Region */}
                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Globe className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.region")}</span>
                    </label>
                    <select
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full px-3 py-2 bg-[#18181b] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 transition-all cursor-pointer"
                    >
                      <option value="">{t("editGame.regionOptions.worldwide")}</option>
                      <option value="North America">
                        {t("editGame.regionOptions.northAmerica")}
                      </option>
                      <option value="Europe">{t("editGame.regionOptions.europe")}</option>
                      <option value="Japan">{t("editGame.regionOptions.japan")}</option>
                      <option value="Asia">{t("editGame.regionOptions.asia")}</option>
                    </select>
                  </div>

                  {/* Hidden Game Privacy Setting */}
                  <div className="sm:col-span-2 pt-2 border-t border-white/5">
                    <label className="flex items-center space-x-3 cursor-pointer group p-3 bg-white/[0.02] hover:bg-white/[0.04] border border-white/5 hover:border-white/10 rounded-xl transition-colors">
                      <input
                        type="checkbox"
                        checked={isHidden}
                        onChange={(e) => setIsHidden(e.target.checked)}
                        className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 cursor-pointer accent-[var(--app-accent-color)]"
                      />
                      <div className="space-y-0.5">
                        <div className="text-zinc-200 font-semibold group-hover:text-white transition-colors">
                          {t("editGame.hideGame")}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {t("editGame.hideGameDescription")}
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: INSTALLATION & LAUNCH */}
            {activeTab === "installation" && (
              <div className="space-y-4 animate-in fade-in duration-100">
                <div className="border-b border-white/10 pb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                    <HardDrive className="w-4 h-4 text-zinc-400" />
                    <span>{t("editGame.installationExecution")}</span>
                  </h3>
                  <span className="text-[11px] text-zinc-400">
                    {t("editGame.installationDescription")}
                  </span>
                </div>

                <div className="space-y-4">
                  {/* Source / Provider & Status */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                        <Layers className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{t("editGame.librarySource")}</span>
                      </label>
                      <select
                        value={source}
                        onChange={(e) => setSource(e.target.value)}
                        className="w-full px-3 py-2 bg-[#18181b] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 transition-all cursor-pointer"
                      >
                        <option value="Steam">Steam</option>
                        <option value="Manual">{t("editGame.sourceOptions.manual")}</option>
                        <option value="Epic">Epic Games</option>
                        <option value="GOG">GOG Galaxy</option>
                        <option value="Xbox">Xbox Game Pass</option>
                        <option value="EA">EA App</option>
                        <option value="Ubisoft">Ubisoft Connect</option>
                        <option value="Emulation">{t("editGame.sourceOptions.emulation")}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{t("editGame.installationStatus")}</span>
                      </label>
                      <label className="flex items-center space-x-3 px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={isInstalled}
                          onChange={(e) => setIsInstalled(e.target.checked)}
                          className="w-4 h-4 accent-white rounded cursor-pointer"
                        />
                        <span className="font-medium text-white">
                          {t("editGame.installedLocally")}
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* Installation Folder & Executable / ROM Configuration */}
                  {source.toLowerCase() === "emulation" ? (
                    <>
                      {/* ROM File Path */}
                      <div>
                        <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                          <FileCode className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{t("editGame.romPath")}</span>
                        </label>
                        <div className="flex items-center space-x-2">
                          <input
                            type="text"
                            value={executablePath}
                            onChange={(e) => setExecutablePath(e.target.value)}
                            className="flex-1 px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono text-[11px] focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all truncate"
                            placeholder={t("editGame.romPathPlaceholder")}
                          />
                          <button
                            type="button"
                            onClick={handleBrowseRom}
                            title={t("editGame.browseRomTitle")}
                            className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-medium flex items-center space-x-1.5 cursor-pointer shrink-0 transition-colors border border-white/10"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-zinc-300" />
                            <span>{t("editGame.selectRom")}</span>
                          </button>
                        </div>
                      </div>

                      {/* Emulator Profile Selector */}
                      <div>
                        <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                          <PlatformIcon
                            platform="emulation"
                            className="w-3.5 h-3.5 text-zinc-400"
                          />
                          <span>{t("editGame.emulatorProfile")}</span>
                        </label>
                        <select
                          value={emulatorId}
                          onChange={(e) => setEmulatorId(e.target.value)}
                          className="w-full px-3 py-2 bg-[#18181b] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 transition-all cursor-pointer text-xs"
                        >
                          <option value="">{t("editGame.emulatorDefault")}</option>
                          {configuredConsoles.map((conf) => (
                            <option key={conf.id} value={conf.id}>
                              {conf.name} ({conf.emulator_name}
                              {conf.core_name ? ` - ${conf.core_name}` : ""})
                            </option>
                          ))}
                          {emulatorProfiles.map((prof) => (
                            <option key={prof.id} value={prof.id}>
                              {prof.name}{" "}
                              {prof.emulator_type === "retroarch" && prof.selected_core
                                ? t("editGame.coreLabel", { core: prof.selected_core })
                                : prof.supported_platforms.length > 0
                                  ? `(${prof.supported_platforms.join(", ")})`
                                  : ""}
                            </option>
                          ))}
                        </select>
                        <span className="text-[10px] text-zinc-500 mt-1 block">
                          {t("editGame.emulatorProfileDescription")}
                        </span>
                      </div>

                      {/* Custom Launch Arguments Override */}
                      <div>
                        <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                          <Terminal className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{t("editGame.customLaunchArguments")}</span>
                        </label>
                        <input
                          type="text"
                          value={launchArguments}
                          onChange={(e) => setLaunchArguments(e.target.value)}
                          className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono text-[11px] focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all"
                          placeholder={t("editGame.customLaunchArgumentsPlaceholder")}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Installation Folder */}
                      <div>
                        <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                          <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{t("editGame.installationFolder")}</span>
                        </label>
                        <div className="flex items-center space-x-2">
                          <input
                            type="text"
                            value={installDirectory}
                            onChange={(e) => setInstallDirectory(e.target.value)}
                            className="flex-1 px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono text-[11px] focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all truncate"
                            placeholder={t("editGame.installationFolderPlaceholder")}
                          />
                          <button
                            type="button"
                            onClick={handleBrowseDirectory}
                            title={t("editGame.browseFolderTitle")}
                            className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-medium flex items-center space-x-1.5 cursor-pointer shrink-0 transition-colors border border-white/10"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-zinc-300" />
                            <span>{t("editGame.browse")}</span>
                          </button>
                          {installDirectory && (
                            <button
                              type="button"
                              onClick={() => handleOpenFolder(installDirectory)}
                              title={t("editGame.openFolderTitle")}
                              className="px-3 py-2 bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white rounded-xl text-xs cursor-pointer shrink-0 transition-colors border border-white/10"
                            >
                              {t("editGame.open")}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Executable Path */}
                      <div>
                        <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                          <FileCode className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{t("editGame.executablePath")}</span>
                        </label>
                        <div className="flex items-center space-x-2">
                          <input
                            type="text"
                            value={executablePath}
                            onChange={(e) => setExecutablePath(e.target.value)}
                            className="flex-1 px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono text-[11px] focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all truncate"
                            placeholder={t("editGame.executablePathPlaceholder")}
                          />
                          <button
                            type="button"
                            onClick={handleBrowseFile}
                            title={t("editGame.browseExecutableTitle")}
                            className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-medium flex items-center space-x-1.5 cursor-pointer shrink-0 transition-colors border border-white/10"
                          >
                            <FileCode className="w-3.5 h-3.5 text-zinc-300" />
                            <span>{t("editGame.selectExecutable")}</span>
                          </button>
                        </div>
                      </div>

                      {/* Launch Arguments / Options */}
                      <div>
                        <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                          <Terminal className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{t("editGame.launchArguments")}</span>
                        </label>
                        <input
                          type="text"
                          value={launchArguments}
                          onChange={(e) => setLaunchArguments(e.target.value)}
                          className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono text-[11px] focus:outline-none focus:border-white/30 focus:bg-white/[0.08] transition-all"
                          placeholder={t("editGame.launchArgumentsPlaceholder")}
                        />
                        <span className="text-[10px] text-zinc-500 mt-1 block">
                          {t("editGame.launchArgumentsDescription")}
                        </span>
                      </div>
                    </>
                  )}

                  {/* Save & Config Locations */}
                  <div className="pt-2 border-t border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-zinc-300 font-medium flex items-center space-x-1.5">
                        <Cloud className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{t("editGame.saveConfigLocations")}</span>
                      </label>
                      <div className="flex items-center space-x-2">
                        <button
                          type="button"
                          disabled={isDetectingSaves}
                          onClick={async () => {
                            setIsDetectingSaves(true);
                            try {
                              const res = await invoke<GameSaveState>("get_game_save_state", {
                                gameId: game.id,
                                forceRefreshDetection: true
                              });
                              setSaveState(res);
                            } finally {
                              setIsDetectingSaves(false);
                            }
                          }}
                          className="px-2.5 py-1 bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white rounded-lg text-[11px] flex items-center space-x-1 border border-white/10 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${isDetectingSaves ? "animate-spin" : ""}`}
                          />
                          <span>{t("editGame.autoDetect")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const selected = await invoke<string | null>("select_directory");
                            if (!selected || !saveState) return;
                            const nextSaves = [...saveState.custom_save_paths, selected];
                            const res = await invoke<GameSaveState>("save_custom_save_paths", {
                              gameId: game.id,
                              savePaths: nextSaves,
                              configPaths: saveState.custom_config_paths
                            });
                            setSaveState(res);
                          }}
                          className="px-2.5 py-1 bg-white/10 hover:bg-white/15 text-white rounded-lg text-[11px] flex items-center space-x-1 border border-white/10 cursor-pointer"
                        >
                          <FolderOpen className="w-3 h-3 text-zinc-300" />
                          <span>{t("editGame.addSaveFolder")}</span>
                        </button>
                        {onOpenSaveManager && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenSaveManager(game);
                            }}
                            className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[11px] font-semibold border border-white/10 cursor-pointer"
                          >
                            {t("editGame.cloudSaves")}
                          </button>
                        )}
                      </div>
                    </div>

                    {saveState && saveState.save_paths.length > 0 ? (
                      <div className="space-y-1.5">
                        {saveState.save_paths.map((sp) => (
                          <div
                            key={sp.path}
                            className="flex items-center justify-between gap-2 px-3 py-2 bg-white/[0.03] border border-white/10 rounded-xl"
                          >
                            <div className="min-w-0">
                              <div className="font-mono text-[11px] text-zinc-200 truncate">
                                {sp.path}
                              </div>
                              <div className="text-[10px] text-zinc-500">
                                {sp.origin} ·{" "}
                                {sp.exists
                                  ? t("editGame.fileCount", { count: sp.file_count })
                                  : t("editGame.saveNotCreated")}
                              </div>
                            </div>
                            <div className="flex items-center space-x-1.5 shrink-0">
                              {sp.exists && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenFolder(sp.path)}
                                  className="px-2.5 py-1 bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white rounded-lg text-[11px] cursor-pointer border border-white/10"
                                >
                                  {t("editGame.open")}
                                </button>
                              )}
                              {sp.origin === "custom" && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextSaves = saveState.custom_save_paths.filter(
                                      (p) => p !== sp.path
                                    );
                                    const res = await invoke<GameSaveState>(
                                      "save_custom_save_paths",
                                      {
                                        gameId: game.id,
                                        savePaths: nextSaves,
                                        configPaths: saveState.custom_config_paths
                                      }
                                    );
                                    setSaveState(res);
                                  }}
                                  className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                                  title={t("editGame.removeCustomSavePath")}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="px-3 py-2 bg-white/[0.02] border border-dashed border-white/10 rounded-xl text-[11px] text-zinc-500">
                        {t("editGame.noSaveLocation")}
                      </div>
                    )}

                    {saveState && saveState.config_paths.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold block">
                          {t("editGame.configLocations")}
                        </span>
                        {saveState.config_paths.map((cp) => (
                          <div
                            key={cp.path}
                            className="flex items-center justify-between gap-2 px-3 py-1.5 bg-white/[0.02] border border-white/5 rounded-xl"
                          >
                            <span className="font-mono text-[10px] text-zinc-400 truncate">
                              {cp.path}
                            </span>
                            {cp.exists && (
                              <button
                                type="button"
                                onClick={() => handleOpenFolder(cp.path)}
                                className="px-2 py-0.5 bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white rounded text-[10px] cursor-pointer shrink-0"
                              >
                                {t("editGame.open")}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Size on Disk (Read-Only Hardware Display) */}
                  <div className="pt-2">
                    <div className="p-3.5 bg-white/[0.03] border border-white/10 rounded-2xl flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-zinc-300 shadow-sm">
                          <HardDrive className="w-4 h-4 text-zinc-400" />
                        </div>
                        <div>
                          <span className="text-[10px] uppercase tracking-wider font-semibold text-zinc-400 block">
                            {t("editGame.sizeOnDisk")}
                          </span>
                          <span className="text-sm font-semibold font-mono text-white">
                            {game.size_on_disk && game.size_on_disk > 0
                              ? formatFileSize(game.size_on_disk)
                              : t("editGame.sizeUnknown")}
                          </span>
                        </div>
                      </div>
                      <span className="text-[10px] text-zinc-500 max-w-xs text-right">
                        {t("editGame.sizeDescription")}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB: PLAY ACTIONS (DUAL LAUNCH / MODDED CONFIGURATIONS) */}
            {activeTab === "actions" && (
              <div className="space-y-4 animate-in fade-in duration-100">
                <div className="border-b border-white/10 pb-2 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                      <Layers className="w-4 h-4 theme-accent-text" />
                      <span>{t("editGame.playActionsTitle")}</span>
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {t("editGame.playActionsDescription")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddPlayAction}
                    className="px-3 py-1.5 theme-accent-btn rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer shadow-md"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t("editGame.addPlayAction")}</span>
                  </button>
                </div>

                {playActions.length === 0 ? (
                  <div className="p-8 border border-dashed border-white/10 rounded-2xl text-center space-y-3 bg-white/[0.01]">
                    <Layers className="w-8 h-8 text-zinc-600 mx-auto" />
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-zinc-300">
                        {t("editGame.noPlayActions")}
                      </p>
                      <p className="text-[11px] text-zinc-500 max-w-md mx-auto">
                        {t("editGame.noPlayActionsDescription")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddPlayAction}
                      className="px-3.5 py-1.5 bg-white/10 hover:bg-white/15 text-white rounded-xl text-xs font-medium inline-flex items-center space-x-1.5 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t("editGame.createFirstAction")}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {playActions.map((act, idx) => (
                      <div
                        key={act.id}
                        className="p-4 bg-white/[0.03] border border-white/10 rounded-2xl space-y-3 relative hover:border-white/15 transition-all"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <span className="w-5 h-5 rounded-full theme-accent-pill flex items-center justify-center font-mono text-[10px] font-bold">
                              {idx + 1}
                            </span>
                            <span className="font-bold text-xs text-white">
                              {act.name || t("editGame.untitledAction")}
                            </span>
                            {act.is_primary && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded theme-accent-pill font-mono font-semibold">
                                {t("editGame.primaryAction")}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center space-x-2">
                            <label className="flex items-center space-x-1.5 text-[11px] text-zinc-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={act.is_primary ?? false}
                                onChange={(e) =>
                                  handleUpdatePlayAction(act.id, {
                                    is_primary: e.target.checked
                                  })
                                }
                                className="w-3.5 h-3.5 rounded bg-zinc-800 border-zinc-700 cursor-pointer accent-[var(--app-accent-color)]"
                              />
                              <span>{t("editGame.setAsPrimary")}</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => handleRemovePlayAction(act.id)}
                              title={t("editGame.deleteAction")}
                              className="p-1 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          {/* Action Name */}
                          <div className="sm:col-span-2">
                            <label className="block text-zinc-400 text-[11px] mb-1">
                              {t("editGame.actionName")}
                            </label>
                            <input
                              type="text"
                              value={act.name}
                              onChange={(e) =>
                                handleUpdatePlayAction(act.id, { name: e.target.value })
                              }
                              placeholder={t("editGame.actionNamePlaceholder")}
                              className="w-full px-3 py-1.5 bg-white/[0.04] border border-white/10 rounded-xl text-white font-medium focus:outline-none focus:border-white/30"
                            />
                          </div>

                          {/* Executable Path / URL */}
                          <div className="sm:col-span-2">
                            <label className="block text-zinc-400 text-[11px] mb-1">
                              {t("editGame.actionPath")}
                            </label>
                            <div className="flex items-center space-x-2">
                              <input
                                type="text"
                                value={act.path}
                                onChange={(e) =>
                                  handleUpdatePlayAction(act.id, { path: e.target.value })
                                }
                                placeholder={t("editGame.actionPathPlaceholder")}
                                className="flex-1 px-3 py-1.5 bg-white/[0.04] border border-white/10 rounded-xl text-white font-mono text-[11px] focus:outline-none focus:border-white/30"
                              />
                              <button
                                type="button"
                                onClick={() => handleBrowseActionFile(act.id)}
                                className="px-3 py-1.5 bg-white/10 hover:bg-white/15 text-white rounded-xl text-xs font-semibold flex items-center space-x-1 cursor-pointer shrink-0 border border-white/10"
                              >
                                <FolderOpen className="w-3.5 h-3.5 text-zinc-300" />
                                <span>{t("editGame.browse")}</span>
                              </button>
                            </div>
                          </div>

                          {/* Arguments */}
                          <div>
                            <label className="block text-zinc-400 text-[11px] mb-1">
                              {t("editGame.actionArguments")}
                            </label>
                            <input
                              type="text"
                              value={act.arguments || ""}
                              onChange={(e) =>
                                handleUpdatePlayAction(act.id, { arguments: e.target.value })
                              }
                              placeholder={t("editGame.actionArgumentsPlaceholder")}
                              className="w-full px-3 py-1.5 bg-white/[0.04] border border-white/10 rounded-xl text-white font-mono text-[11px] focus:outline-none focus:border-white/30"
                            />
                          </div>

                          {/* Working Directory */}
                          <div>
                            <label className="block text-zinc-400 text-[11px] mb-1">
                              {t("editGame.workingDirectory")}
                            </label>
                            <div className="flex items-center space-x-2">
                              <input
                                type="text"
                                value={act.working_dir || ""}
                                onChange={(e) =>
                                  handleUpdatePlayAction(act.id, { working_dir: e.target.value })
                                }
                                placeholder={t("editGame.workingDirectoryPlaceholder")}
                                className="flex-1 px-3 py-1.5 bg-white/[0.04] border border-white/10 rounded-xl text-white font-mono text-[11px] focus:outline-none focus:border-white/30"
                              />
                              <button
                                type="button"
                                onClick={() => handleBrowseActionDirectory(act.id)}
                                className="px-2.5 py-1.5 bg-white/10 hover:bg-white/15 text-white rounded-xl text-xs font-medium flex items-center space-x-1 cursor-pointer shrink-0 border border-white/10"
                              >
                                <FolderOpen className="w-3.5 h-3.5 text-zinc-300" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: TAGS & CATEGORIZATION */}
            {activeTab === "tags" && (
              <div className="space-y-4 animate-in fade-in duration-100">
                <div className="border-b border-white/10 pb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                    <Tag className="w-4 h-4 text-zinc-400" />
                    <span>{t("editGame.categorizationTags")}</span>
                  </h3>
                  <span className="text-[11px] text-zinc-400">
                    {t("editGame.categorizationDescription")}
                  </span>
                </div>

                {/* Genres */}
                <div>
                  <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                    <Tag className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{t("editGame.genres")}</span>
                  </label>
                  <div className="p-3 bg-white/[0.03] border border-white/10 rounded-xl space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {genres.map((g) => (
                        <span
                          key={g}
                          className="px-2.5 py-1 rounded-lg bg-white/10 text-zinc-200 border border-white/10 text-xs font-medium flex items-center space-x-1"
                        >
                          <span>{g}</span>
                          <button
                            type="button"
                            onClick={() => removeTagItem("genres", g)}
                            className="hover:text-white cursor-pointer ml-1 text-zinc-400"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center space-x-2">
                      <input
                        type="text"
                        value={tagInput.genres || ""}
                        onChange={(e) => setTagInput({ ...tagInput, genres: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addTagItem("genres", tagInput.genres || "");
                          }
                        }}
                        placeholder={t("editGame.addGenrePlaceholder")}
                        className="flex-1 px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-lg text-white text-xs focus:outline-none focus:border-white/30"
                      />
                      <button
                        type="button"
                        onClick={() => addTagItem("genres", tagInput.genres || "")}
                        className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-medium cursor-pointer border border-white/10 transition-colors"
                      >
                        {t("editGame.add")}
                      </button>
                    </div>
                    {/* Quick presets */}
                    <div className="flex flex-wrap gap-1 pt-1">
                      {[
                        "Action",
                        "Adventure",
                        "RPG",
                        "Indie",
                        "Strategy",
                        "Simulation",
                        "Shooter",
                        "Platformer",
                        "Sandbox",
                        "Puzzle"
                      ].map((preset) => (
                        <button
                          type="button"
                          key={preset}
                          onClick={() => addTagItem("genres", preset)}
                          disabled={genres.includes(preset)}
                          className="text-[10px] px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer transition-colors"
                        >
                          + {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Platforms */}
                <div>
                  <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                    <Monitor className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{t("editGame.platforms")}</span>
                  </label>
                  <div className="p-3 bg-white/[0.03] border border-white/10 rounded-xl space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {platforms.map((p) => (
                        <span
                          key={p}
                          className="px-2.5 py-1 rounded-lg bg-white/10 text-zinc-200 border border-white/10 text-xs font-medium flex items-center space-x-1"
                        >
                          <span>{p}</span>
                          <button
                            type="button"
                            onClick={() => removeTagItem("platforms", p)}
                            className="hover:text-white cursor-pointer ml-1 text-zinc-400"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {[
                        "Windows",
                        "Linux",
                        "Macintosh",
                        "Steam Deck",
                        "PlayStation",
                        "Xbox",
                        "Nintendo Switch"
                      ].map((preset) => (
                        <button
                          type="button"
                          key={preset}
                          onClick={() => addTagItem("platforms", preset)}
                          disabled={platforms.includes(preset)}
                          className="text-[10px] px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer transition-colors"
                        >
                          + {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Features & Tags */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.features")}</span>
                    </label>
                    <div className="p-3 bg-white/[0.03] border border-white/10 rounded-xl space-y-2">
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                        {features.map((f) => (
                          <span
                            key={f}
                            className="px-2 py-0.5 rounded bg-white/10 text-zinc-200 text-[11px] flex items-center space-x-1"
                          >
                            <span>{f}</span>
                            <button
                              type="button"
                              onClick={() => removeTagItem("features", f)}
                              className="hover:text-white ml-1 cursor-pointer text-zinc-400"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <input
                          type="text"
                          value={tagInput.features || ""}
                          onChange={(e) => setTagInput({ ...tagInput, features: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addTagItem("features", tagInput.features || "");
                            }
                          }}
                          placeholder={t("editGame.featurePlaceholder")}
                          className="flex-1 px-2.5 py-1 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-lg text-white text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => addTagItem("features", tagInput.features || "")}
                          className="px-2.5 py-1 bg-white/10 text-white rounded-lg text-xs cursor-pointer hover:bg-white/15"
                        >
                          {t("editGame.add")}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Hash className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.tags")}</span>
                    </label>
                    <div className="p-3 bg-white/[0.03] border border-white/10 rounded-xl space-y-2">
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                        {tags.map((t) => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded bg-white/10 text-zinc-200 text-[11px] flex items-center space-x-1"
                          >
                            <span>{t}</span>
                            <button
                              type="button"
                              onClick={() => removeTagItem("tags", t)}
                              className="hover:text-white ml-1 cursor-pointer text-zinc-400"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <input
                          type="text"
                          value={tagInput.tags || ""}
                          onChange={(e) => setTagInput({ ...tagInput, tags: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addTagItem("tags", tagInput.tags || "");
                            }
                          }}
                          placeholder={t("editGame.tagPlaceholder")}
                          className="flex-1 px-2.5 py-1 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-lg text-white text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => addTagItem("tags", tagInput.tags || "")}
                          className="px-2.5 py-1 bg-white/10 text-white rounded-lg text-xs cursor-pointer hover:bg-white/15"
                        >
                          {t("editGame.add")}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: SCORES & PLAYTIME */}
            {activeTab === "scores" && (
              <div className="space-y-4 animate-in fade-in duration-100">
                <div className="border-b border-white/10 pb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                    <Trophy className="w-4 h-4 text-zinc-400" />
                    <span>{t("editGame.scoresTitle")}</span>
                  </h3>
                  <span className="text-[11px] text-zinc-400">
                    {t("editGame.scoresDescription")}
                  </span>
                </div>

                {/* Completion Status & Auto Beaten Claim */}
                <div className="p-4 bg-white/[0.03] border border-white/10 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-200 uppercase tracking-wider flex items-center space-x-2">
                      <Trophy className="w-4 h-4 text-amber-400" />
                      <span>{t("editGame.completionStatus")}</span>
                    </label>
                    <span className="text-[11px] text-zinc-400">
                      {t("editGame.completionDescription")}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={completionStatus}
                      onChange={(e) => setCompletionStatus(e.target.value)}
                      className="w-full px-3 py-2.5 bg-[#18181b] border border-white/10 rounded-xl text-white focus:outline-none focus:border-white/30 transition-all cursor-pointer font-medium text-xs"
                    >
                      <option value="Auto">{t("editGame.completionOptions.auto")}</option>
                      <option value="Untouched">{t("editGame.completionOptions.untouched")}</option>
                      <option value="In Progress">
                        {t("editGame.completionOptions.inProgress")}
                      </option>
                      <option value="Beaten">{t("editGame.completionOptions.beaten")}</option>
                      <option value="Hunting">{t("editGame.completionOptions.hunting")}</option>
                      <option value="Mastered">{t("editGame.completionOptions.mastered")}</option>
                      <option value="Forgotten">{t("editGame.completionOptions.forgotten")}</option>
                    </select>

                    {normalizeCompletionStatus(completionStatus) === "Auto" ? (
                      <button
                        type="button"
                        onClick={() => setAutoBeaten(!autoBeaten)}
                        className={`w-full px-4 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center space-x-2 cursor-pointer border shadow-sm ${
                          autoBeaten
                            ? "bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-300 border-emerald-500/40"
                            : "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/25 hover:border-emerald-500/45"
                        }`}
                      >
                        {autoBeaten ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-400 stroke-[2.5]" />
                            <span>{t("editGame.beatenClaimed")}</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-4 h-4 text-emerald-400" />
                            <span>{t("editGame.claimBeaten")}</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <div className="w-full px-4 py-2.5 rounded-xl text-zinc-500 text-xs font-medium border border-white/5 bg-white/[0.02] flex items-center justify-center">
                        <span>{t("editGame.manualOverride")}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Score Cards (User, Critic, Community) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 bg-white/[0.03] border border-white/10 rounded-xl space-y-1.5">
                    <label className="block text-[11px] font-semibold text-zinc-300 uppercase tracking-wider flex items-center space-x-1.5">
                      <Star className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.userScore")}</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={userRating}
                      onChange={(e) =>
                        setUserRating(e.target.value === "" ? "" : Number(e.target.value))
                      }
                      className="w-full px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-lg text-white font-mono text-sm font-semibold focus:outline-none focus:border-white/30"
                      placeholder={t("editGame.userScorePlaceholder")}
                    />
                  </div>

                  <div className="p-3 bg-white/[0.03] border border-white/10 rounded-xl space-y-1.5">
                    <label className="block text-[11px] font-semibold text-zinc-300 uppercase tracking-wider flex items-center space-x-1.5">
                      <Award className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.criticScore")}</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={criticScore}
                      onChange={(e) =>
                        setCriticScore(e.target.value === "" ? "" : Number(e.target.value))
                      }
                      className="w-full px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-lg text-white font-mono text-sm font-semibold focus:outline-none focus:border-white/30"
                      placeholder={t("editGame.criticScorePlaceholder")}
                    />
                  </div>

                  <div className="p-3 bg-white/[0.03] border border-white/10 rounded-xl space-y-1.5">
                    <label className="block text-[11px] font-semibold text-zinc-300 uppercase tracking-wider flex items-center space-x-1.5">
                      <Users className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.communityScore")}</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={communityScore}
                      onChange={(e) =>
                        setCommunityScore(e.target.value === "" ? "" : Number(e.target.value))
                      }
                      className="w-full px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-lg text-white font-mono text-sm font-semibold focus:outline-none focus:border-white/30"
                      placeholder={t("editGame.communityScorePlaceholder")}
                    />
                  </div>
                </div>

                {/* Playtime & Count */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Clock className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.totalPlaytime")}</span>
                    </label>
                    <div className="flex items-center space-x-2">
                      <div className="flex-1 flex items-center bg-white/[0.04] border border-white/10 rounded-xl px-2.5 py-1.5">
                        <input
                          type="number"
                          min="0"
                          value={playtimeHours}
                          onChange={(e) => setPlaytimeHours(Math.max(0, Number(e.target.value)))}
                          className="w-16 bg-transparent text-white font-mono font-semibold text-sm focus:outline-none"
                        />
                        <span className="text-[11px] text-zinc-400 ml-1">
                          {t("editGame.hours")}
                        </span>
                      </div>
                      <div className="flex-1 flex items-center bg-white/[0.04] border border-white/10 rounded-xl px-2.5 py-1.5">
                        <input
                          type="number"
                          min="0"
                          max="59"
                          value={playtimeMins}
                          onChange={(e) =>
                            setPlaytimeMins(Math.max(0, Math.min(59, Number(e.target.value))))
                          }
                          className="w-16 bg-transparent text-white font-mono font-semibold text-sm focus:outline-none"
                        />
                        <span className="text-[11px] text-zinc-400 ml-1">
                          {t("editGame.minutes")}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Repeat className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.playCount")}</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={playCount}
                      onChange={(e) => setPlayCount(Math.max(0, Number(e.target.value)))}
                      className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono focus:outline-none focus:border-white/30"
                      placeholder={t("editGame.playCountPlaceholder")}
                    />
                  </div>
                </div>

                {/* Dates: Last Played & Date Added */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-zinc-300 font-medium flex items-center space-x-1.5">
                        <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                        <span>{t("editGame.lastPlayedDate")}</span>
                      </label>
                      {playedOnOtherDevice && (
                        <button
                          type="button"
                          onClick={() => setPlayedOnOtherDevice(false)}
                          title={t("editGame.clearOtherDeviceTitle")}
                          className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
                        >
                          <MonitorSmartphone className="w-3 h-3" />
                          <span>{t("editGame.playedElsewhereClear")}</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={lastPlayed}
                      onChange={(e) => setLastPlayed(e.target.value)}
                      className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono focus:outline-none focus:border-white/30"
                      placeholder={t("editGame.lastPlayedPlaceholder")}
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                      <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.dateAdded")}</span>
                    </label>
                    <input
                      type="text"
                      value={dateAdded}
                      onChange={(e) => setDateAdded(e.target.value)}
                      className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono focus:outline-none focus:border-white/30"
                      placeholder={t("editGame.datePlaceholder")}
                    />
                  </div>
                </div>

                {/* Game Identifiers */}
                <div className="pt-2 border-t border-white/10 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-zinc-400 text-[11px] font-semibold mb-1 flex items-center space-x-1">
                        <Hash className="w-3 h-3 text-zinc-400" />
                        <span>{t("editGame.sourceId")}</span>
                      </label>
                      <input
                        type="text"
                        value={sourceId}
                        onChange={(e) => setSourceId(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-lg text-white font-mono text-xs focus:outline-none"
                        placeholder={t("editGame.sourceIdPlaceholder")}
                      />
                    </div>

                    <div>
                      <label className="block text-zinc-400 text-[11px] font-semibold mb-1 flex items-center space-x-1">
                        <Hash className="w-3 h-3 text-zinc-400" />
                        <span>{t("editGame.databaseId")}</span>
                      </label>
                      <div className="flex items-center space-x-2">
                        <input
                          type="text"
                          readOnly
                          value={game.id}
                          className="flex-1 px-3 py-1.5 bg-black/40 border border-white/5 rounded-lg text-zinc-400 font-mono text-xs cursor-default truncate"
                        />
                        <button
                          type="button"
                          onClick={handleCopyId}
                          title={t("editGame.copyIdTitle")}
                          className="px-2.5 py-1.5 bg-white/10 hover:bg-white/15 text-white rounded-lg text-xs flex items-center space-x-1 cursor-pointer"
                        >
                          {copiedId ? (
                            <Check className="w-3.5 h-3.5 text-white" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-zinc-300" />
                          )}
                          <span>{copiedId ? t("editGame.copied") : t("editGame.copy")}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: DESCRIPTION & NOTES */}
            {activeTab === "description" && (
              <div className="space-y-4 animate-in fade-in duration-100">
                <div className="border-b border-white/10 pb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-zinc-400" />
                    <span>{t("editGame.descriptionNotes")}</span>
                  </h3>
                  <span className="text-[11px] text-zinc-400">
                    {t("editGame.descriptionNotesHint")}
                  </span>
                </div>

                <div>
                  <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                    <FileText className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{t("editGame.gameDescription")}</span>
                  </label>
                  <textarea
                    rows={6}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white text-xs leading-relaxed focus:outline-none focus:border-white/30"
                    placeholder={t("editGame.gameDescriptionPlaceholder")}
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                    <PenTool className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{t("editGame.personalNotes")}</span>
                  </label>
                  <textarea
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white text-xs leading-relaxed focus:outline-none focus:border-white/30"
                    placeholder={t("editGame.personalNotesPlaceholder")}
                  />
                </div>
              </div>
            )}

            {/* TAB 6: ARTWORK & MEDIA */}
            {activeTab === "artwork" && (
              <div className="space-y-4 animate-in fade-in duration-100">
                <div className="border-b border-white/10 pb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                    <Image className="w-4 h-4 text-zinc-400" />
                    <span>{t("editGame.artworkAssets")}</span>
                  </h3>
                  {onOpenSteamGridDB && (
                    <button
                      type="button"
                      onClick={() => onOpenSteamGridDB(game)}
                      className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-zinc-200 border border-white/10 text-xs font-medium flex items-center space-x-1.5 cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{t("editGame.searchSteamGridDB")}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-4">
                  {/* Cover Poster */}
                  <ArtworkPreviewItem
                    label={t("editGame.coverPoster")}
                    recommendedSize="600 × 900"
                    value={coverImage}
                    onChange={setCoverImage}
                    aspectRatio="poster"
                    onBrowse={() => handleBrowseArtwork(setCoverImage)}
                    placeholderText={t("editGame.noPoster")}
                  />

                  {/* Background Hero */}
                  <ArtworkPreviewItem
                    label={t("editGame.backgroundHero")}
                    recommendedSize="1920 × 620"
                    value={backgroundImage}
                    onChange={setBackgroundImage}
                    aspectRatio="hero"
                    onBrowse={() => handleBrowseArtwork(setBackgroundImage)}
                    placeholderText={t("editGame.noHero")}
                  />

                  {/* Transparent Logo */}
                  <ArtworkPreviewItem
                    label={t("editGame.clearLogo")}
                    recommendedSize={t("editGame.transparentPng")}
                    value={logoImage}
                    onChange={setLogoImage}
                    aspectRatio="logo"
                    onBrowse={() => handleBrowseArtwork(setLogoImage)}
                    placeholderText={t("editGame.noLogo")}
                  />

                  {/* Icon */}
                  <ArtworkPreviewItem
                    label={t("editGame.appIcon")}
                    recommendedSize={t("editGame.iconSize")}
                    value={iconImage}
                    onChange={setIconImage}
                    aspectRatio="icon"
                    onBrowse={() => handleBrowseArtwork(setIconImage)}
                    placeholderText={t("editGame.noIcon")}
                  />
                </div>
              </div>
            )}

            {/* TAB 7: LINKS */}
            {activeTab === "links" && (
              <div className="space-y-4 animate-in fade-in duration-100">
                <div className="border-b border-white/10 pb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white flex items-center space-x-2">
                    <Link2 className="w-4 h-4 text-zinc-400" />
                    <span>{t("editGame.gameLinks")}</span>
                  </h3>
                  <span className="text-[11px] text-zinc-400">
                    {t("editGame.gameLinksDescription")}
                  </span>
                </div>

                {/* Existing Links List */}
                <div className="space-y-2">
                  {links.map((link, idx) => (
                    <div
                      key={idx}
                      className="flex items-center space-x-2.5 p-2 bg-white/[0.03] border border-white/10 rounded-xl"
                    >
                      <input
                        type="text"
                        value={link.title}
                        onChange={(e) => {
                          const updated = [...links];
                          updated[idx].title = e.target.value;
                          setLinks(updated);
                        }}
                        className="w-36 px-2.5 py-1 bg-black/40 border border-white/10 rounded-lg text-white text-xs font-medium"
                        placeholder={t("editGame.linkTitlePlaceholder")}
                      />
                      <input
                        type="text"
                        value={link.url}
                        onChange={(e) => {
                          const updated = [...links];
                          updated[idx].url = e.target.value;
                          setLinks(updated);
                        }}
                        className="flex-1 px-2.5 py-1 bg-black/40 border border-white/10 rounded-lg text-white font-mono text-xs"
                        placeholder={t("editGame.urlPlaceholder")}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveLink(idx)}
                        className="p-1 text-zinc-400 hover:text-rose-400 rounded cursor-pointer transition-colors"
                        title={t("editGame.removeLink")}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}

                  {links.length === 0 && (
                    <p className="text-xs text-zinc-500 py-2 italic text-center">
                      {t("editGame.noLinks")}
                    </p>
                  )}
                </div>

                {/* Add New Link */}
                <div className="pt-2 border-t border-white/10">
                  <label className="block text-zinc-300 font-medium mb-1 flex items-center space-x-1.5">
                    <Plus className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{t("editGame.addNewLink")}</span>
                  </label>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      value={newLinkTitle}
                      onChange={(e) => setNewLinkTitle(e.target.value)}
                      placeholder={t("editGame.newLinkTitlePlaceholder")}
                      className="w-40 px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white text-xs focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      placeholder={t("editGame.newLinkUrlPlaceholder")}
                      className="flex-1 px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.06] border border-white/10 rounded-xl text-white font-mono text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddLink}
                      className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-medium flex items-center space-x-1 cursor-pointer shrink-0 border border-white/10 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 text-zinc-300" />
                      <span>{t("editGame.add")}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </form>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-white/10 bg-white/[0.03] backdrop-blur-sm flex items-center justify-between shrink-0">
          {/* Left Side: Metadata Source Picker Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setSearchTitle(title);
                setFetchError(null);
                setIsProviderPickerOpen((p) => !p);
              }}
              className="px-3.5 py-2 rounded-xl theme-accent-subtle-bg theme-accent-text border theme-accent-subtle-border hover:brightness-110 text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm active:scale-95"
            >
              <Sparkles className="w-3.5 h-3.5 theme-accent-text" />
              <span>{t("editGame.downloadMetadata")}</span>
            </button>

            {isProviderPickerOpen && (
              <div className="absolute left-0 bottom-full mb-2 w-80 theme-panel-surface border border-white/10 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-3.5 z-50 space-y-3 backdrop-blur-2xl animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between border-b border-white/5 pb-2">
                  <span className="text-xs font-bold text-white flex items-center space-x-1.5">
                    <Sparkles className="w-3.5 h-3.5 theme-accent-text" />
                    <span>{t("editGame.chooseMetadataSource")}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsProviderPickerOpen(false)}
                    className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5 p-1 bg-white/[0.04] rounded-xl border border-white/5">
                  <button
                    type="button"
                    onClick={() => setSelectedProvider("steam")}
                    className={`py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                      selectedProvider === "steam"
                        ? "theme-accent-btn font-bold"
                        : "text-zinc-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    Steam
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProvider("epic")}
                    className={`py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                      selectedProvider === "epic"
                        ? "theme-accent-btn font-bold"
                        : "text-zinc-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    Epic Games
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProvider("igdb")}
                    className={`py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                      selectedProvider === "igdb"
                        ? "theme-accent-btn font-bold"
                        : "text-zinc-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    IGDB
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedProvider("3dm")}
                    className={`py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                      selectedProvider === "3dm"
                        ? "theme-accent-btn font-bold"
                        : "text-zinc-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    3DM
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    {t("editGame.searchQuery")}
                  </label>
                  <input
                    type="text"
                    value={searchTitle}
                    onChange={(e) => setSearchTitle(e.target.value)}
                    placeholder={t("editGame.searchQueryPlaceholder")}
                    className="w-full px-3 py-1.5 bg-black/40 border border-white/10 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none theme-accent-focus"
                  />
                </div>

                {fetchError && (
                  <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/20 p-2 rounded-lg leading-tight">
                    {fetchError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={isFetchingProviderMeta || !searchTitle.trim()}
                  onClick={handleFetchMetadataFromProvider}
                  className="w-full py-2 theme-accent-btn rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center space-x-1.5 cursor-pointer shadow-md active:scale-98"
                >
                  {isFetchingProviderMeta ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        {t("editGame.searchingProvider", {
                          provider: selectedProvider.toUpperCase()
                        })}
                      </span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5" />
                      <span>{t("editGame.searchCompare")}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Right Side: Remove Local Game, Cancel & Save Changes */}
          <div className="flex items-center space-x-2.5">
            {game &&
              (![
                "steam",
                "epic",
                "gog",
                "battle.net",
                "ea app",
                "ubisoft connect",
                "xbox"
              ].includes(game.source.toLowerCase()) ||
                game.source.toLowerCase() === "local" ||
                game.source.toLowerCase() === "manual") &&
              onRemoveGame && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRemoveGame(game);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 text-xs font-semibold transition-all border border-red-500/20 flex items-center space-x-1.5 cursor-pointer mr-2"
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-400" />
                  <span>{t("editGame.removeGame")}</span>
                </button>
              )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white text-xs font-medium transition-colors cursor-pointer border border-white/5"
            >
              {t("editGame.cancel")}
            </button>
            <button
              type="submit"
              form="edit-game-form"
              className="px-5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold transition-all shadow-lg shadow-white/10 flex items-center space-x-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-zinc-950" />
              <span>{t("editGame.saveChanges")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Metadata Diff & Selection Modal */}
      {metadataDiff && (
        <MetadataDiffModal
          isOpen={!!metadataDiff}
          onClose={() => setMetadataDiff(null)}
          currentGame={{
            title,
            description,
            developer,
            publisher,
            release_date: releaseDate,
            genres,
            features,
            critic_score: criticScore !== "" ? Number(criticScore) : undefined,
            community_score: communityScore !== "" ? Number(communityScore) : undefined,
            age_rating: ageRating,
            series,
            cover_image: coverImage,
            background_image: backgroundImage,
            links
          }}
          incoming={metadataDiff}
          onApply={handleApplyMetadataDiff}
        />
      )}
    </div>
  );
};
