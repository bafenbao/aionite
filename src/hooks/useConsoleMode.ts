import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "../utils/ipc";
import { AppConfig } from "../types/config";
import { ViewMode } from "../components/TopNav";
import { Game } from "../types/game";
import { applyTheme, removeCustomTheme } from "../utils/themeEngine";
import { ThemeInfo, ThemeMode } from "../types/themes";
import type { MutableRef } from "./useAppConfig";

export interface ContextMenuState {
  game: Game;
  x: number;
  y: number;
}

export interface UseConsoleModeParams {
  appConfigRef: MutableRef<AppConfig>;
  setAppConfig: Dispatch<SetStateAction<AppConfig>>;
  setViewMode: Dispatch<SetStateAction<ViewMode>>;
  setIsDrawerOpen: Dispatch<SetStateAction<boolean>>;
  setContextMenu: Dispatch<SetStateAction<ContextMenuState | null>>;
  setIsHunterHubOpen: Dispatch<SetStateAction<boolean>>;
}

export interface UseConsoleModeResult {
  isConsoleMode: boolean;
  isConsoleModeRef: MutableRef<boolean>;
  activeConsoleTheme: ThemeInfo | null;
  setActiveConsoleTheme: Dispatch<SetStateAction<ThemeInfo | null>>;
  themesInitialMode: ThemeMode;
  setThemesInitialMode: Dispatch<SetStateAction<ThemeMode>>;
  applyActiveThemeForMode: (mode: ThemeMode) => Promise<void>;
  enterConsoleMode: (displayIdOverride?: string | null) => Promise<void>;
  exitConsoleMode: () => Promise<void>;
  showEmergencyResetToast: boolean;
  handleSaveAppConfig: (updated: AppConfig) => void;
}

/**
 * Console Mode state machine: fullscreen/audio switching on the current native window,
 * dual-mode theme activation, the F12 toggle hotkey, the anti-softlock emergency theme reset,
 * and the shared "save config + re-apply display/audio routing" handler used by the modals.
 */
