//! plugins domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

#[tauri::command]
pub async fn get_installed_plugins(state: State<'_, AppState>) -> Result<Vec<plugins::PluginInfo>, String> {
    plugins::list_plugins(&state.db)
}

#[tauri::command]
pub fn import_plugin_zip(zip_path: String, state: State<'_, AppState>) -> Result<plugins::PluginInfo, String> {
    let info = plugins::import_plugin_zip(&state.db, &zip_path)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(info)
}

#[tauri::command]
pub fn delete_plugin(plugin_id: String, state: State<'_, AppState>) -> Result<(), String> {
    plugins::delete_plugin(&state.db, &plugin_id)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn toggle_plugin(plugin_id: String, enabled: bool, state: State<'_, AppState>) -> Result<(), String> {
    plugins::toggle_plugin(&state.db, &plugin_id, enabled)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn get_plugin_config(plugin_id: String, state: State<'_, AppState>) -> Result<std::collections::HashMap<String, serde_json::Value>, String> {
    plugins::get_plugin_config(&state.db, &plugin_id)
}

#[tauri::command]
pub fn save_plugin_config(plugin_id: String, config_json: String, state: State<'_, AppState>) -> Result<(), String> {
    plugins::save_plugin_config(&state.db, &plugin_id, &config_json)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn open_plugins_folder() -> Result<(), String> {
    let dir = plugins::get_plugins_dir();
    let _ = std::fs::create_dir_all(&dir);
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = std::process::Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
