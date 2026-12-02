//! saves domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

#[tauri::command]
pub async fn get_game_save_state(
    game_id: String,
    force_refresh_detection: Option<bool>,
    state: State<'_, AppState>,
) -> Result<GameSaveState, String> {
    let db = state.db.clone();
    saves::get_game_save_state(&db, &game_id, force_refresh_detection.unwrap_or(false)).await
}

#[tauri::command]
pub async fn save_custom_save_paths(
    game_id: String,
    save_paths: Vec<String>,
    config_paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<GameSaveState, String> {
    let db = state.db.clone();
    saves::save_custom_save_paths(&db, &game_id, save_paths, config_paths).await
}

#[tauri::command]
pub async fn set_game_cloud_save_settings(
    game_id: String,
    enabled: bool,
    retention_override: Option<u32>,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<GameSaveState, String> {
    let db = state.db.clone();
    let res = saves::set_game_cloud_save_settings(&db, &game_id, enabled, retention_override).await?;
    if let Ok(Some(updated_game)) = db.get_game_by_id(&game_id) {
        let _ = app_handle.emit("game-updated", &updated_game);
    }
    Ok(res)
}

#[tauri::command]
pub async fn force_push_cloud_save(
    game_id: String,
    note: Option<String>,
    allow_oversized: Option<bool>,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<CloudSaveActionResult, String> {
    let db = state.db.clone();
    let res = saves::force_push_cloud_save(&db, &game_id, note, allow_oversized.unwrap_or(false)).await?;
    if !res.skipped {
        let _ = app_handle.emit("save-backup-completed", &serde_json::json!({ "game_id": game_id }));
    }
    Ok(res)
}

#[tauri::command]
pub async fn restore_cloud_save_snapshot(
    game_id: String,
    snapshot_id: String,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<CloudSaveActionResult, String> {
    let db = state.db.clone();
    let res = saves::restore_cloud_save_snapshot(&db, &game_id, &snapshot_id).await?;
    let _ = app_handle.emit("save-backup-completed", &serde_json::json!({ "game_id": game_id }));
    Ok(res)
}

#[tauri::command]
pub async fn delete_cloud_save_snapshot(
    game_id: String,
    snapshot_id: String,
    state: State<'_, AppState>,
) -> Result<GameSaveState, String> {
    let db = state.db.clone();
    saves::delete_cloud_save_snapshot(&db, &game_id, &snapshot_id).await
}

#[tauri::command]
pub async fn restore_local_safety_backup(
    game_id: String,
    backup_id: String,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<GameSaveState, String> {
    let db = state.db.clone();
    let res = saves::restore_local_safety_backup(&db, &game_id, &backup_id).await?;
    let _ = app_handle.emit("save-backup-completed", &serde_json::json!({ "game_id": game_id }));
    Ok(res)
}

#[tauri::command]
pub async fn check_pre_launch_cloud_save(
    game_id: String,
    state: State<'_, AppState>,
) -> Result<PreLaunchSaveCheck, String> {
    let db = state.db.clone();
    saves::check_pre_launch_cloud_save(&db, &game_id).await
}

#[tauri::command]
pub async fn get_cloud_saves_overview(state: State<'_, AppState>) -> Result<CloudSavesOverview, String> {
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || saves::get_cloud_saves_overview(&db))
        .await
        .map_err(|e| e.to_string())?
}

// -------------------------------------------------------------
// Themes Management Commands
// -------------------------------------------------------------
