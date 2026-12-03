//! metadata domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

use super::emulator::{apply_igdb_meta};

#[tauri::command]
pub async fn fetch_game_metadata(game_id: String, state: State<'_, AppState>) -> Result<Game, String> {
    let mut game = state
        .db
        .get_game_by_id(&game_id)?
        .ok_or_else(|| "Game not found".to_string())?;

    if game.source.to_lowercase() == "steam" {
        if let Some(ref appid) = game.source_id {
            if let Ok(meta) = SteamMetadataFetcher::fetch_metadata_for_appid(appid).await {
                SteamMetadataFetcher::apply_metadata(&mut game, meta);
            }
        }
    } else if game.source.to_lowercase() == "epic" {
        if let Ok(meta) = EpicMetadataFetcher::fetch_metadata_by_title(&game.title).await {
            if game.cover_image.is_none() || game.cover_image.as_deref().unwrap_or("").starts_with("data:") {
                game.cover_image = meta.cover_image;
            }
            if game.background_image.is_none() {
                game.background_image = meta.background_image;
            }
            if game.description.is_none() {
                game.description = meta.description;
            }
            if game.developer.is_none() {
                game.developer = meta.developer;
            }
            if game.publisher.is_none() {
                game.publisher = meta.publisher;
            }
            if game.release_date.is_none() {
                game.release_date = meta.release_date;
            }
            if game.tags.is_empty() {
                game.tags = meta.tags;
            }
            if game.genres.is_empty() {
                game.genres = meta.genres;
            }
        }
    }

    // Also enrich with HowLongToBeat if not already fetched
    if game.hltb_main.is_none() {
        if let Some(hltb) = HltbFetcher::fetch_hltb(&game.title).await {
            game.hltb_main = Some(hltb.main_story_hours);
            game.hltb_extra = Some(hltb.main_extra_hours);
            game.hltb_completionist = Some(hltb.completionist_hours);
        }
    }

    // Also enrich with critic & community scores if missing
    if game.critic_score.is_none() || game.community_score.is_none() {
        let scores = ScoreEnrichmentEngine::resolve_scores_for_game(
            &game.title,
            &game.source,
            game.source_id.as_deref(),
        ).await;

        if game.critic_score.is_none() && scores.critic_score.is_some() {
            game.critic_score = scores.critic_score;
        }
        if game.community_score.is_none() && scores.community_score.is_some() {
            game.community_score = scores.community_score;
        }
    }

    state.db.save_game_exact(&game)?;
    Ok(game)
}

#[tauri::command]
pub async fn get_steam_current_players(appid: String) -> Result<u32, String> {
    SteamMetadataFetcher::fetch_current_players(&appid).await
}

pub async fn get_game_current_players_core(
    title: Option<String>,
    appid: Option<serde_json::Value>,
) -> Result<u32, String> {
    let resolved_appid = if let Some(ref val) = appid {
        if let Some(s) = val.as_str() {
            let trimmed = s.trim();
            if !trimmed.is_empty() && trimmed.chars().all(|c| c.is_ascii_digit()) {
                Some(trimmed.to_string())
            } else {
                None
            }
        } else if let Some(n) = val.as_u64() {
            Some(n.to_string())
        } else if let Some(n) = val.as_i64() {
            Some(n.to_string())
        } else {
            None
        }
    } else {
        None
    };

    let final_aid = match resolved_appid {
        Some(aid) => Some(aid),
        None => {
            if let Some(ref t) = title {
                SteamMetadataFetcher::search_appid_by_title(t).await
            } else {
                None
            }
        }
    };

    if let Some(aid) = final_aid {
        SteamMetadataFetcher::fetch_current_players(&aid).await
    } else {
        Err("Could not resolve Steam App ID for player count".to_string())
    }
}

#[tauri::command]
pub async fn get_game_current_players(
    title: Option<String>,
    appid: Option<serde_json::Value>,
) -> Result<u32, String> {
    get_game_current_players_core(title, appid).await
}

