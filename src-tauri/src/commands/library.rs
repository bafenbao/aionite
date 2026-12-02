//! library domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

pub fn is_local_filesystem_path(path: &str) -> bool {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed == r"\\" || trimmed == "//" {
        return false;
    }
    let bytes = trimmed.as_bytes();
    let is_windows_drive = bytes.len() >= 2
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes.len() == 2 || bytes[2] == b'\\' || bytes[2] == b'/');
    let is_unc = (trimmed.starts_with(r"\\") || trimmed.starts_with("//")) && trimmed.len() > 3;
    let is_unix_abs = trimmed.starts_with('/') && !trimmed.starts_with("//");

    (is_windows_drive || is_unc || is_unix_abs) && !trimmed.contains("://")
}

pub fn check_game_installation_status(game: &Game) -> bool {
    let src = game.source.trim().to_lowercase();
    let gid = &game.id;

    let is_riot = src == "riot games" || src == "riot" || gid.starts_with("riot_");
    let is_local_manual = src == "manual" || src == "local" || gid.starts_with("local_") || gid.starts_with("manual_");
    let is_emulation = src == "emulation" || gid.starts_with("rom_");

    if is_riot {
        if let Some(ref dir) = game.install_directory {
            if is_local_filesystem_path(dir) && Path::new(dir).exists() {
                if let Ok(mut read) = std::fs::read_dir(dir) {
                    if read.next().is_some() {
                        return true;
                    }
                }
            }
        }
        if gid.contains("teamfighttactics") {
            let lol_dir = Path::new(r"C:\Riot Games\League of Legends");
            if lol_dir.exists() {
                return true;
            }
        }
        return false;
    }

    if is_local_manual {
        // If executable is a protocol or shell app, treat as installed
        if let Some(ref exe) = game.executable_path {
            let trimmed = exe.trim();
            if trimmed.contains("://") || trimmed.to_lowercase().starts_with("shell:appsfolder\\") {
                return true;
            }
            if is_local_filesystem_path(trimmed) && Path::new(trimmed).exists() {
                return true;
            }
            if crate::launcher::resolve_executable_command(trimmed).is_some() {
                return true;
            }
        }

        // Check install_directory
        if let Some(ref dir) = game.install_directory {
            let trimmed = dir.trim();
            if is_local_filesystem_path(trimmed) && Path::new(trimmed).exists() {
                return true;
            }
        }

        return false;
    }

    if is_emulation {
        if let Some(ref rom_path) = game.executable_path {
            let trimmed = rom_path.trim();
            if is_local_filesystem_path(trimmed) {
                return Path::new(trimmed).exists();
            }
        }
        return false;
    }

    // For other storefront/installed games, if marked installed, check if local directory was deleted
    if game.is_installed {
        if let Some(ref dir) = game.install_directory {
            let trimmed = dir.trim();
            if is_local_filesystem_path(trimmed) && !Path::new(trimmed).exists() {
                // If executable exists elsewhere on disk, keep installed
                if let Some(ref exe) = game.executable_path {
                    let trimmed_exe = exe.trim();
                    if (is_local_filesystem_path(trimmed_exe) && Path::new(trimmed_exe).exists())
                        || crate::launcher::resolve_executable_command(trimmed_exe).is_some()
                    {
                        return true;
                    }
                }
                return false;
            }
        } else if let Some(ref exe) = game.executable_path {
            let trimmed_exe = exe.trim();
            if is_local_filesystem_path(trimmed_exe)
                && !Path::new(trimmed_exe).exists()
                && crate::launcher::resolve_executable_command(trimmed_exe).is_none()
            {
                return false;
            }
        }
    } else if let Some(ref exe) = game.executable_path {
        let trimmed_exe = exe.trim();
        if !trimmed_exe.is_empty()
            && ((is_local_filesystem_path(trimmed_exe) && Path::new(trimmed_exe).exists())
                || crate::launcher::resolve_executable_command(trimmed_exe).is_some())
        {
            return true;
        }
    }

    game.is_installed
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GamesPageResponse {
    pub games: Vec<Game>,
    pub total: usize,
    pub has_more: bool,
    pub next_offset: usize,
}

pub fn repair_games_batch(db: &Database, games: &mut [Game]) {
    let mut updates = Vec::new();
    let mut repaired_count = 0;

    let sync_dir_opt: Option<std::path::PathBuf> = db
        .get_setting("cloud_sync_dir")
        .ok()
        .flatten()
        .filter(|s| !s.trim().is_empty())
        .map(std::path::PathBuf::from);

    for game in games.iter_mut() {
        let actual_installed = check_game_installation_status(game);
        if actual_installed != game.is_installed {
            updates.push((game.id.clone(), actual_installed));
            game.is_installed = actual_installed;
        }

        let is_steam = game.source.eq_ignore_ascii_case("Steam");
        let appid = if is_steam { game.source_id.as_deref() } else { None };

        let mut changed_art = false;

        // Resolve or repair cover image if dead Windows path, custom:// scheme, or missing Steam CDN
        let needs_cover_repair = match game.cover_image.as_deref() {
            None => is_steam && appid.is_some(),
            Some(s) => s.starts_with("custom://")
                || (s.len() >= 3 && s.chars().nth(1) == Some(':'))
                || (!s.starts_with("http") && !std::path::Path::new(s).exists()),
        };
        if needs_cover_repair {
            if let Some(ref sdir) = sync_dir_opt {
                if let Some(resolved) = cloud_sync::resolve_peer_artwork(sdir, game.cover_image.as_deref(), appid, "cover") {
                    if game.cover_image.as_deref() != Some(&resolved) {
                        game.cover_image = Some(resolved);
                        changed_art = true;
                    }
                }
            } else if let Some(aid) = appid {
                let cdn = format!("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{}/library_600x900.jpg", aid);
                if game.cover_image.as_deref() != Some(&cdn) {
                    game.cover_image = Some(cdn);
                    changed_art = true;
                }
            }
        }

        // Resolve or repair background image
        let needs_bg_repair = match game.background_image.as_deref() {
            None => is_steam && appid.is_some(),
            Some(s) => s.starts_with("custom://")
                || (s.len() >= 3 && s.chars().nth(1) == Some(':'))
                || (!s.starts_with("http") && !std::path::Path::new(s).exists()),
        };
        if needs_bg_repair {
            if let Some(ref sdir) = sync_dir_opt {
                if let Some(resolved) = cloud_sync::resolve_peer_artwork(sdir, game.background_image.as_deref(), appid, "hero") {
                    if game.background_image.as_deref() != Some(&resolved) {
                        game.background_image = Some(resolved);
                        changed_art = true;
                    }
                }
            } else if let Some(aid) = appid {
                let cdn = format!("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{}/library_hero.jpg", aid);
                if game.background_image.as_deref() != Some(&cdn) {
                    game.background_image = Some(cdn);
                    changed_art = true;
                }
            }
        }

        // Resolve or repair logo image
        let needs_logo_repair = match game.logo_image.as_deref() {
            None => is_steam && appid.is_some(),
            Some(s) => s.starts_with("custom://")
                || (s.len() >= 3 && s.chars().nth(1) == Some(':'))
                || (!s.starts_with("http") && !std::path::Path::new(s).exists()),
        };
        if needs_logo_repair {
            if let Some(ref sdir) = sync_dir_opt {
                if let Some(resolved) = cloud_sync::resolve_peer_artwork(sdir, game.logo_image.as_deref(), appid, "logo") {
                    if game.logo_image.as_deref() != Some(&resolved) {
                        game.logo_image = Some(resolved);
                        changed_art = true;
                    }
                }
            } else if let Some(aid) = appid {
                let cdn = format!("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{}/logo.png", aid);
                if game.logo_image.as_deref() != Some(&cdn) {
                    game.logo_image = Some(cdn);
                    changed_art = true;
                }
            }
        }

        // Upgrade heavy animated SteamGridDB WebP/APNG files (up to 49MB compressed / 1.3GB uncompressed RGBA in WebKitGTK)
        // to their lightweight hardware-accelerated .webm streams (~58KB - 2.8MB)
        let upgrade_sgdb_to_webm = |url: &str| -> Option<String> {
            let trimmed = url.trim();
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

        if let Some(ref current) = game.cover_image {
            if let Some(upgraded) = upgrade_sgdb_to_webm(current) {
                game.cover_image = Some(upgraded);
                changed_art = true;
            }
        }
        if let Some(ref current) = game.background_image {
            if let Some(upgraded) = upgrade_sgdb_to_webm(current) {
                game.background_image = Some(upgraded);
                changed_art = true;
            }
        }
        if let Some(ref current) = game.logo_image {
            if let Some(upgraded) = upgrade_sgdb_to_webm(current) {
                game.logo_image = Some(upgraded);
                changed_art = true;
            }
        }

        if changed_art {
            let _ = db.update_game_artwork_paths(
                &game.id,
                game.cover_image.as_deref(),
                game.background_image.as_deref(),
                game.logo_image.as_deref(),
            );
            repaired_count += 1;
        }
    }

    if !updates.is_empty() {
        let _ = db.batch_update_game_installed(&updates);
    }

    if repaired_count > 0 {
        eprintln!("[Artwork Engine] Restored and repaired artwork for {} games", repaired_count);
    }
}

pub fn sync_and_get_all_games_core(db: &Database) -> Result<Vec<Game>, String> {
    let mut games = db.get_all_games()?;
    repair_games_batch(db, &mut games);
    Ok(games)
}

pub fn sync_and_get_games_page_core(
    db: &Database,
    limit: usize,
    offset: usize,
    include_heavy_fields: bool,
) -> Result<GamesPageResponse, String> {
    let clamped_limit = limit.clamp(1, 500);
    let total = db.get_games_count()?;
    let mut games = db.get_games_page(clamped_limit, offset, include_heavy_fields)?;
    repair_games_batch(db, &mut games);
    let next_offset = offset.saturating_add(games.len());
    let has_more = next_offset < total;
    Ok(GamesPageResponse {
        games,
        total,
        has_more,
        next_offset,
    })
}

pub fn normalize_title_for_match(title: &str) -> String {
    ScoreEnrichmentEngine::normalize_title(title)
}

/// Checks if two game titles match either by exact alphanumeric normalization or edition-stripped normalization.
pub fn titles_match_for_relink(t1: &str, t2: &str) -> bool {
    let raw1: String = t1.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect();
    let raw2: String = t2.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect();
    if !raw1.is_empty() && raw1 == raw2 {
        return true;
    }
    let norm1 = ScoreEnrichmentEngine::normalize_title(t1);
    let norm2 = ScoreEnrichmentEngine::normalize_title(t2);
    !norm1.is_empty() && norm1 == norm2
}

/// Finds the best existing game candidate to re-link when adding/importing a local executable, manual entry, or ROM.
pub fn find_matching_existing_game_idx(existing_games: &[Game], incoming: &Game) -> Option<usize> {
    // 1. Exact ID match
    if let Some(idx) = existing_games.iter().position(|eg| eg.id == incoming.id) {
        return Some(idx);
    }

    // 2. Exact executable_path match (non-empty) — also verify titles match so an
    //    unrelated entry with a stale/corrupted path isn't hijacked.
    if let Some(ref in_exe) = incoming.executable_path {
        let in_exe_trimmed = in_exe.trim();
        if !in_exe_trimmed.is_empty() {
            if let Some(idx) = existing_games.iter().position(|eg| {
                titles_match_for_relink(&eg.title, &incoming.title)
                    && eg
                        .executable_path
                        .as_deref()
                        .map(|e| !e.trim().is_empty() && e.trim().eq_ignore_ascii_case(in_exe_trimmed))
                        .unwrap_or(false)
            }) {
                return Some(idx);
            }
        }
    }

    // 3. Exact install_directory match (non-empty) — only when titles also match so distinct games
    //    placed in a shared folder (e.g. ~/Games/Windows) are never merged into each other.
    if let Some(ref in_dir) = incoming.install_directory {
        let in_dir_trimmed = in_dir.trim();
        if !in_dir_trimmed.is_empty() {
            if let Some(idx) = existing_games.iter().position(|eg| {
                titles_match_for_relink(&eg.title, &incoming.title)
                    && eg
                        .install_directory
                        .as_deref()
                        .map(|d| !d.trim().is_empty() && d.trim().eq_ignore_ascii_case(in_dir_trimmed))
                        .unwrap_or(false)
            }) {
                return Some(idx);
            }
        }
    }

    // 4. Title match (prioritizing uninstalled local/manual/emulation entries, then richness & playtime)
    let mut candidates: Vec<usize> = existing_games
        .iter()
        .enumerate()
        .filter(|(_, eg)| eg.id != incoming.id && titles_match_for_relink(&eg.title, &incoming.title))
        .map(|(idx, _)| idx)
        .collect();

    if candidates.is_empty() {
        return None;
    }

    let incoming_is_emu = incoming.source.eq_ignore_ascii_case("Emulation")
        || incoming.id.starts_with("rom_")
        || incoming.emulator_id.is_some();

    candidates.sort_by(|&a_idx, &b_idx| {
        let a = &existing_games[a_idx];
        let b = &existing_games[b_idx];

        let score = |g: &Game| -> i64 {
            let mut s: i64 = 0;
            let src = g.source.trim().to_lowercase();
            let is_local_or_manual = src == "local"
                || src == "manual"
                || g.id.starts_with("local_")
                || g.id.starts_with("manual_")
                || g.id.starts_with("playnite_");
            let is_emu = src == "emulation"
                || src.contains("retro")
                || g.id.starts_with("rom_")
                || g.id.starts_with("ra_")
                || g.emulator_id.is_some();

            // Prefer matching source category (Emulation vs Local/Manual)
            if incoming_is_emu && is_emu {
                s += 10_000;
            } else if !incoming_is_emu && is_local_or_manual {
                s += 10_000;
            }

            // Prefer currently uninstalled entries waiting to be re-linked
            if !g.is_installed {
                s += 5_000;
            }

            // Prefer entries with rich metadata, artwork, and user progress
            if g.playtime_seconds > 0 {
                s += 2_000 + (g.playtime_seconds.min(1_000) as i64);
            }
            if g.cover_image.as_deref().map(|c| !c.trim().is_empty()).unwrap_or(false) {
                s += 500;
            }
            if g.background_image.as_deref().map(|c| !c.trim().is_empty()).unwrap_or(false) {
                s += 300;
            }
            if g.description.as_deref().map(|c| !c.trim().is_empty()).unwrap_or(false) {
                s += 300;
            }
            if g.notes.as_deref().map(|c| !c.trim().is_empty()).unwrap_or(false) {
                s += 300;
            }
            if g.user_rating.is_some() || g.is_favorite {
                s += 300;
            }
            s
        };

        score(b).cmp(&score(a))
    });

    candidates.first().copied()
}

/// Non-destructively merges an incoming local/manual/ROM game candidate into an existing database entry.
/// Preserves all existing metadata, artwork, playtime, completion status, ratings, notes, and IDs,
/// while updating installation paths and filling in any missing fields.
pub fn merge_incoming_into_existing_game(existing: &Game, incoming: &Game) -> Game {
    let mut merged = existing.clone();

    if let Some(ref exe) = incoming.executable_path {
        if !exe.trim().is_empty() {
            merged.executable_path = Some(exe.clone());
        }
    }
    if let Some(ref dir) = incoming.install_directory {
        if !dir.trim().is_empty() {
            merged.install_directory = Some(dir.clone());
        }
    }
    if let Some(ref args) = incoming.launch_arguments {
        if !args.trim().is_empty() {
            merged.launch_arguments = Some(args.clone());
        }
    }
    if let Some(size) = incoming.size_on_disk {
        if size > 0 {
            merged.size_on_disk = Some(size);
        }
    }
    if let Some(ref emu_id) = incoming.emulator_id {
        if !emu_id.trim().is_empty() {
            merged.emulator_id = Some(emu_id.clone());
        }
    }
    for plat in &incoming.platforms {
        if !plat.trim().is_empty() && !merged.platforms.iter().any(|p| p.eq_ignore_ascii_case(plat)) {
            merged.platforms.push(plat.clone());
        }
    }
    if !incoming.play_actions.is_empty() && merged.play_actions.is_empty() {
        merged.play_actions = incoming.play_actions.clone();
    }

    merged.is_installed = true;

    let is_empty_opt = |opt: &Option<String>| opt.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true);

    if is_empty_opt(&merged.cover_image) && !is_empty_opt(&incoming.cover_image) {
        merged.cover_image = incoming.cover_image.clone();
    }
    if is_empty_opt(&merged.background_image) && !is_empty_opt(&incoming.background_image) {
        merged.background_image = incoming.background_image.clone();
    }
    if is_empty_opt(&merged.logo_image) && !is_empty_opt(&incoming.logo_image) {
        merged.logo_image = incoming.logo_image.clone();
    }
    if is_empty_opt(&merged.icon_image) && !is_empty_opt(&incoming.icon_image) {
        merged.icon_image = incoming.icon_image.clone();
    }
    if is_empty_opt(&merged.developer) && !is_empty_opt(&incoming.developer) {
        merged.developer = incoming.developer.clone();
    }
    if is_empty_opt(&merged.publisher) && !is_empty_opt(&incoming.publisher) {
        merged.publisher = incoming.publisher.clone();
    }
    if is_empty_opt(&merged.description) && !is_empty_opt(&incoming.description) {
        merged.description = incoming.description.clone();
    }
    if is_empty_opt(&merged.release_date) && !is_empty_opt(&incoming.release_date) {
        merged.release_date = incoming.release_date.clone();
    }
    if is_empty_opt(&merged.notes) && !is_empty_opt(&incoming.notes) {
        merged.notes = incoming.notes.clone();
    }
    if is_empty_opt(&merged.series) && !is_empty_opt(&incoming.series) {
        merged.series = incoming.series.clone();
    }
    if is_empty_opt(&merged.age_rating) && !is_empty_opt(&incoming.age_rating) {
        merged.age_rating = incoming.age_rating.clone();
    }
    if is_empty_opt(&merged.region) && !is_empty_opt(&incoming.region) {
        merged.region = incoming.region.clone();
    }

    if merged.genres.is_empty() && !incoming.genres.is_empty() {
        merged.genres = incoming.genres.clone();
    }
    if merged.tags.is_empty() && !incoming.tags.is_empty() {
        merged.tags = incoming.tags.clone();
    }
    if merged.categories.is_empty() && !incoming.categories.is_empty() {
        merged.categories = incoming.categories.clone();
    }
    if merged.features.is_empty() && !incoming.features.is_empty() {
        merged.features = incoming.features.clone();
    }
    if merged.links.is_empty() && !incoming.links.is_empty() {
        merged.links = incoming.links.clone();
    }
    if merged.screenshots.is_empty() && !incoming.screenshots.is_empty() {
        merged.screenshots = incoming.screenshots.clone();
    }
    if merged.trailers.is_empty() && !incoming.trailers.is_empty() {
        merged.trailers = incoming.trailers.clone();
    }

    if merged.critic_score.is_none() && incoming.critic_score.is_some() {
        merged.critic_score = incoming.critic_score;
    }
    if merged.community_score.is_none() && incoming.community_score.is_some() {
        merged.community_score = incoming.community_score;
    }
    if merged.user_rating.is_none() && incoming.user_rating.is_some() {
        merged.user_rating = incoming.user_rating;
    }
    if merged.hltb_main.is_none() && incoming.hltb_main.is_some() {
        merged.hltb_main = incoming.hltb_main;
    }
    if merged.hltb_extra.is_none() && incoming.hltb_extra.is_some() {
        merged.hltb_extra = incoming.hltb_extra;
    }
    if merged.hltb_completionist.is_none() && incoming.hltb_completionist.is_some() {
        merged.hltb_completionist = incoming.hltb_completionist;
    }

    if incoming.playtime_seconds > merged.playtime_seconds {
        merged.playtime_seconds = incoming.playtime_seconds;
    }
    if incoming.is_favorite {
        merged.is_favorite = true;
    }

    merged.updated_at = Some(chrono::Utc::now().to_rfc3339());
    merged
}

#[tauri::command]
pub async fn get_games(state: State<'_, AppState>) -> Result<Vec<Game>, String> {
    sync_and_get_all_games_core(&state.db)
}

#[tauri::command]
pub async fn get_all_games(state: State<'_, AppState>) -> Result<Vec<Game>, String> {
    sync_and_get_all_games_core(&state.db)
}

#[tauri::command]
pub async fn get_games_page(
    limit: Option<usize>,
    offset: Option<usize>,
    include_heavy_fields: Option<bool>,
    state: State<'_, AppState>,
) -> Result<GamesPageResponse, String> {
    sync_and_get_games_page_core(
        &state.db,
        limit.unwrap_or(200),
        offset.unwrap_or(0),
        include_heavy_fields.unwrap_or(false),
    )
}

#[tauri::command]
pub async fn get_game_by_id(
    game_id: String,
    state: State<'_, AppState>,
) -> Result<Option<Game>, String> {
    state.db.get_game_by_id(&game_id)
}

pub fn is_strictly_newer_last_played(existing: Option<&str>, incoming: Option<&str>) -> bool {
    let clean_new = incoming
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("never") && *s != "0");
    let Some(new_str) = clean_new else {
        return false;
    };

    let clean_old = existing
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("never") && *s != "0");
    let Some(old_str) = clean_old else {
        return true;
    };

    match (
        cloud_sync::parse_last_played_epoch(old_str),
        cloud_sync::parse_last_played_epoch(new_str),
    ) {
        (Some(old_e), Some(new_e)) => new_e > old_e,
        (None, Some(_)) => true,
        (Some(_), None) => false,
        (None, None) => new_str > old_str,
    }
}

