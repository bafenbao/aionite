//! themes domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

#[tauri::command]
pub async fn get_installed_themes(state: State<'_, AppState>) -> Result<Vec<themes::ThemeInfo>, String> {
    themes::list_themes(&state.db)
}

#[tauri::command]
pub fn import_theme_zip(zip_path: String, state: State<'_, AppState>) -> Result<themes::ThemeInfo, String> {
    let info = themes::import_theme_zip(&state.db, &zip_path)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(info)
}

#[tauri::command]
pub fn delete_theme(theme_id: String, state: State<'_, AppState>) -> Result<(), String> {
    themes::delete_theme(&state.db, &theme_id)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn get_active_theme_id(state: State<'_, AppState>) -> Result<String, String> {
    Ok(themes::get_active_theme_id(&state.db))
}

#[tauri::command]
pub fn set_active_theme(theme_id: String, state: State<'_, AppState>) -> Result<(), String> {
    themes::set_active_theme(&state.db, &theme_id)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn get_active_console_theme_id(state: State<'_, AppState>) -> Result<String, String> {
    Ok(themes::get_active_console_theme_id(&state.db))
}

#[tauri::command]
pub fn set_active_console_theme(theme_id: String, state: State<'_, AppState>) -> Result<(), String> {
    themes::set_active_console_theme(&state.db, &theme_id)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn get_theme_config(theme_id: String, state: State<'_, AppState>) -> Result<std::collections::HashMap<String, serde_json::Value>, String> {
    themes::get_theme_config(&state.db, &theme_id)
}

#[tauri::command]
pub fn save_theme_config(theme_id: String, config_json: String, state: State<'_, AppState>) -> Result<(), String> {
    themes::save_theme_config(&state.db, &theme_id, &config_json)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn get_theme_css(theme_id: String) -> Result<String, String> {
    themes::get_theme_css(&theme_id)
}

#[tauri::command]
pub fn open_themes_folder() -> Result<(), String> {
    let dir = themes::get_themes_dir();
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

// -------------------------------------------------------------
// Plugins Management Commands
// -------------------------------------------------------------
