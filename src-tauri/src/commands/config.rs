//! config domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

#[tauri::command]
pub fn get_app_config(state: State<'_, AppState>) -> Result<AppConfig, String> {
    state.db.get_app_config()
}

#[tauri::command]
pub fn save_app_config(config: AppConfig, state: State<'_, AppState>) -> Result<(), String> {
    state.db.save_app_config(&config)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn save_steamgriddb_key(key: String, state: State<'_, AppState>) -> Result<(), String> {
    let trimmed = key.trim();
    state.db.set_setting("steamgriddb_key", trimmed)?;
    state.db.set_setting("ui_updated_at", &chrono::Utc::now().to_rfc3339())?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn get_steamgriddb_key(state: State<'_, AppState>) -> Result<Option<String>, String> {
    state.db.get_setting("steamgriddb_key")
}

#[tauri::command]
pub fn save_igdb_keys(client_id: String, client_secret: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.set_setting("igdb_client_id", client_id.trim())?;
    state.db.set_setting("igdb_client_secret", client_secret.trim())?;
    state.db.set_setting("ui_updated_at", &chrono::Utc::now().to_rfc3339())?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn get_igdb_keys(state: State<'_, AppState>) -> Result<(Option<String>, Option<String>), String> {
    let cid = state.db.get_setting("igdb_client_id")?;
    let csec = state.db.get_setting("igdb_client_secret")?;
    Ok((cid, csec))
}

#[tauri::command]
pub fn get_autostart_status() -> Result<bool, String> {
    Ok(AutostartManager::is_enabled())
}

#[tauri::command]
pub fn set_autostart(enabled: bool) -> Result<(), String> {
    AutostartManager::set_enabled(enabled)
}

pub fn execute_system_power_action(action: &str) -> Result<(), String> {
    let normalized = action.trim().to_lowercase();
    match normalized.as_str() {
        "sleep" | "suspend" => {
            #[cfg(target_os = "windows")]
            {
                std::process::Command::new("rundll32.exe")
                    .args(["powrprof.dll,SetSuspendState", "0,1,0"])
                    .spawn()
                    .map_err(|e| format!("Failed to put system to sleep: {}", e))?;
                return Ok(());
            }
            #[cfg(target_os = "macos")]
            {
                std::process::Command::new("pmset")
                    .arg("sleepnow")
                    .spawn()
                    .map_err(|e| format!("Failed to put system to sleep: {}", e))?;
                return Ok(());
            }
            #[cfg(all(unix, not(target_os = "macos")))]
            {
                std::process::Command::new("systemctl")
                    .arg("suspend")
                    .spawn()
                    .map_err(|e| format!("Failed to suspend system via systemctl: {}", e))?;
                return Ok(());
            }
        }
        "restart" | "reboot" => {
            #[cfg(target_os = "windows")]
            {
                std::process::Command::new("shutdown")
                    .args(["/r", "/t", "0"])
                    .spawn()
                    .map_err(|e| format!("Failed to restart system: {}", e))?;
                return Ok(());
            }
            #[cfg(target_os = "macos")]
            {
                std::process::Command::new("osascript")
                    .args(["-e", "tell app \"System Events\" to restart"])
                    .spawn()
                    .map_err(|e| format!("Failed to restart system: {}", e))?;
                return Ok(());
            }
            #[cfg(all(unix, not(target_os = "macos")))]
            {
                std::process::Command::new("systemctl")
                    .arg("reboot")
                    .spawn()
                    .map_err(|e| format!("Failed to reboot system via systemctl: {}", e))?;
                return Ok(());
            }
        }
        "shutdown" | "poweroff" => {
            #[cfg(target_os = "windows")]
            {
                std::process::Command::new("shutdown")
                    .args(["/s", "/t", "0"])
                    .spawn()
                    .map_err(|e| format!("Failed to shut down system: {}", e))?;
                return Ok(());
            }
            #[cfg(target_os = "macos")]
            {
                std::process::Command::new("osascript")
                    .args(["-e", "tell app \"System Events\" to shut down"])
                    .spawn()
                    .map_err(|e| format!("Failed to shut down system: {}", e))?;
                return Ok(());
            }
            #[cfg(all(unix, not(target_os = "macos")))]
            {
                std::process::Command::new("systemctl")
                    .arg("poweroff")
                    .spawn()
                    .map_err(|e| format!("Failed to power off system via systemctl: {}", e))?;
                return Ok(());
            }
        }
        _ => Err(format!("Unsupported system power action: {}", action)),
    }
}

#[tauri::command]
pub fn system_power_action(action: String) -> Result<(), String> {
    execute_system_power_action(&action)
}