/// Applies remote/background playtime and `last_played` updates to an existing game record.
/// When `allow_external_flag` is true (e.g., RetroAchievements or uninstalled store games) and a
/// strictly newer session is observed, stamps `last_played_device_id = Some("external")`.
pub fn apply_remote_play_update(
    game: &mut Game,
    new_lp: Option<&str>,
    new_pt: Option<u64>,
    allow_external_flag: bool,
    current_device_id: &str,
) -> bool {
    let mut changed = false;
    let mut remote_activity_detected = false;

    if let Some(pt) = new_pt {
        if pt > game.playtime_seconds && pt > 0 {
            game.playtime_seconds = pt;
            game.play_count = Some(std::cmp::max(game.play_count.unwrap_or(0), 1));
            changed = true;
            if allow_external_flag {
                remote_activity_detected = true;
            }
        }
    }

    if let Some(lp_raw) = new_lp {
        let lp_trimmed = lp_raw.trim();
        if !lp_trimmed.is_empty() && !lp_trimmed.eq_ignore_ascii_case("never") && lp_trimmed != "0" {
            let strictly_newer =
                is_strictly_newer_last_played(game.last_played.as_deref(), Some(lp_trimmed));
            let merged_lp =
                cloud_sync::merge_last_played(game.last_played.as_deref(), Some(lp_trimmed));
            if merged_lp != game.last_played {
                game.last_played = merged_lp;
                changed = true;
            }
            if strictly_newer && allow_external_flag {
                remote_activity_detected = true;
            }
        }
    }

    if remote_activity_detected && allow_external_flag {
        if game.last_played_device_id.as_deref() != Some("external") {
            game.last_played_device_id = Some("external".to_string());
            changed = true;
        }
        game.played_on_other_device = true;
    } else {
        game.played_on_other_device = Database::is_other_device_id(
            game.last_played_device_id.as_deref(),
            current_device_id,
        );
    }

    changed
}

