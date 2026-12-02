import React from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  HudPromptItem,
  ResolvedGlyphProfile,
} from "../../types/gamepad";
import { ControllerGlyph } from "./ControllerGlyph";
import { Gamepad2 } from "lucide-react";

interface ControllerHudProps {
  visible: boolean;
  profile: ResolvedGlyphProfile;
  customBindings?: Record<string, string>;
  nintendoSwap?: boolean;
  prompts: HudPromptItem[];
  zoneLabel?: string;
  toastMessage?: string | null;
  centerLeftPercent?: number;
  maxWidthPercent?: number;
}

// The provider supplies legacy English UI labels; keep unknown/dynamic text untouched.
const HUD_TEXT_KEYS = {
  Dropdown: "controllerHud.zones.dropdown",
  Keyboard: "controllerHud.zones.keyboard",
  "File Browser": "controllerHud.zones.fileBrowser",
  Menu: "controllerHud.zones.menu",
  "Hunter Hub": "controllerHud.zones.hunterHub",
  Dialog: "controllerHud.zones.dialog",
  "Main Menu": "controllerHud.zones.mainMenu",
  Details: "controllerHud.zones.details",
  "Top Bar": "controllerHud.zones.topBar",
  Library: "controllerHud.zones.library",
  Navigate: "controllerHud.prompts.navigate",
  Select: "controllerHud.prompts.select",
  Cancel: "controllerHud.prompts.cancel",
  Type: "controllerHud.prompts.type",
  Backspace: "controllerHud.prompts.backspace",
  Space: "controllerHud.prompts.space",
  Confirm: "controllerHud.prompts.confirm",
  Close: "controllerHud.prompts.close",
  "Open / Select": "controllerHud.prompts.openSelect",
  "Use Folder": "controllerHud.prompts.useFolder",
  "Parent Folder": "controllerHud.prompts.parentFolder",
  "Hidden Files": "controllerHud.prompts.hiddenFiles",
  "Switch Tab": "controllerHud.prompts.switchTab",
  Scroll: "controllerHud.prompts.scroll",
  "Close Menu": "controllerHud.prompts.closeMenu",
  Activate: "controllerHud.prompts.activate",
  Play: "controllerHud.prompts.play",
  Install: "controllerHud.prompts.install",
  Options: "controllerHud.prompts.options",
  Tabs: "controllerHud.prompts.tabs",
  "Back to Grid": "controllerHud.prompts.backToGrid",
  Filter: "controllerHud.prompts.filter",
  "Back to Library": "controllerHud.prompts.backToLibrary",
  "Search / Hold: Zoom": "controllerHud.prompts.searchHoldZoom",
  "Scroll Details": "controllerHud.prompts.scrollDetails",
} as const;

const translateHudText = (text: string, t: TFunction): string => {
  const key = HUD_TEXT_KEYS[text as keyof typeof HUD_TEXT_KEYS];
  return key ? t(key) : text;
};

const translateHudToast = (message: string, t: TFunction): string => {
  const connectedPrefix = "Controller Connected: ";
  if (message.startsWith(connectedPrefix)) {
    return t("controllerHud.toasts.controllerConnected", {
      controller: message.slice(connectedPrefix.length),
    });
  }

  const splitWidthPrefix = "Split Grid Width: ";
  if (message.startsWith(splitWidthPrefix)) {
    return t("controllerHud.toasts.splitGridWidth", {
      width: message.slice(splitWidthPrefix.length),
    });
  }

  const posterSizePrefix = "Poster Size: ";
  if (message.startsWith(posterSizePrefix)) {
    return t("controllerHud.toasts.posterSize", {
      size: message.slice(posterSizePrefix.length),
    });
  }

  if (message === "Cleared Search Filter") {
    return t("controllerHud.toasts.searchCleared");
  }

  return message;
};

export const ControllerHud: React.FC<ControllerHudProps> = ({
  visible,
  profile,
  customBindings,
  nintendoSwap = false,
  prompts,
  zoneLabel,
  toastMessage,
  centerLeftPercent = 50,
  maxWidthPercent,
}) => {
  const { t } = useTranslation();
  if (!visible && !toastMessage) return null;

  return (
    <div
      data-gamepad-ignore-subtree="true"
      style={{
        left: `${centerLeftPercent}%`,
        maxWidth: maxWidthPercent
          ? `calc(${maxWidthPercent}% - 24px)`
          : "94vw",
      }}
      className="fixed bottom-3.5 -translate-x-1/2 z-[140] pointer-events-none flex flex-col items-center space-y-2 select-none transition-[left,max-width] duration-200 ease-out"
    >
      {/* Ephemeral Modifier / Status Toast (e.g. Controller Connected, Poster Zoom %, Split Width %) */}
      {toastMessage && (
        <div className="px-3.5 py-1.5 rounded-full bg-[#0c0e16]/95 border border-white/20 backdrop-blur-2xl shadow-2xl flex items-center space-x-2 text-xs font-bold text-white animate-in fade-in slide-in-from-bottom-2 duration-150">
          <Gamepad2 className="w-3.5 h-3.5 theme-accent-text shrink-0" />
          <span>{translateHudToast(toastMessage, t)}</span>
        </div>
      )}

      {/* Contextual Bottom Prompt Pill */}
      {visible && prompts.length > 0 && (
        <div
          style={{
            boxShadow:
              "0 12px 35px -5px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(255, 255, 255, 0.12)",
          }}
          className="px-4 py-1.5 rounded-full bg-[#0a0c14]/90 backdrop-blur-2xl flex items-center space-x-3.5 text-[11px] text-slate-200 transition-all duration-200"
        >
          {zoneLabel && (
            <>
              <div className="flex items-center space-x-1.5 pr-1">
                <Gamepad2 className="w-3.5 h-3.5 theme-accent-text" />
                <span className="text-[10px] font-black uppercase tracking-wider text-white/80">
                  {translateHudText(zoneLabel, t)}
                </span>
              </div>
              <div className="h-3.5 w-px bg-white/15" />
            </>
          )}

          <div className="flex items-center space-x-3.5 flex-wrap justify-center">
            {prompts.map((item) => (
              <div
                key={item.id}
                className="flex items-center space-x-1.5 whitespace-nowrap"
              >
                <ControllerGlyph
                  action={item.action}
                  button={item.glyph}
                  profile={profile}
                  customBindings={customBindings}
                  nintendoSwap={nintendoSwap}
                  size="sm"
                />
                <span className="font-semibold text-zinc-200 tracking-tight">
                  {translateHudText(item.label, t)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
