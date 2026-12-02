import {
  convertFileSrc as tauriConvertFileSrc,
  invoke as tauriInvoke,
} from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";
import {
  availableMonitors,
  getCurrentWindow as getTauriWindow,
  PhysicalPosition,
  PhysicalSize,
  primaryMonitor,
} from "@tauri-apps/api/window";

export interface DisplayInfo {
  id: string;
  outputName?: string;
  label: string;
  width: number;
  height: number;
  logicalWidth?: number;
  logicalHeight?: number;
  scaleFactor?: number;
  x: number;
  y: number;
  isPrimary: boolean;
  isDisabled?: boolean;
}

export interface AudioOutputInfo {
  id: string;
  label: string;
  isDefault: boolean;
}

export interface WindowControls {
  minimize: () => Promise<void>;
  restore: () => Promise<void>;
  toggleMaximize: () => Promise<void>;
  maximize: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
  setFullscreen: (enabled: boolean, displayId?: string) => Promise<boolean>;
  isFullscreen: () => Promise<boolean>;
  getDisplays: () => Promise<DisplayInfo[]>;
  getAudioOutputs: () => Promise<AudioOutputInfo[]>;
  setAudioOutput: (sinkId?: string) => Promise<boolean>;
  restoreAudioOutput: () => Promise<void>;
  onResized: (handler: () => void) => Promise<() => void>;
  close: () => Promise<void>;
  startDragging: () => Promise<void>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: any;
  }
}

export type FilePickerCommand =
  | "select_file"
  | "select_directory"
  | "select_multiple_files";

type FilePickerInterceptorFn = (
  command: FilePickerCommand,
  args?: Record<string, any>
) => Promise<any> | null;

let filePickerInterceptor: FilePickerInterceptorFn | null = null;

interface WindowSnapshot {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}

let fullscreenSnapshot: WindowSnapshot | null = null;
let fullscreenBeforeMinimize = false;

export function setControllerFilePickerInterceptor(
  fn: FilePickerInterceptorFn | null
) {
  filePickerInterceptor = fn;
}

function hasTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);
}

export async function invoke<T = any>(
  command: string,
  args?: Record<string, any>
): Promise<T> {
  if (
    filePickerInterceptor &&
    (command === "select_file" ||
      command === "select_directory" ||
      command === "select_multiple_files")
  ) {
    const intercepted = filePickerInterceptor(command, args);
    if (intercepted) {
      return intercepted as Promise<T>;
    }
  }

  if (!hasTauriRuntime()) {
    console.warn(`[IPC] Tauri is unavailable for '${command}'. Returning null.`);
    return null as unknown as T;
  }

  return tauriInvoke<T>(command, args);
}

export type UnlistenFn = () => void;

export async function listen<T = any>(
  event: string,
  callback: (eventData: { payload: T }) => void
): Promise<UnlistenFn> {
  if (!hasTauriRuntime()) {
    return () => {};
  }
  return tauriListen<T>(event, callback);
}

export function convertFileSrc(filePath: string): string {
  if (!filePath) return "";

  if (
    filePath.startsWith("http://") ||
    filePath.startsWith("https://") ||
    filePath.startsWith("data:") ||
    filePath.startsWith("blob:") ||
    filePath.startsWith("asset:") ||
    filePath.startsWith("openplay://")
  ) {
    return filePath;
  }

  return hasTauriRuntime() ? tauriConvertFileSrc(filePath) : filePath;
}

function monitorKey(monitor: {
  name: string | null;
  position: PhysicalPosition;
  size: PhysicalSize;
}): string {
  return [
    monitor.name ?? "",
    monitor.position.x,
    monitor.position.y,
    monitor.size.width,
    monitor.size.height,
  ].join(":");
}

async function captureWindowSnapshot(): Promise<WindowSnapshot | null> {
  const appWindow = getTauriWindow();
  try {
    const [position, size, maximized] = await Promise.all([
      appWindow.outerPosition(),
      appWindow.outerSize(),
      appWindow.isMaximized(),
    ]);
    return {
      x: position.x,
      y: position.y,
      width: size.width,
      height: size.height,
      maximized,
    };
  } catch {
    return null;
  }
}

async function restoreWindowSnapshot(snapshot: WindowSnapshot) {
  const appWindow = getTauriWindow();
  await appWindow.setPosition(new PhysicalPosition(snapshot.x, snapshot.y));
  await appWindow.setSize(new PhysicalSize(snapshot.width, snapshot.height));
  if (snapshot.maximized) {
    await appWindow.maximize();
  }
}

