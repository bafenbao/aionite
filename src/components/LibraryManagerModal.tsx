import React, { useState, useEffect } from "react";
import { Trans, useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { LibraryIntegration } from "../types/integration";
import { Game } from "../types/game";
import {
  X,
  RefreshCw,
  LogIn,
  LogOut,
  FolderOpen,
  HardDrive,
  Cloud,
  Clock,
  Layers,
  Sparkles,
  CheckCircle2,
  Trash2
} from "lucide-react";
import { LocalGamesTab } from "./library/LocalGamesTab";
import { RetroAchievementsTab } from "./library/RetroAchievementsTab";
import { EmulationTab } from "./library/EmulationTab";
import { AppConfig } from "../types/config";
import { PlatformIcon } from "./icons/PlatformIcons";

interface ScanResult {
  count: number;
  installed: number;
  uninstalled: number;
}

export type CategoryTab =
  | "steam"
  | "epic"
  | "retroachievements"
  | "gog"
  | "xbox"
  | "battlenet"
  | "ea"
  | "ubisoft"
  | "riot"
  | "amazon"
  | "googleplay"
  | "roblox"
  | "emulation"
  | "retroarch"
  | "standalone_emulators"
  | "manual_local";

export type ProviderId =
  "gog" | "xbox" | "battlenet" | "ea" | "ubisoft" | "riot" | "amazon" | "googleplay" | "roblox";

interface ProviderMeta {
  id: ProviderId;
  name: string;
  badge: string;
  descriptionKey:
    | "libraryManager.providers.gog.description"
    | "libraryManager.providers.xbox.description"
    | "libraryManager.providers.battlenet.description"
    | "libraryManager.providers.ea.description"
    | "libraryManager.providers.ubisoft.description"
    | "libraryManager.providers.amazon.description"
    | "libraryManager.providers.riot.description"
    | "libraryManager.providers.googleplay.description"
    | "libraryManager.providers.roblox.description";
  localNoteKey:
    | "libraryManager.providers.gog.localNote"
    | "libraryManager.providers.xbox.localNote"
    | "libraryManager.providers.battlenet.localNote"
    | "libraryManager.providers.ea.localNote"
    | "libraryManager.providers.ubisoft.localNote"
    | "libraryManager.providers.amazon.localNote"
    | "libraryManager.providers.riot.localNote"
    | "libraryManager.providers.googleplay.localNote"
    | "libraryManager.providers.roblox.localNote";
  hasCloudAuth: boolean;
  hasPlaytimeSync: boolean;
  isInactive?: boolean;
  cloudNoteKey?:
    | "libraryManager.providers.gog.cloudNote"
    | "libraryManager.providers.xbox.cloudNote"
    | "libraryManager.providers.battlenet.cloudNote"
    | "libraryManager.providers.ea.cloudNote"
    | "libraryManager.providers.ubisoft.cloudNote"
    | "libraryManager.providers.amazon.cloudNote";
}

const EXTRA_PROVIDERS: ProviderMeta[] = [
  {
    id: "gog",
    name: "GOG Galaxy",
    badge: "GOG",
    descriptionKey: "libraryManager.providers.gog.description",
    localNoteKey: "libraryManager.providers.gog.localNote",
    hasCloudAuth: true,
    hasPlaytimeSync: true,
    cloudNoteKey: "libraryManager.providers.gog.cloudNote"
  },
  {
    id: "xbox",
    name: "Xbox / PC Game Pass",
    badge: "XBOX",
    descriptionKey: "libraryManager.providers.xbox.description",
    localNoteKey: "libraryManager.providers.xbox.localNote",
    hasCloudAuth: true,
    hasPlaytimeSync: true,
    cloudNoteKey: "libraryManager.providers.xbox.cloudNote"
  },
  {
    id: "battlenet",
    name: "Battle.net",
    badge: "BNET",
    descriptionKey: "libraryManager.providers.battlenet.description",
    localNoteKey: "libraryManager.providers.battlenet.localNote",
    hasCloudAuth: true,
    hasPlaytimeSync: false,
    cloudNoteKey: "libraryManager.providers.battlenet.cloudNote"
  },
  {
    id: "ea",
    name: "EA App",
    badge: "EA",
    descriptionKey: "libraryManager.providers.ea.description",
    localNoteKey: "libraryManager.providers.ea.localNote",
    hasCloudAuth: true,
    hasPlaytimeSync: true,
    cloudNoteKey: "libraryManager.providers.ea.cloudNote"
  },
  {
    id: "ubisoft",
    name: "Ubisoft Connect",
    badge: "UBI",
    descriptionKey: "libraryManager.providers.ubisoft.description",
    localNoteKey: "libraryManager.providers.ubisoft.localNote",
    hasCloudAuth: true,
    hasPlaytimeSync: true,
    cloudNoteKey: "libraryManager.providers.ubisoft.cloudNote"
  },
  {
    id: "amazon",
    name: "Amazon Games",
    badge: "AMZN",
    descriptionKey: "libraryManager.providers.amazon.description",
    localNoteKey: "libraryManager.providers.amazon.localNote",
    hasCloudAuth: true,
    hasPlaytimeSync: false,
    cloudNoteKey: "libraryManager.providers.amazon.cloudNote"
  },
  {
    id: "riot",
    name: "Riot Games",
    badge: "RIOT",
    descriptionKey: "libraryManager.providers.riot.description",
    localNoteKey: "libraryManager.providers.riot.localNote",
    hasCloudAuth: false,
    hasPlaytimeSync: false
  },
  {
    id: "googleplay",
    name: "Google Play Games",
    badge: "GPLAY",
    descriptionKey: "libraryManager.providers.googleplay.description",
    localNoteKey: "libraryManager.providers.googleplay.localNote",
    hasCloudAuth: false,
    hasPlaytimeSync: false,
    isInactive: true
  },
  {
    id: "roblox",
    name: "Roblox",
    badge: "RBLX",
    descriptionKey: "libraryManager.providers.roblox.description",
    localNoteKey: "libraryManager.providers.roblox.localNote",
    hasCloudAuth: false,
    hasPlaytimeSync: false,
    isInactive: true
  }
];

/**
 * Brand color classes for providers when active or highlighted in the sidebar.
 * Steam: blue/dark blue, Epic: grey/blackish, Xbox: green/dark green, etc.
 */
const getProviderBrandClasses = (id: string, active: boolean) => {
  if (!active) return "";
  switch (id) {
    case "steam":
      return "bg-sky-950/70 text-sky-300 border border-sky-500/50 font-semibold shadow-[0_0_12px_rgba(14,165,233,0.15)]";
    case "epic":
      return "bg-zinc-800/90 text-zinc-100 border border-zinc-400/50 font-semibold shadow-[0_0_12px_rgba(255,255,255,0.08)]";
    case "gog":
      return "bg-purple-950/70 text-purple-300 border border-purple-500/50 font-semibold shadow-[0_0_12px_rgba(168,85,247,0.15)]";
    case "xbox":
      return "bg-emerald-950/70 text-emerald-300 border border-emerald-500/50 font-semibold shadow-[0_0_12px_rgba(16,185,129,0.15)]";
    case "battlenet":
      return "bg-blue-950/70 text-blue-300 border border-blue-500/50 font-semibold shadow-[0_0_12px_rgba(59,130,246,0.15)]";
    case "ea":
      return "bg-rose-950/70 text-rose-300 border border-rose-500/50 font-semibold shadow-[0_0_12px_rgba(244,63,94,0.15)]";
    case "ubisoft":
      return "bg-cyan-950/70 text-cyan-300 border border-cyan-500/50 font-semibold shadow-[0_0_12px_rgba(6,182,212,0.15)]";
    case "riot":
      return "bg-red-950/70 text-red-300 border border-red-500/50 font-semibold shadow-[0_0_12px_rgba(239,68,68,0.15)]";
    case "amazon":
      return "bg-amber-950/70 text-amber-300 border border-amber-500/50 font-semibold shadow-[0_0_12px_rgba(245,158,11,0.15)]";
    case "retroachievements":
      return "bg-amber-950/70 text-amber-300 border border-amber-500/50 font-semibold shadow-[0_0_12px_rgba(245,158,11,0.15)]";
    case "googleplay":
      return "bg-emerald-950/70 text-emerald-300 border border-emerald-500/50 font-semibold";
    case "roblox":
      return "bg-zinc-800/80 text-zinc-200 border border-zinc-500/50 font-semibold";
    default:
      return "theme-accent-subtle-bg theme-accent-text border theme-accent-subtle-border font-semibold";
  }
};

/**
 * Header badge styling matching each provider's brand identity.
 */
const getProviderBadgeClasses = (id: string) => {
  switch (id) {
    case "steam":
      return "bg-sky-950/80 text-sky-300 border-sky-500/40";
    case "epic":
      return "bg-zinc-800 text-zinc-100 border-zinc-400/40";
    case "gog":
      return "bg-purple-950/80 text-purple-300 border-purple-500/40";
    case "xbox":
      return "bg-emerald-950/80 text-emerald-300 border-emerald-500/40";
    case "battlenet":
      return "bg-blue-950/80 text-blue-300 border-blue-500/40";
    case "ea":
      return "bg-rose-950/80 text-rose-300 border-rose-500/40";
    case "ubisoft":
      return "bg-cyan-950/80 text-cyan-300 border-cyan-500/40";
    case "riot":
      return "bg-red-950/80 text-red-300 border-red-500/40";
    case "amazon":
      return "bg-amber-950/80 text-amber-300 border-amber-500/40";
    case "retroachievements":
      return "bg-amber-950/80 text-amber-300 border-amber-500/40";
    default:
      return "theme-accent-subtle-bg theme-accent-text border-[var(--app-accent-color)]/30";
  }
};

/**
 * Action / Sync button styling matching each provider's brand identity.
 */
const getProviderButtonClasses = (id: string) => {
  switch (id) {
    case "steam":
      return "bg-gradient-to-r from-sky-600 to-sky-500 hover:from-sky-500 hover:to-sky-400 text-white shadow-sky-950/50";
    case "epic":
      return "bg-gradient-to-r from-zinc-200 to-white hover:from-white hover:to-zinc-100 text-zinc-950 font-bold shadow-zinc-950/50";
    case "gog":
      return "bg-gradient-to-r from-purple-600 to-purple-500 hover:from-purple-500 hover:to-purple-400 text-white shadow-purple-950/50";
    case "xbox":
      return "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white shadow-emerald-950/50";
    case "battlenet":
      return "bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 text-white shadow-blue-950/50";
    case "ea":
      return "bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 text-white shadow-rose-950/50";
    case "ubisoft":
      return "bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-slate-950 font-bold shadow-cyan-950/50";
    case "riot":
      return "bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 text-white shadow-red-950/50";
    case "amazon":
      return "bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-slate-950 font-bold shadow-amber-950/50";
    case "retroachievements":
      return "bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-slate-950 font-bold shadow-amber-950/50";
    default:
      return "theme-accent-btn";
  }
};

/**
 * Checkbox accent color matching each provider's brand.
 */
const getProviderCheckboxClasses = (id: string) => {
  switch (id) {
    case "steam":
      return "accent-sky-500";
    case "epic":
      return "accent-zinc-300";
    case "gog":
      return "accent-purple-500";
    case "xbox":
      return "accent-emerald-500";
    case "battlenet":
      return "accent-blue-500";
    case "ea":
      return "accent-rose-500";
    case "ubisoft":
      return "accent-cyan-400";
    case "riot":
      return "accent-red-500";
    case "amazon":
      return "accent-amber-500";
    case "retroachievements":
      return "accent-amber-500";
    default:
      return "accent-[var(--app-accent-color)]";
  }
};

/**
 * Input focus border matching provider brand.
 */
const getProviderFocusClasses = (id: string) => {
  switch (id) {
    case "steam":
      return "focus:border-sky-400";
    case "epic":
      return "focus:border-zinc-300";
    case "gog":
      return "focus:border-purple-400";
    case "xbox":
      return "focus:border-emerald-400";
    case "battlenet":
      return "focus:border-blue-400";
    case "ea":
      return "focus:border-rose-400";
    case "ubisoft":
      return "focus:border-cyan-400";
    case "riot":
      return "focus:border-red-400";
    case "amazon":
      return "focus:border-amber-400";
    default:
      return "theme-accent-focus";
  }
};

/**
 * Brand color for icons and accents in provider cards.
 */
const getProviderBrandText = (id: string) => {
  switch (id) {
    case "steam":
      return "text-sky-400";
    case "epic":
      return "text-zinc-300";
    case "gog":
      return "text-purple-400";
    case "xbox":
      return "text-emerald-400";
    case "battlenet":
      return "text-blue-400";
    case "ea":
      return "text-rose-400";
    case "ubisoft":
      return "text-cyan-400";
    case "riot":
      return "text-red-400";
    case "amazon":
      return "text-amber-400";
    default:
      return "theme-accent-text";
  }
};

interface LibraryManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: CategoryTab;
  onRefreshGames?: () => Promise<void>;
  onGameAdded?: (game: Game) => void;
  // Steam
  steamIntegration: LibraryIntegration;
  onOpenSteamLogin: () => void;
  onAuthenticateManual: (idOrVanity: string) => void;
  onLogoutSteam: () => void;
  onSaveSteamIntegration: (updated: LibraryIntegration) => void;
  onSyncSteamLibrary: () => Promise<ScanResult | number | void>;
  onClearLibrary: () => Promise<void>;
  isSyncing: boolean;
  isAuthenticating: boolean;
  // Epic
  epicIntegration: LibraryIntegration;
  onOpenEpicLogin: () => void;
  onAuthenticateEpicManual: (code: string) => void;
  onLogoutEpic: () => void;
  onSaveEpicIntegration: (updated: LibraryIntegration) => void;
  onSyncEpicLibrary: () => Promise<ScanResult | number | void>;
  isSyncingEpic: boolean;
  isAuthenticatingEpic: boolean;
  // RetroAchievements
  config?: AppConfig;
  onSaveConfig?: (updated: AppConfig) => void;
  onSyncRetroAchievements?: () => Promise<void>;
  isSyncingRa?: boolean;
}

