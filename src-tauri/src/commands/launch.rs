//! launch domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

#[tauri::command]
pub fn launch_game(
    game_id: String,
    action_id: Option<String>,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    GameLauncher::launch_game_by_id(
        crate::launcher::LauncherEventSink::Tauri(app_handle),
        state.db.clone(),
        &game_id,
        action_id.as_deref(),
    )
}

pub fn open_system_uri(uri: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", uri])
            .spawn()
            .map_err(|e| format!("Failed to open URI '{}': {}", uri, e))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new("xdg-open")
            .arg(uri)
            .spawn()
            .map_err(|e| format!("Failed to open URI '{}': {}", uri, e))?;
    }
    Ok(())
}

pub fn install_game_core(db: &Database, game_id: &str) -> Result<(), String> {
    let all = db.get_all_games()?;
    let game = all
        .into_iter()
        .find(|g| g.id == game_id)
        .ok_or_else(|| "Game not found".to_string())?;

    let src = game.source.to_lowercase();

    // 1. Steam: steam://install/<appid>
    if src == "steam" {
        let appid = game.source_id.as_deref().or_else(|| {
            if game.id.starts_with("steam_") {
                Some(&game.id[6..])
            } else {
                None
            }
        });
        if let Some(aid) = appid {
            let url = format!("steam://install/{}", aid);
            return open_system_uri(&url);
        }
    }

    // 2. Epic Games: com.epicgames.launcher://apps/<app_name>?action=install
    if src == "epic" {
        let app_name = game.source_id.as_deref().or_else(|| {
            if game.id.starts_with("epic_") {
                Some(&game.id[5..])
            } else {
                None
            }
        });
        if let Some(an) = app_name {
            let url = format!("com.epicgames.launcher://apps/{}?action=install", an);
            return open_system_uri(&url);
        }
    }

    // 3. GOG Galaxy: goggalaxy://openGameView/<source_id>
    if src.contains("gog") {
        if let Some(ref sid) = game.source_id {
            let url = format!("goggalaxy://openGameView/{}", sid);
            return open_system_uri(&url);
        }
        return open_system_uri("goggalaxy://");
    }

    // 4. Xbox / Windows Store / Game Pass
    if src.contains("xbox") || src.contains("game pass") || src.contains("microsoft") {
        if let Some(ref sid) = game.source_id {
            let url = format!("ms-windows-store://pdp/?productid={}", sid);
            return open_system_uri(&url);
        }
        return open_system_uri("xbox:");
    }

    // 5. EA App / Origin
    if src.contains("ea") || src.contains("origin") {
        if let Some(ref sid) = game.source_id {
            let url = format!("origin2://game/launch?offerIds={}", sid);
            return open_system_uri(&url);
        }
        return open_system_uri("origin://");
    }

    // 6. Battle.net
    if src.contains("battle") || src.contains("bnet") {
        if let Some(ref sid) = game.source_id {
            let url = format!("battlenet://{}", sid);
            return open_system_uri(&url);
        }
        return open_system_uri("battlenet://");
    }

    // 7. Ubisoft Connect
    if src.contains("ubisoft") || src.contains("uplay") {
        if let Some(ref sid) = game.source_id {
            let url = format!("uplay://launch/{}/0", sid);
            return open_system_uri(&url);
        }
        return open_system_uri("uplay://");
    }

    // 8. Riot Games
    if src.contains("riot") {
        return open_system_uri("riotclient://");
    }

    // 9. Amazon Games
    if src.contains("amazon") {
        return open_system_uri("amazon-games://");
    }

    // 10. Store or download link fallback
    if let Some(link) = game.links.iter().find(|l| {
        let t = l.title.to_lowercase();
        let u = l.url.to_lowercase();
        t.contains("store")
            || t.contains("download")
            || u.contains("steampowered.com")
            || u.contains("epicgames.com")
            || u.contains("gog.com")
            || u.contains("xbox.com")
            || u.contains("ea.com")
            || u.contains("ubisoft.com")
    }) {
        if !link.url.trim().is_empty() {
            return open_system_uri(link.url.trim());
        }
    }

    // 11. Local setup / installer executable
    if let Some(ref exe) = game.executable_path {
        let p = std::path::Path::new(exe);
        if p.exists() && p.is_file() {
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("").to_lowercase();
            if name.contains("setup") || name.contains("install") {
                return open_system_uri(exe);
            }
        }
    }

    Err(format!(
        "Automatic installation is not supported for '{}' ({}). Please install the game via its native client or configure its installation path in Game Properties.",
        game.title, game.source
    ))
}

#[tauri::command]
pub fn install_game(game_id: String, state: State<'_, AppState>) -> Result<(), String> {
    install_game_core(&state.db, &game_id)
}

#[tauri::command]
pub fn stop_game(game_id: String, app_handle: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    GameLauncher::stop_game(
        crate::launcher::LauncherEventSink::Tauri(app_handle),
        Some(state.db.clone()),
        &game_id,
    )
}

#[tauri::command]
pub fn get_running_games(app_handle: AppHandle, state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let sink = crate::launcher::LauncherEventSink::Tauri(app_handle);
    Ok(GameLauncher::get_running_games(Some(&sink), Some(&state.db)))
}

#[tauri::command]
pub fn get_available_runners(state: State<'_, AppState>) -> Result<Vec<crate::launcher::RunnerInfo>, String> {
    let cfg = state.db.get_app_config().unwrap_or_default();
    Ok(crate::launcher::RunnerManager::detect_available_runners(cfg.linux_custom_runner_path.as_deref()))
}