export function useConsoleMode(params: UseConsoleModeParams): UseConsoleModeResult {
  const {
    appConfigRef,
    setAppConfig,
    setViewMode,
    setIsDrawerOpen,
    setContextMenu,
    setIsHunterHubOpen
  } = params;

  // Console Mode state & dual-mode theme switching
  const [isConsoleMode, setIsConsoleMode] = useState(false);
  const isConsoleModeRef = useRef<boolean>(false);
  const wasFullscreenBeforeConsoleRef = useRef(false);
  const [activeConsoleTheme, setActiveConsoleTheme] = useState<ThemeInfo | null>(null);
  const [themesInitialMode, setThemesInitialMode] = useState<ThemeMode>("desktop");

  useEffect(() => {
    isConsoleModeRef.current = isConsoleMode;
  }, [isConsoleMode]);

  const applyActiveThemeForMode = useCallback(async (mode: ThemeMode) => {
    try {
      const themes = await invoke<ThemeInfo[]>("get_installed_themes");
      const modeThemes = themes.filter((t) => (t.manifest.mode || "desktop") === mode);
      const fallbackId = mode === "console" ? "console-default" : "default";
      const active =
        modeThemes.find((t) => t.is_active) ||
        modeThemes.find((t) => t.manifest.id === fallbackId) ||
        modeThemes[0];
      if (mode === "console") {
        setActiveConsoleTheme(active || null);
      }
      if (active) {
        applyTheme(active, mode);
      }
    } catch (err) {
      console.warn(`Failed to apply active ${mode} theme:`, err);
    }
  }, []);

  const enterConsoleMode = useCallback(
    async (displayIdOverride?: string | null) => {
      if (isConsoleModeRef.current) return;
      setIsDrawerOpen(false);
      setContextMenu(null);
      try {
        const win = getCurrentWindow();
        const currentlyFs = await win.isFullscreen().catch(() => false);
        wasFullscreenBeforeConsoleRef.current = currentlyFs;
        const targetDisplayId =
          displayIdOverride ?? appConfigRef.current.console_display_id ?? "auto";
        if (!currentlyFs || (targetDisplayId && targetDisplayId !== "auto")) {
          await win.setFullscreen(true, targetDisplayId || undefined);
        }
        const targetAudioId = appConfigRef.current.console_audio_output_id ?? "auto";
        if (targetAudioId && targetAudioId !== "auto") {
          await win.setAudioOutput(targetAudioId).catch(() => {});
        }
      } catch (err) {
        console.warn("Could not toggle native fullscreen for Console Mode:", err);
      }
      setIsConsoleMode(true);
      await applyActiveThemeForMode("console");
    },
    [applyActiveThemeForMode]
  );

  const exitConsoleMode = useCallback(async () => {
    if (!isConsoleModeRef.current) return;
    setIsConsoleMode(false);
    setIsHunterHubOpen(false);
    try {
      const win = getCurrentWindow();
      await win.restoreAudioOutput().catch(() => {});
      await win.setFullscreen(false);
      if (wasFullscreenBeforeConsoleRef.current) {
        await win.setFullscreen(true);
      }
    } catch (err) {
      console.warn("Could not restore window fullscreen state:", err);
    }
    await applyActiveThemeForMode("desktop");
  }, [applyActiveThemeForMode]);

  // Global F12 Hotkey to toggle Console Mode
  useEffect(() => {
    const handleConsoleHotkey = (e: KeyboardEvent) => {
      if (e.key === "F12") {
        e.preventDefault();
        if (isConsoleModeRef.current) {
          exitConsoleMode();
        } else {
          enterConsoleMode();
        }
      }
    };
    window.addEventListener("keydown", handleConsoleHotkey);
    return () => window.removeEventListener("keydown", handleConsoleHotkey);
  }, [enterConsoleMode, exitConsoleMode]);

  // Load and apply installed active desktop theme on startup
  useEffect(() => {
    applyActiveThemeForMode("desktop");
  }, [applyActiveThemeForMode]);

  const [showEmergencyResetToast, setShowEmergencyResetToast] = useState(false);

  // Global Anti-Softlock Hotkey (Ctrl+Shift+F8) to force-revert active mode to immutable built-in default theme
  useEffect(() => {
    const handleEmergencyReset = async (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === "F8") {
        e.preventDefault();
        const mode: ThemeMode = isConsoleModeRef.current ? "console" : "desktop";
        const defaultId = mode === "console" ? "console-default" : "default";
        console.warn(`[Anti-Softlock] Emergency ${mode} theme reset triggered (Ctrl+Shift+F8)`);
        try {
          if (mode === "console") {
            await invoke("set_active_console_theme", { themeId: defaultId });
          } else {
            await invoke("set_active_theme", { themeId: defaultId });
          }
          removeCustomTheme();
          await applyActiveThemeForMode(mode);
          setShowEmergencyResetToast(true);
          setTimeout(() => setShowEmergencyResetToast(false), 5000);
        } catch (err) {
          console.error("Failed to execute emergency theme reset:", err);
        }
      }
    };

    window.addEventListener("keydown", handleEmergencyReset);
    return () => window.removeEventListener("keydown", handleEmergencyReset);
  }, [applyActiveThemeForMode]);

  // Persist a config change from the settings/library-manager modals and, when Console Mode is
  // live, immediately re-apply display and audio routing if those targets changed.
  const handleSaveAppConfig = useCallback(
    (updated: AppConfig) => {
      const prevDisplayId = appConfigRef.current.console_display_id || "auto";
      const nextDisplayId = updated.console_display_id || "auto";
      const prevAudioId = appConfigRef.current.console_audio_output_id || "auto";
      const nextAudioId = updated.console_audio_output_id || "auto";
      appConfigRef.current = updated;
      setAppConfig(updated);
      invoke("save_app_config", { config: updated }).catch((e) =>
        console.warn("Failed to persist config:", e)
      );
      if (updated.view_mode) setViewMode(updated.view_mode as ViewMode);
      if (isConsoleModeRef.current && prevDisplayId !== nextDisplayId) {
        const win = getCurrentWindow();
        if (nextDisplayId === "auto") {
          win
            .setFullscreen(false)
            .then(() => win.setFullscreen(true))
            .catch(() => {});
        } else {
          win.setFullscreen(true, nextDisplayId).catch(() => {});
        }
      }
      if (isConsoleModeRef.current && prevAudioId !== nextAudioId) {
        const win = getCurrentWindow();
        if (nextAudioId === "auto") {
          win.restoreAudioOutput().catch(() => {});
        } else {
          win.setAudioOutput(nextAudioId).catch(() => {});
        }
      }
    },
    [appConfigRef, setAppConfig, setViewMode]
  );

  return {
    isConsoleMode,
    isConsoleModeRef,
    activeConsoleTheme,
    setActiveConsoleTheme,
    themesInitialMode,
    setThemesInitialMode,
    applyActiveThemeForMode,
    enterConsoleMode,
    exitConsoleMode,
    showEmergencyResetToast,
    handleSaveAppConfig
  };
}
