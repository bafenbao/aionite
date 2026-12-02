//! backup domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

#[tauri::command]
pub async fn create_database_backup(
    backup_name: Option<String>,
    is_automatic: Option<bool>,
    state: State<'_, AppState>,
) -> Result<BackupInfo, String> {
    state.db.create_backup(backup_name, is_automatic.unwrap_or(false))
}

#[tauri::command]
pub async fn list_database_backups(state: State<'_, AppState>) -> Result<Vec<BackupInfo>, String> {
    state.db.list_backups()
}

#[tauri::command]
pub fn restore_database_backup(
    filename: String,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.db.restore_backup(&filename)?;
    let _ = app_handle.emit("database-restored", serde_json::json!({ "filename": filename }));
    Ok(())
}

#[tauri::command]
pub fn delete_database_backup(filename: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.delete_backup(&filename)
}

pub async fn export_portable_backup_core(
    db: &Database,
    target_path: &str,
) -> Result<String, String> {
    let all_games = db.get_all_games()?;
    let configured_consoles = db.get_configured_consoles().unwrap_or_default();
    let app_config = db.get_app_config().unwrap_or_default();
    let achievements = db.get_all_achievements().unwrap_or_default();

    let file = std::fs::File::create(target_path)
        .map_err(|e| format!("Failed to create portable backup file: {}", e))?;
    let mut zip = zip::ZipWriter::new(file);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);

    let manifest = serde_json::json!({
        "app": "OpenPlay",
        "version": "0.1.2",
        "export_date": chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
        "game_count": all_games.len(),
        "console_count": configured_consoles.len(),
    });
    zip.start_file("manifest.json", options)
        .map_err(|e| e.to_string())?;
    std::io::Write::write_all(&mut zip, serde_json::to_string_pretty(&manifest).unwrap().as_bytes())
        .map_err(|e| e.to_string())?;

    zip.start_file("games.json", options)
        .map_err(|e| e.to_string())?;
    std::io::Write::write_all(&mut zip, serde_json::to_string_pretty(&all_games).unwrap().as_bytes())
        .map_err(|e| e.to_string())?;

    zip.start_file("consoles.json", options)
        .map_err(|e| e.to_string())?;
    std::io::Write::write_all(&mut zip, serde_json::to_string_pretty(&configured_consoles).unwrap().as_bytes())
        .map_err(|e| e.to_string())?;

    zip.start_file("config.json", options)
        .map_err(|e| e.to_string())?;
    std::io::Write::write_all(&mut zip, serde_json::to_string_pretty(&app_config).unwrap().as_bytes())
        .map_err(|e| e.to_string())?;

    zip.start_file("achievements.json", options)
        .map_err(|e| e.to_string())?;
    std::io::Write::write_all(&mut zip, serde_json::to_string_pretty(&achievements).unwrap().as_bytes())
        .map_err(|e| e.to_string())?;

    let local_art_dir = dirs::data_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("OpenPlay")
        .join("artwork");
    if local_art_dir.exists() {
        let mut count = 0;
        if let Ok(entries) = std::fs::read_dir(&local_art_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() && count < 250 {
                    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                        let zip_path = format!("artwork/{}", name);
                        if let Ok(mut art_file) = std::fs::File::open(&path) {
                            if zip.start_file(&zip_path, options).is_ok() {
                                let _ = std::io::copy(&mut art_file, &mut zip);
                                count += 1;
                            }
                        }
                    }
                }
            }
        }
    }

    zip.finish().map_err(|e| format!("Failed to finalize backup archive: {}", e))?;
    Ok(target_path.to_string())
}

#[tauri::command]
pub async fn export_portable_backup(
    target_path: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    export_portable_backup_core(&state.db, &target_path).await
}

