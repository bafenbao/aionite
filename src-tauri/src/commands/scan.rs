//! scan domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

use super::library::{titles_match_for_relink};

#[tauri::command]
pub fn auto_detect_playnite_backups() -> Result<Vec<String>, String> {
    Ok(scanner::playnite::PlayniteScanner::auto_detect_backups())
}

#[tauri::command]
pub fn get_playnite_backup_summary(zip_path: String) -> Result<scanner::playnite::PlayniteBackupSummary, String> {
    scanner::playnite::PlayniteScanner::scan_playnite_backup_summary(&zip_path)
}

pub fn import_playnite_backup_core(
    options: &scanner::playnite::PlayniteImportOptions,
    db: &Database,
    app_handle: Option<&AppHandle>,
    mut on_game_updated: impl FnMut(&Game),
) -> Result<scanner::playnite::PlayniteImportResult, String> {
    let dest_artwork = dirs::data_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("OpenPlay")
        .join("artwork")
        .join("playnite");

    let (games, artwork_count) = scanner::playnite::PlayniteScanner::parse_playnite_games(
        options,
        &dest_artwork,
        app_handle,
    )?;

    let total = games.len();
    let mut imported = 0;
    let mut updated = 0;
    let mut sources_set = std::collections::HashSet::new();

    // Cache existing games once for fast, accurate matching & non-destructive preservation
    let mut all_existing = db.get_all_games().unwrap_or_default();

    for mut game in games {
        sources_set.insert(game.source.clone());

        let is_local_or_manual_src = |s: &str| {
            let l = s.trim().to_lowercase();
            l == "local" || l == "manual"
        };

        // Find existing match by ID, (source, source_id), or normalized (title, source)
        let existing_idx = all_existing.iter().position(|eg| {
            eg.id == game.id
                || (!eg.source.is_empty()
                    && eg.source.eq_ignore_ascii_case(&game.source)
                    && eg.source_id.is_some()
                    && eg.source_id == game.source_id)
                || (titles_match_for_relink(&eg.title, &game.title)
                    && (eg.source.trim().eq_ignore_ascii_case(game.source.trim())
                        || (is_local_or_manual_src(&eg.source) && is_local_or_manual_src(&game.source))))
        });

        if let Some(idx) = existing_idx {
            let existing = &all_existing[idx];
            updated += 1;

            // If the existing game was stored under an older ID (e.g. legacy playnite_{guid})
            // and the imported game now has canonical native ID (or vice versa), remove the old duplicate
            if existing.id != game.id {
                let _ = db.delete_game(&existing.id);
            }

            // --- BUG 007 FIX: Selective Non-Destructive Field Preservation ---
            // 1. Artwork preservation: If artwork was not extracted or new game has none, preserve existing artwork
            if !options.extract_artwork || game.cover_image.is_none() {
                if existing.cover_image.as_ref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
                    game.cover_image = existing.cover_image.clone();
                }
            }
            if !options.extract_artwork || game.background_image.is_none() {
                if existing.background_image.as_ref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
                    game.background_image = existing.background_image.clone();
                }
            }
            if !options.extract_artwork || game.icon_image.is_none() {
                if existing.icon_image.as_ref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
                    game.icon_image = existing.icon_image.clone();
                }
            }
            if game.logo_image.is_none() {
                game.logo_image = existing.logo_image.clone();
            }

            // 2. Installation preservation: Never mark an installed game uninstalled
            if existing.is_installed && !game.is_installed {
                game.is_installed = true;
                if game.install_directory.is_none() {
                    game.install_directory = existing.install_directory.clone();
                }
                if game.executable_path.is_none() {
                    game.executable_path = existing.executable_path.clone();
                }
            }

            // 3. User modifications / selective options preservation
            if !options.import_playtime {
                game.playtime_seconds = existing.playtime_seconds;
                game.play_count = existing.play_count;
            } else if existing.playtime_seconds > game.playtime_seconds {
                // If local playtime is higher than backup, preserve higher playtime
                game.playtime_seconds = existing.playtime_seconds;
            }

            if game.playtime_by_device.is_none() && existing.playtime_by_device.is_some() {
                game.playtime_by_device = existing.playtime_by_device.clone();
            }

            if !options.import_last_played {
                game.last_played = existing.last_played.clone();
            }

            if !options.import_notes {
                game.notes = existing.notes.clone();
            } else if game.notes.is_none() || game.notes.as_deref().unwrap_or("").trim().is_empty() {
                game.notes = existing.notes.clone();
            }

            if !options.import_ratings {
                game.user_rating = existing.user_rating;
                game.community_score = existing.community_score;
                game.critic_score = existing.critic_score;
            }

            if !options.import_tags {
                if !existing.genres.is_empty() {
                    game.genres = existing.genres.clone();
                }
                if !existing.tags.is_empty() {
                    game.tags = existing.tags.clone();
                }
                if !existing.categories.is_empty() {
                    game.categories = existing.categories.clone();
                }
                if !existing.features.is_empty() {
                    game.features = existing.features.clone();
                }
            }

            if existing.is_favorite {
                game.is_favorite = true;
            }

            // Update in-memory cache
            all_existing[idx] = game.clone();
        } else {
            imported += 1;
            all_existing.push(game.clone());
        }

        let _ = db.upsert_game(&game);
        on_game_updated(&game);
    }

    let mut sources: Vec<String> = sources_set.into_iter().collect();
    sources.sort();

    Ok(scanner::playnite::PlayniteImportResult {
        total,
        imported,
        updated,
        skipped: 0,
        artwork_extracted: artwork_count,
        sources,
    })
}

#[tauri::command]
pub async fn import_playnite_backup(
    options: scanner::playnite::PlayniteImportOptions,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<scanner::playnite::PlayniteImportResult, String> {
    import_playnite_backup_core(&options, &state.db, Some(&app_handle), |g| {
        let _ = app_handle.emit("game-updated", g);
    })
}

#[tauri::command]
pub fn scan_local_executable(path: String) -> Result<Game, String> {
    scanner::local::LocalScanner::scan_executable(&path)
}

#[tauri::command]
pub fn scan_local_folder(path: String) -> Result<Vec<Game>, String> {
    scanner::local::LocalScanner::scan_folder(&path)
}

#[tauri::command]
pub fn scan_installed_linux_apps() -> Result<Vec<Game>, String> {
    scanner::local::LocalScanner::scan_installed_desktop_apps()
}
