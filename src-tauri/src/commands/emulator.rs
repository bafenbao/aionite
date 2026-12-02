//! emulator domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

use super::fs::{open_in_explorer};
use super::library::{find_matching_existing_game_idx, merge_incoming_into_existing_game};

#[tauri::command]
pub fn get_emulator_profiles(state: State<'_, AppState>) -> Result<Vec<EmulatorProfile>, String> {
    state.db.get_emulator_profiles()
}

#[tauri::command]
pub fn save_emulator_profile(profile: EmulatorProfile, state: State<'_, AppState>) -> Result<(), String> {
    state.db.save_emulator_profile(&profile)
}

#[tauri::command]
pub fn delete_emulator_profile(id: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.delete_emulator_profile(&id)
}

#[tauri::command]
pub fn get_configured_consoles(state: State<'_, AppState>) -> Result<Vec<ConfiguredConsole>, String> {
    state.db.get_configured_consoles()
}

#[tauri::command]
pub fn save_configured_console(console: ConfiguredConsole, state: State<'_, AppState>) -> Result<(), String> {
    state.db.save_configured_console(&console)
}

#[tauri::command]
pub fn delete_configured_console(id: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.delete_configured_console(&id)
}

#[tauri::command]
pub fn scan_console_roms(
    dir_path: String,
    console_id: String,
    console_name: String,
    extensions: Vec<String>,
) -> Result<Vec<DiscoveredRom>, String> {
    EmulatorService::scan_console_roms(&dir_path, &console_id, &console_name, &extensions)
}

pub fn apply_igdb_meta(game: &mut Game, meta: metadata::igdb::MetadataComparison) {
    if (game.cover_image.is_none() || game.cover_image.as_deref().unwrap_or("").is_empty()) && meta.cover_image.is_some() {
        game.cover_image = meta.cover_image;
    }
    if (game.background_image.is_none() || game.background_image.as_deref().unwrap_or("").is_empty()) && meta.background_image.is_some() {
        game.background_image = meta.background_image;
    }
    if (game.description.is_none() || game.description.as_deref().unwrap_or("").is_empty()) && meta.description.is_some() {
        game.description = meta.description;
    }
    if (game.developer.is_none() || game.developer.as_deref().unwrap_or("").is_empty()) && meta.developer.is_some() {
        game.developer = meta.developer;
    }
    if (game.publisher.is_none() || game.publisher.as_deref().unwrap_or("").is_empty()) && meta.publisher.is_some() {
        game.publisher = meta.publisher;
    }
    if game.release_date.is_none() && meta.release_date.is_some() {
        game.release_date = meta.release_date;
    }
    if game.genres.is_empty() && !meta.genres.is_empty() {
        game.genres = meta.genres;
    }
    if game.tags.is_empty() && !meta.tags.is_empty() {
        game.tags = meta.tags;
    }
    if game.features.is_empty() && !meta.features.is_empty() {
        game.features = meta.features;
    }
    if game.critic_score.is_none() && meta.critic_score.is_some() {
        game.critic_score = meta.critic_score;
    }
    if game.community_score.is_none() && meta.community_score.is_some() {
        game.community_score = meta.community_score;
    }
    if game.age_rating.is_none() && meta.age_rating.is_some() {
        game.age_rating = meta.age_rating;
    }
    if game.series.is_none() && meta.series.is_some() {
        game.series = meta.series;
    }
    if game.links.is_empty() && !meta.links.is_empty() {
        game.links = meta.links;
    }
}

