//! cloud_sync domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

#[tauri::command]
pub async fn get_cloud_sync_status(state: State<'_, AppState>) -> Result<CloudSyncStatus, String> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || cloud_sync::get_cloud_sync_status(&db))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn configure_cloud_sync(
    folder_path: Option<String>,
    enabled: bool,
    sync_settings: Option<bool>,
    sync_extensions: Option<bool>,
    sync_api_keys: Option<bool>,
    state: State<'_, AppState>,
) -> Result<CloudSyncStatus, String> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || {
        if let Some(ref path) = folder_path {
            db.set_setting("cloud_sync_folder_path", path.trim())?;
        }
        db.set_setting("cloud_sync_enabled", if enabled { "1" } else { "0" })?;

        let now_utc = chrono::Utc::now().to_rfc3339();
        if let Some(ss) = sync_settings {
            db.set_setting("cloud_sync_settings_enabled", if ss { "1" } else { "0" })?;
            if ss {
                let _ = db.set_setting("ui_updated_at", &now_utc);
            }
        }
        if let Some(se) = sync_extensions {
            db.set_setting("cloud_sync_extensions_enabled", if se { "1" } else { "0" })?;
            if se {
                let _ = db.set_setting("extensions_updated_at", &now_utc);
            }
        }
        if let Some(sak) = sync_api_keys {
            db.set_setting("cloud_sync_api_keys_enabled", if sak { "1" } else { "0" })?;
            if sak {
                let _ = db.set_setting("ui_updated_at", &now_utc);
            }
        }

        if enabled {
            cloud_sync::spawn_background_export(db.clone());
        }

        cloud_sync::get_cloud_sync_status(&db)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_sync_device_name(name: String, state: State<'_, AppState>) -> Result<(), String> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || {
        db.set_device_name(name.trim())?;
        cloud_sync::spawn_background_export(db.clone());
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_sync_peer_devices(state: State<'_, AppState>) -> Result<Vec<PeerDeviceInfo>, String> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || {
        let status = cloud_sync::get_cloud_sync_status(&db)?;
        if let Some(ref path_str) = status.folder_path {
            let p = std::path::Path::new(path_str);
            if p.exists() {
                return cloud_sync::get_peer_devices(&db, p);
            }
        }
        Ok(Vec::new())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn trigger_cloud_sync(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<SyncSummary, String> {
    let db = state.db.clone();
    let status = cloud_sync::get_cloud_sync_status(&db)?;
    let folder_path = status
        .folder_path
        .ok_or_else(|| "Cloud sync folder path is not configured".to_string())?;

    let p = std::path::PathBuf::from(folder_path);
    if !p.exists() || !p.is_dir() {
        return Err("Configured cloud sync folder path does not exist".to_string());
    }

    let summary = tokio::task::spawn_blocking(move || {
        cloud_sync::sync_cloud_directory(&db, &p)
    })
    .await
    .map_err(|e| e.to_string())??;

    let _ = app_handle.emit("cloud-sync-completed", &summary);
    let _ = app_handle.emit("library-updated", ());
    Ok(summary)
}

// -------------------------------------------------------------
// Save Location & Cloud Save Versioning Commands
// -------------------------------------------------------------