pub async fn import_portable_backup_core(
    db: &Database,
    file_path: &str,
    on_update: impl Fn(&Game),
) -> Result<ImportBackupSummary, String> {
    let file = std::fs::File::open(file_path)
        .map_err(|e| format!("Failed to open backup archive: {}", e))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| format!("Invalid zip archive: {}", e))?;

    let _ = db.create_backup(Some("pre_portable_import".to_string()), false);

    let games_entry = archive
        .by_name("games.json")
        .map_err(|_| "Backup archive is missing 'games.json'".to_string())?;
    let imported_games: Vec<Game> = serde_json::from_reader(games_entry)
        .map_err(|e| format!("Failed to parse games from backup: {}", e))?;

    let artwork_dest = dirs::data_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("OpenPlay")
        .join("artwork");
    let _ = std::fs::create_dir_all(&artwork_dest);

    for i in 0..archive.len() {
        if let Ok(mut entry) = archive.by_index(i) {
            let name = entry.name().to_string();
            if name.starts_with("artwork/") && !name.ends_with('/') {
                let file_name = std::path::Path::new(&name)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("");
                if !file_name.is_empty() {
                    let out_path = artwork_dest.join(file_name);
                    if let Ok(mut out_file) = std::fs::File::create(out_path) {
                        let _ = std::io::copy(&mut entry, &mut out_file);
                    }
                }
            }
        }
    }

    let mut existing_games = db.get_all_games().unwrap_or_default();
    let total_games = imported_games.len();
    let mut imported_count = 0;
    let mut updated_count = 0;

    for mut new_game in imported_games {
        let existing_idx = existing_games.iter().position(|eg| {
            eg.id == new_game.id
                || (!eg.source.is_empty()
                    && eg.source.eq_ignore_ascii_case(&new_game.source)
                    && eg.source_id.is_some()
                    && eg.source_id == new_game.source_id)
                || (eg.title.trim().eq_ignore_ascii_case(new_game.title.trim())
                    && eg.source.trim().eq_ignore_ascii_case(new_game.source.trim()))
        });

        if let Some(idx) = existing_idx {
            let existing = &existing_games[idx];
            updated_count += 1;

            if existing.playtime_seconds > new_game.playtime_seconds {
                new_game.playtime_seconds = existing.playtime_seconds;
            }
            if existing.is_installed {
                new_game.is_installed = true;
                if existing.install_directory.is_some() {
                    new_game.install_directory = existing.install_directory.clone();
                }
                if existing.executable_path.is_some() {
                    new_game.executable_path = existing.executable_path.clone();
                }
            } else if let Some(ref exe) = new_game.executable_path {
                new_game.is_installed = std::path::Path::new(exe).exists();
            }
            if new_game.notes.is_none() || new_game.notes.as_deref().unwrap_or("").trim().is_empty() {
                new_game.notes = existing.notes.clone();
            }
            if new_game.user_rating.is_none() {
                new_game.user_rating = existing.user_rating;
            }
            if new_game.cover_image.is_none() {
                new_game.cover_image = existing.cover_image.clone();
            }
            if new_game.background_image.is_none() {
                new_game.background_image = existing.background_image.clone();
            }
            if new_game.icon_image.is_none() {
                new_game.icon_image = existing.icon_image.clone();
            }
            if new_game.logo_image.is_none() {
                new_game.logo_image = existing.logo_image.clone();
            }

            existing_games[idx] = new_game.clone();
        } else {
            if let Some(ref exe) = new_game.executable_path {
                new_game.is_installed = std::path::Path::new(exe).exists();
            }
            imported_count += 1;
            existing_games.push(new_game.clone());
        }

        let _ = db.upsert_game(&new_game);
        on_update(&new_game);
    }

    if let Ok(consoles_entry) = archive.by_name("consoles.json") {
        if let Ok(consoles) = serde_json::from_reader::<_, Vec<ConfiguredConsole>>(consoles_entry) {
            for c in consoles {
                let _ = db.save_configured_console(&c);
            }
        }
    }

    Ok(ImportBackupSummary {
        total_games,
        imported_count,
        updated_count,
        created_at: chrono::Local::now().format("%Y-%m-%d %H:%M").to_string(),
    })
}

#[tauri::command]
pub async fn import_portable_backup(
    file_path: String,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<ImportBackupSummary, String> {
    let handle = app_handle.clone();
    import_portable_backup_core(&state.db, &file_path, move |g| {
        let _ = handle.emit("game-updated", g);
    }).await
}
