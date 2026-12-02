import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { AppConfig, DEFAULT_APP_CONFIG } from "../types/config";

/**
 * Structural mutable ref type. `@types/react` 19 exposes `RefObject.current` as mutable,
 * but `{ current: T }` keeps these signatures stable across React type versions.
 */
export type MutableRef<T> = { current: T };

export interface AppConfigStore {
  appConfig: AppConfig;
  setAppConfig: Dispatch<SetStateAction<AppConfig>>;
  appConfigRef: MutableRef<AppConfig>;
  isConfigLoadedRef: MutableRef<boolean>;
  isApplyingRemoteConfigRef: MutableRef<boolean>;
  saveConfigTimeoutRef: MutableRef<number | null>;
}

/**
 * Unified app config state plus the document-level effects that react to it:
 * UI language, window title, and the accent / panel tint / modal backdrop CSS variables.
 */
export function useAppConfig(): AppConfigStore {
  const { i18n: appI18n, t: appT } = useTranslation();

  // Application Config & Persistence
  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const isConfigLoadedRef = useRef(false);
  const isApplyingRemoteConfigRef = useRef(false);
  const saveConfigTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    const language = appConfig.language === "en" ? "en" : "zh-CN";
    if (appI18n.resolvedLanguage !== language) {
      void appI18n.changeLanguage(language);
    }
  }, [appConfig.language, appI18n]);

  useEffect(() => {
    document.title = appT("app.title");
  }, [appT, appI18n.resolvedLanguage]);

  // Apply user-configured theme accent, panel tint, and modal backdrop to document CSS variables
  useEffect(() => {
    const accent = appConfig.accent_color || "#783efe";
    const tint = appConfig.panel_tint || "#0e0e11";
    const modalOpacity = `${Math.round((appConfig.modal_backdrop_opacity ?? 0.45) * 100)}%`;
    const modalBlur = `${appConfig.modal_backdrop_blur ?? 8}px`;
    document.documentElement.style.setProperty("--app-accent-color", accent);
    document.documentElement.style.setProperty("--app-panel-tint", tint);
    document.documentElement.style.setProperty("--accent", accent);
    document.documentElement.style.setProperty("--modal-backdrop-opacity", modalOpacity);
    document.documentElement.style.setProperty("--modal-backdrop-blur", modalBlur);
  }, [
    appConfig.accent_color,
    appConfig.panel_tint,
    appConfig.modal_backdrop_opacity,
    appConfig.modal_backdrop_blur
  ]);

  const appConfigRef = useRef<AppConfig>(appConfig);
  useEffect(() => {
    appConfigRef.current = appConfig;
  }, [appConfig]);

  return {
    appConfig,
    setAppConfig,
    appConfigRef,
    isConfigLoadedRef,
    isApplyingRemoteConfigRef,
    saveConfigTimeoutRef
  };
}
