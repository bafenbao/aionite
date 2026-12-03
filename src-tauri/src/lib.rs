pub mod autostart;
pub mod cloud_sync;
pub mod commands;
pub mod daemon;
pub mod db;
pub mod desktop;
pub mod emulator;
pub mod gamepad;
pub mod http;
pub mod launcher;
pub mod metadata;
pub mod models;
pub mod paths;
pub mod plugins;
pub mod saves;
pub mod scanner;
pub mod themes;

use autostart::AutostartManager;
use db::Database;
use emulator::EmulatorService;
use gamepad::{FsDirectoryListing, FsRootEntry, NativeGamepadSnapshot};
use launcher::GameLauncher;
use metadata::hltb::{HltbData, HltbFetcher};
use metadata::steam::{SteamMetadataFetcher, SteamNewsItem};
use metadata::steamgriddb::{SteamGridDBAsset, SteamGridDBClient};
use metadata::epic::EpicMetadataFetcher;
use metadata::retroachievements::RetroAchievementsClient;
use metadata::scores::ScoreEnrichmentEngine;
use models::{
    Achievement, AppConfig, BackupInfo, CloudSaveActionResult, CloudSavesOverview, CloudSyncStatus,
    ConfiguredConsole, ConnectedLibraryItem, DiscoveredRom, EmulatorProfile, Game,
    GameAchievementSummary, GameSaveState, GameTrailer, HunterProfile, ImportBackupSummary,
    LibraryIntegration, PeerDeviceInfo, PreLaunchSaveCheck, SyncSummary,
};
use scanner::steam::SteamScanner;
use scanner::epic::EpicScanner;
use scanner::providers::{
    AmazonScanner, BattleNetScanner, EaScanner, GogScanner, GooglePlayScanner, RiotScanner,
    RobloxScanner, UbisoftScanner, XboxScanner,
};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};


// --- re-exports of relocated command-core helpers (crate-root paths kept stable) ---
pub(crate) use commands::achievements::{refresh_game_live_data_core, sync_all_achievements_core, sync_game_achievements_core, sync_live_playtimes_core, sync_retroachievements_core_wrapper, warmup_active_achievements_core};
pub(crate) use commands::backup::{export_portable_backup_core, import_portable_backup_core};
pub(crate) use commands::config::{execute_system_power_action};
pub(crate) use commands::emulator::{scan_and_import_console_roms_core};
pub(crate) use commands::integrations::{authenticate_amazon_code_core, authenticate_battlenet_payload_core, authenticate_ea_token_core, authenticate_gog_code_core, authenticate_ubisoft_ticket_core, authenticate_xbox_token_core, scan_epic_library_core, scan_provider_library_core, scan_steam_library_core, sync_all_libraries_core};
pub(crate) use commands::launch::{install_game_core};
pub(crate) use commands::library::{add_local_games_core, save_game_core, sync_and_get_all_games_core, sync_and_get_games_page_core};
pub(crate) use commands::metadata::{fetch_metadata_from_source_core, get_game_current_players_core, get_game_news_core, get_3dm_news_core, optimize_animated_artwork_core, sync_all_metadata_core};
pub(crate) use commands::scan::{import_playnite_backup_core};
pub(crate) use commands::updater::{apply_update_and_restart_core, check_for_app_updates_core, download_app_update_core};
// --- end re-exports ---

pub struct AppState {
    db: Arc<Database>,
    native_gamepad: Arc<std::sync::Mutex<NativeGamepadSnapshot>>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    {
        // Fix for WebKitGTK / NVIDIA Wayland explicit-sync protocol crash
        // Disabling explicit sync prevents the Wayland crash while keeping FULL GPU hardware acceleration!
        if std::env::var_os("__NV_DISABLE_EXPLICIT_SYNC").is_none() {
            std::env::set_var("__NV_DISABLE_EXPLICIT_SYNC", "1");
        }
    }

