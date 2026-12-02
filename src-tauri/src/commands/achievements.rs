//! achievements domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

use super::emulator::{apply_igdb_meta};
use super::integrations::{ensure_fresh_epic_auth, fetch_epic_playtimes_fresh, parse_epic_sandbox_from_notes};
use super::library::{apply_remote_play_update, extract_latest_unlock_date};

#[tauri::command]
pub async fn get_game_achievements(
    game_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<Achievement>, String> {
    state.db.get_game_achievements(&game_id)
}

pub async fn sync_game_achievements_core(
    db: &Database,
    game_id: &str,
    on_update: impl Fn(&Game),
) -> Result<Vec<Achievement>, String> {
    let all = db.get_all_games()?;
    let mut game = all
        .into_iter()
        .find(|g| g.id == game_id)
        .ok_or_else(|| "Game not found".to_string())?;

    let source_lower = game.source.to_lowercase();
    if source_lower == "steam" {
        if let Some(ref appid) = game.source_id {
            if !appid.is_empty() {
                let integration = db.get_integration("steam").unwrap_or_default();
                let local_sid = SteamScanner::find_local_steamid64();
                let steamid64 = if integration.is_authenticated && integration.account_id.is_some() {
                    integration.account_id.as_deref()
                } else {
                    local_sid.as_deref()
                };

                let achievements = SteamMetadataFetcher::fetch_steam_achievements(game_id, appid, steamid64).await?;
                if !achievements.is_empty() {
                    db.save_game_achievements(game_id, &achievements)?;
                }
            }
        }
    } else if source_lower == "epic" {
        if let Some(ns) = parse_epic_sandbox_from_notes(game.notes.as_deref(), game.source_id.as_deref()) {
            let (epic_aid, epic_token) = ensure_fresh_epic_auth(db).await;

            if let Ok(achievements) = EpicMetadataFetcher::fetch_epic_achievements(game_id, &ns, epic_aid.as_deref(), epic_token.as_deref()).await {
                if !achievements.is_empty() {
                    db.save_game_achievements(game_id, &achievements)?;
                    if let Some(latest_date) = extract_latest_unlock_date(&achievements) {
                        game.last_played = Some(latest_date);
                    }
                }
            }
        }
    } else if source_lower == "gog" {
        if let Some(ref pid) = game.source_id {
            if !pid.is_empty() {
                let integration = db.get_integration("gog").unwrap_or_default();
                let uid = integration.account_id.as_deref();
                let tok = integration.access_token.as_deref();
                if let Ok(achievements) = GogScanner::fetch_gog_achievements(game_id, pid, uid, tok).await {
                    if !achievements.is_empty() {
                        db.save_game_achievements(game_id, &achievements)?;
                        if let Some(latest_date) = extract_latest_unlock_date(&achievements) {
                            if game.last_played.is_none() || game.last_played.as_deref() < Some(latest_date.as_str()) {
                                game.last_played = Some(latest_date);
                            }
                        }
                    }
                }
            }
        }
    } else if source_lower == "xbox" {
        if let Some(ref sid) = game.source_id {
            if !sid.is_empty() {
                let integration = db.get_integration("xbox").unwrap_or_default();
                if integration.is_authenticated {
                    if let (Some(ref xuid), Some(ref auth_header)) = (&integration.account_id, &integration.access_token) {
                        if let Ok(achievements) = XboxScanner::fetch_xbox_achievements(game_id, sid, xuid, auth_header).await {
                            if !achievements.is_empty() {
                                db.save_game_achievements(game_id, &achievements)?;
                                if let Some(latest_date) = extract_latest_unlock_date(&achievements) {
                                    if game.last_played.is_none() || game.last_played.as_deref() < Some(latest_date.as_str()) {
                                        game.last_played = Some(latest_date);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    } else if source_lower == "ea app" || source_lower == "ea" {
        if let Some(ref offer_id) = game.source_id {
            if !offer_id.is_empty() {
                let integration = db.get_integration("ea").unwrap_or_default();
                let pid = integration.account_id.as_deref().unwrap_or("");
                let tok = integration.access_token.as_deref();
                if let Ok(achs) = EaScanner::fetch_ea_achievements(&game.id, offer_id, pid, tok, &game.title).await {
                    if !achs.is_empty() {
                        let _ = db.save_game_achievements(&game.id, &achs);
                        if let Some(latest_date) = extract_latest_unlock_date(&achs) {
                            if game.last_played.is_none() || game.last_played.as_deref() < Some(latest_date.as_str()) {
                                game.last_played = Some(latest_date);
                            }
                        }
                    }
                }
            }
        }
    } else if source_lower == "retroachievements" || source_lower.contains("retro") {
        let (username, api_key) = {
            let cfg = db.get_app_config()?;
            let u = cfg.retroachievements_username.as_deref().unwrap_or("").trim().to_string();
            let k = cfg.retroachievements_api_key.as_deref().unwrap_or("").trim().to_string();
            if u.is_empty() || k.is_empty() {
                return Err(
                    "RetroAchievements credentials not configured. Please enter your username and Web API key in Settings -> APIs & Services."
                        .to_string(),
                );
            }
            (u, k)
        };

        if let Some(ref sid) = game.source_id {
            if let Ok(ra_id) = sid.parse::<u64>() {
                if let Ok(detail) = RetroAchievementsClient::fetch_game_info_and_progress(ra_id, &username, &api_key).await {
                    let achievements = RetroAchievementsClient::extract_achievements(game_id, &detail);
                    if !achievements.is_empty() {
                        db.save_game_achievements(game_id, &achievements)?;
                        if let Some(playtime) = detail.user_total_playtime {
                            if playtime > game.playtime_seconds {
                                game.playtime_seconds = playtime;
                            }
                        }
                        if let Some(latest_date) = extract_latest_unlock_date(&achievements) {
                            if game.last_played.is_none() || game.last_played.as_deref() < Some(latest_date.as_str()) {
                                game.last_played = Some(latest_date);
                            }
                        }
                    }
                }
            }
        }
    }

    let _ = db.upsert_game(&game);
    on_update(&game);

    db.get_game_achievements(game_id)
}

#[tauri::command]
pub async fn sync_game_achievements(
    game_id: String,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<Achievement>, String> {
    let handle = app_handle.clone();
    let res = sync_game_achievements_core(&state.db, &game_id, move |g| {
        let _ = handle.emit("game-updated", g);
    }).await;
    let _ = app_handle.emit("achievements-updated", &game_id);
    res
}

#[tauri::command]
pub async fn get_game_achievement_summary(
    game_id: String,
    state: State<'_, AppState>,
) -> Result<GameAchievementSummary, String> {
    let game = state
        .db
        .get_game_by_id(&game_id)?
        .ok_or_else(|| "Game not found".to_string())?;

    state.db.get_game_achievement_summary(&game)
}

#[tauri::command]
pub async fn get_hunter_profile(state: State<'_, AppState>) -> Result<HunterProfile, String> {
    let all = state.db.get_all_games_summary()?;
    state.db.get_hunter_profile(&all)
}

pub async fn sync_all_achievements_core(
    app_handle: Option<&AppHandle>,
    db: &Database,
) -> Result<HunterProfile, String> {
    let all = db.get_all_games()?;
    let steam_integration = db.get_integration("steam").unwrap_or_default();
    let steamid64 = if steam_integration.is_authenticated && steam_integration.account_id.is_some() {
        steam_integration.account_id.clone()
    } else {
        SteamScanner::find_local_steamid64()
    };

    // Ensure Epic token is fresh if authenticated
    let (epic_aid, epic_token) = ensure_fresh_epic_auth(db).await;

    let gog_int = db.get_integration("gog").unwrap_or_default();
    let gog_uid = gog_int.account_id.clone();
    let gog_tok = gog_int.access_token.clone();

    let xbox_int = db.get_integration("xbox").unwrap_or_default();
    let xbox_xuid = if xbox_int.is_authenticated { xbox_int.account_id.clone() } else { None };
    let xbox_tok = if xbox_int.is_authenticated { xbox_int.access_token.clone() } else { None };

    let ea_int = db.get_integration("ea").unwrap_or_default();
    let ea_pid = ea_int.account_id.clone().unwrap_or_default();
    let ea_tok = ea_int.access_token.clone();

    // Target games that have playtime, are installed, or already have achievements tracked in the database
    // (ignoring unplayed backlog titles to avoid rate limiting and excessive socket allocations)
    let candidate_games: Vec<Game> = all
        .into_iter()
        .filter(|g| {
            if g.playtime_seconds > 0 || g.is_installed {
                return true;
            }
            if let Ok(summary) = db.get_game_achievement_summary(g) {
                if summary.total_achievements > 0 {
                    return true;
                }
            }
            false
        })
        .collect();

    let steam_semaphore = Arc::new(tokio::sync::Semaphore::new(2));
    let general_semaphore = Arc::new(tokio::sync::Semaphore::new(6));
    let mut join_set = tokio::task::JoinSet::new();

    for game in candidate_games {
        let is_steam = game.source.eq_ignore_ascii_case("steam");
        let sem = if is_steam {
            steam_semaphore.clone()
        } else {
            general_semaphore.clone()
        };
        let sid_clone = steamid64.clone();
        let eaid_clone = epic_aid.clone();
        let etok_clone = epic_token.clone();
        let guid_clone = gog_uid.clone();
        let gtok_clone = gog_tok.clone();
        let xxuid_clone = xbox_xuid.clone();
        let xtok_clone = xbox_tok.clone();
        let epid_clone = ea_pid.clone();
        let eatok_clone = ea_tok.clone();

        join_set.spawn(async move {
            let _permit = sem.acquire_owned().await.ok()?;
            if is_steam {
                tokio::time::sleep(std::time::Duration::from_millis(60)).await;
            }
            let source_lower = game.source.to_lowercase();
            if source_lower == "steam" {
                let appid = game.source_id.as_deref().filter(|s| !s.is_empty())?;
                let achs = SteamMetadataFetcher::fetch_steam_achievements(
                    &game.id,
                    appid,
                    sid_clone.as_deref(),
                )
                .await
                .ok()?;
                Some((game, achs))
            } else if source_lower == "epic" {
                let ns = parse_epic_sandbox_from_notes(game.notes.as_deref(), game.source_id.as_deref())?;
                let achs = EpicMetadataFetcher::fetch_epic_achievements(
                    &game.id,
                    &ns,
                    eaid_clone.as_deref(),
                    etok_clone.as_deref(),
                )
                .await
                .ok()?;
                Some((game, achs))
            } else if source_lower == "gog" {
                let pid = game.source_id.as_deref().filter(|s| !s.is_empty())?;
                let achs = GogScanner::fetch_gog_achievements(
                    &game.id,
                    pid,
                    guid_clone.as_deref(),
                    gtok_clone.as_deref(),
                )
                .await
                .ok()?;
                Some((game, achs))
            } else if source_lower == "xbox" {
                let sid = game.source_id.as_deref().filter(|s| !s.is_empty())?;
                let xuid = xxuid_clone.as_deref()?;
                let xtok = xtok_clone.as_deref()?;
                let achs = XboxScanner::fetch_xbox_achievements(&game.id, sid, xuid, xtok)
                    .await
                    .ok()?;
                Some((game, achs))
            } else if source_lower == "ea app" || source_lower == "ea" {
                let oid = game.source_id.as_deref().filter(|s| !s.is_empty())?;
                let achs = EaScanner::fetch_ea_achievements(
                    &game.id,
                    oid,
                    &epid_clone,
                    eatok_clone.as_deref(),
                    &game.title,
                )
                .await
                .ok()?;
                Some((game, achs))
            } else {
                None
            }
        });
    }

    let mut has_updated_games = false;
    while let Some(res) = join_set.join_next().await {
        if let Ok(Some((mut game, achs))) = res {
            if !achs.is_empty() {
                let _ = db.save_game_achievements(&game.id, &achs);
                if let Some(latest_date) = extract_latest_unlock_date(&achs) {
                    game.last_played = Some(latest_date);
                    let _ = db.upsert_game(&game);
                    has_updated_games = true;
                }
            }
        }
    }

    if has_updated_games {
        if let Some(app) = app_handle {
            let _ = app.emit("library-updated", ());
        }
    }

    // Also sync RetroAchievements if credentials are configured
    let (ra_user, ra_key) = {
        let cfg = db.get_app_config()?;
        let u = cfg.retroachievements_username.as_deref().unwrap_or("").trim().to_string();
        let k = cfg.retroachievements_api_key.as_deref().unwrap_or("").trim().to_string();
        (u, k)
    };
    if !ra_user.is_empty() && !ra_key.is_empty() {
        let _ = sync_retroachievements_core(app_handle, db, &ra_user, &ra_key).await;
    }

    let updated_all = db.get_all_games()?;
    db.get_hunter_profile(&updated_all)
}

#[tauri::command]
pub async fn sync_all_achievements(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<HunterProfile, String> {
    sync_all_achievements_core(Some(&app_handle), &state.db).await
}

pub async fn sync_retroachievements_core(
    app_handle: Option<&AppHandle>,
    db: &Database,
    username: &str,
    api_key: &str,
) -> Result<(), String> {
    let progress_list = RetroAchievementsClient::fetch_all_user_played_games(username, api_key)
        .await
        .map_err(|e| format!("Failed to fetch RetroAchievements user games: {}", e))?;

    let all_games = db.get_all_games()?;
    let current_device_id = db.get_or_create_device_id().unwrap_or_default();
    let mut game_map_by_source_id: std::collections::HashMap<String, Game> = std::collections::HashMap::new();
    let mut game_map_by_title: std::collections::HashMap<String, Game> = std::collections::HashMap::new();
    let mut game_map_by_norm: std::collections::HashMap<String, Game> = std::collections::HashMap::new();

    for g in all_games {
        let src_lower = g.source.to_lowercase();
        if src_lower.contains("retro") || g.id.starts_with("ra_") {
            if let Some(ref sid) = g.source_id {
                game_map_by_source_id.insert(sid.clone(), g.clone());
            }
            game_map_by_title.insert(g.title.to_lowercase().trim().to_string(), g.clone());
            game_map_by_norm.insert(ScoreEnrichmentEngine::normalize_title(&g.title), g);
        }
    }

    for prog in progress_list {
        let detail = match RetroAchievementsClient::fetch_game_info_and_progress(prog.game_id, username, api_key).await {
            Ok(d) => d,
            Err(e) => {
                eprintln!("[RetroAchievements] Failed to fetch game {} ({}): {}", prog.game_id, prog.title, e);
                tokio::time::sleep(std::time::Duration::from_millis(300)).await;
                continue;
            }
        };

        let game_id_str = prog.game_id.to_string();
        let title_key = detail.title.to_lowercase().trim().to_string();
        let norm_key = ScoreEnrichmentEngine::normalize_title(&detail.title);

        let (mut game, is_existing_game) = if let Some(existing) = game_map_by_source_id.get(&game_id_str) {
            (existing.clone(), true)
        } else if let Some(existing) = game_map_by_title.get(&title_key) {
            (existing.clone(), true)
        } else if let Some(existing) = game_map_by_norm.get(&norm_key) {
            (existing.clone(), true)
        } else {
            (
                Game {
                    id: format!("ra_{}", prog.game_id),
                    title: detail.title.clone(),
                    source: "RetroAchievements".to_string(),
                    source_id: Some(game_id_str.clone()),
                    platforms: detail.console_name.as_ref().map(|c| vec![c.clone()]).unwrap_or_else(|| vec!["Retro".to_string()]),
                    is_installed: false,
                    date_added: Some(chrono::Utc::now().to_rfc3339()),
                    ..Default::default()
                },
                false,
            )
        };

        if game.source_id.is_none() {
            game.source_id = Some(game_id_str.clone());
        }

        if let Some(ref console) = detail.console_name {
            if !game.platforms.iter().any(|p| p.eq_ignore_ascii_case(console)) {
                game.platforms.push(console.clone());
            }
        }
        if !game.platforms.iter().any(|p| p.eq_ignore_ascii_case("Retro")) {
            game.platforms.push("Retro".to_string());
        }

        if game.cover_image.is_none() || game.cover_image.as_deref().unwrap_or("").is_empty() {
            game.cover_image = RetroAchievementsClient::to_media_url(detail.image_box_art.as_deref());
        }
        if game.icon_image.is_none() || game.icon_image.as_deref().unwrap_or("").is_empty() {
            game.icon_image = RetroAchievementsClient::to_media_url(detail.image_icon.as_deref());
        }
        if game.background_image.is_none() || game.background_image.as_deref().unwrap_or("").is_empty() {
            game.background_image = RetroAchievementsClient::to_media_url(detail.image_title.as_deref());
        }
        if game.developer.is_none() {
            game.developer = detail.developer.clone();
        }
        if game.publisher.is_none() {
            game.publisher = detail.publisher.clone();
        }
        let ra_lp = prog
            .last_played
            .as_deref()
            .or(prog.most_recent_awarded_date.as_deref())
            .map(str::trim)
            .filter(|s| !s.is_empty());
        apply_remote_play_update(
            &mut game,
            ra_lp,
            detail.user_total_playtime,
            is_existing_game,
            &current_device_id,
        );

        if let Some(ref award) = prog.highest_award_kind {
            let award_lower = award.to_lowercase();
            if award_lower.contains("mastered") {
                if game.completion_status.is_none() || game.completion_status.as_deref() == Some("Auto") {
                    game.completion_status = Some("Mastered".to_string());
                }
            } else if award_lower.contains("beaten") || award_lower == "completed" {
                if game.completion_status.is_none() || game.completion_status.as_deref() == Some("Auto") {
                    game.completion_status = Some("Beaten".to_string());
                }
            }
        }
        if game.completion_status.is_none() {
            game.completion_status = Some("Auto".to_string());
        }

        let _ = db.upsert_game(&game);
        game_map_by_source_id.insert(game_id_str, game.clone());
        game_map_by_title.insert(title_key, game.clone());

        let achs = RetroAchievementsClient::extract_achievements(&game.id, &detail);
        if !achs.is_empty() {
            let _ = db.save_game_achievements(&game.id, &achs);
        }

        if let Some(app) = app_handle {
            let _ = app.emit("game-updated", &game);
            let _ = app.emit("achievements-updated", &game.id);
        }

        // Polite pace between requests to prevent HTTP 429 rate limiting
        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
    }

    Ok(())
}

pub async fn sync_retroachievements_core_wrapper(
    app_handle: Option<&AppHandle>,
    db: &Database,
) -> Result<HunterProfile, String> {
    let (username, api_key) = {
        let cfg = db.get_app_config()?;
        let u = cfg.retroachievements_username.as_deref().unwrap_or("").trim().to_string();
        let k = cfg.retroachievements_api_key.as_deref().unwrap_or("").trim().to_string();
        if u.is_empty() || k.is_empty() {
            return Err(
                "RetroAchievements credentials not configured. Please enter your username and Web API key in Library Integrations & Managers."
                    .to_string(),
            );
        }
        (u, k)
    };

    sync_retroachievements_core(app_handle, db, &username, &api_key).await?;

    let updated_all = db.get_all_games()?;
    db.get_hunter_profile(&updated_all)
}

#[tauri::command]
pub async fn sync_retroachievements(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<HunterProfile, String> {
    sync_retroachievements_core_wrapper(Some(&app_handle), &state.db).await
}

/// Unified per-game Refresh command (Right-Click -> Refresh):
/// Refreshes live store playtime & last_played, Achievements, HowLongToBeat, and live store scores/missing metadata.
pub async fn refresh_game_live_data_core(
    db: &Database,
    game_id: &str,
) -> Result<Game, String> {
    let all = db.get_all_games()?;
    let mut game = all
        .into_iter()
        .find(|g| g.id == game_id)
        .ok_or_else(|| "Game not found".to_string())?;

    let source_lower = game.source.to_lowercase();
    let current_device_id = db.get_or_create_device_id().unwrap_or_default();
    let allow_ext_store = !game.is_installed;

    // 1. Live Store Playtime, Last Played, Live Scores & Missing Store Metadata
    if source_lower == "steam" {
        if let Some(steam_dir) = SteamScanner::find_steam_install_dir() {
            let history = SteamScanner::get_user_play_history(&steam_dir);
            if let Some(ref appid) = game.source_id {
                if let Some((pt, lp)) = history.get(appid) {
                    apply_remote_play_update(
                        &mut game,
                        lp.as_deref(),
                        Some(*pt),
                        allow_ext_store,
                        &current_device_id,
                    );
                }
            }
        }

        if let Some(ref appid) = game.source_id {
            if !appid.is_empty() {
                if let Ok(meta) = SteamMetadataFetcher::fetch_metadata_for_appid(appid).await {
                    if let Some(title) = meta.title {
                        game.title = title;
                    }
                    if meta.community_score.is_some() {
                        game.community_score = meta.community_score;
                    }
                    if meta.critic_score.is_some() {
                        game.critic_score = meta.critic_score;
                    }
                    if game.description.is_none() && meta.description.is_some() {
                        game.description = meta.description;
                    }
                    if game.developer.is_none() && meta.developer.is_some() {
                        game.developer = meta.developer;
                    }
                    if game.publisher.is_none() && meta.publisher.is_some() {
                        game.publisher = meta.publisher;
                    }
                    if game.release_date.is_none() && meta.release_date.is_some() {
                        game.release_date = meta.release_date;
                    }
                    if game.genres.is_empty() && !meta.genres.is_empty() {
                        game.genres = meta.genres;
                    }
                    if game.features.is_empty() && !meta.features.is_empty() {
                        game.features = meta.features;
                    }
                    if game.age_rating.is_none() && meta.age_rating.is_some() {
                        game.age_rating = meta.age_rating;
                    }
                }
            }
        }
    } else if source_lower == "epic" {
        let epic_playtimes = fetch_epic_playtimes_fresh(db).await;
        let epic_last_played = EpicScanner::get_user_last_played();

        if let Some(ref app_name) = game.source_id {
            let pt_opt = epic_playtimes
                .get(app_name)
                .or_else(|| epic_playtimes.get(&app_name.to_lowercase()))
                .copied();

            let lp = epic_last_played
                .get(app_name)
                .or_else(|| epic_last_played.get(&app_name.to_lowercase()))
                .or_else(|| {
                    game.notes.as_ref().and_then(|n| {
                        for part in n.split(';') {
                            let val = part.split(':').nth(1).unwrap_or("").trim();
                            if let Some(found) = epic_last_played.get(val) {
                                return Some(found);
                            }
                        }
                        None
                    })
                });
            apply_remote_play_update(
                &mut game,
                lp.map(|s| s.as_str()),
                pt_opt,
                allow_ext_store,
                &current_device_id,
            );
        }

        if game.description.is_none() || game.genres.is_empty() || game.cover_image.is_none() {
            if let Ok(meta) = EpicMetadataFetcher::fetch_metadata_by_title(&game.title).await {
                if game.cover_image.is_none() && meta.cover_image.is_some() {
                    game.cover_image = meta.cover_image;
                }
                if game.background_image.is_none() && meta.background_image.is_some() {
                    game.background_image = meta.background_image;
                }
                if game.description.is_none() && meta.description.is_some() {
                    game.description = meta.description;
                }
                if game.developer.is_none() && meta.developer.is_some() {
                    game.developer = meta.developer;
                }
                if game.publisher.is_none() && meta.publisher.is_some() {
                    game.publisher = meta.publisher;
                }
                if game.release_date.is_none() && meta.release_date.is_some() {
                    game.release_date = meta.release_date;
                }
                if game.tags.is_empty() && !meta.tags.is_empty() {
                    game.tags = meta.tags;
                }
                if game.genres.is_empty() && !meta.genres.is_empty() {
                    game.genres = meta.genres;
                }
            }
        }
    } else if source_lower == "gog" {
        let local_pt = GogScanner::get_local_playtimes();
        let local_lp = GogScanner::get_local_last_played();
        let pid_opt = game.source_id.clone();
        if let Some(ref pid) = pid_opt {
            apply_remote_play_update(
                &mut game,
                local_lp.get(pid).map(|s| s.as_str()),
                local_pt.get(pid).copied(),
                allow_ext_store,
                &current_device_id,
            );
            let integration = db.get_integration("gog").unwrap_or_default();
            if integration.is_authenticated {
                if let (Some(u), Some(id), Some(tok)) = (
                    integration.username.as_deref(),
                    integration.account_id.as_deref(),
                    integration.access_token.as_deref(),
                ) {
                    let (cloud_pt, cloud_lp) = GogScanner::fetch_cloud_stats(u, id, tok).await;
                    apply_remote_play_update(
                        &mut game,
                        cloud_lp.get(pid).map(|s| s.as_str()),
                        cloud_pt.get(pid).copied(),
                        allow_ext_store,
                        &current_device_id,
                    );
                }
            }
        }
    } else if source_lower == "emulation" || source_lower == "local" || source_lower.contains("retro") {
        let (client_id, client_secret) = {
            let cfg = db.get_app_config()?;
            let c = cfg.igdb_client_id.as_deref().unwrap_or("").trim().to_string();
            let s = cfg.igdb_client_secret.as_deref().unwrap_or("").trim().to_string();
            (c, s)
        };
        if !client_id.is_empty() && !client_secret.is_empty() {
            let hint = if !game.platforms.is_empty() { Some(game.platforms.as_slice()) } else { None };
            if let Ok(meta) = metadata::igdb::IgdbFetcher::fetch_metadata(&client_id, &client_secret, &game.title, hint).await {
                apply_igdb_meta(&mut game, meta);
            }
        }
    }

    // 2. Refresh Achievements
    if source_lower == "steam" {
        if let Some(ref appid) = game.source_id {
            if !appid.is_empty() {
                let integration = db.get_integration("steam").unwrap_or_default();
                let local_sid = SteamScanner::find_local_steamid64();
                let steamid64 = if integration.is_authenticated && integration.account_id.is_some() {
                    integration.account_id.as_deref()
                } else {
                    local_sid.as_deref()
                };
                if let Ok(achs) = SteamMetadataFetcher::fetch_steam_achievements(&game.id, appid, steamid64).await {
                    if !achs.is_empty() {
                        let _ = db.save_game_achievements(&game.id, &achs);
                    }
                }
            }
        }
    } else if source_lower == "epic" {
        if let Some(ns) = parse_epic_sandbox_from_notes(game.notes.as_deref(), game.source_id.as_deref()) {
            let (aid, token) = ensure_fresh_epic_auth(db).await;

            if let Ok(achs) = EpicMetadataFetcher::fetch_epic_achievements(&game.id, &ns, aid.as_deref(), token.as_deref()).await {
                if !achs.is_empty() {
                    let _ = db.save_game_achievements(&game.id, &achs);
                    if let Some(latest_date) = extract_latest_unlock_date(&achs) {
                        apply_remote_play_update(
                            &mut game,
                            Some(latest_date.as_str()),
                            None,
                            allow_ext_store,
                            &current_device_id,
                        );
                    }
                }
            }
        }
    } else if source_lower == "gog" {
        if let Some(ref pid) = game.source_id {
            if !pid.is_empty() {
                let integration = db.get_integration("gog").unwrap_or_default();
                let uid = integration.account_id.as_deref();
                let tok = integration.access_token.as_deref();
                if let Ok(achievements) = GogScanner::fetch_gog_achievements(&game.id, pid, uid, tok).await {
                    if !achievements.is_empty() {
                        db.save_game_achievements(&game.id, &achievements)?;
                        if let Some(latest_date) = extract_latest_unlock_date(&achievements) {
                            apply_remote_play_update(
                                &mut game,
                                Some(latest_date.as_str()),
                                None,
                                allow_ext_store,
                                &current_device_id,
                            );
                        }
                    }
                }
            }
        }
    } else if source_lower == "xbox" {
        if let Some(ref sid) = game.source_id {
            if !sid.is_empty() {
                let integration = db.get_integration("xbox").unwrap_or_default();
                if integration.is_authenticated {
                    if let (Some(ref xuid), Some(ref auth_header)) = (&integration.account_id, &integration.access_token) {
                        if let Ok(achievements) = XboxScanner::fetch_xbox_achievements(&game.id, sid, xuid, auth_header).await {
                            if !achievements.is_empty() {
                                db.save_game_achievements(&game.id, &achievements)?;
                                if let Some(latest_date) = extract_latest_unlock_date(&achievements) {
                                    apply_remote_play_update(
                                        &mut game,
                                        Some(latest_date.as_str()),
                                        None,
                                        allow_ext_store,
                                        &current_device_id,
                                    );
                                }
                            }
                        }
                    }
                }
            }
        }
    } else if source_lower == "ea app" || source_lower == "ea" {
        if let Some(ref offer_id) = game.source_id {
            if !offer_id.is_empty() {
                let integration = db.get_integration("ea").unwrap_or_default();
                let pid = integration.account_id.as_deref().unwrap_or("");
                let tok = integration.access_token.as_deref();
                if let Ok(achs) = EaScanner::fetch_ea_achievements(&game.id, offer_id, pid, tok, &game.title).await {
                    if !achs.is_empty() {
                        let _ = db.save_game_achievements(&game.id, &achs);
                        if let Some(latest_date) = extract_latest_unlock_date(&achs) {
                            apply_remote_play_update(
                                &mut game,
                                Some(latest_date.as_str()),
                                None,
                                allow_ext_store,
                                &current_device_id,
                            );
                        }
                    }
                }
            }
        }
    } else if source_lower == "retroachievements" || source_lower.contains("retro") {
        let (username, api_key) = {
            let cfg = db.get_app_config()?;
            let u = cfg.retroachievements_username.as_deref().unwrap_or("").trim().to_string();
            let k = cfg.retroachievements_api_key.as_deref().unwrap_or("").trim().to_string();
            (u, k)
        };
        if !username.is_empty() && !api_key.is_empty() {
            if let Some(ref sid) = game.source_id {
                if let Ok(ra_id) = sid.parse::<u64>() {
                    if let Ok(detail) = RetroAchievementsClient::fetch_game_info_and_progress(ra_id, &username, &api_key).await {
                        if game.cover_image.is_none() || game.cover_image.as_deref().unwrap_or("").is_empty() {
                            game.cover_image = RetroAchievementsClient::to_media_url(detail.image_box_art.as_deref());
                        }
                        if game.icon_image.is_none() || game.icon_image.as_deref().unwrap_or("").is_empty() {
                            game.icon_image = RetroAchievementsClient::to_media_url(detail.image_icon.as_deref());
                        }
                        if game.background_image.is_none() || game.background_image.as_deref().unwrap_or("").is_empty() {
                            game.background_image = RetroAchievementsClient::to_media_url(detail.image_title.as_deref());
                        }
                        let achs = RetroAchievementsClient::extract_achievements(&game.id, &detail);
                        let latest_date = if !achs.is_empty() {
                            let _ = db.save_game_achievements(&game.id, &achs);
                            extract_latest_unlock_date(&achs)
                        } else {
                            None
                        };
                        apply_remote_play_update(
                            &mut game,
                            latest_date.as_deref(),
                            detail.user_total_playtime,
                            true,
                            &current_device_id,
                        );
                    }
                }
            }
        }
    }

    // 3. Refresh HowLongToBeat
    if let Some(hltb) = HltbFetcher::fetch_hltb(&game.title).await {
        game.hltb_main = Some(hltb.main_story_hours);
        game.hltb_extra = Some(hltb.main_extra_hours);
        game.hltb_completionist = Some(hltb.completionist_hours);
    }

    if game.completion_status.is_none() || game.completion_status.as_deref() == Some("Not Played") || game.completion_status.as_deref() == Some("Played") {
        game.completion_status = Some("Auto".to_string());
    }

    // 4. Refresh Size on Disk if missing or unmeasured
    if game.size_on_disk.is_none() || game.size_on_disk == Some(0) {
        if let Some(ref inst_dir) = game.install_directory {
            let p = std::path::Path::new(inst_dir);
            if p.is_dir() {
                game.size_on_disk = scanner::playnite::PlayniteScanner::compute_folder_size(p);
            }
        }
        if game.size_on_disk.is_none() {
            if let Some(ref exe) = game.executable_path {
                let p = std::path::Path::new(exe);
                if p.is_file() {
                    game.size_on_disk = std::fs::metadata(p).map(|m| m.len()).ok();
                }
            }
        }
    }

    // 5. Ensure Date Added is not empty
    if game.date_added.is_none() || game.date_added.as_deref() == Some("") {
        game.date_added = Some(chrono::Local::now().format("%Y-%m-%d").to_string());
    }

    db.populate_other_device_flag(&mut game);
    db.save_game_exact(&game)?;
    Ok(game)
}

#[tauri::command]
pub async fn refresh_game_live_data(
    game_id: String,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<Game, String> {
    let game = refresh_game_live_data_core(&state.db, &game_id).await?;
    let _ = app_handle.emit("achievements-updated", &game.id);
    let _ = app_handle.emit("game-updated", &game);
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(game)
}

/// Lightweight bulk live sync (<400ms): updates playtimes and last_played across all Steam & Epic games
pub async fn sync_live_playtimes_core(
    db: &Database,
    on_update: impl Fn(&Game),
) -> Result<usize, String> {
    let mut all = db.get_all_games()?;
    if all.is_empty() {
        return Ok(0);
    }

    let steam_history = if let Some(steam_dir) = SteamScanner::find_steam_install_dir() {
        SteamScanner::get_user_play_history(&steam_dir)
    } else {
        std::collections::HashMap::new()
    };

    let epic_playtimes = fetch_epic_playtimes_fresh(db).await;
    let epic_last_played = EpicScanner::get_user_last_played();
    let gog_playtimes = GogScanner::get_local_playtimes();
    let gog_last_played = GogScanner::get_local_last_played();

    let mut updated_count = 0;
    let current_device_id = db.get_or_create_device_id().unwrap_or_default();

    for game in &mut all {
        let source_lower = game.source.to_lowercase();
        let mut changed = false;
        let allow_ext = !game.is_installed;

        if source_lower == "steam" {
            if let Some(ref appid) = game.source_id {
                if let Some((pt, lp)) = steam_history.get(appid) {
                    if apply_remote_play_update(
                        game,
                        lp.as_deref(),
                        Some(*pt),
                        allow_ext,
                        &current_device_id,
                    ) {
                        changed = true;
                    }
                }
            }
        } else if source_lower == "gog" {
            if let Some(ref pid) = game.source_id {
                let pt_opt = gog_playtimes.get(pid).copied();
                let lp_opt = gog_last_played.get(pid).map(|s| s.as_str());
                if apply_remote_play_update(game, lp_opt, pt_opt, allow_ext, &current_device_id) {
                    changed = true;
                }
            }
        } else if source_lower == "epic" {
            if let Some(ref app_name) = game.source_id {
                let pt_opt = epic_playtimes
                    .get(app_name)
                    .or_else(|| epic_playtimes.get(&app_name.to_lowercase()))
                    .copied();

                let lp = epic_last_played
                    .get(app_name)
                    .or_else(|| epic_last_played.get(&app_name.to_lowercase()))
                    .or_else(|| {
                        game.notes.as_ref().and_then(|n| {
                            for part in n.split(';') {
                                let val = part.split(':').nth(1).unwrap_or("").trim();
                                if let Some(found) = epic_last_played.get(val) {
                                    return Some(found);
                                }
                            }
                            None
                        })
                    });

                if let Some(found_lp) = lp {
                    if apply_remote_play_update(
                        game,
                        Some(found_lp.as_str()),
                        pt_opt,
                        allow_ext,
                        &current_device_id,
                    ) {
                        changed = true;
                    }
                } else {
                    if apply_remote_play_update(game, None, pt_opt, allow_ext, &current_device_id) {
                        changed = true;
                    }
                    if game.last_played.is_none() {
                        if let Ok(cached_achs) = db.get_game_achievements(&game.id) {
                            if let Some(latest_date) = extract_latest_unlock_date(&cached_achs) {
                                game.last_played = Some(latest_date);
                                changed = true;
                            }
                        }
                    }
                }
            }
        }

        if game.completion_status.is_none() || game.completion_status.as_deref() == Some("Not Played") || game.completion_status.as_deref() == Some("Played") {
            game.completion_status = Some("Auto".to_string());
            changed = true;
        }

        if changed {
            let _ = db.upsert_game(game);
            on_update(game);
            updated_count += 1;
        }
    }

    Ok(updated_count)
}

#[tauri::command]
pub async fn sync_live_playtimes(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, String> {
    let handle = app_handle.clone();
    let count = sync_live_playtimes_core(&state.db, move |g| {
        let _ = handle.emit("game-updated", g);
    }).await?;
    if count > 0 {
        cloud_sync::spawn_background_export(state.db.clone());
    }
    Ok(count)
}

/// One-time background warmup for active (installed or played) games whose achievements haven't been indexed yet
pub async fn warmup_active_achievements_core(
    db: &Database,
    on_achievements_saved: impl Fn(&str, Option<&Game>),
) -> Result<usize, String> {
    let all = db.get_all_games()?;
    let checked_raw = db.get_setting("checked_achievement_games_v1")?.unwrap_or_else(|| "[]".to_string());
    let mut checked_set: std::collections::HashSet<String> =
        serde_json::from_str(&checked_raw).unwrap_or_default();

    let candidates: Vec<Game> = all
        .into_iter()
        .filter(|g| {
            let src = g.source.to_lowercase();
            (src == "steam" || src == "epic" || src == "gog" || src == "xbox" || src == "ea app" || src == "ea")
                && (g.is_installed || g.playtime_seconds > 0 || g.last_played.is_some())
                && !checked_set.contains(&g.id)
        })
        .filter(|g| {
            // Skip if achievements are already in DB unless Epic game has 0 unlocked cached
            match db.get_game_achievements(&g.id) {
                Ok(existing) => {
                    existing.is_empty()
                        || (g.source.eq_ignore_ascii_case("epic")
                            && existing.iter().all(|a| !a.is_unlocked))
                }
                Err(_) => true,
            }
        })
        .collect();

    if candidates.is_empty() {
        return Ok(0);
    }

    let steam_integration = db.get_integration("steam").unwrap_or_default();
    let steamid64 = if steam_integration.is_authenticated && steam_integration.account_id.is_some() {
        steam_integration.account_id
    } else {
        SteamScanner::find_local_steamid64()
    };

    let epic_integration = db.get_integration("epic").unwrap_or_default();
    let epic_aid = if epic_integration.is_authenticated {
        epic_integration.account_id
    } else {
        None
    };
    let epic_token = if epic_integration.is_authenticated {
        epic_integration.access_token
    } else {
        None
    };

    let gog_int = db.get_integration("gog").unwrap_or_default();
    let gog_uid = gog_int.account_id;
    let gog_tok = gog_int.access_token;

    let xbox_int = db.get_integration("xbox").unwrap_or_default();
    let xbox_xuid = if xbox_int.is_authenticated { xbox_int.account_id } else { None };
    let xbox_tok = if xbox_int.is_authenticated { xbox_int.access_token } else { None };

    let ea_int = db.get_integration("ea").unwrap_or_default();
    let ea_pid = ea_int.account_id.unwrap_or_default();
    let ea_tok = ea_int.access_token;

    let semaphore = Arc::new(tokio::sync::Semaphore::new(6));
    let mut join_set = tokio::task::JoinSet::new();

    for game in candidates {
        let sem = semaphore.clone();
        let sid_clone = steamid64.clone();
        let eaid_clone = epic_aid.clone();
        let etok_clone = epic_token.clone();
        let guid_clone = gog_uid.clone();
        let gtok_clone = gog_tok.clone();
        let xxuid_clone = xbox_xuid.clone();
        let xtok_clone = xbox_tok.clone();
        let epid_clone = ea_pid.clone();
        let eatok_clone = ea_tok.clone();

        join_set.spawn(async move {
            let _permit = sem.acquire_owned().await.ok()?;
            let src = game.source.to_lowercase();
            if src == "steam" {
                let appid = game.source_id.as_deref().filter(|s| !s.is_empty())?;
                let achs = SteamMetadataFetcher::fetch_steam_achievements(
                    &game.id,
                    appid,
                    sid_clone.as_deref(),
                )
                .await
                .ok()?;
                Some((game, achs))
            } else if src == "epic" {
                let ns = parse_epic_sandbox_from_notes(game.notes.as_deref(), game.source_id.as_deref())?;
                let achs = EpicMetadataFetcher::fetch_epic_achievements(
                    &game.id,
                    &ns,
                    eaid_clone.as_deref(),
                    etok_clone.as_deref(),
                )
                .await
                .ok()?;
                Some((game, achs))
            } else if src == "gog" {
                let pid = game.source_id.as_deref().filter(|s| !s.is_empty())?;
                let achs = GogScanner::fetch_gog_achievements(
                    &game.id,
                    pid,
                    guid_clone.as_deref(),
                    gtok_clone.as_deref(),
                )
                .await
                .ok()?;
                Some((game, achs))
            } else if src == "xbox" {
                let sid = game.source_id.as_deref().filter(|s| !s.is_empty())?;
                let xuid = xxuid_clone.as_deref()?;
                let xtok = xtok_clone.as_deref()?;
                let achs = XboxScanner::fetch_xbox_achievements(&game.id, sid, xuid, xtok)
                    .await
                    .ok()?;
                Some((game, achs))
            } else if src == "ea app" || src == "ea" {
                let oid = game.source_id.as_deref().filter(|s| !s.is_empty())?;
                let achs = EaScanner::fetch_ea_achievements(
                    &game.id,
                    oid,
                    &epid_clone,
                    eatok_clone.as_deref(),
                    &game.title,
                )
                .await
                .ok()?;
                Some((game, achs))
            } else {
                None
            }
        });
    }

    let mut indexed = 0;
    while let Some(res) = join_set.join_next().await {
        if let Ok(Some((mut game, achs))) = res {
            checked_set.insert(game.id.clone());
            if !achs.is_empty() {
                let _ = db.save_game_achievements(&game.id, &achs);
                let mut updated_game_opt = None;
                if game.source.eq_ignore_ascii_case("epic") && game.last_played.is_none() {
                    if let Some(latest_date) = extract_latest_unlock_date(&achs) {
                        game.last_played = Some(latest_date);
                        let _ = db.upsert_game(&game);
                        updated_game_opt = Some(&game);
                    }
                }
                on_achievements_saved(&game.id, updated_game_opt);
                indexed += 1;
            }
        }
    }

    if let Ok(serialized) = serde_json::to_string(&checked_set) {
        let _ = db.set_setting("checked_achievement_games_v1", &serialized);
    }

    Ok(indexed)
}

#[tauri::command]
pub async fn warmup_active_achievements(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, String> {
    let handle = app_handle.clone();
    warmup_active_achievements_core(&state.db, move |gid, updated_g| {
        let _ = handle.emit("achievements-updated", gid);
        if let Some(g) = updated_g {
            let _ = handle.emit("game-updated", g);
        }
    }).await
}