#[tauri::command]
pub fn clear_all_games(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_all_games()
}

pub fn save_game_core(mut game: Game, db: &Database) -> Result<Game, String> {
    let now_utc = chrono::Utc::now().to_rfc3339();
    let is_temp_id = game.id.starts_with("manual_")
        || game.id.starts_with("local_")
        || game.id.starts_with("rom_");

    let existing_games = db.get_all_games().unwrap_or_default();
    let existing_opt = existing_games.iter().find(|eg| eg.id == game.id);

    if is_temp_id && existing_opt.is_none() {
        if let Some(idx) = find_matching_existing_game_idx(&existing_games, &game) {
            let existing = &existing_games[idx];
            let mut merged = merge_incoming_into_existing_game(existing, &game);
            db.populate_other_device_flag(&mut merged);
            db.save_game_exact(&merged)?;
            return Ok(merged);
        }
    }

    let current_device_id = db.get_or_create_device_id().unwrap_or_default();
    if let Some(existing) = existing_opt {
        if game.last_played_device_id.is_none() {
            game.last_played_device_id = existing.last_played_device_id.clone();
        }
    }

    if !game.played_on_other_device
        && Database::is_other_device_id(game.last_played_device_id.as_deref(), &current_device_id)
    {
        game.last_played_device_id = Some(current_device_id.clone());
    }
    game.played_on_other_device = Database::is_other_device_id(
        game.last_played_device_id.as_deref(),
        &current_device_id,
    );

    game.updated_at = Some(now_utc);
    db.populate_other_device_flag(&mut game);
    db.save_game_exact(&game)?;
    Ok(game)
}