export const LibraryManagerModal: React.FC<LibraryManagerModalProps> = ({
  isOpen,
  onClose,
  initialTab = "steam",
  onRefreshGames,
  onGameAdded,
  steamIntegration,
  onOpenSteamLogin,
  onAuthenticateManual,
  onLogoutSteam,
  onSaveSteamIntegration,
  onSyncSteamLibrary,
  onClearLibrary,
  isSyncing,
  isAuthenticating,
  epicIntegration,
  onOpenEpicLogin,
  onAuthenticateEpicManual,
  onLogoutEpic,
  onSaveEpicIntegration,
  onSyncEpicLibrary,
  isSyncingEpic,
  isAuthenticatingEpic,
  config,
  onSaveConfig,
  onSyncRetroAchievements,
  isSyncingRa
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<CategoryTab>(initialTab);
  const [manualInput, setManualInput] = useState("");
  const [showManualInput, setShowManualInput] = useState(false);
  const [epicManualInput, setEpicManualInput] = useState("");
  const [showEpicManualInput, setShowEpicManualInput] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState<string | null>(null);

  // Extra 9 Providers state
  const [providerIntegrations, setProviderIntegrations] = useState<
    Record<string, LibraryIntegration>
  >({});
  const [syncingProvider, setSyncingProvider] = useState<string | null>(null);
  const [authProvider, setAuthProvider] = useState<string | null>(null);
  const [providerManualInput, setProviderManualInput] = useState("");
  const [showProviderManualInput, setShowProviderManualInput] = useState(false);

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    EXTRA_PROVIDERS.forEach(async (p) => {
      try {
        const integ = await invoke<LibraryIntegration>("get_provider_integration", {
          provider: p.id
        });
        setProviderIntegrations((prev) => ({ ...prev, [p.id]: integ }));
      } catch {}
    });
  }, [isOpen]);

  useEffect(() => {
    const unlistenGog = listen<string>("gog-code-detected", async (event) => {
      if (event.payload) {
        setAuthProvider("gog");
        try {
          const updated = await invoke<LibraryIntegration>("authenticate_gog_code", {
            code: event.payload
          });
          setProviderIntegrations((prev) => ({ ...prev, gog: updated }));
          setSyncStatusMsg(
            t("libraryManager.common.connected", {
              provider: "GOG Galaxy",
              username: updated.username || t("libraryManager.steam.authenticated")
            })
          );
        } catch (err) {
          setSyncStatusMsg(
            t("libraryManager.common.loginFailed", { provider: "GOG", error: String(err) })
          );
        } finally {
          setAuthProvider(null);
        }
      }
    });

    const unlistenXbox = listen<string>("xbox-token-detected", async (event) => {
      if (event.payload) {
        setAuthProvider("xbox");
        try {
          const updated = await invoke<LibraryIntegration>("authenticate_xbox_token", {
            token: event.payload
          });
          setProviderIntegrations((prev) => ({ ...prev, xbox: updated }));
          setSyncStatusMsg(
            t("libraryManager.common.connected", {
              provider: "Xbox Live",
              username: updated.username || t("libraryManager.steam.authenticated")
            })
          );
        } catch (err) {
          setSyncStatusMsg(
            t("libraryManager.common.loginFailed", { provider: "Xbox", error: String(err) })
          );
        } finally {
          setAuthProvider(null);
        }
      }
    });

    const unlistenBnet = listen<string>("battlenet-payload-detected", async (event) => {
      if (event.payload) {
        setAuthProvider("battlenet");
        try {
          const updated = await invoke<LibraryIntegration>("authenticate_battlenet_payload", {
            payload: event.payload
          });
          setProviderIntegrations((prev) => ({ ...prev, battlenet: updated }));
          setSyncStatusMsg(
            t("libraryManager.common.connected", {
              provider: "Battle.net",
              username: updated.username || t("libraryManager.steam.authenticated")
            })
          );
        } catch (err) {
          setSyncStatusMsg(
            t("libraryManager.common.loginFailed", { provider: "Battle.net", error: String(err) })
          );
        } finally {
          setAuthProvider(null);
        }
      }
    });

    const unlistenEa = listen<string>("ea-token-detected", async (event) => {
      if (event.payload) {
        setAuthProvider("ea");
        try {
          const updated = await invoke<LibraryIntegration>("authenticate_ea_token", {
            token: event.payload
          });
          setProviderIntegrations((prev) => ({ ...prev, ea: updated }));
          setSyncStatusMsg(
            t("libraryManager.common.connected", {
              provider: "EA",
              username: updated.username || t("libraryManager.steam.authenticated")
            })
          );
        } catch (err) {
          setSyncStatusMsg(
            t("libraryManager.common.loginFailed", { provider: "EA", error: String(err) })
          );
        } finally {
          setAuthProvider(null);
        }
      }
    });

    const unlistenUbi = listen<string>("ubisoft-ticket-detected", async (event) => {
      if (event.payload) {
        setAuthProvider("ubisoft");
        try {
          const updated = await invoke<LibraryIntegration>("authenticate_ubisoft_ticket", {
            payload: event.payload
          });
          setProviderIntegrations((prev) => ({ ...prev, ubisoft: updated }));
          setSyncStatusMsg(
            t("libraryManager.common.connected", {
              provider: "Ubisoft Connect",
              username: updated.username || t("libraryManager.steam.authenticated")
            })
          );
        } catch (err) {
          setSyncStatusMsg(
            t("libraryManager.common.loginFailed", { provider: "Ubisoft", error: String(err) })
          );
        } finally {
          setAuthProvider(null);
        }
      }
    });

    const unlistenAmazon = listen<string>("amazon-code-detected", async (event) => {
      if (event.payload) {
        setAuthProvider("amazon");
        try {
          const updated = await invoke<LibraryIntegration>("authenticate_amazon_code", {
            code: event.payload
          });
          setProviderIntegrations((prev) => ({ ...prev, amazon: updated }));
          setSyncStatusMsg(
            t("libraryManager.common.connected", {
              provider: "Amazon Games",
              username: updated.username || t("libraryManager.steam.authenticated")
            })
          );
        } catch (err) {
          setSyncStatusMsg(
            t("libraryManager.common.loginFailed", { provider: "Amazon", error: String(err) })
          );
        } finally {
          setAuthProvider(null);
        }
      }
    });

    return () => {
      unlistenGog.then((f) => f());
      unlistenXbox.then((f) => f());
      unlistenBnet.then((f) => f());
      unlistenEa.then((f) => f());
      unlistenUbi.then((f) => f());
      unlistenAmazon.then((f) => f());
    };
  }, [t]);

  if (!isOpen) return null;

  const getActiveProviderMeta = (): ProviderMeta | undefined =>
    EXTRA_PROVIDERS.find((p) => p.id === activeTab);

  const getProviderInteg = (id: ProviderId): LibraryIntegration =>
    providerIntegrations[id] || {
      provider: id,
      account_id: null,
      username: null,
      avatar_url: null,
      api_key: null,
      is_authenticated: false,
      import_installed: true,
      import_uninstalled: true,
      sync_playtime: true,
      last_sync: null
    };

  const handleSaveProviderInteg = async (updated: LibraryIntegration) => {
    setProviderIntegrations((prev) => ({ ...prev, [updated.provider]: updated }));
    try {
      await invoke("save_provider_integration", { integration: updated });
    } catch (err) {
      setSyncStatusMsg(
        t("libraryManager.common.saveFailed", { provider: updated.provider, error: String(err) })
      );
    }
  };

  const handleOpenProviderLogin = async (id: ProviderId) => {
    setSyncStatusMsg(null);
    setAuthProvider(id);
    try {
      if (id === "gog") {
        await invoke("open_gog_login_window");
      } else if (id === "xbox") {
        await invoke("open_xbox_login_window");
      } else if (id === "battlenet") {
        await invoke("open_battlenet_login_window");
      } else if (id === "ea") {
        await invoke("open_ea_login_window");
      } else if (id === "ubisoft") {
        await invoke("open_ubisoft_login_window");
      } else if (id === "amazon") {
        await invoke("open_amazon_login_window");
      }
    } catch (err) {
      setSyncStatusMsg(t("libraryManager.common.openLoginFailed", { error: String(err) }));
    } finally {
      setAuthProvider(null);
    }
  };

  const handleProviderManualSubmit = async (e: React.FormEvent, id: ProviderId) => {
    e.preventDefault();
    const raw = providerManualInput.trim();
    if (!raw) return;
    setAuthProvider(id);
    setSyncStatusMsg(null);
    try {
      let updated: LibraryIntegration;
      if (id === "gog") {
        updated = await invoke<LibraryIntegration>("authenticate_gog_code", { code: raw });
      } else if (id === "xbox") {
        updated = await invoke<LibraryIntegration>("authenticate_xbox_token", { token: raw });
      } else if (id === "battlenet") {
        updated = await invoke<LibraryIntegration>("authenticate_battlenet_payload", {
          payload: raw
        });
      } else if (id === "ea") {
        updated = await invoke<LibraryIntegration>("authenticate_ea_token", { token: raw });
      } else if (id === "ubisoft") {
        updated = await invoke<LibraryIntegration>("authenticate_ubisoft_ticket", { payload: raw });
      } else if (id === "amazon") {
        updated = await invoke<LibraryIntegration>("authenticate_amazon_code", { code: raw });
      } else {
        return;
      }
      setProviderIntegrations((prev) => ({ ...prev, [id]: updated }));
      setProviderManualInput("");
      setShowProviderManualInput(false);
      setSyncStatusMsg(
        t("libraryManager.common.genericConnected", {
          provider: id.toUpperCase(),
          username: updated.username || t("libraryManager.steam.authenticated")
        })
      );
    } catch (err) {
      setSyncStatusMsg(t("libraryManager.common.authenticationError", { error: String(err) }));
    } finally {
      setAuthProvider(null);
    }
  };

  const handleLogoutProvider = async (id: ProviderId) => {
    try {
      const updated = await invoke<LibraryIntegration>("logout_provider", { provider: id });
      setProviderIntegrations((prev) => ({ ...prev, [id]: updated }));
      setSyncStatusMsg(t("libraryManager.common.disconnected", { provider: id.toUpperCase() }));
    } catch (err) {
      setSyncStatusMsg(t("libraryManager.common.logoutFailed", { error: String(err) }));
    }
  };

  const handleSyncProviderLibrary = async (meta: ProviderMeta) => {
    setSyncStatusMsg(null);
    setSyncingProvider(meta.id);
    try {
      const res = await invoke<ScanResult>("scan_provider_library", { provider: meta.id });
      const updatedInteg = await invoke<LibraryIntegration>("get_provider_integration", {
        provider: meta.id
      });
      setProviderIntegrations((prev) => ({ ...prev, [meta.id]: updatedInteg }));
      await onRefreshGames?.();
      setSyncStatusMsg(
        meta.hasCloudAuth || meta.id === "riot"
          ? t("libraryManager.common.syncComplete", {
              provider: meta.name,
              installed: res.installed,
              uninstalled: res.uninstalled,
              total: res.count
            })
          : t("libraryManager.common.syncCompleteInstalled", {
              provider: meta.name,
              installed: res.installed,
              total: res.count
            })
      );
      setTimeout(() => setSyncStatusMsg(null), 6000);
    } catch (err) {
      setSyncStatusMsg(
        t("libraryManager.common.syncError", { provider: meta.name, error: String(err) })
      );
    } finally {
      setSyncingProvider(null);
    }
  };

  // Steam Toggles
  const handleToggleInstalled = () => {
    onSaveSteamIntegration({
      ...steamIntegration,
      import_installed: !steamIntegration.import_installed
    });
  };

  const handleToggleUninstalled = () => {
    onSaveSteamIntegration({
      ...steamIntegration,
      import_uninstalled: !steamIntegration.import_uninstalled
    });
  };

  const handleTogglePlaytime = () => {
    onSaveSteamIntegration({
      ...steamIntegration,
      sync_playtime: !steamIntegration.sync_playtime
    });
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualInput.trim()) {
      onAuthenticateManual(manualInput.trim());
      setManualInput("");
      setShowManualInput(false);
    }
  };

  const handleSyncClick = async () => {
    setSyncStatusMsg(null);
    try {
      const res = await onSyncSteamLibrary();
      if (res && typeof res === "object" && "installed" in res) {
        setSyncStatusMsg(
          t("libraryManager.steam.syncComplete", {
            installed: res.installed,
            uninstalled: res.uninstalled,
            total: res.count
          })
        );
      } else if (typeof res === "number") {
        setSyncStatusMsg(t("libraryManager.steam.gamesImported", { count: res }));
      } else {
        setSyncStatusMsg(t("libraryManager.steam.libraryRefreshed"));
      }
      setTimeout(() => setSyncStatusMsg(null), 6000);
    } catch (err) {
      setSyncStatusMsg(t("libraryManager.steam.syncError", { error: String(err) }));
    }
  };

  // Epic Toggles
  const handleToggleEpicInstalled = () => {
    onSaveEpicIntegration({
      ...epicIntegration,
      import_installed: !epicIntegration.import_installed
    });
  };

  const handleToggleEpicUninstalled = () => {
    onSaveEpicIntegration({
      ...epicIntegration,
      import_uninstalled: !epicIntegration.import_uninstalled
    });
  };

  const handleToggleEpicPlaytime = () => {
    onSaveEpicIntegration({
      ...epicIntegration,
      sync_playtime: !epicIntegration.sync_playtime
    });
  };

  const handleEpicManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let raw = epicManualInput.trim();
    if (raw) {
      if (raw.startsWith("{")) {
        try {
          const json = JSON.parse(raw);
          raw = json.authorizationCode || json.exchangeCode || json.sid || raw;
        } catch {}
      } else if (raw.includes("code=")) {
        const match = raw.match(/code=([^&]+)/);
        if (match) raw = match[1];
      }
      onAuthenticateEpicManual(raw.trim());
      setEpicManualInput("");
      setShowEpicManualInput(false);
    }
  };

  const handleSyncEpicClick = async () => {
    setSyncStatusMsg(null);
    try {
      const res = await onSyncEpicLibrary();
      if (res && typeof res === "object" && "installed" in res) {
        setSyncStatusMsg(
          t("libraryManager.epic.syncComplete", {
            installed: res.installed,
            uninstalled: res.uninstalled,
            total: res.count
          })
        );
      } else if (typeof res === "number") {
        setSyncStatusMsg(t("libraryManager.epic.gamesImported", { count: res }));
      } else {
        setSyncStatusMsg(t("libraryManager.epic.libraryRefreshed"));
      }
      setTimeout(() => setSyncStatusMsg(null), 6000);
    } catch (err) {
      setSyncStatusMsg(t("libraryManager.epic.syncError", { error: String(err) }));
    }
  };

  const handleClearClick = async () => {
    if (confirm(t("libraryManager.clearConfirm"))) {
      await onClearLibrary();
      setSyncStatusMsg(t("libraryManager.cleared"));
      setTimeout(() => setSyncStatusMsg(null), 4000);
    }
  };

  return (
    <div
      onClick={onClose}
      data-theme-part="library-manager-modal"
      className="fixed inset-0 z-50 theme-modal-backdrop flex items-center justify-center p-4 select-none animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-theme-part="modal-container"
        data-gamepad-zone="modal"
        className="w-full max-w-5xl theme-modal-container rounded-2xl flex flex-col h-[88vh] max-h-[880px] min-h-[640px] overflow-hidden"
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 theme-modal-header shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2 theme-accent-subtle-bg border theme-accent-subtle-border rounded-xl theme-accent-text">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-wide">
                {t("libraryManager.title")}
              </h2>
              <p className="text-xs text-slate-400">{t("libraryManager.subtitle")}</p>
            </div>
          </div>

          <button
            onClick={onClose}
            data-gamepad-close="true"
            aria-label={t("libraryManager.close")}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Left Categorized Sidebar + Right Content Pane */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Categorized Navigation (Manual, Emulation, Providers) */}
          <div
            data-gamepad-tabs="true"
            className="w-64 border-r theme-border bg-black/20 overflow-y-auto p-3 space-y-4 select-none"
          >
            {/* 1. MANUAL & IMPORT */}
            <div>
              <div className="px-2 py-1 text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                {t("libraryManager.manualImport")}
              </div>
              <div className="space-y-0.5 mt-1">
                <button
                  onClick={() => setActiveTab("manual_local")}
                  data-gamepad-tab-active={activeTab === "manual_local" ? "true" : undefined}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                    activeTab === "manual_local"
                      ? "theme-accent-subtle-bg theme-accent-text border theme-accent-subtle-border font-semibold"
                      : "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  <span className="flex items-center space-x-2">
                    <FolderOpen className="w-3.5 h-3.5 theme-accent-text" />
                    <span>{t("libraryManager.localFiles")}</span>
                  </span>
                </button>
              </div>
            </div>

            <div className="border-t theme-border-subtle" />

            {/* 2. EMULATION */}
            <div>
              <div className="px-2 py-1 text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                {t("libraryManager.emulation")}
              </div>
              <div className="space-y-0.5 mt-1">
                <button
                  onClick={() => setActiveTab("emulation")}
                  data-gamepad-tab-active={activeTab === "emulation" ? "true" : undefined}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                    activeTab === "emulation"
                      ? "theme-accent-subtle-bg theme-accent-text border theme-accent-subtle-border font-semibold"
                      : "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  <span className="flex items-center space-x-2">
                    <PlatformIcon platform="emulation" className="w-3.5 h-3.5" />
                    <span>{t("libraryManager.emulatorsRoms")}</span>
                  </span>
                </button>

                {/* RetroAchievements */}
                {(() => {
                  const isRaConnected = Boolean(
                    config?.retroachievements_username && config?.retroachievements_api_key
                  );
                  return (
                    <button
                      onClick={() => setActiveTab("retroachievements")}
                      data-gamepad-tab-active={
                        activeTab === "retroachievements" ? "true" : undefined
                      }
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                        activeTab === "retroachievements"
                          ? getProviderBrandClasses("retroachievements", true)
                          : isRaConnected
                            ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                            : "text-slate-400 opacity-55 hover:opacity-100 hover:bg-white/[0.06]"
                      }`}
                    >
                      <span className="flex items-center space-x-2">
                        <PlatformIcon
                          platform="retroachievements"
                          className="w-3.5 h-3.5 shrink-0"
                        />
                        <span>RetroAchievements</span>
                      </span>
                    </button>
                  );
                })()}
              </div>
            </div>

            <div className="border-t theme-border-subtle" />

            {/* 3. PROVIDERS */}
            <div>
              <div className="px-2 py-1 text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                {t("libraryManager.providersTitle")}
              </div>
              <div className="space-y-0.5 mt-1">
                {/* Steam */}
                <button
                  onClick={() => setActiveTab("steam")}
                  data-gamepad-tab-active={activeTab === "steam" ? "true" : undefined}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                    activeTab === "steam"
                      ? getProviderBrandClasses("steam", true)
                      : steamIntegration.is_authenticated
                        ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                        : "text-slate-400 opacity-55 hover:opacity-100 hover:bg-white/[0.06]"
                  }`}
                >
                  <span className="flex items-center space-x-2">
                    <PlatformIcon platform="steam" className="w-3.5 h-3.5 shrink-0" />
                    <span>Steam</span>
                  </span>
                </button>

                {/* Epic Games */}
                <button
                  onClick={() => setActiveTab("epic")}
                  data-gamepad-tab-active={activeTab === "epic" ? "true" : undefined}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                    activeTab === "epic"
                      ? getProviderBrandClasses("epic", true)
                      : epicIntegration.is_authenticated
                        ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                        : "text-slate-400 opacity-55 hover:opacity-100 hover:bg-white/[0.06]"
                  }`}
                >
                  <span className="flex items-center space-x-2">
                    <PlatformIcon platform="epic" className="w-3.5 h-3.5 shrink-0" />
                    <span>Epic Games</span>
                  </span>
                </button>

                {/* Additional 9 Providers */}
                {EXTRA_PROVIDERS.map((prov) => {
                  const integ = getProviderInteg(prov.id);
                  const isActive = activeTab === prov.id;
                  const isConnected = prov.hasCloudAuth ? integ.is_authenticated : false;

                  return (
                    <button
                      key={prov.id}
                      data-gamepad-tab-active={isActive ? "true" : undefined}
                      onClick={() => {
                        setActiveTab(prov.id);
                        setShowProviderManualInput(false);
                        setProviderManualInput("");
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                        isActive
                          ? getProviderBrandClasses(prov.id, true)
                          : prov.isInactive
                            ? "text-slate-500 opacity-40 hover:opacity-80 hover:bg-white/[0.06]"
                            : isConnected
                              ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                              : "text-slate-400 opacity-55 hover:opacity-100 hover:bg-white/[0.06]"
                      }`}
                    >
                      <span className="flex items-center space-x-2">
                        <PlatformIcon platform={prov.id} className="w-3.5 h-3.5 shrink-0" />
                        <span>{prov.name}</span>
                      </span>
                      {prov.isInactive && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-white/10 text-slate-400 font-medium">
                          {t("libraryManager.soon")}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Action: Clear Library */}
            <div className="pt-4">
              <button
                onClick={handleClearClick}
                className="w-full flex items-center justify-center space-x-1.5 px-3 py-2 bg-rose-950/20 hover:bg-rose-950/40 text-rose-400/80 hover:text-rose-300 border border-rose-900/30 rounded-lg text-xs transition-all cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t("libraryManager.clearAll")}</span>
              </button>
            </div>
          </div>

          {/* Right Pane: Dynamic based on Active Tab */}
          <div className="flex-1 p-6 overflow-y-auto bg-transparent">
            {/* Status Feedback Toast / Banner */}
            {syncStatusMsg && (
              <div className="mb-4 p-3 theme-accent-subtle-bg border theme-accent-subtle-border rounded-xl theme-accent-text text-xs flex items-center space-x-2 animate-in fade-in duration-200">
                <CheckCircle2 className="w-4 h-4 theme-accent-text shrink-0" />
                <span>{syncStatusMsg}</span>
              </div>
            )}

            {activeTab === "steam" ? (
              /* STEAM INTEGRATION VIEW */
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                    <span
                      className={`p-1 px-2 rounded text-xs font-mono font-bold border ${getProviderBadgeClasses("steam")}`}
                    >
                      STEAM
                    </span>
                    <span>{t("libraryManager.steam.integration")}</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {t("libraryManager.steam.description")}
                  </p>
                </div>

                {/* 1. Account Authentication Card */}
                <div className="theme-surface-card rounded-xl p-4 space-y-4">
                  <div className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
                    {t("libraryManager.steam.account")}
                  </div>

                  {steamIntegration.is_authenticated ? (
                    <div className="flex items-center justify-between theme-surface-input p-3 rounded-lg">
                      <div className="flex items-center space-x-3">
                        {steamIntegration.avatar_url ? (
                          <img
                            src={steamIntegration.avatar_url}
                            alt={t("libraryManager.steam.avatar")}
                            className="w-10 h-10 rounded-full border border-[var(--app-accent-color)] shadow-md"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center font-bold text-slate-300">
                            {steamIntegration.username?.[0] || "S"}
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-white text-sm flex items-center space-x-2">
                            <span>
                              {steamIntegration.username || t("libraryManager.steam.user")}
                            </span>
                            <span className="text-[9px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-400 rounded-full font-semibold border border-emerald-500/30">
                              {t("libraryManager.steam.authenticated")}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                            {t("libraryManager.steam.steamId", { id: steamIntegration.account_id })}
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={onLogoutSteam}
                        className="flex items-center space-x-1.5 px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 rounded-lg transition-all font-medium cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t("libraryManager.steam.logout")}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="p-3 theme-surface-input rounded-lg text-slate-400 leading-relaxed text-xs">
                        {t("libraryManager.steam.loginDescription")}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          onClick={onOpenSteamLogin}
                          disabled={isAuthenticating}
                          className={`flex items-center space-x-2 px-5 py-2.5 ${getProviderButtonClasses("steam")} font-bold rounded-xl shadow-lg transition-all active:scale-[0.98] cursor-pointer`}
                        >
                          <LogIn className="w-4 h-4" />
                          <span>
                            {isAuthenticating
                              ? t("libraryManager.steam.openingLogin")
                              : t("libraryManager.steam.login")}
                          </span>
                        </button>

                        <button
                          onClick={() => setShowManualInput(!showManualInput)}
                          className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer"
                        >
                          {showManualInput
                            ? t("libraryManager.steam.hideManual")
                            : t("libraryManager.steam.showManual")}
                        </button>
                      </div>

                      {showManualInput && (
                        <form
                          onSubmit={handleManualSubmit}
                          className="pt-2 flex items-center space-x-2"
                        >
                          <input
                            type="text"
                            value={manualInput}
                            onChange={(e) => setManualInput(e.target.value)}
                            placeholder={t("libraryManager.steam.manualPlaceholder")}
                            className={`flex-1 px-3 py-2 theme-surface-input rounded-lg text-xs text-white focus:outline-none ${getProviderFocusClasses("steam")} font-mono`}
                          />
                          <button
                            type="submit"
                            className={`px-4 py-2 ${getProviderButtonClasses("steam")} font-bold rounded-lg text-xs transition-all cursor-pointer`}
                          >
                            {t("libraryManager.common.verifyConnect")}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Library Import Settings */}
                <div className="theme-surface-card rounded-xl p-4 space-y-3">
                  <div className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
                    {t("libraryManager.common.importOptions")}
                  </div>

                  <div className="space-y-2.5">
                    {/* Import Installed */}
                    <label className="flex items-center justify-between p-2.5 rounded-lg theme-surface-card hover:bg-white/[0.06] cursor-pointer transition-colors">
                      <div className="flex items-center space-x-3">
                        <HardDrive className={`w-4 h-4 ${getProviderBrandText("steam")}`} />
                        <div>
                          <div className="font-semibold text-slate-200">
                            {t("libraryManager.steam.importInstalled")}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {t("libraryManager.steam.importInstalledDescription")}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={steamIntegration.import_installed}
                        onChange={handleToggleInstalled}
                        className={`w-4 h-4 rounded cursor-pointer ${getProviderCheckboxClasses("steam")}`}
                      />
                    </label>

                    {/* Import Uninstalled */}
                    <label className="flex items-center justify-between p-2.5 rounded-lg theme-surface-card hover:bg-white/[0.06] cursor-pointer transition-colors">
                      <div className="flex items-center space-x-3">
                        <Cloud className="w-4 h-4 text-amber-400" />
                        <div>
                          <div className="font-semibold text-slate-200">
                            {t("libraryManager.steam.importUninstalled")}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {t("libraryManager.steam.importUninstalledDescription")}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={steamIntegration.import_uninstalled}
                        onChange={handleToggleUninstalled}
                        className={`w-4 h-4 rounded cursor-pointer ${getProviderCheckboxClasses("steam")}`}
                      />
                    </label>

                    {/* Sync Playtime */}
                    <label className="flex items-center justify-between p-2.5 rounded-lg theme-surface-card hover:bg-white/[0.06] cursor-pointer transition-colors">
                      <div className="flex items-center space-x-3">
                        <Clock className="w-4 h-4 text-emerald-400" />
                        <div>
                          <div className="font-semibold text-slate-200">
                            {t("libraryManager.steam.syncPlaytime")}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {t("libraryManager.steam.syncPlaytimeDescription")}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={steamIntegration.sync_playtime}
                        onChange={handleTogglePlaytime}
                        className={`w-4 h-4 rounded cursor-pointer ${getProviderCheckboxClasses("steam")}`}
                      />
                    </label>
                  </div>
                </div>

                {/* 3. Sync Action Row */}
                <div className="pt-2 flex items-center justify-between">
                  <div className="text-[11px] text-slate-400">
                    {steamIntegration.last_sync ? (
                      <Trans
                        i18nKey="libraryManager.common.lastSynced"
                        values={{ time: steamIntegration.last_sync }}
                        components={{ strong: <strong className="text-slate-200" /> }}
                      />
                    ) : (
                      t("libraryManager.common.readyToSync")
                    )}
                  </div>

                  <button
                    onClick={handleSyncClick}
                    disabled={isSyncing}
                    className={`flex items-center space-x-2 px-6 py-2.5 ${getProviderButtonClasses("steam")} font-bold rounded-xl transition-all shadow-md active:scale-[0.98] disabled:opacity-50 cursor-pointer`}
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
                    <span>
                      {isSyncing
                        ? t("libraryManager.steam.scanning")
                        : t("libraryManager.steam.scan")}
                    </span>
                  </button>
                </div>
              </div>
            ) : activeTab === "epic" ? (
              /* EPIC GAMES INTEGRATION VIEW */
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                    <span
                      className={`p-1 px-2 rounded text-xs font-mono font-bold border ${getProviderBadgeClasses("epic")}`}
                    >
                      EPIC
                    </span>
                    <span>{t("libraryManager.epic.integration")}</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {t("libraryManager.epic.description")}
                  </p>
                </div>

                {/* 1. Account Authentication Card */}
                <div className="theme-surface-card rounded-xl p-4 space-y-4">
                  <div className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
                    {t("libraryManager.epic.account")}
                  </div>

                  {epicIntegration.is_authenticated ? (
                    <div className="flex items-center justify-between theme-surface-input p-3 rounded-lg">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-full theme-accent-btn flex items-center justify-center font-bold text-white shadow-md border border-white/20">
                          {epicIntegration.username?.[0]?.toUpperCase() || "E"}
                        </div>
                        <div>
                          <div className="font-bold text-white text-sm flex items-center space-x-2">
                            <span>{epicIntegration.username || t("libraryManager.epic.user")}</span>
                            <span className="text-[9px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-400 rounded-full font-semibold border border-emerald-500/30">
                              {t("libraryManager.steam.authenticated")}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                            {t("libraryManager.epic.accountId", { id: epicIntegration.account_id })}
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={onLogoutEpic}
                        className="flex items-center space-x-1.5 px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 rounded-lg transition-all font-medium cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t("libraryManager.steam.logout")}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="p-3 theme-surface-input rounded-lg text-slate-400 leading-relaxed text-xs">
                        {t("libraryManager.epic.loginDescription")}
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          onClick={onOpenEpicLogin}
                          disabled={isAuthenticatingEpic}
                          className={`flex items-center space-x-2 px-5 py-2.5 ${getProviderButtonClasses("epic")} font-bold rounded-xl shadow-lg transition-all active:scale-[0.98] cursor-pointer`}
                        >
                          <LogIn className="w-4 h-4" />
                          <span>
                            {isAuthenticatingEpic
                              ? t("libraryManager.steam.openingLogin")
                              : t("libraryManager.epic.login")}
                          </span>
                        </button>

                        <button
                          onClick={() => setShowEpicManualInput(!showEpicManualInput)}
                          className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer"
                        >
                          {showEpicManualInput
                            ? t("libraryManager.steam.hideManual")
                            : t("libraryManager.epic.showManual")}
                        </button>
                      </div>

                      {showEpicManualInput && (
                        <form
                          onSubmit={handleEpicManualSubmit}
                          className="pt-2 flex items-center space-x-2"
                        >
                          <input
                            type="text"
                            value={epicManualInput}
                            onChange={(e) => setEpicManualInput(e.target.value)}
                            placeholder={t("libraryManager.epic.manualPlaceholder")}
                            className={`flex-1 px-3 py-2 theme-surface-input rounded-lg text-xs text-white focus:outline-none ${getProviderFocusClasses("epic")} font-mono`}
                          />
                          <button
                            type="submit"
                            className={`px-4 py-2 ${getProviderButtonClasses("epic")} font-bold rounded-lg text-xs transition-all cursor-pointer`}
                          >
                            {t("libraryManager.common.verifyConnect")}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Library Import Settings */}
                <div className="theme-surface-card rounded-xl p-4 space-y-3">
                  <div className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
                    {t("libraryManager.common.importOptions")}
                  </div>

                  <div className="space-y-2.5">
                    {/* Import Installed */}
                    <label className="flex items-center justify-between p-2.5 rounded-lg theme-surface-card hover:bg-white/[0.06] cursor-pointer transition-colors">
                      <div className="flex items-center space-x-3">
                        <HardDrive className={`w-4 h-4 ${getProviderBrandText("epic")}`} />
                        <div>
                          <div className="font-semibold text-slate-200">
                            {t("libraryManager.steam.importInstalled")}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {t("libraryManager.epic.importInstalledDescription")}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={epicIntegration.import_installed}
                        onChange={handleToggleEpicInstalled}
                        className={`w-4 h-4 rounded cursor-pointer ${getProviderCheckboxClasses("epic")}`}
                      />
                    </label>

                    {/* Import Uninstalled */}
                    <label className="flex items-center justify-between p-2.5 rounded-lg theme-surface-card hover:bg-white/[0.06] cursor-pointer transition-colors">
                      <div className="flex items-center space-x-3">
                        <Cloud className="w-4 h-4 text-amber-400" />
                        <div>
                          <div className="font-semibold text-slate-200">
                            {t("libraryManager.steam.importUninstalled")}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {t("libraryManager.epic.importUninstalledDescription")}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={epicIntegration.import_uninstalled}
                        onChange={handleToggleEpicUninstalled}
                        className={`w-4 h-4 rounded cursor-pointer ${getProviderCheckboxClasses("epic")}`}
                      />
                    </label>

                    {/* Sync Playtime */}
                    <label className="flex items-center justify-between p-2.5 rounded-lg theme-surface-card hover:bg-white/[0.06] cursor-pointer transition-colors">
                      <div className="flex items-center space-x-3">
                        <Clock className="w-4 h-4 text-emerald-400" />
                        <div>
                          <div className="font-semibold text-slate-200">
                            {t("libraryManager.steam.syncPlaytime")}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {t("libraryManager.epic.syncPlaytimeDescription")}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={epicIntegration.sync_playtime}
                        onChange={handleToggleEpicPlaytime}
                        className={`w-4 h-4 rounded cursor-pointer ${getProviderCheckboxClasses("epic")}`}
                      />
                    </label>
                  </div>
                </div>

                {/* 3. Sync Action Row */}
                <div className="pt-2 flex items-center justify-between">
                  <div className="text-[11px] text-slate-400">
                    {epicIntegration.last_sync ? (
                      <Trans
                        i18nKey="libraryManager.common.lastSynced"
                        values={{ time: epicIntegration.last_sync }}
                        components={{ strong: <strong className="text-slate-200" /> }}
                      />
                    ) : (
                      t("libraryManager.common.readyToSync")
                    )}
                  </div>

                  <button
                    onClick={handleSyncEpicClick}
                    disabled={isSyncingEpic}
                    className={`flex items-center space-x-2 px-6 py-2.5 ${getProviderButtonClasses("epic")} font-bold rounded-xl transition-all shadow-md active:scale-[0.98] disabled:opacity-50 cursor-pointer`}
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncingEpic ? "animate-spin" : ""}`} />
                    <span>
                      {isSyncingEpic
                        ? t("libraryManager.epic.scanning")
                        : t("libraryManager.epic.scan")}
                    </span>
                  </button>
                </div>
              </div>
            ) : activeTab === "retroachievements" &&
              config &&
              onSaveConfig &&
              onSyncRetroAchievements ? (
              <RetroAchievementsTab
                config={config}
                onSaveConfig={onSaveConfig}
                onSync={onSyncRetroAchievements}
                isSyncing={!!isSyncingRa}
              />
            ) : activeTab === "emulation" ? (
              <EmulationTab
                onGameAdded={(game) => {
                  onGameAdded?.(game);
                  onRefreshGames?.();
                }}
                onRefreshGames={() => {
                  onRefreshGames?.();
                }}
              />
            ) : activeTab === "manual_local" ? (
              <LocalGamesTab
                onGameAdded={(game) => {
                  onGameAdded?.(game);
                  onRefreshGames?.();
                }}
                onBatchAdded={() => {
                  onRefreshGames?.();
                }}
              />
            ) : getActiveProviderMeta() && !getActiveProviderMeta()?.isInactive ? (
              (() => {
                const meta = getActiveProviderMeta()!;
                const integ = getProviderInteg(meta.id);
                const isProviderSyncing = syncingProvider === meta.id;
                const isProviderAuth = authProvider === meta.id;

                return (
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                        <span
                          className={`p-1 px-2 rounded text-xs font-mono font-bold border ${getProviderBadgeClasses(meta.id)}`}
                        >
                          {meta.badge}
                        </span>
                        <span>{meta.name}</span>
                      </h3>
                      <p className="text-xs text-slate-400 mt-1">{t(meta.descriptionKey)}</p>
                    </div>

                    {/* Cloud Authentication Card */}
                    {meta.hasCloudAuth && (
                      <div className="theme-surface-card rounded-xl p-4 space-y-4">
                        <div className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
                          {t("libraryManager.common.providerAccount", { provider: meta.name })}
                        </div>

                        {integ.is_authenticated ? (
                          <div className="flex items-center justify-between theme-surface-input p-3 rounded-lg">
                            <div className="flex items-center space-x-3">
                              {integ.avatar_url ? (
                                <img
                                  src={integ.avatar_url}
                                  alt={meta.name}
                                  className="w-10 h-10 rounded-full border border-[var(--app-accent-color)] shadow-md"
                                />
                              ) : (
                                <div
                                  className={`w-10 h-10 rounded-full ${getProviderButtonClasses(meta.id)} flex items-center justify-center font-bold text-white shadow-md border border-white/20`}
                                >
                                  {integ.username?.[0]?.toUpperCase() || meta.badge[0]}
                                </div>
                              )}
                              <div>
                                <div className="font-bold text-white text-sm flex items-center space-x-2">
                                  <span>
                                    {integ.username ||
                                      t("libraryManager.common.providerUser", {
                                        provider: meta.name
                                      })}
                                  </span>
                                  <span className="text-[9px] px-1.5 py-0.2 bg-emerald-500/20 text-emerald-400 rounded-full font-semibold border border-emerald-500/30">
                                    {t("libraryManager.steam.authenticated")}
                                  </span>
                                </div>
                                {integ.account_id && (
                                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                                    {t("libraryManager.common.accountId", { id: integ.account_id })}
                                  </div>
                                )}
                              </div>
                            </div>

                            <button
                              onClick={() => handleLogoutProvider(meta.id)}
                              className="flex items-center space-x-1.5 px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 rounded-lg transition-all font-medium cursor-pointer"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              <span>{t("libraryManager.steam.logout")}</span>
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div className="p-3 theme-surface-input rounded-lg text-slate-400 leading-relaxed text-xs">
                              {meta.cloudNoteKey ? t(meta.cloudNoteKey) : null}
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                              <button
                                onClick={() => handleOpenProviderLogin(meta.id)}
                                disabled={isProviderAuth}
                                className={`flex items-center space-x-2 px-5 py-2.5 ${getProviderButtonClasses(meta.id)} font-bold rounded-xl shadow-lg transition-all active:scale-[0.98] cursor-pointer`}
                              >
                                <LogIn className="w-4 h-4" />
                                <span>
                                  {isProviderAuth
                                    ? t("libraryManager.steam.openingLogin")
                                    : t("libraryManager.common.loginWithProvider", {
                                        provider: meta.name
                                      })}
                                </span>
                              </button>

                              <button
                                onClick={() => setShowProviderManualInput(!showProviderManualInput)}
                                className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer"
                              >
                                {showProviderManualInput
                                  ? t("libraryManager.steam.hideManual")
                                  : t("libraryManager.common.showProviderManual")}
                              </button>
                            </div>

                            {showProviderManualInput && (
                              <form
                                onSubmit={(e) => handleProviderManualSubmit(e, meta.id)}
                                className="pt-2 flex items-center space-x-2"
                              >
                                <input
                                  type="text"
                                  value={providerManualInput}
                                  onChange={(e) => setProviderManualInput(e.target.value)}
                                  placeholder={t("libraryManager.common.providerManualPlaceholder")}
                                  className={`flex-1 px-3 py-2 theme-surface-input rounded-lg text-xs text-white focus:outline-none ${getProviderFocusClasses(meta.id)} font-mono`}
                                />
                                <button
                                  type="submit"
                                  className={`px-4 py-2 ${getProviderButtonClasses(meta.id)} font-bold rounded-lg text-xs transition-all cursor-pointer`}
                                >
                                  {t("libraryManager.common.verifyConnect")}
                                </button>
                              </form>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Import Options Card */}
                    <div className="theme-surface-card rounded-xl p-4 space-y-3">
                      <div className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
                        {t("libraryManager.common.importOptions")}
                      </div>

                      <div className="space-y-2.5">
                        <label className="flex items-center justify-between p-2.5 rounded-lg theme-surface-card hover:bg-white/[0.06] cursor-pointer transition-colors">
                          <div className="flex items-center space-x-3">
                            <HardDrive
                              className={`w-4 h-4 ${getProviderBrandText(meta.id)} shrink-0`}
                            />
                            <div>
                              <div className="font-semibold text-slate-200">
                                {t("libraryManager.steam.importInstalled")}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {t(meta.localNoteKey)}
                              </div>
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={integ.import_installed}
                            onChange={() =>
                              handleSaveProviderInteg({
                                ...integ,
                                import_installed: !integ.import_installed
                              })
                            }
                            className={`w-4 h-4 rounded cursor-pointer ${getProviderCheckboxClasses(meta.id)}`}
                          />
                        </label>

                        {(meta.hasCloudAuth || meta.id === "riot") && (
                          <label className="flex items-center justify-between p-2.5 rounded-lg theme-surface-card hover:bg-white/[0.06] cursor-pointer transition-colors">
                            <div className="flex items-center space-x-3">
                              <Cloud className="w-4 h-4 text-amber-400 shrink-0" />
                              <div>
                                <div className="font-semibold text-slate-200">
                                  {t("libraryManager.steam.importUninstalled")}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {meta.id === "riot"
                                    ? t("libraryManager.common.riotUninstalledDescription")
                                    : t("libraryManager.common.providerUninstalledDescription", {
                                        provider: meta.name
                                      })}
                                </div>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={integ.import_uninstalled}
                              onChange={() =>
                                handleSaveProviderInteg({
                                  ...integ,
                                  import_uninstalled: !integ.import_uninstalled
                                })
                              }
                              className={`w-4 h-4 rounded cursor-pointer ${getProviderCheckboxClasses(meta.id)}`}
                            />
                          </label>
                        )}

                        {meta.hasPlaytimeSync && (
                          <label className="flex items-center justify-between p-2.5 rounded-lg theme-surface-card hover:bg-white/[0.06] cursor-pointer transition-colors">
                            <div className="flex items-center space-x-3">
                              <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
                              <div>
                                <div className="font-semibold text-slate-200">
                                  {t("libraryManager.steam.syncPlaytime")}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {t("libraryManager.common.providerPlaytimeDescription", {
                                    provider: meta.name
                                  })}
                                </div>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={integ.sync_playtime}
                              onChange={() =>
                                handleSaveProviderInteg({
                                  ...integ,
                                  sync_playtime: !integ.sync_playtime
                                })
                              }
                              className={`w-4 h-4 rounded cursor-pointer ${getProviderCheckboxClasses(meta.id)}`}
                            />
                          </label>
                        )}
                      </div>
                    </div>

                    {/* Sync Action Row */}
                    <div className="pt-2 flex items-center justify-between">
                      <div className="text-[11px] text-slate-400">
                        {integ.last_sync ? (
                          <Trans
                            i18nKey="libraryManager.common.lastSynced"
                            values={{ time: integ.last_sync }}
                            components={{ strong: <strong className="text-slate-200" /> }}
                          />
                        ) : (
                          <span>{t("libraryManager.common.readyToScan")}</span>
                        )}
                      </div>

                      <button
                        onClick={() => handleSyncProviderLibrary(meta)}
                        disabled={isProviderSyncing}
                        className={`flex items-center space-x-2 px-6 py-2.5 ${getProviderButtonClasses(meta.id)} font-bold rounded-xl transition-all shadow-md active:scale-[0.98] disabled:opacity-50 cursor-pointer`}
                      >
                        <RefreshCw
                          className={`w-4 h-4 ${isProviderSyncing ? "animate-spin" : ""}`}
                        />
                        <span>
                          {isProviderSyncing
                            ? t("libraryManager.common.scanningProvider", { provider: meta.name })
                            : t("libraryManager.common.scanProvider", { provider: meta.name })}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              /* Coming Soon Placeholder for other categories */
              <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3">
                <Sparkles className="w-12 h-12 text-slate-600" />
                <h3 className="text-base font-bold text-slate-200 capitalize">
                  {t("libraryManager.common.integration", {
                    category: activeTab.replace("_", " ")
                  })}
                </h3>
                <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                  {t("libraryManager.common.comingSoonDescription")}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