export function getCurrentWindow(): WindowControls {
  return {
    minimize: async () => {
      if (!hasTauriRuntime()) return;
      const appWindow = getTauriWindow();
      fullscreenBeforeMinimize = await appWindow.isFullscreen().catch(() => false);
      if (fullscreenBeforeMinimize) {
        await appWindow.setFullscreen(false);
      }
      await appWindow.minimize();
    },
    restore: async () => {
      if (!hasTauriRuntime()) return;
      const appWindow = getTauriWindow();
      await appWindow.unminimize();
      await appWindow.show();
      await appWindow.setFocus();
      if (fullscreenBeforeMinimize) {
        fullscreenBeforeMinimize = false;
        await appWindow.setFullscreen(true);
      }
    },
    toggleMaximize: async () => {
      if (hasTauriRuntime()) {
        await getTauriWindow().toggleMaximize();
      }
    },
    maximize: async () => {
      if (hasTauriRuntime()) {
        await getTauriWindow().maximize();
      }
    },
    isMaximized: async () => {
      return hasTauriRuntime()
        ? getTauriWindow().isMaximized().catch(() => false)
        : false;
    },
    setFullscreen: async (enabled: boolean, displayId?: string) => {
      if (!hasTauriRuntime()) return false;
      const appWindow = getTauriWindow();

      if (!enabled) {
        await appWindow.setFullscreen(false);
        if (fullscreenSnapshot) {
          await restoreWindowSnapshot(fullscreenSnapshot);
          fullscreenSnapshot = null;
        }
        return appWindow.isFullscreen().catch(() => false);
      }

      if (await appWindow.isFullscreen().catch(() => false)) {
        return true;
      }

      fullscreenSnapshot = await captureWindowSnapshot();
      if (fullscreenSnapshot?.maximized) {
        await appWindow.unmaximize();
      }

      if (displayId && displayId !== "auto") {
        const monitors = await availableMonitors();
        const target = monitors.find((monitor) => {
          const id = monitor.name || `monitor-${monitors.indexOf(monitor)}`;
          return id === displayId || monitorKey(monitor) === displayId;
        });
        if (target) {
          await appWindow.setPosition(target.position);
          await appWindow.setSize(target.size);
        }
      }

      await appWindow.setFullscreen(true);
      return appWindow.isFullscreen().catch(() => false);
    },
    isFullscreen: async () => {
      return hasTauriRuntime()
        ? getTauriWindow().isFullscreen().catch(() => false)
        : false;
    },
    getDisplays: async () => {
      if (!hasTauriRuntime()) return [];
      const [monitors, primary] = await Promise.all([
        availableMonitors(),
        primaryMonitor(),
      ]);
      return monitors.map((monitor, index) => {
        const scaleFactor = monitor.scaleFactor || 1;
        const name = monitor.name || undefined;
        return {
          id: name || `monitor-${index}`,
          outputName: name,
          label: name || `Display ${index + 1}`,
          width: monitor.size.width,
          height: monitor.size.height,
          logicalWidth: Math.round(monitor.size.width / scaleFactor),
          logicalHeight: Math.round(monitor.size.height / scaleFactor),
          scaleFactor,
          x: monitor.position.x,
          y: monitor.position.y,
          isPrimary: primary ? monitorKey(primary) === monitorKey(monitor) : index === 0,
          isDisabled: false,
        };
      });
    },
    getAudioOutputs: async () => {
      if (!hasTauriRuntime()) return [];
      return invoke<AudioOutputInfo[]>("get_audio_outputs");
    },
    setAudioOutput: async (sinkId?: string) => {
      if (!hasTauriRuntime()) return false;
      return invoke<boolean>("set_audio_output", { sinkId });
    },
    restoreAudioOutput: async () => {
      if (hasTauriRuntime()) {
        await invoke("restore_audio_output");
      }
    },
    onResized: async (handler: () => void) => {
      if (typeof window === "undefined") return () => {};
      window.addEventListener("resize", handler);
      return () => window.removeEventListener("resize", handler);
    },
    close: async () => {
      if (hasTauriRuntime()) {
        await getTauriWindow().close();
      }
    },
    startDragging: async () => {
      if (hasTauriRuntime()) {
        await getTauriWindow().startDragging();
      }
    },
  };
}

export async function getVersion(): Promise<string> {
  try {
    const version = await invoke<string>("get_app_version");
    return version || "1.0.1";
  } catch {
    return "1.0.1";
  }
}

export async function openUrl(url: string): Promise<void> {
  if (!url) return;
  if (url.startsWith("file://")) {
    const rawPath = decodeURIComponent(url.replace(/^file:\/\/\/?/, "/"));
    await invoke("open_in_explorer", { path: rawPath });
    return;
  }
  await invoke("open_external_url", { url });
}

export async function openPath(path: string): Promise<void> {
  if (!path) return;
  await invoke("open_in_explorer", { path });
}