#[tauri::command]
pub fn save_game(game: Game, app_handle: AppHandle, state: State<'_, AppState>) -> Result<Game, String> {
    let saved = save_game_core(game, &state.db)?;
    let _ = app_handle.emit("game-updated", &saved);
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(saved)
}

#[tauri::command]
pub fn delete_game(app_handle: AppHandle, game_id: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.delete_game(&game_id)?;
    let _ = app_handle.emit("game-deleted", &game_id);
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(())
}

#[tauri::command]
pub fn toggle_favorite(game_id: String, state: State<'_, AppState>) -> Result<bool, String> {
    let res = state.db.toggle_favorite(&game_id)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(res)
}

#[tauri::command]
pub fn set_game_favorite(game_id: String, is_favorite: bool, state: State<'_, AppState>) -> Result<bool, String> {
    let res = state.db.set_favorite(&game_id, is_favorite)?;
    cloud_sync::spawn_background_export(state.db.clone());
    Ok(res)
}

#[tauri::command]
pub fn set_game_hidden(
    id: String,
    hidden: bool,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> Result<(), String> {
    let all = state.db.get_all_games()?;
    if let Some(mut game) = all.into_iter().find(|g| g.id == id) {
        game.is_hidden = hidden;
        game.updated_at = Some(chrono::Utc::now().to_rfc3339());
        state.db.save_game_exact(&game)?;
        let _ = app_handle.emit("game-updated", &game);
        cloud_sync::spawn_background_export(state.db.clone());
    }
    Ok(())
}

pub fn add_local_games_core(
    games: Vec<Game>,
    db: &Database,
    mut on_game_updated: impl FnMut(&Game),
) -> Result<usize, String> {
    let mut existing_games = db.get_all_games().unwrap_or_default();
    let count = games.len();

    for incoming in games {
        if let Some(idx) = find_matching_existing_game_idx(&existing_games, &incoming) {
            // Re-link to existing game! Keep existing id, user progress, artwork, ratings, tags, notes.
            let merged = merge_incoming_into_existing_game(&existing_games[idx], &incoming);
            let _ = db.save_game_exact(&merged);
            on_game_updated(&merged);
            existing_games[idx] = merged;
        } else {
            let mut new_game = incoming;
            new_game.is_installed = true;
            new_game.updated_at = Some(chrono::Utc::now().to_rfc3339());
            let _ = db.upsert_game(&new_game);
            on_game_updated(&new_game);
            existing_games.push(new_game);
        }
    }

    Ok(count)
}

#[tauri::command]
pub fn add_local_games(
    games: Vec<Game>,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, String> {
    add_local_games_core(games, &state.db, |g| {
        let _ = app_handle.emit("game-updated", g);
    })
}

#[derive(Debug, Clone, Serialize)]
pub struct FullRefreshProgress {
    pub current: usize,
    pub total: usize,
    pub phase: String,
    pub message: String,
    pub game_title: Option<String>,
}

#[tauri::command]
pub async fn full_refresh_library(
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, String> {
    let mut all = state.db.get_all_games()?;
    let total_games = all.len();
    if total_games == 0 {
        return Ok(0);
    }

    // Phase 1: Playtime & Last Played Sync
    let _ = app_handle.emit("full-refresh-progress", FullRefreshProgress {
        current: 0,
        total: total_games,
        phase: "playtimes".to_string(),
        message: "Synchronizing playtimes and last played across library...".to_string(),
        game_title: None,
    });

    // Steam play history from localconfig.vdf
    let steam_history = if let Some(steam_dir) = SteamScanner::find_steam_install_dir() {
        SteamScanner::get_user_play_history(&steam_dir)
    } else {
        std::collections::HashMap::new()
    };

    // Epic playtimes from library-service and last_played from local launcher config
    let epic_integration = state.db.get_integration("epic").unwrap_or_default();
    let epic_playtimes = if epic_integration.is_authenticated {
        if let (Some(aid), Some(token)) = (epic_integration.account_id.as_deref(), epic_integration.access_token.as_deref()) {
            EpicScanner::fetch_playtime(aid, token).await.unwrap_or_default()
        } else {
            std::collections::HashMap::new()
        }
    } else {
        std::collections::HashMap::new()
    };
    let epic_last_played = EpicScanner::get_user_last_played();

    // Update playtimes & last played in DB
    for game in &mut all {
        let source_lower = game.source.to_lowercase();
        let mut changed = false;

        if source_lower == "steam" {
            if let Some(ref appid) = game.source_id {
                if let Some((pt, lp)) = steam_history.get(appid) {
                    if *pt > 0 && *pt != game.playtime_seconds {
                        game.playtime_seconds = *pt;
                        game.play_count = Some(1);
                        changed = true;
                    }
                    if lp.is_some() && *lp != game.last_played {
                        game.last_played = lp.clone();
                        changed = true;
                    }
                }
            }
        } else if source_lower == "epic" {
            if let Some(ref app_name) = game.source_id {
                if let Some(pt) = epic_playtimes.get(app_name).or_else(|| epic_playtimes.get(&app_name.to_lowercase())) {
                    if *pt > 0 && *pt != game.playtime_seconds {
                        game.playtime_seconds = *pt;
                        game.play_count = Some(1);
                        changed = true;
                    }
                }
                let lp = epic_last_played.get(app_name)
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
                    if game.last_played.as_deref() != Some(found_lp) {
                        game.last_played = Some(found_lp.clone());
                        changed = true;
                    }
                }
            }
        }

        if changed {
            let _ = state.db.upsert_game(game);
            let _ = app_handle.emit("game-updated", &game);
        }
    }

    // Phase 2: Metadata & HLTB enrichment across all games (installed & uninstalled)
    let mut refreshed_count = 0;
    for (idx, game) in all.iter_mut().enumerate() {
        let _ = app_handle.emit("full-refresh-progress", FullRefreshProgress {
            current: idx + 1,
            total: total_games,
            phase: "metadata".to_string(),
            message: format!("Refreshed metadata for {}", game.title),
            game_title: Some(game.title.clone()),
        });

        let previous_title = game.title.clone();
        let mut modified = false;
        let source_lower = game.source.to_lowercase();
        let needs_meta = game.description.is_none() || game.tags.is_empty() || game.genres.is_empty() || game.cover_image.is_none() || game.background_image.is_none();
        let needs_hltb = game.hltb_main.is_none();

        if needs_meta {
            if source_lower == "steam" {
                if let Some(ref appid) = game.source_id {
                    if let Ok(meta) = SteamMetadataFetcher::fetch_metadata_for_appid(appid).await {
                        SteamMetadataFetcher::apply_metadata(game, meta);
                        modified = true;
                    }
                }
            } else if source_lower == "epic" {
                if let Ok(meta) = EpicMetadataFetcher::fetch_metadata_by_title(&game.title).await {
                    if game.cover_image.is_none() { game.cover_image = meta.cover_image; modified = true; }
                    if game.background_image.is_none() { game.background_image = meta.background_image; modified = true; }
                    if game.description.is_none() && meta.description.is_some() { game.description = meta.description; modified = true; }
                    if game.developer.is_none() && meta.developer.is_some() { game.developer = meta.developer; modified = true; }
                    if game.publisher.is_none() && meta.publisher.is_some() { game.publisher = meta.publisher; modified = true; }
                    if game.release_date.is_none() && meta.release_date.is_some() { game.release_date = meta.release_date; modified = true; }
                    if game.tags.is_empty() && !meta.tags.is_empty() { game.tags = meta.tags; modified = true; }
                    if game.genres.is_empty() && !meta.genres.is_empty() { game.genres = meta.genres; modified = true; }
                }

                // If Epic game still lacks rich description or genres, fallback to Steam store search
                if game.description.is_none() || game.genres.is_empty() {
                    if let Some(steam_appid) = SteamMetadataFetcher::search_appid_by_title(&game.title).await {
                        if let Ok(steam_meta) = SteamMetadataFetcher::fetch_metadata_for_appid(&steam_appid).await {
                            SteamMetadataFetcher::apply_metadata(game, steam_meta);
                            game.title = previous_title.clone();
                            modified = true;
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
                modified = true;
            }
        }

        let needs_scores = game.critic_score.is_none() || game.community_score.is_none();
        if needs_scores {
            let scores = ScoreEnrichmentEngine::resolve_scores_for_game(
                &game.title,
                &game.source,
                game.source_id.as_deref(),
            ).await;

            if game.critic_score.is_none() && scores.critic_score.is_some() {
                game.critic_score = scores.critic_score;
                modified = true;
            }
            if game.community_score.is_none() && scores.community_score.is_some() {
                game.community_score = scores.community_score;
                modified = true;
            }
        }

        if modified {
            if game.title != previous_title {
                let _ = state.db.save_game_exact(game);
            } else {
                let _ = state.db.upsert_game(game);
            }
            let _ = app_handle.emit("game-updated", &game);
            refreshed_count += 1;
            tokio::time::sleep(std::time::Duration::from_millis(60)).await;
        }
    }

    let _ = app_handle.emit("full-refresh-progress", FullRefreshProgress {
        current: total_games,
        total: total_games,
        phase: "completed".to_string(),
        message: format!("Full library refresh completed! {} games updated.", refreshed_count),
        game_title: None,
    });

    Ok(refreshed_count)
}

/// Extracts the latest YYYY-MM-DD unlock date from a list of unlocked achievements
pub fn extract_latest_unlock_date(achs: &[Achievement]) -> Option<String> {
    achs.iter()
        .filter(|a| a.is_unlocked)
        .filter_map(|a| a.unlock_time.as_deref())
        .filter_map(|ut| {
            if ut.len() >= 10 && ut.as_bytes()[4] == b'-' && ut.as_bytes()[7] == b'-' {
                Some(ut[..10].to_string())
            } else {
                None
            }
        })
        .max()
}