#[tauri::command]
pub async fn get_steam_news(appid: String) -> Result<Vec<SteamNewsItem>, String> {
    SteamMetadataFetcher::fetch_game_news(&appid).await
}

pub async fn get_game_news_core(
    game_id: Option<String>,
    title: Option<String>,
    appid: Option<serde_json::Value>,
) -> Result<Vec<SteamNewsItem>, String> {
    let _ = game_id;
    let resolved_appid = if let Some(ref val) = appid {
        if let Some(s) = val.as_str() {
            let trimmed = s.trim();
            if !trimmed.is_empty() {
                Some(trimmed.to_string())
            } else {
                None
            }
        } else if let Some(n) = val.as_u64() {
            Some(n.to_string())
        } else if let Some(n) = val.as_i64() {
            Some(n.to_string())
        } else {
            None
        }
    } else {
        None
    };

    let final_aid = match resolved_appid {
        Some(aid) => Some(aid),
        None => {
            if let Some(ref t) = title {
                SteamMetadataFetcher::search_appid_by_title(t).await
            } else {
                None
            }
        }
    };

    if let Some(aid) = final_aid {
        SteamMetadataFetcher::fetch_game_news(&aid).await
    } else {
        Ok(Vec::new())
    }
}

pub async fn get_3dm_news_core(
    title: Option<String>,
    url: Option<String>,
) -> Result<Vec<SteamNewsItem>, String> {
    // A pasted hub URL wins: 3DM has no search API, so an exact slug is the only
    // reliable way to reach a page whose English title we cannot guess.
    if let Some(slug) = url.as_deref().and_then(crate::metadata::three_dm::ThreeDmGame::slug_from_url) {
        let game = crate::metadata::three_dm::ThreeDmGame::fetch_by_slug(&slug).await?;
        return Ok(game.to_news_items());
    }

    match title {
        Some(t) if !t.trim().is_empty() => {
            let game = crate::metadata::three_dm::ThreeDmGame::fetch_by_title(&t).await?;
            Ok(game.to_news_items())
        }
        _ => Ok(Vec::new()),
    }
}