pub async fn scan_and_import_console_roms_core(
    db: &Database,
    console_id: &str,
    on_update: impl Fn(&Game),
) -> Result<u32, String> {
    let conf = db.get_configured_console(console_id)?
        .ok_or_else(|| format!("Console '{}' not found", console_id))?;

    let discovered = EmulatorService::scan_console_roms(
        &conf.rom_directory,
        &conf.id,
        &conf.name,
        &conf.extensions,
    )?;

    let mut existing_games = db.get_all_games().unwrap_or_default();
    let now_date = chrono::Local::now().format("%Y-%m-%d").to_string();

    let app_cfg = db.get_app_config().unwrap_or_default();
    let igdb_creds = match (app_cfg.igdb_client_id, app_cfg.igdb_client_secret) {
        (Some(cid), Some(sec)) if !cid.trim().is_empty() && !sec.trim().is_empty() => {
            Some((cid.trim().to_string(), sec.trim().to_string()))
        }
        _ => None,
    };

    let mut added_count: u32 = 0;

    for rom in discovered {
        let existing_by_path_idx = existing_games.iter().position(|g| {
            g.executable_path
                .as_deref()
                .map(|p| !p.trim().is_empty() && p.trim().eq_ignore_ascii_case(&rom.file_path))
                .unwrap_or(false)
        });

        let existing_by_title_idx = if existing_by_path_idx.is_none() {
            let temp_rom_game = Game {
                id: String::new(),
                title: rom.clean_title.clone(),
                source: "Emulation".to_string(),
                executable_path: Some(rom.file_path.clone()),
                emulator_id: Some(conf.id.clone()),
                platforms: vec![conf.name.clone()],
                ..Default::default()
            };
            find_matching_existing_game_idx(&existing_games, &temp_rom_game)
        } else {
            None
        };

        if let Some(idx) = existing_by_path_idx {
            // Already in DB with this exact file path; ensure emulator and platform linkage, and enrich metadata if missing
            let game = &mut existing_games[idx];
            let mut modified = false;
            if game.emulator_id.is_none() {
                game.emulator_id = Some(conf.id.clone());
                modified = true;
            }
            if !game.platforms.iter().any(|p| p.eq_ignore_ascii_case(&conf.name)) {
                game.platforms.push(conf.name.clone());
                modified = true;
            }
            if !game.is_installed {
                game.is_installed = true;
                modified = true;
            }
            if let Some((ref cid, ref csec)) = igdb_creds {
                if game.description.is_none() || game.cover_image.is_none() || game.background_image.is_none() {
                    if let Ok(meta) = metadata::igdb::IgdbFetcher::fetch_metadata(
                        cid,
                        csec,
                        &rom.clean_title,
                        Some(&[conf.name.clone()]),
                    ).await {
                        apply_igdb_meta(game, meta);
                        modified = true;
                    }
                }
            }
            if modified {
                let _ = db.save_game_exact(game);
                on_update(game);
            }
        } else if let Some(idx) = existing_by_title_idx {
            // Merging local ROM into existing matching title (e.g. from Playnite backup or RetroAchievements cloud sync)
            let incoming_rom = Game {
                id: String::new(),
                title: rom.clean_title.clone(),
                source: "Emulation".to_string(),
                executable_path: Some(rom.file_path.clone()),
                emulator_id: Some(conf.id.clone()),
                platforms: vec![conf.name.clone()],
                is_installed: true,
                size_on_disk: Some(rom.file_size_bytes),
                cover_image: rom.local_cover_path.clone(),
                ..Default::default()
            };
            let mut merged = merge_incoming_into_existing_game(&existing_games[idx], &incoming_rom);

            if let Some((ref cid, ref csec)) = igdb_creds {
                if merged.description.is_none() || merged.cover_image.is_none() || merged.background_image.is_none() {
                    if let Ok(meta) = metadata::igdb::IgdbFetcher::fetch_metadata(
                        cid,
                        csec,
                        &rom.clean_title,
                        Some(&[conf.name.clone()]),
                    ).await {
                        apply_igdb_meta(&mut merged, meta);
                    }
                }
            }

            let _ = db.save_game_exact(&merged);
            on_update(&merged);
            existing_games[idx] = merged;
            added_count += 1;
        } else {
            // New local ROM title
            let mut new_game = Game {
                id: format!("rom_{}_{}", chrono::Utc::now().timestamp_millis(), &rom.clean_title.chars().filter(|c| c.is_alphanumeric()).take(8).collect::<String>()),
                title: rom.clean_title.clone(),
                source: "Emulation".to_string(),
                executable_path: Some(rom.file_path.clone()),
                emulator_id: Some(conf.id.clone()),
                platforms: vec![conf.name.clone()],
                is_installed: true,
                is_favorite: false,
                size_on_disk: Some(rom.file_size_bytes),
                date_added: Some(now_date.clone()),
                cover_image: rom.local_cover_path.clone(),
                completion_status: Some("Auto".to_string()),
                ..Default::default()
            };

            // Fetch rich IGDB store metadata if credentials are configured
            if let Some((ref cid, ref csec)) = igdb_creds {
                if let Ok(meta) = metadata::igdb::IgdbFetcher::fetch_metadata(
                    cid,
                    csec,
                    &rom.clean_title,
                    Some(&[conf.name.clone()]),
                ).await {
                    apply_igdb_meta(&mut new_game, meta);
                }
            }

            // Also check HowLongToBeat
            if let Some(hltb) = HltbFetcher::fetch_hltb(&new_game.title).await {
                new_game.hltb_main = Some(hltb.main_story_hours);
                new_game.hltb_extra = Some(hltb.main_extra_hours);
                new_game.hltb_completionist = Some(hltb.completionist_hours);
            }

            if let Ok(()) = db.upsert_game(&new_game) {
                added_count += 1;
                on_update(&new_game);
                existing_games.push(new_game);
            }
        }
    }

    Ok(added_count)
}

#[tauri::command]
pub async fn scan_and_import_console_roms(
    console_id: String,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> Result<u32, String> {
    let handle = app_handle.clone();
    scan_and_import_console_roms_core(&state.db, &console_id, move |g| {
        let _ = handle.emit("game-updated", g);
    }).await
}

#[tauri::command]
pub fn get_community_systems() -> Result<Option<String>, String> {
    Ok(EmulatorService::read_community_systems())
}

#[tauri::command]
pub fn save_community_systems(content: String) -> Result<(), String> {
    EmulatorService::write_community_systems(&content)
}

#[tauri::command]
pub fn open_systems_folder() -> Result<(), String> {
    let p = EmulatorService::get_community_systems_path();
    let target = p.parent().unwrap_or(&p);
    let _ = std::fs::create_dir_all(target);
    open_in_explorer(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn scan_retroarch_cores(retroarch_path: String) -> Result<Vec<String>, String> {
    Ok(EmulatorService::scan_retroarch_cores(&retroarch_path))
}

#[tauri::command]
pub fn list_installed_linux_emulators() -> Result<Vec<models::InstalledEmulatorApp>, String> {
    Ok(EmulatorService::list_installed_linux_emulators())
}

#[tauri::command]
pub fn resolve_linux_emulator_target(path: String) -> Result<models::ResolvedEmulatorTarget, String> {
    Ok(EmulatorService::resolve_emulator_target(&path))
}

#[tauri::command]
pub fn scan_rom_directory(dir_path: String, state: State<'_, AppState>) -> Result<Vec<DiscoveredRom>, String> {
    let configured = state.db.get_emulator_profiles().unwrap_or_default();
    EmulatorService::scan_rom_directory(&dir_path, &configured)
}
