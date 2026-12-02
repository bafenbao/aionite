import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CloudSyncStatus, PeerDeviceInfo, SyncSummary } from "../../types/cloud_sync";
import { CloudSavesOverview } from "../../types/saves";
import { AppConfig } from "../../types/config";
import { formatFileSize } from "../../utils/image";
import {
  Cloud,
  FolderOpen,
  RefreshCw,
  Laptop,
  CheckCircle2,
  AlertCircle,
  ArrowUpDown,
  Shield,
  HardDrive,
  Info,
  Sliders
} from "lucide-react";

interface CloudSyncSettingsCardProps {
  onReloadGames?: () => Promise<void>;
  config?: AppConfig;
  onSaveConfig?: (updated: AppConfig) => void;
}

export const CloudSyncSettingsCard: React.FC<CloudSyncSettingsCardProps> = ({
  onReloadGames,
  config,
  onSaveConfig
}) => {
  const { t } = useTranslation();
  const [status, setStatusMessage] = useState<CloudSyncStatus | null>(null);
  const [peers, setPeers] = useState<PeerDeviceInfo[]>([]);
  const [savesOverview, setSavesOverview] = useState<CloudSavesOverview | null>(null);
  const [retentionCount, setRetentionCount] = useState<number>(
    config?.cloud_save_retention_count ?? 5
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [deviceName, setDeviceName] = useState("");
  const [isSavingName, setIsSavingName] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const loadStatusAndPeers = async () => {
    setIsLoading(true);
    try {
      const s = await invoke<CloudSyncStatus>("get_cloud_sync_status");
      setStatusMessage(s);
      setDeviceName(s.device_name);

      if (s.is_folder_valid) {
        const p = await invoke<PeerDeviceInfo[]>("get_sync_peer_devices");
        setPeers(p || []);
      } else {
        setPeers([]);
      }

      const ov = await invoke<CloudSavesOverview>("get_cloud_saves_overview");
      if (ov) setSavesOverview(ov);
    } catch (err: any) {
      console.warn("Failed to load cloud sync status:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setRetentionCount(config?.cloud_save_retention_count ?? 5);
  }, [config?.cloud_save_retention_count]);

  const handleRetentionChange = (val: number) => {
    const clamped = Math.max(1, Math.min(50, Math.round(val || 5)));
    setRetentionCount(clamped);
    if (config && onSaveConfig) {
      onSaveConfig({ ...config, cloud_save_retention_count: clamped });
    }
  };

  useEffect(() => {
    loadStatusAndPeers();
    const unlisten = listen("cloud-sync-completed", () => {
      loadStatusAndPeers();
    });
    const unlistenSave = listen("save-backup-completed", () => {
      loadStatusAndPeers();
    });
    return () => {
      unlisten.then((fn) => fn());
      unlistenSave.then((fn) => fn());
    };
  }, []);

  const handleBrowseFolder = async () => {
    try {
      const selected = await invoke<string | null>("select_directory");
      if (selected) {
        setIsLoading(true);
        const updated = await invoke<CloudSyncStatus>("configure_cloud_sync", {
          folderPath: selected,
          enabled: true
        });
        setStatusMessage(updated);
        const p = await invoke<PeerDeviceInfo[]>("get_sync_peer_devices");
        setPeers(p || []);
        setFeedback({
          type: "success",
          text: t("cloudSyncSettings.feedback.folderSet", { path: selected })
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text:
          typeof err === "string" ? err : err.message || t("cloudSyncSettings.errors.selectFolder")
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleEnabled = async (enabled: boolean) => {
    if (!status?.folder_path && enabled) {
      handleBrowseFolder();
      return;
    }

    setStatusMessage((prev) => (prev ? { ...prev, enabled } : prev));

    try {
      const updated = await invoke<CloudSyncStatus>("configure_cloud_sync", {
        folderPath: status?.folder_path || null,
        enabled
      });
      setStatusMessage(updated);
      setFeedback({
        type: "info",
        text: enabled
          ? t("cloudSyncSettings.feedback.enabled")
          : t("cloudSyncSettings.feedback.paused")
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text:
          typeof err === "string" ? err : err.message || t("cloudSyncSettings.errors.updateState")
      });
    }
  };

  const handleToggleSyncScope = async (
    overrides: Partial<{
      syncSettings: boolean;
      syncExtensions: boolean;
      syncApiKeys: boolean;
    }>
  ) => {
    setStatusMessage((prev) =>
      prev
        ? {
            ...prev,
            sync_settings: overrides.syncSettings ?? prev.sync_settings,
            sync_extensions: overrides.syncExtensions ?? prev.sync_extensions,
            sync_api_keys: overrides.syncApiKeys ?? prev.sync_api_keys
          }
        : prev
    );

    try {
      const updated = await invoke<CloudSyncStatus>("configure_cloud_sync", {
        folderPath: status?.folder_path || null,
        enabled: status?.enabled || false,
        syncSettings: overrides.syncSettings ?? status?.sync_settings ?? true,
        syncExtensions: overrides.syncExtensions ?? status?.sync_extensions ?? true,
        syncApiKeys: overrides.syncApiKeys ?? status?.sync_api_keys ?? false
      });
      setStatusMessage(updated);
    } catch (err: any) {
      setFeedback({
        type: "error",
        text:
          typeof err === "string"
            ? err
            : err.message || t("cloudSyncSettings.errors.updatePreferences")
      });
    }
  };

  const handleSaveDeviceName = async () => {
    if (!deviceName.trim()) return;
    setIsSavingName(true);
    try {
      await invoke("set_sync_device_name", { name: deviceName.trim() });
      await loadStatusAndPeers();
      setFeedback({
        type: "success",
        text: t("cloudSyncSettings.feedback.deviceNameUpdated")
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text:
          typeof err === "string"
            ? err
            : err.message || t("cloudSyncSettings.errors.saveDeviceName")
      });
    } finally {
      setIsSavingName(false);
    }
  };

  const handleTriggerSync = async () => {
    setIsSyncing(true);
    setFeedback(null);
    try {
      const summary = await invoke<SyncSummary>("trigger_cloud_sync");
      await loadStatusAndPeers();
      if (onReloadGames) {
        await onReloadGames();
      }
      setFeedback({
        type: "success",
        text: summary.message
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text:
          typeof err === "string" ? err : err.message || t("cloudSyncSettings.errors.syncFailed")
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const formatIsoDate = (isoStr?: string | null) => {
    if (!isoStr) return t("cloudSyncSettings.never");
    try {
      const d = new Date(isoStr);
      return d.toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return isoStr;
    }
  };

  if (isLoading && !status) {
    return (
      <div className="py-12 flex flex-col items-center justify-center text-zinc-500 gap-2">
        <RefreshCw className="w-5 h-5 animate-spin text-sky-400" />
        <span className="text-xs">{t("cloudSyncSettings.loading")}</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header card */}
      <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-400">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                {t("cloudSyncSettings.title")}
                {status?.enabled && status?.is_folder_valid && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    {t("cloudSyncSettings.active")}
                  </span>
                )}
              </h4>
              <p className="text-xs text-zinc-400 mt-0.5">{t("cloudSyncSettings.description")}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <span className="text-xs text-zinc-400">
                {status?.enabled ? t("cloudSyncSettings.enabled") : t("cloudSyncSettings.disabled")}
              </span>
              <input
                type="checkbox"
                checked={status?.enabled || false}
                onChange={(e) => handleToggleEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-500 relative cursor-pointer" />
            </label>

            {status?.enabled && status?.is_folder_valid ? (
              <button
                onClick={handleTriggerSync}
                disabled={isSyncing}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                {isSyncing ? t("cloudSyncSettings.syncing") : t("cloudSyncSettings.syncNow")}
              </button>
            ) : status?.enabled && status?.folder_path && !status?.is_folder_valid ? (
              <button
                disabled
                title={t("cloudSyncSettings.folderUnmountedTitle")}
                className="px-3 py-1.5 rounded-lg bg-white/5 border border-amber-500/30 text-amber-300 text-xs font-medium flex items-center gap-1.5 cursor-not-allowed opacity-80"
              >
                <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                <span>{t("cloudSyncSettings.folderUnmounted")}</span>
              </button>
            ) : null}
          </div>
        </div>

        {status?.enabled && status?.folder_path && !status?.is_folder_valid && (
          <div className="mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-amber-300 flex items-center gap-2">
                <span>{t("cloudSyncSettings.folderMissing")}</span>
                <button
                  onClick={loadStatusAndPeers}
                  className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 transition-colors cursor-pointer inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-2.5 h-2.5" />
                  <span>{t("cloudSyncSettings.retryDetection")}</span>
                </button>
              </div>
              <p className="text-[11px] text-amber-200/80 leading-relaxed font-mono break-all">
                {status.folder_path}
              </p>
              <p className="text-[11px] text-amber-200/70">
                {t("cloudSyncSettings.folderMissingDescription", {
                  change: t("cloudSyncSettings.change")
                })}
              </p>
            </div>
          </div>
        )}

        {feedback && (
          <div
            className={`mt-4 p-3 rounded-lg text-xs flex items-center gap-2 ${
              feedback.type === "success"
                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                : feedback.type === "error"
                  ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                  : "bg-sky-500/10 text-sky-400 border border-sky-500/20"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : feedback.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Sync folder and device name configuration */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Sync Folder Selector */}
        <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-white flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-zinc-400" />
              {t("cloudSyncSettings.sharedFolder")}
            </span>
            <button
              onClick={handleBrowseFolder}
              className="text-xs text-sky-400 hover:text-sky-300 font-medium flex items-center gap-1 cursor-pointer transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {status?.folder_path ? t("cloudSyncSettings.change") : t("cloudSyncSettings.browse")}
            </button>
          </div>

          <div className="p-2.5 rounded-lg bg-black/40 border border-white/5 text-[11px] text-zinc-400 truncate font-mono">
            {status?.folder_path || t("cloudSyncSettings.noSyncDirectory")}
          </div>

          <p className="text-[11px] text-zinc-500">
            {t("cloudSyncSettings.sharedFolderDescription")}
          </p>
        </div>

        {/* Device Identity */}
        <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 space-y-3">
          <span className="text-xs font-medium text-white flex items-center gap-1.5">
            <Laptop className="w-4 h-4 text-zinc-400" />
            {t("cloudSyncSettings.deviceIdentity")}
          </span>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder={t("cloudSyncSettings.deviceNamePlaceholder")}
              className="flex-1 px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-sky-500"
            />
            <button
              onClick={handleSaveDeviceName}
              disabled={isSavingName || deviceName === status?.device_name}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
            >
              {isSavingName ? t("cloudSyncSettings.saving") : t("cloudSyncSettings.save")}
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-500">
            <span>
              {t("cloudSyncSettings.deviceId")}{" "}
              <span className="font-mono text-zinc-400">{status?.device_id.slice(0, 8)}...</span>
            </span>
            <span>
              {t("cloudSyncSettings.lastSynced")}{" "}
              <span className="text-zinc-400">{formatIsoDate(status?.last_sync_time)}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Synced Data Scope */}
      <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 space-y-3">
        <div>
          <h5 className="text-xs font-semibold text-white flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-zinc-400" />
            {t("cloudSyncSettings.syncedData")}
          </h5>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            {t("cloudSyncSettings.syncedDataDescription")}
          </p>
        </div>

        <div className="divide-y divide-white/5">
          <label className="py-2.5 first:pt-1 flex items-center justify-between gap-4 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white">
                {t("cloudSyncSettings.scope.settings")}
              </div>
              <div className="text-[11px] text-zinc-500">
                {t("cloudSyncSettings.scope.settingsDescription")}
              </div>
            </div>
            <div className="shrink-0">
              <input
                type="checkbox"
                checked={status?.sync_settings ?? true}
                onChange={(e) => handleToggleSyncScope({ syncSettings: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-500 relative cursor-pointer" />
            </div>
          </label>

          <label className="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white">
                {t("cloudSyncSettings.scope.themes")}
              </div>
              <div className="text-[11px] text-zinc-500">
                {t("cloudSyncSettings.scope.themesDescription")}
              </div>
            </div>
            <div className="shrink-0">
              <input
                type="checkbox"
                checked={status?.sync_extensions ?? true}
                onChange={(e) => handleToggleSyncScope({ syncExtensions: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-500 relative cursor-pointer" />
            </div>
          </label>

          <label className="py-2.5 flex items-center justify-between gap-4 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white">
                {t("cloudSyncSettings.scope.apiKeys")}
              </div>
              <div className="text-[11px] text-zinc-500">
                {t("cloudSyncSettings.scope.apiKeysDescription")}
              </div>
            </div>
            <div className="shrink-0">
              <input
                type="checkbox"
                checked={status?.sync_api_keys ?? false}
                onChange={(e) => handleToggleSyncScope({ syncApiKeys: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-500 relative cursor-pointer" />
            </div>
          </label>

          <div className="py-2.5 last:pb-0.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white">
                {t("cloudSyncSettings.scope.retention")}
              </div>
              <div className="text-[11px] text-zinc-500">
                {t("cloudSyncSettings.scope.retentionOptIn")}{" "}
                {savesOverview
                  ? t("cloudSyncSettings.scope.retentionSummary", {
                      count: savesOverview.total_snapshots,
                      games: savesOverview.opted_in_games,
                      snapshots: savesOverview.total_snapshots,
                      size: formatFileSize(savesOverview.total_bytes)
                    })
                  : t("cloudSyncSettings.scope.retentionDescription")}
              </div>
            </div>
            <div className="shrink-0 flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={50}
                value={retentionCount}
                onChange={(e) => handleRetentionChange(Number(e.target.value))}
                className="w-16 px-2.5 py-1 rounded-lg bg-black/40 border border-white/10 text-xs text-white text-center font-mono focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Discovered Peer Devices Cluster */}
      <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h5 className="text-xs font-semibold text-white flex items-center gap-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400" />
              {t("cloudSyncSettings.peers.title", { count: peers.length })}
            </h5>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {t("cloudSyncSettings.peers.description")}
            </p>
          </div>

          <button
            onClick={loadStatusAndPeers}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            title={t("cloudSyncSettings.peers.refresh")}
            aria-label={t("cloudSyncSettings.peers.refresh")}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {peers.length === 0 ? (
          <div className="py-6 text-center text-xs text-zinc-500 bg-white/[0.01] rounded-lg border border-dashed border-white/5">
            {status?.folder_path
              ? t("cloudSyncSettings.peers.emptyInFolder")
              : t("cloudSyncSettings.peers.emptyNoFolder")}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {peers.map((peer) => (
              <div
                key={peer.device_id}
                className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                  peer.is_current_device
                    ? "bg-sky-500/[0.06] border-sky-500/20 shadow-sm"
                    : "bg-white/[0.02] border-white/5 hover:border-white/10"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`p-2 rounded-lg ${
                      peer.is_current_device
                        ? "bg-sky-500/20 text-sky-400"
                        : "bg-white/5 text-zinc-400"
                    }`}
                  >
                    <Laptop className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium text-white truncate">
                        {peer.device_name}
                      </span>
                      {peer.is_current_device && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-sky-500/20 text-sky-400">
                          {t("cloudSyncSettings.peers.thisDevice")}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-zinc-500 block truncate font-mono">
                      {t("cloudSyncSettings.peers.activity", {
                        count: peer.games_count,
                        time: formatIsoDate(peer.last_active)
                      })}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Architecture & Offline-First Information */}
      <div className="p-3.5 rounded-xl bg-white/[0.01] border border-white/5 flex items-start gap-3">
        <Shield className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <div className="text-[11px] text-zinc-400 leading-relaxed">
          <span className="font-semibold text-zinc-300">
            {t("cloudSyncSettings.architecture.title")}{" "}
          </span>
          {t("cloudSyncSettings.architecture.description")}
        </div>
      </div>
    </div>
  );
};