#[tauri::command]
pub async fn get_3dm_news(
    title: Option<String>,
    url: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<SteamNewsItem>, String> {
    let enabled = state
        .db
        .get_app_config()
        .ok()
        .and_then(|c| c.enable_3dm_metadata)
        .unwrap_or(true);
    if !enabled {
        return Ok(Vec::new());
    }
    get_3dm_news_core(title, url).await
}

#[tauri::command]
pub async fn get_game_news(
    game_id: Option<String>,
    title: Option<String>,
    appid: Option<serde_json::Value>,
) -> Result<Vec<SteamNewsItem>, String> {
    get_game_news_core(game_id, title, appid).await
}

#[tauri::command]
pub async fn get_store_trailers(title: String, appid: Option<String>) -> Result<Vec<GameTrailer>, String> {
    SteamMetadataFetcher::fetch_store_trailers(&title, appid.as_deref()).await
}

#[tauri::command]
pub async fn get_game_hltb(
    game_id: Option<String>,
    title: String,
    state: State<'_, AppState>,
) -> Result<Option<HltbData>, String> {
    if let Some(hltb) = HltbFetcher::fetch_hltb(&title).await {
        if let Some(ref gid) = game_id {
            if let Ok(all) = state.db.get_all_games() {
                if let Some(mut game) = all.into_iter().find(|g| g.id == *gid) {
                    game.hltb_main = Some(hltb.main_story_hours);
                    game.hltb_extra = Some(hltb.main_extra_hours);
                    game.hltb_completionist = Some(hltb.completionist_hours);
                    let _ = state.db.upsert_game(&game);
                }
            }
        }
        Ok(Some(hltb))
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub async fn search_steamgriddb(
    appid: Option<String>,
    source: Option<String>,
    title: Option<String>,
    asset_type: String,
    state: State<'_, AppState>,
) -> Result<Vec<SteamGridDBAsset>, String> {
    let key = state.db.get_setting("steamgriddb_key")?
        .ok_or_else(|| "Please configure your SteamGridDB API key in Settings -> APIs & Services".to_string())?;

    if key.trim().is_empty() {
        return Err("SteamGridDB API key is empty. Configure it in Settings -> APIs & Services.".to_string());
    }

    let config = state.db.get_app_config().unwrap_or_default();
    let nsfw = config.steamgriddb_nsfw.unwrap_or(false);

    let game_id = SteamGridDBClient::resolve_game_id(
        &key,
        source.as_deref(),
        appid.as_deref(),
        title.as_deref(),
    )
    .await?;
    SteamGridDBClient::fetch_assets(&key, game_id, &asset_type, nsfw).await
}

pub async fn fetch_metadata_from_source_core(
    title: &str,
    provider: &str,
    game_id: Option<&str>,
    db: &Database,
) -> Result<metadata::igdb::MetadataComparison, String> {
    let p_lower = provider.to_lowercase();
    match p_lower.as_str() {
        "steam" => {
            // Check if existing game in DB already has a valid numeric Steam AppID
            let mut resolved_appid: Option<String> = None;
            let mut current_title: Option<String> = None;
            if let Some(gid) = game_id {
                if let Ok(all) = db.get_all_games() {
                    if let Some(g) = all.iter().find(|g| g.id == gid) {
                        current_title = Some(g.title.clone());
                        if g.source.eq_ignore_ascii_case("steam") {
                            if let Some(ref sid) = g.source_id {
                                if sid.chars().all(|c| c.is_ascii_digit()) && !sid.is_empty() {
                                    resolved_appid = Some(sid.clone());
                                }
                            }
                        }
                    }
                }
            }

            let appid = match resolved_appid {
                Some(id) => id,
                None => SteamMetadataFetcher::search_appid_by_title(title)
                    .await
                    .ok_or_else(|| format!("Could not find game '{}' on Steam Store", title))?,
            };
            let meta = SteamMetadataFetcher::fetch_metadata_for_appid(&appid).await?;

            let cover_image = meta.cover_image.clone().or_else(|| {
                Some(format!(
                    "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{}/library_600x900_2x.jpg",
                    appid
                ))
            });
            let background_image = meta.background_image.clone().or_else(|| {
                Some(format!(
                    "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{}/library_hero.jpg",
                    appid
                ))
            });

            let links = vec![
                crate::models::GameLink {
                    title: "Steam Store".to_string(),
                    url: format!("https://store.steampowered.com/app/{}", appid),
                },
                crate::models::GameLink {
                    title: "Community Discussions".to_string(),
                    url: format!("https://steamcommunity.com/app/{}/discussions/", appid),
                },
            ];

            Ok(metadata::igdb::MetadataComparison {
                provider: "Steam".to_string(),
                title: meta.title.clone().or(current_title),
                description: meta.description,
                developer: meta.developer,
                publisher: meta.publisher,
                release_date: meta.release_date,
                genres: meta.genres.clone(),
                tags: meta.genres,
                features: meta.features,
                critic_score: meta.critic_score,
                community_score: meta.community_score,
                age_rating: meta.age_rating,
                series: None,
                cover_image,
                background_image,
                links,
            })
        }
        "epic" => {
            let meta = EpicMetadataFetcher::fetch_metadata_by_title(title).await?;
            let slug = EpicMetadataFetcher::make_slug(title);
            let links = vec![crate::models::GameLink {
                title: "Epic Games Store".to_string(),
                url: format!("https://store.epicgames.com/p/{}", slug),
            }];

            let scores = ScoreEnrichmentEngine::resolve_scores_for_game(title, "epic", None).await;

            Ok(metadata::igdb::MetadataComparison {
                provider: "Epic Games".to_string(),
                title: Some(title.to_string()),
                description: meta.description,
                developer: meta.developer,
                publisher: meta.publisher,
                release_date: meta.release_date,
                genres: meta.genres.clone(),
                tags: meta.tags,
                features: Vec::new(),
                critic_score: scores.critic_score,
                community_score: scores.community_score,
                age_rating: None,
                series: None,
                cover_image: meta.cover_image,
                background_image: meta.background_image,
                links,
            })
        }
        "igdb" => {
            let config = db.get_app_config().unwrap_or_default();
            let client_id = config
                .igdb_client_id
                .or_else(|| db.get_setting("igdb_client_id").ok().flatten())
                .filter(|s| !s.trim().is_empty())
                .ok_or_else(|| {
                    "IGDB Client ID not configured. Please enter your Twitch Client ID in Settings -> APIs & Services."
                        .to_string()
                })?;

            let client_secret = config
                .igdb_client_secret
                .or_else(|| db.get_setting("igdb_client_secret").ok().flatten())
                .filter(|s| !s.trim().is_empty())
                .ok_or_else(|| {
                    "IGDB Client Secret not configured. Please enter your Twitch Client Secret in Settings -> APIs & Services."
                        .to_string()
                })?;

            let platform_hint = if let Some(gid) = game_id {
                db.get_all_games().ok().and_then(|all| {
                    all.into_iter().find(|g| g.id == gid).map(|g| g.platforms)
                })
            } else {
                None
            };

            metadata::igdb::IgdbFetcher::fetch_metadata(
                &client_id,
                &client_secret,
                title,
                platform_hint.as_deref(),
            ).await
        }
        "3dm" => {
            let enabled = db
                .get_app_config()
                .ok()
                .and_then(|c| c.enable_3dm_metadata)
                .unwrap_or(true);
            if !enabled {
                return Err("3DM metadata source is disabled in Settings → APIs & Services".to_string());
            }
            // A pasted hub URL bypasses slug guessing, which is the only way to reach
            // titles whose English slug we cannot derive (e.g. Baldur's Gate 3).
            if let Some(slug) = crate::metadata::three_dm::ThreeDmGame::slug_from_url(title) {
                let game = crate::metadata::three_dm::ThreeDmGame::fetch_by_slug(&slug).await?;
                return Ok(game.to_metadata());
            }
            let game = crate::metadata::three_dm::ThreeDmGame::fetch_by_title(title).await?;
            Ok(game.to_metadata())
        }
        _ => Err(format!("Unsupported metadata provider: {}", provider)),
    }
}

#[tauri::command]
pub async fn fetch_metadata_from_source(
    title: String,
    provider: String,
    game_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<metadata::igdb::MetadataComparison, String> {
    fetch_metadata_from_source_core(&title, &provider, game_id.as_deref(), &state.db).await
}

#[tauri::command]
pub fn apply_custom_artwork(
    game_id: String,
    cover_image: Option<String>,
    background_image: Option<String>,
    logo_image: Option<String>,
    icon_image: Option<String>,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<Game, String> {
    let mut game = state
        .db
        .get_game_by_id(&game_id)?
        .ok_or_else(|| "Game not found".to_string())?;

    if let Some(c) = cover_image {
        if !c.trim().is_empty() {
            game.cover_image = Some(c);
        }
    }
    if let Some(b) = background_image {
        if !b.trim().is_empty() {
            game.background_image = Some(b);
        }
    }
    if let Some(l) = logo_image {
        if !l.trim().is_empty() {
            game.logo_image = Some(l);
        }
    }
    if let Some(i) = icon_image {
        if !i.trim().is_empty() {
            game.icon_image = Some(i);
        }
    }

    game.updated_at = Some(chrono::Utc::now().to_rfc3339());
    state.db.save_game_exact(&game)?;
    let _ = app_handle.emit("game-updated", &game);
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(game)
}

pub async fn sync_all_metadata_core(
    db: &Database,
    installed_only: Option<bool>,
    on_update: impl Fn(&Game),
) -> Result<usize, String> {
    let only_installed = installed_only.unwrap_or(false);
    let all = db.get_all_games()?;
    let mut count = 0;
    for mut game in all {
        if only_installed && !game.is_installed {
            continue;
        }
        let needs_meta = game.description.is_none()
            || game.cover_image.is_none()
            || game.background_image.is_none()
            || game.genres.is_empty();
        let needs_hltb = game.hltb_main.is_none();

        let mut changed = false;
        let mut title_changed = false;
        if needs_meta {
            if game.source.to_lowercase() == "steam" {
                if let Some(ref appid) = game.source_id {
                    if let Ok(meta) = SteamMetadataFetcher::fetch_metadata_for_appid(appid).await {
                        if let Some(title) = meta.title {
                            if game.title != title {
                                game.title = title;
                                changed = true;
                                title_changed = true;
                            }
                        }
                        if game.description.is_none() && meta.description.is_some() { game.description = meta.description; changed = true; }
                        if game.developer.is_none() && meta.developer.is_some() { game.developer = meta.developer; changed = true; }
                        if game.publisher.is_none() && meta.publisher.is_some() { game.publisher = meta.publisher; changed = true; }
                        if game.release_date.is_none() && meta.release_date.is_some() { game.release_date = meta.release_date; changed = true; }
                        if game.genres.is_empty() && !meta.genres.is_empty() { game.genres = meta.genres; changed = true; }
                        if game.features.is_empty() && !meta.features.is_empty() { game.features = meta.features; changed = true; }
                        if game.community_score.is_none() && meta.community_score.is_some() { game.community_score = meta.community_score; changed = true; }
                        if game.critic_score.is_none() && meta.critic_score.is_some() { game.critic_score = meta.critic_score; changed = true; }
                        if (game.cover_image.is_none() || game.cover_image.as_deref().unwrap_or("").starts_with("data:")) && meta.cover_image.is_some() { game.cover_image = meta.cover_image; changed = true; }
                        if game.background_image.is_none() && meta.background_image.is_some() { game.background_image = meta.background_image; changed = true; }
                    }
                }
            } else if game.source.to_lowercase() == "epic" {
                if let Ok(meta) = EpicMetadataFetcher::fetch_metadata_by_title(&game.title).await {
                    if game.cover_image.is_none() && meta.cover_image.is_some() { game.cover_image = meta.cover_image; changed = true; }
                    if game.background_image.is_none() && meta.background_image.is_some() { game.background_image = meta.background_image; changed = true; }
                    if game.description.is_none() && meta.description.is_some() { game.description = meta.description; changed = true; }
                    if game.developer.is_none() && meta.developer.is_some() { game.developer = meta.developer; changed = true; }
                    if game.publisher.is_none() && meta.publisher.is_some() { game.publisher = meta.publisher; changed = true; }
                    if game.release_date.is_none() && meta.release_date.is_some() { game.release_date = meta.release_date; changed = true; }
                    if game.tags.is_empty() && !meta.tags.is_empty() { game.tags = meta.tags; changed = true; }
                    if game.genres.is_empty() && !meta.genres.is_empty() { game.genres = meta.genres; changed = true; }
                }
            } else if game.source.to_lowercase() == "emulation" || game.source.to_lowercase() == "local" || game.source.to_lowercase().contains("retro") {
                let config = db.get_app_config().unwrap_or_default();
                if let (Some(ref client_id), Some(ref client_secret)) = (&config.igdb_client_id, &config.igdb_client_secret) {
                    if !client_id.trim().is_empty() && !client_secret.trim().is_empty() {
                        let hint = if !game.platforms.is_empty() { Some(game.platforms.as_slice()) } else { None };
                        if let Ok(meta) = metadata::igdb::IgdbFetcher::fetch_metadata(client_id, client_secret, &game.title, hint).await {
                            apply_igdb_meta(&mut game, meta);
                            changed = true;
                        }
                    }
                }
            }
        }

        if needs_hltb {
            if let Some(hltb) = HltbFetcher::fetch_hltb(&game.title).await {
                game.hltb_main = Some(hltb.main_story_hours);
                game.hltb_extra = Some(hltb.main_extra_hours);
                game.hltb_completionist = Some(hltb.completionist_hours);
                changed = true;
            }
        }

        if changed {
            if title_changed {
                let _ = db.save_game_exact(&game);
            } else {
                let _ = db.upsert_game(&game);
            }
            on_update(&game);
            count += 1;
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
    }
    Ok(count)
}

#[tauri::command]
pub async fn sync_all_metadata(
    installed_only: Option<bool>,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, String> {
    let handle = app_handle.clone();
    sync_all_metadata_core(&state.db, installed_only, move |g| {
        let _ = handle.emit("game-updated", g);
    }).await
}

/// Upgrades heavy animated SteamGridDB WebP/APNG files (often 15–49 MB compressed / 1.3 GB uncompressed RGBA in WebKitGTK)
/// to their lightweight hardware-accelerated .webm streams (~58 KB - 2.8 MB).
pub fn optimize_animated_artwork_core(
    db: &Database,
    on_update: impl Fn(&Game),
) -> Result<usize, String> {
    let mut all = db.get_all_games()?;
    if all.is_empty() {
        return Ok(0);
    }

    let upgrade_url = |val: &str| -> Option<String> {
        let trimmed = val.trim();
        if !trimmed.contains("steamgriddb.com") {
            return None;
        }
        let file_part = trimmed.rsplit('/').next()?.split('?').next()?;
        let (hash, ext) = file_part.rsplit_once('.')?;
        let ext_lower = ext.to_ascii_lowercase();
        let is_animated_candidate = ext_lower == "webp"
            || matches!(
                hash,
                "5164b46830eb9b286b4e6dd514d84d8c"
                    | "1bb6ff4f6f52891ba537ccb13cab09af"
                    | "02b293533a7ab5cb9362b406c8e402fd"
                    | "a14ac55a4f27472c5d894ec1c3c743d2"
            );
        if !is_animated_candidate {
            return None;
        }

        if trimmed.contains("/hero/") {
            Some(format!("https://cdn2.steamgriddb.com/hero_thumb/{}.webm", hash))
        } else if trimmed.contains("/logo/") {
            Some(format!("https://cdn2.steamgriddb.com/logo_thumb/{}.webm", hash))
        } else if trimmed.contains("/grid/") {
            Some(format!("https://cdn2.steamgriddb.com/thumb/{}.webm", hash))
        } else {
            None
        }
    };

    let mut upgraded_games = 0;
    for game in &mut all {
        let mut changed = false;

        let try_clean = |field: &mut Option<String>| -> bool {
            if let Some(ref current) = field {
                if let Some(upgraded) = upgrade_url(current) {
                    *field = Some(upgraded);
                    return true;
                }
            }
            false
        };

        if try_clean(&mut game.cover_image) { changed = true; }
        if try_clean(&mut game.background_image) { changed = true; }
        if try_clean(&mut game.logo_image) { changed = true; }

        if changed {
            let _ = db.save_game_exact(game);
            on_update(game);
            upgraded_games += 1;
        }
    }

    Ok(upgraded_games)
}

#[tauri::command]
pub async fn optimize_animated_artwork(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, String> {
    let handle = app_handle.clone();
    optimize_animated_artwork_core(&state.db, move |g| {
        let _ = handle.emit("game-updated", g);
    })
}

#[tauri::command]
pub async fn enrich_missing_scores(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, String> {
    let mut all = state.db.get_all_games().map_err(|e| e.to_string())?;
    let mut updated_count = 0;
    for game in &mut all {
        if game.critic_score.is_none() || game.community_score.is_none() {
            let scores = ScoreEnrichmentEngine::resolve_scores_for_game(
                &game.title,
                &game.source,
                game.source_id.as_deref(),
            ).await;
            let mut changed = false;
            if game.critic_score.is_none() && scores.critic_score.is_some() {
                game.critic_score = scores.critic_score;
                changed = true;
            }
            if game.community_score.is_none() && scores.community_score.is_some() {
                game.community_score = scores.community_score;
                changed = true;
            }
            if changed {
                let _ = state.db.save_game_exact(game);
                let _ = app_handle.emit("game-updated", &*game);
                updated_count += 1;
            }
        }
    }
    Ok(updated_count)
}

// ==========================================
// CONNECTED LIBRARIES & BACKUPS (PHASE 1 & 2)
// ==========================================