    let database = Arc::new(Database::new().expect("Failed to initialize aioNite SQLite database"));
    let db_for_setup = database.clone();
    let native_gamepad = Arc::new(std::sync::Mutex::new(NativeGamepadSnapshot::default()));
    let gamepad_for_setup = native_gamepad.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState {
            db: database,
            native_gamepad,
        })
        .setup(move |app| {
            // Seed default theme and bundled plugins from packaged resources if not present / updated
            let resource_dir = app.path().resource_dir().ok();
            let _ = themes::seed_default_theme(resource_dir.as_deref());
            let _ = plugins::seed_bundled_plugins();
            gamepad::start_native_gamepad_watcher(app.handle().clone(), gamepad_for_setup);

            if let Some(window) = app.get_webview_window("main") {
                if let Some(icon) = app.default_window_icon() {
                    let _ = window.set_icon(icon.clone());
                }
                let win_clone = window.clone();
                // Ensure the window starts inside valid screen bounds (only if not minimized)
                if let Ok(pos) = window.outer_position() {
                    let is_minimized = window.is_minimized().unwrap_or(false);
                    if !is_minimized && (pos.x < -10000 || pos.y < -10000) {
                        let _ = window.center();
                    }
                }
                // Safeguard against sudden off-screen cursor drops during dragging
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { .. } = event {
                        desktop::restore_audio_output_sync();
                    }
                    if let tauri::WindowEvent::Moved(pos) = event {
                        // On Windows, minimized windows are parked at (-32000, -32000).
                        // Calling center() while minimized corrupts Win32 placement and
                        // prevents the taskbar icon from restoring the window!
                        if win_clone.is_minimized().unwrap_or(false) {
                            return;
                        }
                        if pos.x < -10000 || pos.y < -10000 {
                            let _ = win_clone.center();
                        }
                    }
                });
            }

            let app_handle_bg = app.handle().clone();
            let db_bg = db_for_setup.clone();

            tauri::async_runtime::spawn(async move {
                // 1. Initial 5-second grace period so the UI window displays instantly
                tokio::time::sleep(tokio::time::Duration::from_secs(5)).await;

                // 2. Check if startup sync is enabled in config
                if let Ok(cfg) = db_bg.get_app_config() {
                    let should_sync = cfg.sync_on_startup.unwrap_or(true);
                    if should_sync {
                        eprintln!("[BackgroundSync] Running startup library sync across connected providers...");
                        let _ = sync_all_libraries_core(Some(&app_handle_bg), &db_bg, false).await;
                    }
                }

                // 2b. Check if periodic auto-backup is due on startup
                if let Ok(mut cfg) = db_bg.get_app_config() {
                    let freq = cfg.backup_frequency.as_deref().unwrap_or("daily");
                    if freq != "disabled" {
                        let is_due = match cfg.last_backup_time.as_deref() {
                            None => true,
                            Some(t) => {
                                if let Ok(last_dt) = chrono::NaiveDateTime::parse_from_str(t, "%Y-%m-%d %H:%M:%S") {
                                    let now = chrono::Local::now().naive_local();
                                    let diff = now.signed_duration_since(last_dt);
                                    if freq == "weekly" {
                                        diff.num_days() >= 7
                                    } else {
                                        diff.num_days() >= 1
                                    }
                                } else {
                                    true
                                }
                            }
                        };

                        if is_due {
                            eprintln!("[AutoBackup] Creating periodic automated database backup...");
                            if let Ok(info) = db_bg.create_backup(None, true) {
                                eprintln!("[AutoBackup] Snapshot saved: {} ({} bytes, {} games)", info.filename, info.size_bytes, info.game_count);
                                cfg.last_backup_time = Some(chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string());
                                let _ = db_bg.save_app_config(&cfg);

                                let retention = cfg.backup_retention_count.unwrap_or(5) as usize;
                                let _ = db_bg.prune_backups(retention);
                            }
                        }
                    }
                }

                // 3. Startup Cloud Sync (5 second delay)
                tokio::time::sleep(tokio::time::Duration::from_secs(5)).await;
                let run_cloud_on_startup = db_bg
                    .get_app_config()
                    .ok()
                    .and_then(|c| c.cloud_sync_on_startup)
                    .unwrap_or(true);
                if run_cloud_on_startup {
                    if let Ok(status) = cloud_sync::get_cloud_sync_status(&db_bg) {
                        if status.enabled && status.is_folder_valid {
                            if let Some(folder) = status.folder_path {
                                eprintln!("[CloudSync] Executing startup cloud sync from {:?}", folder);
                                let p = std::path::PathBuf::from(folder);
                                if let Ok(summary) = cloud_sync::sync_cloud_directory(&db_bg, &p) {
                                    let _ = app_handle_bg.emit("cloud-sync-completed", &summary);
                                    let _ = app_handle_bg.emit("library-updated", ());
                                }
                            }
                        }
                    }
                }

                // Background Save Location Pre-Warmer for installed games
                {
                    let db_save = db_bg.clone();
                    let app_save = app_handle_bg.clone();
                    tokio::spawn(async move {
                        tokio::time::sleep(tokio::time::Duration::from_secs(4)).await;
                        let warmed = saves::warm_installed_game_save_locations(&db_save, |gid| {
                            let _ = app_save.emit("save-locations-warmed", &serde_json::json!({ "game_id": gid }));
                        })
                        .await;
                        if warmed > 0 {
                            eprintln!("[SaveDiscovery] Background pre-warmed save rules for {} installed games", warmed);
                        }
                    });
                }

                // 4. Periodic loop (checks every 60 seconds against user-configured intervals)
                let mut last_periodic_sync = std::time::Instant::now();
                let mut last_cloud_sync_tick = std::time::Instant::now();
                loop {
                    tokio::time::sleep(tokio::time::Duration::from_secs(60)).await;

                    // Periodic cloud sync if enabled (respects cloud_sync_interval_minutes, default 15m)
                    let cloud_interval_mins = db_bg
                        .get_app_config()
                        .ok()
                        .and_then(|c| c.cloud_sync_interval_minutes)
                        .unwrap_or(15);
                    if cloud_interval_mins > 0
                        && last_cloud_sync_tick.elapsed().as_secs() >= (cloud_interval_mins as u64) * 60
                    {
                        last_cloud_sync_tick = std::time::Instant::now();
                        if let Ok(status) = cloud_sync::get_cloud_sync_status(&db_bg) {
                            if status.enabled && status.is_folder_valid {
                                if let Some(folder) = status.folder_path {
                                    let p = std::path::PathBuf::from(folder);
                                    if let Ok(summary) = cloud_sync::sync_cloud_directory(&db_bg, &p) {
                                        let _ = app_handle_bg.emit("cloud-sync-completed", &summary);
                                        let _ = app_handle_bg.emit("library-updated", ());
                                    }
                                }
                            }
                        }
                    }

                    if let Ok(cfg) = db_bg.get_app_config() {
                        let interval_hours = cfg.periodic_playtime_sync_hours.unwrap_or(0);
                        if interval_hours > 0 {
                            let required_secs = (interval_hours as u64) * 3600;
                            if last_periodic_sync.elapsed().as_secs() >= required_secs {
                                // Gaming-aware check: don't sync if user is currently playing
                                let sink = crate::launcher::LauncherEventSink::Tauri(app_handle_bg.clone());
                                let running = GameLauncher::get_running_games(Some(&sink), Some(&db_bg));
                                if !running.is_empty() {
                                    eprintln!("[BackgroundSync] Periodic sync deferred: active game running ({:?})", running);
                                    continue;
                                }

                                eprintln!("[BackgroundSync] Executing periodic background playtime sync ({}h interval)...", interval_hours);
                                let _ = sync_all_libraries_core(Some(&app_handle_bg), &db_bg, true).await;
                                last_periodic_sync = std::time::Instant::now();
                            }
                        }
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::library::get_games,
            commands::library::get_all_games,
            commands::library::get_games_page,
            commands::library::get_game_by_id,
            commands::integrations::scan_steam_library,
            commands::metadata::fetch_game_metadata,
            commands::metadata::get_steam_current_players,
            commands::metadata::get_game_current_players,
            commands::metadata::get_steam_news,
            commands::metadata::get_3dm_news,
            commands::metadata::get_store_trailers,
            commands::metadata::get_game_hltb,
            commands::metadata::search_steamgriddb,
            commands::config::save_steamgriddb_key,
            commands::config::get_steamgriddb_key,
            commands::config::save_igdb_keys,
            commands::config::get_igdb_keys,
            commands::metadata::fetch_metadata_from_source,
            commands::metadata::apply_custom_artwork,
            commands::metadata::sync_all_metadata,
            commands::library::full_refresh_library,
            commands::integrations::get_steam_integration,
            commands::integrations::save_steam_integration,
            commands::integrations::open_steam_login_window,
            commands::integrations::authenticate_steam_account,
            commands::integrations::logout_steam,
            commands::integrations::get_epic_integration,
            commands::integrations::save_epic_integration,
            commands::integrations::open_epic_login_window,
            commands::integrations::authenticate_epic_code,
            commands::integrations::logout_epic,
            commands::integrations::scan_epic_library,
            commands::library::clear_all_games,
            commands::library::save_game,
            commands::library::delete_game,
            commands::library::toggle_favorite,
            commands::library::set_game_favorite,
            commands::launch::launch_game,
            commands::launch::install_game,
            commands::launch::stop_game,
            commands::launch::get_running_games,
            commands::launch::get_available_runners,
            commands::fs::select_file,
            commands::fs::select_multiple_files,
            commands::fs::select_directory,
            commands::scan::auto_detect_playnite_backups,
            commands::scan::get_playnite_backup_summary,
            commands::scan::import_playnite_backup,
            commands::scan::scan_local_executable,
            commands::scan::scan_local_folder,
            commands::scan::scan_installed_linux_apps,
            commands::library::add_local_games,
            commands::config::get_app_config,
            commands::config::save_app_config,
            commands::achievements::get_game_achievements,
            commands::achievements::sync_game_achievements,
            commands::achievements::sync_all_achievements,
            commands::achievements::sync_retroachievements,
            commands::achievements::refresh_game_live_data,
            commands::achievements::sync_live_playtimes,
            commands::achievements::warmup_active_achievements,
            commands::achievements::get_game_achievement_summary,
            commands::achievements::get_hunter_profile,
            commands::fs::open_in_explorer,
            commands::metadata::get_game_news,
            commands::library::set_game_hidden,
            commands::updater::get_app_version,
            commands::updater::check_for_app_updates,
            commands::updater::download_app_update,
            commands::updater::apply_update_and_restart,
            commands::metadata::optimize_animated_artwork,
            commands::config::get_autostart_status,
            commands::config::set_autostart,
            commands::metadata::enrich_missing_scores,
            commands::emulator::get_emulator_profiles,
            commands::emulator::save_emulator_profile,
            commands::emulator::delete_emulator_profile,
            commands::emulator::get_configured_consoles,
            commands::emulator::save_configured_console,
            commands::emulator::delete_configured_console,
            commands::emulator::scan_console_roms,
            commands::emulator::scan_and_import_console_roms,
            commands::emulator::get_community_systems,
            commands::emulator::save_community_systems,
            commands::emulator::open_systems_folder,
            commands::emulator::scan_retroarch_cores,
            commands::emulator::list_installed_linux_emulators,
            commands::emulator::resolve_linux_emulator_target,
            commands::emulator::scan_rom_directory,
            commands::integrations::get_provider_integration,
            commands::integrations::save_provider_integration,
            commands::integrations::logout_provider,
            commands::integrations::open_gog_login_window,
            commands::integrations::authenticate_gog_code,
            commands::integrations::open_xbox_login_window,
            commands::integrations::authenticate_xbox_token,
            commands::integrations::open_battlenet_login_window,
            commands::integrations::authenticate_battlenet_payload,
            commands::integrations::open_ea_login_window,
            commands::integrations::authenticate_ea_token,
            commands::integrations::open_ubisoft_login_window,
            commands::integrations::authenticate_ubisoft_ticket,
            commands::integrations::open_amazon_login_window,
            commands::integrations::authenticate_amazon_code,
            commands::integrations::scan_provider_library,
            commands::integrations::sync_all_libraries,
            commands::integrations::get_connected_libraries,
            commands::backup::create_database_backup,
            commands::backup::list_database_backups,
            commands::backup::restore_database_backup,
            commands::backup::delete_database_backup,
            commands::backup::export_portable_backup,
            commands::backup::import_portable_backup,
            commands::cloud_sync::get_cloud_sync_status,
            commands::cloud_sync::configure_cloud_sync,
            commands::cloud_sync::set_sync_device_name,
            commands::cloud_sync::get_sync_peer_devices,
            commands::cloud_sync::trigger_cloud_sync,
            commands::saves::get_game_save_state,
            commands::saves::save_custom_save_paths,
            commands::saves::set_game_cloud_save_settings,
            commands::saves::force_push_cloud_save,
            commands::saves::restore_cloud_save_snapshot,
            commands::saves::delete_cloud_save_snapshot,
            commands::saves::restore_local_safety_backup,
            commands::saves::check_pre_launch_cloud_save,
            commands::saves::get_cloud_saves_overview,
            commands::themes::get_installed_themes,
            commands::themes::import_theme_zip,
            commands::themes::delete_theme,
            commands::themes::get_active_theme_id,
            commands::themes::set_active_theme,
            commands::themes::get_active_console_theme_id,
            commands::themes::set_active_console_theme,
            commands::config::system_power_action,
            commands::themes::get_theme_config,
            commands::themes::save_theme_config,
            commands::themes::get_theme_css,
            commands::themes::open_themes_folder,
            commands::plugins::get_installed_plugins,
            commands::plugins::import_plugin_zip,
            commands::plugins::delete_plugin,
            commands::plugins::toggle_plugin,
            commands::plugins::get_plugin_config,
            commands::plugins::save_plugin_config,
            commands::plugins::open_plugins_folder,
            commands::fs::get_filesystem_roots,
            commands::fs::list_directory_entries,
            commands::fs::get_native_gamepad_state,
            desktop::get_system_info,
            desktop::open_external_url,
            desktop::get_audio_outputs,
            desktop::set_audio_output,
            desktop::restore_audio_output
        ])
        .run(tauri::generate_context!())
        .expect("error while running aioNite application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::library::{
        add_local_games_core, apply_remote_play_update, check_game_installation_status,
        is_local_filesystem_path, normalize_title_for_match, save_game_core,
        sync_and_get_games_page_core,
    };

    #[test]
    fn test_is_local_filesystem_path() {
        assert!(is_local_filesystem_path(r"C:\Games\Hollow Knight\hollow_knight.exe"));
        assert!(is_local_filesystem_path("D:/Games/Hollow Knight"));
        assert!(is_local_filesystem_path(r"\\Server\Share\game.exe"));
        assert!(is_local_filesystem_path("/usr/games/bin/game"));

        assert!(!is_local_filesystem_path(""));
        assert!(!is_local_filesystem_path(r"\\"));
        assert!(!is_local_filesystem_path("//"));
        assert!(!is_local_filesystem_path("steam://run/123"));
        assert!(!is_local_filesystem_path("com.epicgames.launcher://apps/game"));
        assert!(!is_local_filesystem_path("shell:appsfolder\\Package!App"));
    }

    #[test]
    fn test_normalize_title_for_match() {
        assert_eq!(normalize_title_for_match("Hollow Knight"), "hollowknight");
        assert_eq!(normalize_title_for_match("Hollow Knight: Silksong!"), "hollowknightsilksong");
        assert_eq!(normalize_title_for_match("VALORANT"), "valorant");
        assert_eq!(normalize_title_for_match("The Witcher 3: Wild Hunt"), "thewitcher3wildhunt");
    }

    #[test]
    fn test_check_game_installation_status_riot_nonexistent() {
        let game = Game {
            id: "riot_valorant".to_string(),
            title: "VALORANT".to_string(),
            source: "Riot Games".to_string(),
            install_directory: Some(r"C:\Nonexistent_Riot_Games_Path_12345\VALORANT".to_string()),
            is_installed: true,
            ..Default::default()
        };
        // Should detect directory doesn't exist and return false
        assert!(!check_game_installation_status(&game));
    }

    #[test]
    fn test_check_game_installation_status_local_missing() {
        let game = Game {
            id: "local_12345".to_string(),
            title: "My Custom Game".to_string(),
            source: "Manual".to_string(),
            install_directory: Some(r"C:\Nonexistent_Games_Folder_9999\Game".to_string()),
            executable_path: Some(r"C:\Nonexistent_Games_Folder_9999\Game\game.exe".to_string()),
            is_installed: true,
            ..Default::default()
        };
        // Neither executable nor install dir exists on disk
        assert!(!check_game_installation_status(&game));
    }

    #[test]
    fn test_save_game_core_relinks_uninstalled_entry_without_data_loss() {
        let temp_db_path = std::env::temp_dir().join(format!(
            "aionite_test_relink_save_{}.db",
            uuid::Uuid::new_v4()
        ));
        let db = Database::new_at_path(&temp_db_path).expect("create temp db");

        // Existing uninstalled Hollow Knight entry with rich metadata, artwork, playtime, notes, ratings
        let existing_hk = Game {
            id: "playnite_hk_12345".to_string(),
            title: "Hollow Knight".to_string(),
            source: "Local".to_string(),
            is_installed: false,
            is_favorite: true,
            playtime_seconds: 144_000,
            last_played: Some("2026-10-15 21:00".to_string()),
            cover_image: Some("/custom/artwork/hk_cover.png".to_string()),
            background_image: Some("/custom/artwork/hk_hero.png".to_string()),
            logo_image: Some("/custom/artwork/hk_logo.png".to_string()),
            developer: Some("Team Cherry".to_string()),
            publisher: Some("Team Cherry".to_string()),
            description: Some("Forge your own path in Hollow Knight!".to_string()),
            genres: vec!["Metroidvania".to_string(), "Souls-like".to_string()],
            tags: vec!["Indie".to_string()],
            user_rating: Some(95),
            critic_score: Some(90),
            notes: Some("112% Pantheon run".to_string()),
            completion_status: Some("Completed".to_string()),
            hltb_main: Some(27.0),
            playtime_by_device: Some("{\"desktop\":144000}".to_string()),
            ..Default::default()
        };
        db.save_game_exact(&existing_hk).expect("seed existing hollow knight");

        // Incoming newly scanned local executable for Hollow Knight
        let incoming_candidate = Game {
            id: "local_999999".to_string(),
            title: "Hollow Knight".to_string(),
            source: "Manual".to_string(),
            executable_path: Some(r"D:\Games\Hollow Knight\hollow_knight.exe".to_string()),
            install_directory: Some(r"D:\Games\Hollow Knight".to_string()),
            size_on_disk: Some(7_500_000_000),
            is_installed: true,
            playtime_seconds: 0,
            ..Default::default()
        };

        let saved = save_game_core(incoming_candidate, &db).expect("save_game_core should succeed");

        // Verify original ID and all rich data were preserved, and no duplicate row was created
        assert_eq!(saved.id, "playnite_hk_12345");
        assert!(saved.is_installed);
        assert_eq!(saved.executable_path.as_deref(), Some(r"D:\Games\Hollow Knight\hollow_knight.exe"));
        assert_eq!(saved.install_directory.as_deref(), Some(r"D:\Games\Hollow Knight"));
        assert_eq!(saved.size_on_disk, Some(7_500_000_000));
        assert_eq!(saved.playtime_seconds, 144_000);
        assert_eq!(saved.cover_image.as_deref(), Some("/custom/artwork/hk_cover.png"));
        assert_eq!(saved.background_image.as_deref(), Some("/custom/artwork/hk_hero.png"));
        assert_eq!(saved.logo_image.as_deref(), Some("/custom/artwork/hk_logo.png"));
        assert_eq!(saved.developer.as_deref(), Some("Team Cherry"));
        assert_eq!(saved.description.as_deref(), Some("Forge your own path in Hollow Knight!"));
        assert_eq!(saved.notes.as_deref(), Some("112% Pantheon run"));
        assert_eq!(saved.user_rating, Some(95));
        assert_eq!(saved.completion_status.as_deref(), Some("Completed"));
        assert_eq!(saved.hltb_main, Some(27.0));
        assert_eq!(saved.playtime_by_device.as_deref(), Some("{\"desktop\":144000}"));
        assert!(saved.is_favorite);

        let all_in_db = db.get_all_games().expect("get all games");
        assert_eq!(all_in_db.len(), 1, "Must not create a duplicate row in DB");
        assert_eq!(all_in_db[0].id, "playnite_hk_12345");
        assert_eq!(all_in_db[0].playtime_seconds, 144_000);

        let _ = std::fs::remove_file(&temp_db_path);
    }

    #[test]
    fn test_add_local_games_core_relinks_uninstalled_and_roms() {
        let temp_db_path = std::env::temp_dir().join(format!(
            "aionite_test_relink_batch_{}.db",
            uuid::Uuid::new_v4()
        ));
        let db = Database::new_at_path(&temp_db_path).expect("create temp db");

        let existing_rom = Game {
            id: "playnite_rom_metroid".to_string(),
            title: "Super Metroid".to_string(),
            source: "Emulation".to_string(),
            is_installed: false,
            playtime_seconds: 36_000,
            cover_image: Some("/artwork/smetroid_box.png".to_string()),
            description: Some("Classic 1994 SNES action-adventure.".to_string()),
            user_rating: Some(98),
            platforms: vec!["Super Nintendo".to_string()],
            ..Default::default()
        };
        db.save_game_exact(&existing_rom).expect("seed existing rom");

        let incoming_batch = vec![Game {
            id: "local_batch_1".to_string(),
            title: "Super Metroid".to_string(),
            source: "Emulation".to_string(),
            executable_path: Some("/roms/snes/Super Metroid.sfc".to_string()),
            emulator_id: Some("snes9x_conf".to_string()),
            is_installed: true,
            ..Default::default()
        }];

        let mut updated_list = Vec::new();
        let count = add_local_games_core(incoming_batch, &db, |g| updated_list.push(g.clone()))
            .expect("add_local_games_core");
        assert_eq!(count, 1);
        assert_eq!(updated_list.len(), 1);
        assert_eq!(updated_list[0].id, "playnite_rom_metroid");
        assert!(updated_list[0].is_installed);
        assert_eq!(updated_list[0].playtime_seconds, 36_000);
        assert_eq!(updated_list[0].cover_image.as_deref(), Some("/artwork/smetroid_box.png"));
        assert_eq!(updated_list[0].executable_path.as_deref(), Some("/roms/snes/Super Metroid.sfc"));
        assert_eq!(updated_list[0].emulator_id.as_deref(), Some("snes9x_conf"));

        let all_in_db = db.get_all_games().expect("get all games");
        assert_eq!(all_in_db.len(), 1);

        let _ = std::fs::remove_file(&temp_db_path);
    }

    #[test]
    fn test_install_uninstalled_game_does_not_alter_last_played() {
        let temp_db_path = std::env::temp_dir().join(format!(
            "aionite_test_install_last_played_{}.db",
            uuid::Uuid::new_v4()
        ));
        let db = Database::new_at_path(&temp_db_path).expect("create temp db");
        let db_arc = Arc::new(db);

        // Uninstalled game with a historical last_played date
        let uninstalled_game = Game {
            id: "steam_400".to_string(),
            title: "Portal".to_string(),
            source: "Steam".to_string(),
            source_id: Some("400".to_string()),
            is_installed: false,
            playtime_seconds: 7200,
            last_played: Some("2024-03-15 18:30".to_string()),
            ..Default::default()
        };
        db_arc.save_game_exact(&uninstalled_game).expect("seed uninstalled game");

        // Attempting to launch the uninstalled game must route to install without updating last_played
        let res = GameLauncher::launch_game_by_id(
            crate::launcher::LauncherEventSink::None,
            db_arc.clone(),
            "steam_400",
            None,
        );
        assert!(res.is_ok());

        // Verify last_played in database was completely untouched
        let all_in_db = db_arc.get_all_games().expect("get games");
        let portal = all_in_db.iter().find(|g| g.id == "steam_400").expect("portal found");
        assert_eq!(portal.last_played.as_deref(), Some("2024-03-15 18:30"));
        assert_eq!(portal.playtime_seconds, 7200);
        assert!(!portal.is_installed);

        let _ = std::fs::remove_file(&temp_db_path);
    }

    #[test]
    fn test_scan_installed_desktop_apps() {
        let apps = scanner::local::LocalScanner::scan_installed_desktop_apps();
        assert!(apps.is_ok());
        let list = apps.unwrap();
        let has_prism = list.iter().any(|g| {
            let t = g.title.to_lowercase();
            let e = g.executable_path.as_deref().unwrap_or("").to_lowercase();
            t.contains("prism") || e.contains("prism")
        });
        assert!(has_prism, "Prism Launcher desktop entry should be detected");
    }

    #[test]
    fn test_resolve_executable_command() {
        use crate::launcher::resolve_executable_command;
        let res = resolve_executable_command("prismlauncher");
        assert!(res.is_some(), "prismlauncher should resolve in PATH");
        let (buf, args) = res.unwrap();
        assert!(buf.is_file());
        assert!(args.is_empty());

        let res2 = resolve_executable_command("prismlauncher --dir ~/.local/share/PrismLauncher");
        assert!(res2.is_some());
        let (buf2, args2) = res2.unwrap();
        assert!(buf2.is_file());
        assert_eq!(args2.len(), 2);
    }

    #[test]
    fn test_other_device_detection_and_clear() {
        let temp_db_path = std::env::temp_dir().join(format!(
            "aionite_test_other_device_{}.db",
            uuid::Uuid::new_v4()
        ));
        let db = Database::new_at_path(&temp_db_path).expect("create temp db");
        let current_device_id = db.get_or_create_device_id().expect("device id");

        // 1. Uninstalled Steam game gains newer remote activity -> flagged as played_on_other_device
        let mut uninstalled_steam = Game {
            id: "steam_620".to_string(),
            title: "Portal 2".to_string(),
            source: "Steam".to_string(),
            source_id: Some("620".to_string()),
            is_installed: false,
            playtime_seconds: 3600,
            last_played: Some("2026-11-10T12:00:00Z".to_string()),
            ..Default::default()
        };
        let changed = apply_remote_play_update(
            &mut uninstalled_steam,
            Some("2026-11-19T20:15:00Z"),
            Some(5400),
            true,
            &current_device_id,
        );
        assert!(changed);
        assert!(uninstalled_steam.played_on_other_device);
        assert_eq!(uninstalled_steam.last_played_device_id.as_deref(), Some("external"));
        db.save_game_exact(&uninstalled_steam).expect("save uninstalled");

        // 2. Installed PC game advancing without aioNite launch -> NOT flagged
        let mut installed_steam = Game {
            id: "steam_400".to_string(),
            title: "Portal".to_string(),
            source: "Steam".to_string(),
            source_id: Some("400".to_string()),
            is_installed: true,
            playtime_seconds: 1200,
            last_played: Some("2026-11-10T12:00:00Z".to_string()),
            ..Default::default()
        };
        let changed_inst = apply_remote_play_update(
            &mut installed_steam,
            Some("2026-11-19T21:00:00Z"),
            Some(2400),
            false,
            &current_device_id,
        );
        assert!(changed_inst);
        assert!(!installed_steam.played_on_other_device);
        assert_eq!(installed_steam.last_played_device_id, None);

        // 3. Clearing via save_game_core persists current_device_id and clears flag
        let mut to_clear = db.get_game_by_id("steam_620").unwrap().unwrap();
        assert!(to_clear.played_on_other_device);
        to_clear.played_on_other_device = false;
        to_clear.last_played_device_id = None;
        let saved = save_game_core(to_clear, &db).expect("save_game_core");
        assert!(!saved.played_on_other_device);
        assert_eq!(saved.last_played_device_id.as_deref(), Some(current_device_id.as_str()));

        let reloaded = db.get_game_by_id("steam_620").unwrap().unwrap();
        assert!(!reloaded.played_on_other_device);

        // 4. Local launch/session via update_playtime clears peer/external flag
        apply_remote_play_update(
            &mut uninstalled_steam,
            Some("2026-11-20T09:00:00Z"),
            None,
            true,
            &current_device_id,
        );
        db.save_game_exact(&uninstalled_steam).unwrap();
        assert!(db.get_game_by_id("steam_620").unwrap().unwrap().played_on_other_device);

        db.update_playtime("steam_620", 60, "2026-11-20 10:00").unwrap();
        let after_local = db.get_game_by_id("steam_620").unwrap().unwrap();
        assert!(!after_local.played_on_other_device);
        assert_eq!(after_local.last_played_device_id.as_deref(), Some(current_device_id.as_str()));

        let _ = std::fs::remove_file(&temp_db_path);
    }

    #[test]
    fn test_paginated_lean_games_and_detail_preservation() {
        let temp_db_path = std::env::temp_dir().join(format!("aionite_test_page_{}.db", uuid::Uuid::new_v4()));
        let db = Database::new_at_path(&temp_db_path).expect("init temp db");

        for i in 0..5 {
            let game = Game {
                id: format!("steam_{}", 1000 + i),
                title: format!("Game {:02}", i),
                source: "Steam".to_string(),
                source_id: Some(format!("{}", 1000 + i)),
                is_installed: false,
                cover_image: Some("custom://missing_cover.png".to_string()),
                description: Some(format!("<p>Long HTML description for Game {}</p>", i)),
                screenshots: vec![format!("https://example.com/shot_{}.jpg", i)],
                notes: Some("Private note".to_string()),
                ..Default::default()
            };
            db.save_game_exact(&game).expect("seed game");
        }

        // Page 1 (lean): limit 2, offset 0
        let page1 = sync_and_get_games_page_core(&db, 2, 0, false).expect("page1");
        assert_eq!(page1.total, 5);
        assert_eq!(page1.games.len(), 2);
        assert!(page1.has_more);
        assert_eq!(page1.next_offset, 2);
        // Heavy fields omitted in lean projection
        assert!(page1.games[0].description.is_none());
        assert!(page1.games[0].screenshots.is_empty());
        assert!(page1.games[0].notes.is_none());

        // Hydrating via get_game_by_id must still have intact heavy fields even after artwork repair ran on page1
        let full = db.get_game_by_id("steam_1000").expect("get_game_by_id").expect("exists");
        assert_eq!(full.description.as_deref(), Some("<p>Long HTML description for Game 0</p>"));
        assert_eq!(full.screenshots.len(), 1);
        assert_eq!(full.notes.as_deref(), Some("Private note"));

        // Page 3 (final partial page)
        let page3 = sync_and_get_games_page_core(&db, 2, 4, false).expect("page3");
        assert_eq!(page3.games.len(), 1);
        assert!(!page3.has_more);
        assert_eq!(page3.next_offset, 5);

        let _ = std::fs::remove_file(&temp_db_path);
    }
}
