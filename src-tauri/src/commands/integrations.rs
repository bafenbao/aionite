//! integrations domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

use super::emulator::{apply_igdb_meta};
use super::library::{apply_remote_play_update, is_strictly_newer_last_played};

#[tauri::command]
pub fn get_steam_integration(state: State<'_, AppState>) -> Result<LibraryIntegration, String> {
    state.db.get_integration("steam")
}

#[tauri::command]
pub fn save_steam_integration(integration: LibraryIntegration, state: State<'_, AppState>) -> Result<(), String> {
    state.db.save_integration(&integration)
}

#[tauri::command]
pub async fn authenticate_steam_account(
    id_or_vanity: String,
    state: State<'_, AppState>,
) -> Result<LibraryIntegration, String> {
    let mut integration = state.db.get_integration("steam").unwrap_or_default();
    let (steamid64, username, avatar_url) = SteamScanner::fetch_steam_profile(&id_or_vanity).await?;

    integration.is_authenticated = true;
    integration.account_id = Some(steamid64);
    integration.username = Some(username);
    integration.avatar_url = if avatar_url.is_empty() { None } else { Some(avatar_url) };

    state.db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub fn logout_steam(state: State<'_, AppState>) -> Result<LibraryIntegration, String> {
    let mut integration = state.db.get_integration("steam").unwrap_or_default();
    integration.is_authenticated = false;
    integration.account_id = None;
    integration.username = None;
    integration.avatar_url = None;
    state.db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub async fn open_steam_login_window(app_handle: AppHandle) -> Result<(), String> {
    if let Some(existing) = app_handle.get_webview_window("steam_login") {
        let _ = existing.set_focus();
        return Ok(());
    }

    let url: Url = "https://steamcommunity.com/login/home/?goto=".parse().map_err(|e| format!("{:?}", e))?;
    let app_handle_clone = app_handle.clone();

    WebviewWindowBuilder::new(
        &app_handle,
        "steam_login",
        WebviewUrl::External(url),
    )
    .title("Sign In to Steam")
    .inner_size(800.0, 640.0)
    .center()
    .resizable(true)
    .on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();
        if url_str.contains("steamcommunity.com/id/") || url_str.contains("steamcommunity.com/profiles/") {
            let extracted = if let Some(pos) = url_str.find("steamcommunity.com/profiles/") {
                let rest = &url_str[pos + "steamcommunity.com/profiles/".len()..];
                rest.split('/').next().unwrap_or("").to_string()
            } else if let Some(pos) = url_str.find("steamcommunity.com/id/") {
                let rest = &url_str[pos + "steamcommunity.com/id/".len()..];
                rest.split('/').next().unwrap_or("").to_string()
            } else {
                String::new()
            };

            if !extracted.is_empty() {
                let _ = app_handle_clone.emit("steam-login-detected", extracted);
                if let Some(w) = app_handle_clone.get_webview_window("steam_login") {
                    let _ = w.close();
                }
            }
        }
        true
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub fn get_epic_integration(state: State<'_, AppState>) -> Result<LibraryIntegration, String> {
    state.db.get_integration("epic")
}

#[tauri::command]
pub fn save_epic_integration(integration: LibraryIntegration, state: State<'_, AppState>) -> Result<(), String> {
    state.db.save_integration(&integration)
}

#[tauri::command]
pub async fn open_epic_login_window(app_handle: AppHandle) -> Result<(), String> {
    if let Some(existing) = app_handle.get_webview_window("epic_login") {
        let _ = existing.set_focus();
        return Ok(());
    }

    let url: Url = "https://www.epicgames.com/id/login?redirectUrl=https%3A%2F%2Fwww.epicgames.com%2Fid%2Fapi%2Fredirect%3FclientId%3D34a02cf8f4414e29b15921876da36f9a%26responseType%3Dcode"
        .parse()
        .map_err(|e| format!("{:?}", e))?;
    let app_handle_clone = app_handle.clone();

    let init_script = r#"
        (function() {
            function check() {
                try {
                    const text = document.body ? (document.body.innerText || document.body.textContent) : "";
                    if (text && (text.includes("authorizationCode") || text.includes("exchangeCode") || text.includes("sid"))) {
                        const parsed = JSON.parse(text);
                        const code = parsed.authorizationCode || parsed.exchangeCode;
                        if (code && typeof code === 'string' && code.length >= 20) {
                            window.location.href = "https://localhost/openplay_auth?code=" + encodeURIComponent(code);
                        }
                    }
                } catch (e) {}
            }
            setInterval(check, 300);
            window.addEventListener("DOMContentLoaded", check);
        })();
    "#;

    WebviewWindowBuilder::new(
        &app_handle,
        "epic_login",
        WebviewUrl::External(url),
    )
    .title("Sign In to Epic Games")
    .inner_size(800.0, 680.0)
    .center()
    .resizable(true)
    .initialization_script(init_script)
    .on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();
        if url_str.contains("code=") {
            if let Some(pos) = url_str.find("code=") {
                let code_part = &url_str[pos + 5..];
                let code = code_part.split('&').next().unwrap_or("").to_string();
                if !code.is_empty() && code.len() >= 20 {
                    let _ = app_handle_clone.emit("epic-code-detected", code);
                    if let Some(w) = app_handle_clone.get_webview_window("epic_login") {
                        let _ = w.close();
                    }
                    return false;
                }
            }
        }
        true
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn authenticate_epic_code(
    code: String,
    state: State<'_, AppState>,
) -> Result<LibraryIntegration, String> {
    let mut integration = state.db.get_integration("epic").unwrap_or_default();
    let auth = EpicScanner::exchange_code_for_token(code.trim()).await?;

    integration.provider = "epic".to_string();
    integration.account_id = Some(auth.account_id);
    integration.username = Some(auth.display_name);
    integration.is_authenticated = true;
    integration.access_token = Some(auth.access_token);
    integration.refresh_token = auth.refresh_token;

    state.db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub fn logout_epic(state: State<'_, AppState>) -> Result<LibraryIntegration, String> {
    let mut integration = state.db.get_integration("epic").unwrap_or_default();
    integration.is_authenticated = false;
    integration.account_id = None;
    integration.username = None;
    integration.avatar_url = None;
    integration.access_token = None;
    integration.refresh_token = None;
    state.db.save_integration(&integration)?;
    Ok(integration)
}

/// Preserves provenance on full provider scans and flags existing uninstalled games that gained
/// newer remote activity since the previous scan (never flags initial inserts).
pub fn preserve_and_detect_scanned_provenance(
    incoming: &mut Game,
    existing_map: &std::collections::HashMap<String, Game>,
    current_device_id: &str,
) {
    let Some(existing) = existing_map.get(&incoming.id) else {
        return;
    };

    incoming.last_played_device_id = existing.last_played_device_id.clone();

    let is_remote_uninstalled = !existing.is_installed && !incoming.is_installed;
    let pt_advanced = incoming.playtime_seconds > existing.playtime_seconds;
    let lp_advanced = is_strictly_newer_last_played(
        existing.last_played.as_deref(),
        incoming.last_played.as_deref(),
    );

    if is_remote_uninstalled && (pt_advanced || lp_advanced) {
        incoming.last_played_device_id = Some("external".to_string());
    }

    incoming.last_played = cloud_sync::merge_last_played(
        existing.last_played.as_deref(),
        incoming.last_played.as_deref(),
    );
    incoming.played_on_other_device = Database::is_other_device_id(
        incoming.last_played_device_id.as_deref(),
        current_device_id,
    );
}

#[tauri::command]
pub async fn scan_epic_library(state: State<'_, AppState>) -> Result<ScanResult, String> {
    scan_epic_library_core(&state.db).await
}

pub async fn scan_epic_library_core(db: &Arc<Database>) -> Result<ScanResult, String> {
    let integration = db.get_integration("epic").unwrap_or_default();

    // 0. Query live playtime map from Epic cloud if authenticated and sync_playtime is enabled
    let playtime_map = if integration.is_authenticated && integration.sync_playtime {
        if let (Some(ref acc_id), Some(ref token)) = (&integration.account_id, &integration.access_token) {
            EpicScanner::fetch_playtime(acc_id, token).await.unwrap_or_default()
        } else {
            std::collections::HashMap::new()
        }
    } else {
        std::collections::HashMap::new()
    };

    // 1. Scan installed games from local disk manifests
    let installed_games = EpicScanner::scan_installed_games()?;
    let existing_map: std::collections::HashMap<String, Game> = db
        .get_all_games()
        .unwrap_or_default()
        .into_iter()
        .map(|g| (g.id.clone(), g))
        .collect();
    let current_device_id = db.get_or_create_device_id().unwrap_or_default();
    let mut installed_app_names = std::collections::HashSet::new();
    let installed_count = installed_games.len();
    let mut uninstalled_count = 0;
    let last_played_map = EpicScanner::get_user_last_played();

    for mut game in installed_games {
        if let Some(ref aname) = game.source_id {
            installed_app_names.insert(aname.clone());
            if let Some(&pt) = playtime_map.get(aname).or_else(|| playtime_map.get(&aname.to_lowercase())) {
                game.playtime_seconds = pt;
            }
            if game.last_played.is_none() {
                game.last_played = last_played_map.get(aname)
                    .or_else(|| last_played_map.get(&aname.to_lowercase()))
                    .cloned();
            }
        }

        // Enrich with metadata if missing cover or description
        if game.cover_image.is_none() || game.description.is_none() {
            if let Ok(meta) = EpicMetadataFetcher::fetch_metadata_by_title(&game.title).await {
                if game.cover_image.is_none() {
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

        let _ = db.upsert_game(&game);
    }

    // 2. If authenticated and import_uninstalled is true, query owned cloud library
    if integration.is_authenticated && integration.import_uninstalled {
        let mut access_token = integration.access_token.clone().unwrap_or_default();

        let owned_result = EpicScanner::fetch_owned_library(&access_token).await;
        let owned_games = match owned_result {
            Ok(list) => list,
            Err(_) => {
                if let Some(ref rtoken) = integration.refresh_token {
                    if let Ok(new_auth) = EpicScanner::refresh_access_token(rtoken).await {
                        let mut updated = integration.clone();
                        updated.access_token = Some(new_auth.access_token.clone());
                        updated.refresh_token = new_auth.refresh_token;
                        let _ = db.save_integration(&updated);
                        access_token = new_auth.access_token;
                        EpicScanner::fetch_owned_library(&access_token).await.unwrap_or_default()
                    } else {
                        Vec::new()
                    }
                } else {
                    Vec::new()
                }
            }
        };

        for owned in owned_games {
            if !installed_app_names.contains(&owned.app_name) {
                let playtime = playtime_map.get(&owned.app_name)
                    .or_else(|| playtime_map.get(&owned.app_name.to_lowercase()))
                    .copied()
                    .unwrap_or(0);

                let uninstalled_game = Game {
                    id: format!("epic_{}", owned.app_name),
                    title: owned.title.clone(),
                    sorting_title: None,
                    source: "Epic".to_string(),
                    source_id: Some(owned.app_name.clone()),
                    install_directory: None,
                    executable_path: None,
                    launch_arguments: None,
                    is_installed: false,
                    is_favorite: false,
                    cover_image: owned.cover_image,
                    background_image: owned.background_image,
                    logo_image: None,
                    icon_image: None,
                    developer: owned.developer,
                    publisher: None,
                    release_date: owned.release_date,
                    genres: owned.genres,
                    features: Vec::new(),
                    platforms: vec!["Windows".to_string()],
                    community_score: None,
                    user_rating: None,
                    playtime_seconds: playtime,
                    last_played: last_played_map.get(&owned.app_name)
                        .or_else(|| last_played_map.get(&owned.app_name.to_lowercase()))
                        .or_else(|| last_played_map.get(&owned.catalog_item_id))
                        .or_else(|| last_played_map.get(&owned.namespace))
                        .cloned(),
                    date_added: Some(chrono::Local::now().format("%Y-%m-%d").to_string()),
                    completion_status: None,
                    description: owned.description,
                    notes: if !owned.namespace.is_empty() {
                        Some(format!("namespace:{};item_id:{}", owned.namespace, owned.catalog_item_id))
                    } else {
                        None
                    },
                    links: {
                        let slug = owned.title.chars().filter(|c| c.is_alphanumeric() || c.is_whitespace() || *c == '-').collect::<String>().split_whitespace().collect::<Vec<&str>>().join("-").to_lowercase();
                        vec![
                            crate::models::GameLink {
                                title: "Epic Games Store".to_string(),
                                url: format!("https://store.epicgames.com/p/{}", slug),
                            }
                        ]
                    },
                    screenshots: Vec::new(),
                    size_on_disk: None,
                    trailers: Vec::new(),
                    age_rating: None,
                    critic_score: None,
                    series: None,
                    hltb_main: None,
                    hltb_extra: None,
                    hltb_completionist: None,
                    tags: Vec::new(),
                    categories: Vec::new(),
                    region: None,
                    play_count: if playtime > 0 { Some(1) } else { Some(0) },
                    is_hidden: false,
                    play_actions: Vec::new(),
                    ..Default::default()
                };

                let mut uninstalled_game = uninstalled_game;
                preserve_and_detect_scanned_provenance(
                    &mut uninstalled_game,
                    &existing_map,
                    &current_device_id,
                );
                let _ = db.upsert_game(&uninstalled_game);
                uninstalled_count += 1;
            }
        }
    }

    let mut updated_integration = db.get_integration("epic").unwrap_or(integration);
    updated_integration.last_sync = Some(chrono::Local::now().format("%Y-%m-%d %H:%M").to_string());
    let _ = db.save_integration(&updated_integration);

    Ok(ScanResult {
        count: installed_count + uninstalled_count,
        installed: installed_count,
        uninstalled: uninstalled_count,
    })
}

#[derive(serde::Serialize)]
pub struct ScanResult {
    pub count: usize,
    pub installed: usize,
    pub uninstalled: usize,
}

#[tauri::command]
pub async fn scan_steam_library(state: State<'_, AppState>) -> Result<ScanResult, String> {
    scan_steam_library_core(&state.db).await
}

pub async fn scan_steam_library_core(db: &Arc<Database>) -> Result<ScanResult, String> {
    let integration = db.get_integration("steam").unwrap_or_default();

    let existing_map: std::collections::HashMap<String, Game> = db
        .get_all_games()
        .unwrap_or_default()
        .into_iter()
        .map(|g| (g.id.clone(), g))
        .collect();
    let current_device_id = db.get_or_create_device_id().unwrap_or_default();

    // 1. Scan installed games from local disk
    let installed_games = SteamScanner::scan_installed_games()?;
    let mut installed_ids = std::collections::HashSet::new();
    let installed_count = installed_games.len();
    let mut uninstalled_count = 0;

    for mut game in installed_games {
        if let Some(ref aid) = game.source_id {
            installed_ids.insert(aid.clone());
        }
        preserve_and_detect_scanned_provenance(
            &mut game,
            &existing_map,
            &current_device_id,
        );
        let _ = db.upsert_game(&game);
    }

    // 2. If uninstalled games enabled, scan uninstalled games from localconfig history
    if integration.import_uninstalled {
        if let Some(steam_dir) = SteamScanner::find_steam_install_dir() {
            let uninstalled_games = SteamScanner::scan_uninstalled_from_localconfig(&steam_dir, &installed_ids).await;
            for mut uninstalled in uninstalled_games {
                preserve_and_detect_scanned_provenance(
                    &mut uninstalled,
                    &existing_map,
                    &current_device_id,
                );
                let _ = db.upsert_game(&uninstalled);
                uninstalled_count += 1;
            }
        }
    }

    let mut updated_integration = integration;
    updated_integration.last_sync = Some(chrono::Local::now().format("%Y-%m-%d %H:%M").to_string());
    let _ = db.save_integration(&updated_integration);

    Ok(ScanResult {
        count: installed_count + uninstalled_count,
        installed: installed_count,
        uninstalled: uninstalled_count,
    })
}

#[tauri::command]
pub fn get_provider_integration(provider: String, state: State<'_, AppState>) -> Result<LibraryIntegration, String> {
    state.db.get_integration(&provider)
}

#[tauri::command]
pub fn save_provider_integration(integration: LibraryIntegration, state: State<'_, AppState>) -> Result<(), String> {
    state.db.save_integration(&integration)
}

#[tauri::command]
pub fn logout_provider(provider: String, state: State<'_, AppState>) -> Result<LibraryIntegration, String> {
    let mut integration = state.db.get_integration(&provider).unwrap_or_default();
    integration.provider = provider;
    integration.is_authenticated = false;
    integration.account_id = None;
    integration.username = None;
    integration.avatar_url = None;
    integration.access_token = None;
    integration.refresh_token = None;
    state.db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub async fn open_gog_login_window(app_handle: AppHandle) -> Result<(), String> {
    if let Some(existing) = app_handle.get_webview_window("gog_login") {
        let _ = existing.set_focus();
        return Ok(());
    }

    let url: Url = "https://auth.gog.com/auth?client_id=46899977096215655&redirect_uri=https%3A%2F%2Fembed.gog.com%2Fon_login_success%3Forigin%3Dclient&response_type=code&layout=client2"
        .parse()
        .map_err(|e| format!("{:?}", e))?;
    let app_handle_clone = app_handle.clone();

    WebviewWindowBuilder::new(
        &app_handle,
        "gog_login",
        WebviewUrl::External(url),
    )
    .title("Sign In to GOG Galaxy")
    .inner_size(760.0, 660.0)
    .center()
    .resizable(true)
    .on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();
        if url_str.contains("code=") {
            if let Some(pos) = url_str.find("code=") {
                let code_part = &url_str[pos + 5..];
                let code = code_part.split('&').next().unwrap_or("").to_string();
                if !code.is_empty() {
                    let _ = app_handle_clone.emit("gog-code-detected", code);
                    if let Some(w) = app_handle_clone.get_webview_window("gog_login") {
                        let _ = w.close();
                    }
                    return false;
                }
            }
        }
        true
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

pub async fn authenticate_gog_code_core(
    db: &Database,
    code: &str,
) -> Result<LibraryIntegration, String> {
    let mut integration = db.get_integration("gog").unwrap_or_default();
    let clean_code = if let Some(pos) = code.find("code=") {
        let rest = &code[pos + 5..];
        rest.split('&').next().unwrap_or(code.trim()).to_string()
    } else {
        code.trim().to_string()
    };

    let auth = GogScanner::exchange_code_for_token(&clean_code).await?;

    integration.provider = "gog".to_string();
    integration.account_id = Some(auth.account_id);
    integration.username = Some(auth.display_name);
    integration.avatar_url = auth.avatar_url;
    integration.is_authenticated = true;
    integration.access_token = Some(auth.access_token);
    integration.refresh_token = auth.refresh_token;

    db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub async fn authenticate_gog_code(
    code: String,
    state: State<'_, AppState>,
) -> Result<LibraryIntegration, String> {
    authenticate_gog_code_core(&state.db, &code).await
}

#[tauri::command]
pub async fn open_xbox_login_window(app_handle: AppHandle) -> Result<(), String> {
    if let Some(existing) = app_handle.get_webview_window("xbox_login") {
        let _ = existing.set_focus();
        return Ok(());
    }

    let url: Url = "https://login.live.com/oauth20_authorize.srf?client_id=38cd2fa8-66fd-4760-afb2-405eb65d5b0c&response_type=code&approval_prompt=auto&scope=Xboxlive.signin%20Xboxlive.offline_access&redirect_uri=https://login.live.com/oauth20_desktop.srf"
        .parse()
        .map_err(|e| format!("{:?}", e))?;
    let app_handle_clone = app_handle.clone();

    let init_script = r#"
        (function() {
            function checkUrl() {
                try {
                    const href = window.location.href || "";
                    const hash = window.location.hash || "";
                    const combined = href + "&" + hash;
                    if (combined.includes("code=")) {
                        const match = combined.match(/[?&]code=([^&]+)/);
                        if (match && match[1]) {
                            window.location.href = "https://localhost/openplay_xbox_auth?code=" + match[1];
                        }
                    } else if (combined.includes("access_token=")) {
                        const match = combined.match(/access_token=([^&]+)/);
                        if (match && match[1]) {
                            window.location.href = "https://localhost/openplay_xbox_auth?access_token=" + match[1];
                        }
                    }
                } catch (e) {}
            }
            setInterval(checkUrl, 250);
            window.addEventListener("DOMContentLoaded", checkUrl);
        })();
    "#;

    WebviewWindowBuilder::new(
        &app_handle,
        "xbox_login",
        WebviewUrl::External(url),
    )
    .title("Sign In to Xbox Live")
    .inner_size(760.0, 680.0)
    .center()
    .resizable(true)
    .initialization_script(init_script)
    .on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();
        if url_str.contains("code=") {
            if let Some(pos) = url_str.find("code=") {
                let code_part = &url_str[pos + "code=".len()..];
                let code = code_part.split('&').next().unwrap_or("").to_string();
                if !code.is_empty() {
                    let decoded = scanner::providers::url_decode(&code);
                    let _ = app_handle_clone.emit("xbox-token-detected", decoded);
                    if let Some(w) = app_handle_clone.get_webview_window("xbox_login") {
                        let _ = w.close();
                    }
                    return false;
                }
            }
        } else if url_str.contains("access_token=") {
            if let Some(pos) = url_str.find("access_token=") {
                let token_part = &url_str[pos + "access_token=".len()..];
                let token = token_part.split('&').next().unwrap_or("").to_string();
                if !token.is_empty() {
                    let decoded = scanner::providers::url_decode(&token);
                    let _ = app_handle_clone.emit("xbox-token-detected", decoded);
                    if let Some(w) = app_handle_clone.get_webview_window("xbox_login") {
                        let _ = w.close();
                    }
                    return false;
                }
            }
        }
        true
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

pub async fn authenticate_xbox_token_core(
    db: &Database,
    token: &str,
) -> Result<LibraryIntegration, String> {
    let mut integration = db.get_integration("xbox").unwrap_or_default();
    let clean_token = if let Some(pos) = token.find("code=") {
        let rest = &token[pos + "code=".len()..];
        let raw = rest.split('&').next().unwrap_or(token.trim());
        scanner::providers::url_decode(raw)
    } else if let Some(pos) = token.find("access_token=") {
        let rest = &token[pos + "access_token=".len()..];
        let raw = rest.split('&').next().unwrap_or(token.trim());
        scanner::providers::url_decode(raw)
    } else {
        token.trim().to_string()
    };

    let auth = XboxScanner::authenticate_with_ms_token(&clean_token).await?;

    integration.provider = "xbox".to_string();
    integration.account_id = Some(auth.account_id);
    integration.username = Some(auth.display_name);
    integration.avatar_url = auth.avatar_url;
    integration.is_authenticated = true;
    integration.access_token = Some(auth.access_token);
    integration.refresh_token = auth.refresh_token.or(Some(clean_token));

    db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub async fn authenticate_xbox_token(
    token: String,
    state: State<'_, AppState>,
) -> Result<LibraryIntegration, String> {
    authenticate_xbox_token_core(&state.db, &token).await
}

#[tauri::command]
pub async fn open_battlenet_login_window(app_handle: AppHandle) -> Result<(), String> {
    if let Some(existing) = app_handle.get_webview_window("battlenet_login") {
        let _ = existing.set_focus();
        return Ok(());
    }

    let url: Url = "https://account.battle.net/overview"
        .parse()
        .map_err(|e| format!("{:?}", e))?;
    let app_handle_clone = app_handle.clone();

    let init_script = r#"
        (function() {
            let captured = false;
            async function checkBnet() {
                if (captured) return;
                try {
                    const host = window.location.hostname || "";
                    const path = window.location.pathname || "";
                    if (host.includes("account.battle.net") && !path.includes("login")) {
                        const r1 = await fetch("https://account.battle.net/api/games-and-subs", {
                            headers: { "Accept": "application/json" },
                            credentials: "include"
                        });
                        if (!r1.ok) return;
                        const gamesAndSubs = await r1.json();
                        if (!gamesAndSubs || !Array.isArray(gamesAndSubs.gameAccounts)) return;

                        let classicGames = [];
                        try {
                            const r2 = await fetch("https://account.battle.net/api/classic-games", {
                                headers: { "Accept": "application/json" },
                                credentials: "include"
                            });
                            if (r2.ok) {
                                const cj = await r2.json();
                                if (cj && Array.isArray(cj.classicGames)) {
                                    classicGames = cj.classicGames;
                                }
                            }
                        } catch (e) {}

                        let battleTag = "Battle.net User";
                        try {
                            const r3 = await fetch("https://account.battle.net/api/overview", {
                                headers: { "Accept": "application/json" },
                                credentials: "include"
                            });
                            if (r3.ok) {
                                const oj = await r3.json();
                                battleTag = (oj && oj.accountDetails && (oj.accountDetails.battleTag || oj.accountDetails.email)) || battleTag;
                            }
                        } catch (e) {}

                        captured = true;
                        const payload = JSON.stringify({
                            battleTag: battleTag,
                            gameAccounts: gamesAndSubs.gameAccounts,
                            classicGames: classicGames
                        });
                        window.location.href = "https://localhost/openplay_bnet_auth?payload=" + encodeURIComponent(payload);
                    }
                } catch (e) {}
            }
            setInterval(checkBnet, 600);
            window.addEventListener("DOMContentLoaded", checkBnet);
        })();
    "#;

    WebviewWindowBuilder::new(
        &app_handle,
        "battlenet_login",
        WebviewUrl::External(url),
    )
    .title("Sign In to Battle.net")
    .inner_size(800.0, 680.0)
    .center()
    .resizable(true)
    .initialization_script(init_script)
    .on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();
        if url_str.contains("openplay_bnet_auth?payload=") {
            if let Some(pos) = url_str.find("payload=") {
                let raw = &url_str[pos + "payload=".len()..];
                let encoded = raw.split('&').next().unwrap_or("");
                if !encoded.is_empty() {
                    let decoded = scanner::providers::url_decode(encoded);
                    let _ = app_handle_clone.emit("battlenet-payload-detected", decoded);
                    if let Some(w) = app_handle_clone.get_webview_window("battlenet_login") {
                        let _ = w.close();
                    }
                    return false;
                }
            }
        }
        true
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

pub async fn authenticate_battlenet_payload_core(
    db: &Database,
    payload: &str,
) -> Result<LibraryIntegration, String> {
    let mut integration = db.get_integration("battlenet").unwrap_or_default();
    let val: serde_json::Value = serde_json::from_str(payload)
        .map_err(|e| format!("Invalid Battle.net JSON payload: {}", e))?;

    let battle_tag = val["battleTag"]
        .as_str()
        .unwrap_or("Battle.net Account")
        .to_string();

    integration.provider = "battlenet".to_string();
    integration.account_id = Some(battle_tag.clone());
    integration.username = Some(battle_tag);
    integration.is_authenticated = true;
    integration.access_token = Some(payload.to_string());

    db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub async fn authenticate_battlenet_payload(
    payload: String,
    state: State<'_, AppState>,
) -> Result<LibraryIntegration, String> {
    authenticate_battlenet_payload_core(&state.db, &payload).await
}

#[tauri::command]
pub async fn open_ea_login_window(app_handle: AppHandle) -> Result<(), String> {
    if let Some(existing) = app_handle.get_webview_window("ea_login") {
        let _ = existing.set_focus();
        return Ok(());
    }

    let url: Url = "https://www.ea.com/login"
        .parse()
        .map_err(|e| format!("{:?}", e))?;
    let app_handle_clone = app_handle.clone();

    let init_script = r#"
        (function() {
            let captured = false;
            async function checkEa() {
                if (captured) return;
                try {
                    const href = window.location.href || "";
                    if (href.includes("access_token=")) {
                        const m = href.match(/access_token=([^&]+)/);
                        if (m && m[1]) {
                            captured = true;
                            window.location.href = "https://localhost/openplay_ea_auth?access_token=" + m[1];
                            return;
                        }
                    }
                    const host = window.location.hostname || "";
                    if (host.endsWith("ea.com") && !href.includes("signin.ea.com") && !href.includes("/login")) {
                        const r = await fetch("https://accounts.ea.com/connect/auth?client_id=ORIGIN_JS_SDK&response_type=token&redirect_uri=nucleus:rest&prompt=none", {
                            credentials: "include"
                        });
                        if (r.ok) {
                            const j = await r.json();
                            if (j && j.access_token) {
                                captured = true;
                                window.location.href = "https://localhost/openplay_ea_auth?access_token=" + encodeURIComponent(j.access_token);
                            }
                        }
                    }
                } catch (e) {}
            }
            setInterval(checkEa, 700);
            window.addEventListener("DOMContentLoaded", checkEa);
        })();
    "#;

    WebviewWindowBuilder::new(
        &app_handle,
        "ea_login",
        WebviewUrl::External(url),
    )
    .title("Sign In to EA Account")
    .inner_size(780.0, 680.0)
    .center()
    .resizable(true)
    .initialization_script(init_script)
    .on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();
        if url_str.contains("access_token=") {
            if let Some(pos) = url_str.find("access_token=") {
                let raw = &url_str[pos + "access_token=".len()..];
                let tok = raw.split('&').next().unwrap_or("");
                if !tok.is_empty() {
                    let decoded = scanner::providers::url_decode(tok);
                    let _ = app_handle_clone.emit("ea-token-detected", decoded);
                    if let Some(w) = app_handle_clone.get_webview_window("ea_login") {
                        let _ = w.close();
                    }
                    return false;
                }
            }
        }
        true
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

pub async fn authenticate_ea_token_core(
    db: &Database,
    token: &str,
) -> Result<LibraryIntegration, String> {
    let mut integration = db.get_integration("ea").unwrap_or_default();
    let clean_token = if token.trim().starts_with('{') {
        if let Ok(j) = serde_json::from_str::<serde_json::Value>(token.trim()) {
            j["access_token"].as_str().unwrap_or(token.trim()).to_string()
        } else {
            token.trim().to_string()
        }
    } else if let Some(pos) = token.find("access_token=") {
        let rest = &token[pos + "access_token=".len()..];
        let raw = rest.split('&').next().unwrap_or(token.trim());
        scanner::providers::url_decode(raw)
    } else {
        token.trim().to_string()
    };

    let auth = EaScanner::authenticate_with_token(&clean_token).await?;

    integration.provider = "ea".to_string();
    integration.account_id = Some(auth.account_id);
    integration.username = Some(auth.display_name);
    integration.is_authenticated = true;
    integration.access_token = Some(auth.access_token);

    db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub async fn authenticate_ea_token(
    token: String,
    state: State<'_, AppState>,
) -> Result<LibraryIntegration, String> {
    authenticate_ea_token_core(&state.db, &token).await
}

#[tauri::command]
pub async fn open_ubisoft_login_window(app_handle: AppHandle) -> Result<(), String> {
    if let Some(existing) = app_handle.get_webview_window("ubisoft_login") {
        let _ = existing.set_focus();
        return Ok(());
    }

    // Official Ubisoft Connect WebAuth portal URL with dark theme and redirect callback
    let url: Url = "https://connect.ubisoft.com/login?appId=74e71609-1ddf-47da-9073-71ac3aa8c90c&lang=en-US&nextUrl=https:%2F%2Fconnect.ubisoft.com%2Fready"
        .parse()
        .map_err(|e| format!("{:?}", e))?;
    let app_handle_clone = app_handle.clone();

    let init_script = r#"
        (function() {
            let captured = false;

            function extractAndSend(ticket, userId, name) {
                if (captured || !ticket) return;
                captured = true;
                const payload = JSON.stringify({
                    ticket: ticket,
                    userId: userId || "ubisoft_user",
                    name: name || "Ubisoft User"
                });
                window.location.href = "https://localhost/openplay_ubi_auth?payload=" + encodeURIComponent(payload);
            }

            function checkStorage() {
                if (captured) return;
                try {
                    for (const storage of [window.localStorage, window.sessionStorage]) {
                        if (!storage) continue;
                        const direct = storage.getItem("PRODloginData") || storage.getItem("loginData") || storage.getItem("PRODrememberMeToken");
                        if (direct) {
                            try {
                                const parsed = JSON.parse(direct);
                                const t = parsed.ticket || parsed.rememberMeTicket;
                                if (t) {
                                    extractAndSend(t, parsed.userId || parsed.profileId, parsed.nameOnPlatform || parsed.username);
                                    return;
                                }
                            } catch (_) {}
                        }

                        for (let i = 0; i < storage.length; i++) {
                            const k = storage.key(i);
                            const v = storage.getItem(k);
                            if (v && (v.includes('"ticket"') || v.includes('"rememberMeTicket"'))) {
                                try {
                                    const parsed = JSON.parse(v);
                                    const t = parsed.ticket || parsed.rememberMeTicket;
                                    if (t) {
                                        extractAndSend(t, parsed.userId || parsed.profileId, parsed.nameOnPlatform || parsed.username);
                                        return;
                                    }
                                } catch (_) {}
                            }
                        }
                    }
                } catch (e) {}
            }

            function checkUrl() {
                if (captured) return;
                try {
                    const href = window.location.href;
                    if (href.includes("rememberMeTicket=") || href.includes("ticket=")) {
                        const urlObj = new URL(href);
                        const hashClean = (urlObj.hash || "").replace(/^#/, "");
                        const hashParams = new URLSearchParams(hashClean);
                        const searchParams = urlObj.searchParams;

                        const ticket = searchParams.get("rememberMeTicket")
                            || hashParams.get("rememberMeTicket")
                            || searchParams.get("ticket")
                            || hashParams.get("ticket");

                        if (ticket) {
                            const userId = searchParams.get("userId")
                                || hashParams.get("userId")
                                || searchParams.get("profileId")
                                || hashParams.get("profileId");
                            const name = searchParams.get("username")
                                || hashParams.get("username")
                                || searchParams.get("name")
                                || hashParams.get("name");

                            extractAndSend(ticket, userId, name);
                            return;
                        }
                    }
                } catch (e) {}
            }

            function runChecks() {
                checkUrl();
                checkStorage();
            }

            setInterval(runChecks, 400);
            window.addEventListener("DOMContentLoaded", runChecks);
            window.addEventListener("load", runChecks);
        })();
    "#;

    WebviewWindowBuilder::new(
        &app_handle,
        "ubisoft_login",
        WebviewUrl::External(url),
    )
    .title("Sign In to Ubisoft Connect")
    .inner_size(480.0, 700.0)
    .center()
    .resizable(true)
    .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
    .initialization_script(init_script)
    .on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();

        // 1. Intercepted via local redirect scheme from init_script
        if url_str.contains("openplay_ubi_auth?payload=") {
            if let Some(pos) = url_str.find("payload=") {
                let raw = &url_str[pos + "payload=".len()..];
                let encoded = raw.split('&').next().unwrap_or("");
                if !encoded.is_empty() {
                    let decoded = scanner::providers::url_decode(encoded);
                    let _ = app_handle_clone.emit("ubisoft-ticket-detected", decoded);
                    if let Some(w) = app_handle_clone.get_webview_window("ubisoft_login") {
                        let _ = w.close();
                    }
                    return false;
                }
            }
        }

        // 2. Intercepted directly from URL parameters or hash upon redirect
        if url_str.contains("rememberMeTicket=") || (url_str.contains("/ready") && url_str.contains("ticket=")) {
            let find_val = |key: &str| -> Option<String> {
                let pattern = format!("{}=", key);
                if let Some(idx) = url_str.find(&pattern) {
                    let slice = &url_str[idx + pattern.len()..];
                    let val = slice.split(|c| c == '&' || c == '#' || c == ' ').next().unwrap_or("");
                    if !val.is_empty() {
                        return Some(scanner::providers::url_decode(val));
                    }
                }
                None
            };

            let ticket = find_val("rememberMeTicket").or_else(|| find_val("ticket"));
            if let Some(t) = ticket {
                let user_id = find_val("userId")
                    .or_else(|| find_val("profileId"))
                    .unwrap_or_else(|| "ubisoft_user".to_string());
                let name = find_val("username")
                    .or_else(|| find_val("name"))
                    .unwrap_or_else(|| "Ubisoft User".to_string());
                let payload = serde_json::json!({
                    "ticket": t,
                    "userId": user_id,
                    "name": name,
                }).to_string();
                let _ = app_handle_clone.emit("ubisoft-ticket-detected", payload);
                if let Some(w) = app_handle_clone.get_webview_window("ubisoft_login") {
                    let _ = w.close();
                }
                return false;
            }
        }

        true
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

pub async fn authenticate_ubisoft_ticket_core(
    db: &Database,
    payload: &str,
) -> Result<LibraryIntegration, String> {
    let mut integration = db.get_integration("ubisoft").unwrap_or_default();
    let (ticket, user_id, username) = if payload.trim().starts_with('{') {
        let j: serde_json::Value = serde_json::from_str(payload.trim()).map_err(|e| e.to_string())?;
        (
            j["ticket"]
                .as_str()
                .or_else(|| j["rememberMeTicket"].as_str())
                .unwrap_or("")
                .to_string(),
            j["userId"]
                .as_str()
                .or_else(|| j["profileId"].as_str())
                .unwrap_or("ubisoft_user")
                .to_string(),
            j["name"]
                .as_str()
                .or_else(|| j["username"].as_str())
                .unwrap_or("Ubisoft User")
                .to_string(),
        )
    } else {
        (
            payload.trim().to_string(),
            "ubisoft_user".to_string(),
            "Ubisoft User".to_string(),
        )
    };

    if ticket.is_empty() {
        return Err("Missing Ubisoft authentication ticket".to_string());
    }

    integration.provider = "ubisoft".to_string();
    integration.account_id = Some(user_id);
    integration.username = Some(username);
    integration.is_authenticated = true;
    integration.access_token = Some(ticket);

    db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub async fn authenticate_ubisoft_ticket(
    payload: String,
    state: State<'_, AppState>,
) -> Result<LibraryIntegration, String> {
    authenticate_ubisoft_ticket_core(&state.db, &payload).await
}

#[tauri::command]
pub async fn open_amazon_login_window(app_handle: AppHandle) -> Result<(), String> {
    if let Some(existing) = app_handle.get_webview_window("amazon_login") {
        let _ = existing.set_focus();
        return Ok(());
    }

    let (login_url, _, _, _) = AmazonScanner::build_login_params();
    let url: Url = login_url.parse().map_err(|e| format!("{:?}", e))?;
    let app_handle_clone = app_handle.clone();

    WebviewWindowBuilder::new(
        &app_handle,
        "amazon_login",
        WebviewUrl::External(url),
    )
    .title("Sign In to Amazon Games")
    .inner_size(760.0, 680.0)
    .center()
    .resizable(true)
    .user_agent("Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) @amzn/aga-electron-platform/1.0.0 Chrome/78.0.3904.130 Electron/7.1.9 Safari/537.36")
    .on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();
        if url_str.contains("openid.oa2.authorization_code=") {
            if let Some(pos) = url_str.find("openid.oa2.authorization_code=") {
                let raw = &url_str[pos + "openid.oa2.authorization_code=".len()..];
                let code = raw.split('&').next().unwrap_or("").to_string();
                if !code.is_empty() {
                    let decoded = scanner::providers::url_decode(&code);
                    let _ = app_handle_clone.emit("amazon-code-detected", decoded);
                    if let Some(w) = app_handle_clone.get_webview_window("amazon_login") {
                        let _ = w.close();
                    }
                    return false;
                }
            }
        }
        true
    })
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

pub async fn authenticate_amazon_code_core(
    db: &Database,
    code: &str,
) -> Result<LibraryIntegration, String> {
    let mut integration = db.get_integration("amazon").unwrap_or_default();
    let clean_code = if let Some(pos) = code.find("openid.oa2.authorization_code=") {
        let rest = &code[pos + "openid.oa2.authorization_code=".len()..];
        let raw = rest.split('&').next().unwrap_or(code.trim());
        scanner::providers::url_decode(raw)
    } else {
        code.trim().to_string()
    };

    let auth = AmazonScanner::exchange_code_for_token(&clean_code).await?;

    integration.provider = "amazon".to_string();
    integration.account_id = Some(auth.account_id);
    integration.username = Some(auth.display_name);
    integration.is_authenticated = true;
    integration.access_token = Some(auth.access_token);
    integration.refresh_token = auth.refresh_token;

    db.save_integration(&integration)?;
    Ok(integration)
}

#[tauri::command]
pub async fn authenticate_amazon_code(
    code: String,
    state: State<'_, AppState>,
) -> Result<LibraryIntegration, String> {
    authenticate_amazon_code_core(&state.db, &code).await
}

pub async fn enrich_scanned_provider_game(
    game: &mut Game,
    igdb_creds: &Option<(String, String)>,
) {
    let current_status = game.completion_status.as_deref().unwrap_or("Auto");
    if game.playtime_seconds > 0 && (current_status == "Auto" || current_status == "Not Played") {
        game.completion_status = Some("Played".to_string());
    }

    if let Some((ref cid, ref csec)) = igdb_creds {
        if game.cover_image.is_none() || game.description.is_none() || game.background_image.is_none() {
            if let Ok(meta) = metadata::igdb::IgdbFetcher::fetch_metadata(
                cid,
                csec,
                &game.title,
                Some(&["PC (Microsoft Windows)".to_string()]),
            )
            .await
            {
                apply_igdb_meta(game, meta);
            }
        }
    }

    if game.cover_image.is_none() || game.description.is_none() {
        if let Ok(meta) = EpicMetadataFetcher::fetch_metadata_by_title(&game.title).await {
            if game.cover_image.is_none() {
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

    if game.hltb_main.is_none() {
        if let Some(hltb) = HltbFetcher::fetch_hltb(&game.title).await {
            game.hltb_main = Some(hltb.main_story_hours);
            game.hltb_extra = Some(hltb.main_extra_hours);
            game.hltb_completionist = Some(hltb.completionist_hours);
        }
    }

    if game.critic_score.is_none() || game.community_score.is_none() {
        let scores = ScoreEnrichmentEngine::resolve_scores_for_game(
            &game.title,
            &game.source,
            game.source_id.as_deref(),
        )
        .await;

        if game.critic_score.is_none() && scores.critic_score.is_some() {
            game.critic_score = scores.critic_score;
        }
        if game.community_score.is_none() && scores.community_score.is_some() {
            game.community_score = scores.community_score;
        }
    }
}

#[tauri::command]
pub async fn scan_provider_library(
    provider: String,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<ScanResult, String> {
    scan_provider_library_core(&provider, Some(&app_handle), &state.db).await
}

pub async fn scan_provider_library_core(
    provider: &str,
    app_handle: Option<&AppHandle>,
    db: &Arc<Database>,
) -> Result<ScanResult, String> {
    let prov = provider.to_lowercase();
    if prov == "steam" {
        return scan_steam_library_core(db).await;
    }
    if prov == "epic" {
        return scan_epic_library_core(db).await;
    }

    let integration = db.get_integration(&prov).unwrap_or_default();
    let app_cfg = db.get_app_config().unwrap_or_default();
    let igdb_creds = match (app_cfg.igdb_client_id, app_cfg.igdb_client_secret) {
        (Some(cid), Some(sec)) if !cid.trim().is_empty() && !sec.trim().is_empty() => {
            Some((cid.trim().to_string(), sec.trim().to_string()))
        }
        _ => None,
    };

    let mut installed_games: Vec<Game> = Vec::new();
    let mut uninstalled_games: Vec<Game> = Vec::new();

    match prov.as_str() {
        "gog" => {
            if integration.import_installed {
                installed_games = GogScanner::scan_installed_games()?;
            }
            let installed_ids: std::collections::HashSet<String> = installed_games
                .iter()
                .filter_map(|g| g.source_id.clone())
                .collect();

            if integration.is_authenticated {
                let mut token = integration.access_token.clone().unwrap_or_default();
                let uname = integration.username.as_deref();
                let uid = integration.account_id.as_deref();

                // Also merge cloud stats into installed games if authenticated
                if let (Some(u), Some(id)) = (uname, uid) {
                    let (cloud_pt, cloud_lp) = GogScanner::fetch_cloud_stats(u, id, &token).await;
                    for g in &mut installed_games {
                        if let Some(ref sid) = g.source_id {
                            if let Some(&cpt) = cloud_pt.get(sid) {
                                if cpt > g.playtime_seconds {
                                    g.playtime_seconds = cpt;
                                }
                            }
                            if g.last_played.is_none() {
                                g.last_played = cloud_lp.get(sid).cloned();
                            }
                        }
                    }
                }

                if integration.import_uninstalled {
                    let owned_res = GogScanner::fetch_owned_games(&token, uname, uid).await;
                    let all_owned = match owned_res {
                        Ok(list) => list,
                        Err(_) => {
                            if let Some(ref rtok) = integration.refresh_token {
                                if let Ok(new_auth) = GogScanner::refresh_access_token(rtok).await {
                                    let mut upd = integration.clone();
                                    upd.access_token = Some(new_auth.access_token.clone());
                                    upd.refresh_token = new_auth.refresh_token;
                                    let _ = db.save_integration(&upd);
                                    token = new_auth.access_token;
                                    GogScanner::fetch_owned_games(&token, uname, uid).await.unwrap_or_default()
                                } else {
                                    Vec::new()
                                }
                            } else {
                                Vec::new()
                            }
                        }
                    };
                    uninstalled_games = all_owned
                        .into_iter()
                        .filter(|g| {
                            g.source_id
                                .as_ref()
                                .map(|id| !installed_ids.contains(id))
                                .unwrap_or(true)
                        })
                        .collect();
                }
            }
        }
        "xbox" => {
            if integration.import_installed {
                installed_games = XboxScanner::scan_installed_games()?;
            }
            if integration.is_authenticated {
                let mut xuid = integration.account_id.clone().unwrap_or_default();
                let mut auth_header = integration.access_token.clone().unwrap_or_default();

                let mut cloud_res = XboxScanner::fetch_cloud_library(&xuid, &auth_header).await;
                if cloud_res.is_err() {
                    if let Some(ref rtok) = integration.refresh_token {
                        if let Ok(new_auth) = XboxScanner::refresh_xbox_auth(rtok).await {
                            let mut upd = integration.clone();
                            upd.account_id = Some(new_auth.account_id.clone());
                            upd.access_token = Some(new_auth.access_token.clone());
                            if new_auth.refresh_token.is_some() {
                                upd.refresh_token = new_auth.refresh_token;
                            }
                            let _ = db.save_integration(&upd);
                            xuid = new_auth.account_id;
                            auth_header = new_auth.access_token;
                            cloud_res = XboxScanner::fetch_cloud_library(&xuid, &auth_header).await;
                        }
                    }
                }

                if let Ok(cloud) = cloud_res {
                    // Merge cloud playtime & last_played into installed Xbox games by title match
                    for inst in &mut installed_games {
                        if let Some(cg) = cloud.iter().find(|c| c.title.eq_ignore_ascii_case(&inst.title)) {
                            if cg.playtime_seconds > inst.playtime_seconds {
                                inst.playtime_seconds = cg.playtime_seconds;
                            }
                            if inst.last_played.is_none() && cg.last_played.is_some() {
                                inst.last_played = cg.last_played.clone();
                            }
                            if inst.cover_image.is_none() && cg.cover_image.is_some() {
                                inst.cover_image = cg.cover_image.clone();
                            }
                            if inst.description.is_none() && cg.description.is_some() {
                                inst.description = cg.description.clone();
                            }
                        }
                    }

                    if integration.import_uninstalled {
                        let installed_titles: std::collections::HashSet<String> = installed_games
                            .iter()
                            .map(|g| g.title.to_lowercase())
                            .collect();
                        uninstalled_games = cloud
                            .into_iter()
                            .filter(|g| !installed_titles.contains(&g.title.to_lowercase()))
                            .collect();
                    }
                }
            }
        }
        "battlenet" => {
            if integration.import_installed {
                installed_games = BattleNetScanner::scan_installed_games()?;
            }
            if integration.is_authenticated && integration.import_uninstalled {
                if let Some(ref payload) = integration.access_token {
                    if let Ok(cloud) = BattleNetScanner::parse_cloud_games_json(payload) {
                        let installed_codes: std::collections::HashSet<String> = installed_games
                            .iter()
                            .filter_map(|g| g.source_id.clone())
                            .collect();
                        let installed_titles: std::collections::HashSet<String> = installed_games
                            .iter()
                            .map(|g| g.title.to_lowercase())
                            .collect();
                        uninstalled_games = cloud
                            .into_iter()
                            .filter(|g| {
                                let code_ok = g.source_id.as_ref().map(|c| !installed_codes.contains(c)).unwrap_or(true);
                                code_ok && !installed_titles.contains(&g.title.to_lowercase())
                            })
                            .collect();
                    }
                }
            }
        }
        "ea" => {
            if integration.import_installed {
                installed_games = EaScanner::scan_installed_games()?;
            }
            if integration.is_authenticated {
                if let (Some(ref pid), Some(ref token)) = (&integration.account_id, &integration.access_token) {
                    if let Ok(cloud) = EaScanner::fetch_cloud_library(pid, token).await {
                        // Merge cloud playtime & last_played into installed EA games, or promote cloud games detected as installed via installCheckOverride!
                        for cg in cloud {
                            if let Some(inst) = installed_games.iter_mut().find(|i| {
                                i.source_id == cg.source_id || i.title.eq_ignore_ascii_case(&cg.title)
                            }) {
                                if cg.playtime_seconds > inst.playtime_seconds {
                                    inst.playtime_seconds = cg.playtime_seconds;
                                }
                                if inst.last_played.is_none() && cg.last_played.is_some() {
                                    inst.last_played = cg.last_played.clone();
                                }
                                if inst.cover_image.is_none() && cg.cover_image.is_some() {
                                    inst.cover_image = cg.cover_image.clone();
                                }
                                if cg.source_id.is_some() {
                                    inst.source_id = cg.source_id.clone();
                                }
                            } else if cg.is_installed {
                                if integration.import_installed {
                                    installed_games.push(cg);
                                }
                            } else if integration.import_uninstalled {
                                uninstalled_games.push(cg);
                            }
                        }
                    }
                }
            }
        }
        "ubisoft" => {
            if integration.import_installed {
                installed_games = UbisoftScanner::scan_installed_games()?;
            }
            let installed_ids: std::collections::HashSet<String> = installed_games
                .iter()
                .filter_map(|g| g.source_id.clone())
                .collect();

            if integration.is_authenticated {
                if let Some(ref ticket) = integration.access_token {
                    if let Ok(cloud) = UbisoftScanner::fetch_cloud_library(ticket).await {
                        for inst in &mut installed_games {
                            if let Some(cg) = cloud.iter().find(|c| c.title.eq_ignore_ascii_case(&inst.title)) {
                                if cg.playtime_seconds > inst.playtime_seconds {
                                    inst.playtime_seconds = cg.playtime_seconds;
                                }
                                if inst.last_played.is_none() && cg.last_played.is_some() {
                                    inst.last_played = cg.last_played.clone();
                                }
                                if inst.cover_image.is_none() && cg.cover_image.is_some() {
                                    inst.cover_image = cg.cover_image.clone();
                                }
                            }
                        }

                        if integration.import_uninstalled {
                            let installed_titles: std::collections::HashSet<String> = installed_games
                                .iter()
                                .map(|g| g.title.to_lowercase())
                                .collect();
                            uninstalled_games = cloud
                                .into_iter()
                                .filter(|g| !installed_titles.contains(&g.title.to_lowercase()))
                                .collect();
                        }
                    }
                }
            }

            if integration.import_uninstalled && uninstalled_games.is_empty() {
                uninstalled_games = UbisoftScanner::scan_local_configurations_owned(&installed_ids);
            }
        }
        "riot" => {
            if integration.import_installed {
                installed_games = RiotScanner::scan_installed_games()?;
            }
            if integration.import_uninstalled {
                let installed_ids: std::collections::HashSet<String> = installed_games
                    .iter()
                    .filter_map(|g| g.source_id.clone())
                    .collect();
                uninstalled_games = RiotScanner::get_uninstalled_catalog(&installed_ids);
            }
        }
        "amazon" => {
            let local_all = AmazonScanner::scan_installed_games()?;
            if integration.import_installed {
                installed_games = local_all.iter().filter(|g| g.is_installed).cloned().collect();
            }
            let installed_titles: std::collections::HashSet<String> = installed_games
                .iter()
                .map(|g| g.title.to_lowercase())
                .collect();

            if integration.import_uninstalled {
                if integration.is_authenticated {
                    if let Some(ref token) = integration.access_token {
                        if let Ok(cloud) = AmazonScanner::fetch_cloud_library(token).await {
                            uninstalled_games = cloud
                                .into_iter()
                                .filter(|g| !installed_titles.contains(&g.title.to_lowercase()))
                                .collect();
                        }
                    }
                }
                if uninstalled_games.is_empty() {
                    uninstalled_games = local_all
                        .into_iter()
                        .filter(|g| !g.is_installed && !installed_titles.contains(&g.title.to_lowercase()))
                        .collect();
                }
            }
        }
        "googleplay" => {
            if integration.import_installed {
                installed_games = GooglePlayScanner::scan_installed_games()?;
            }
        }
        "roblox" => {
            if integration.import_installed {
                installed_games = RobloxScanner::scan_installed_games()?;
            }
        }
        _ => return Err(format!("Unsupported provider: {}", provider)),
    }

    let installed_count = installed_games.len();
    let uninstalled_count = uninstalled_games.len();
    let existing_map: std::collections::HashMap<String, Game> = db
        .get_all_games()
        .unwrap_or_default()
        .into_iter()
        .map(|g| (g.id.clone(), g))
        .collect();
    let current_device_id = db.get_or_create_device_id().unwrap_or_default();

    let needs_enrichment = |existing: Option<&Game>| -> bool {
        match existing {
            None => true,
            Some(eg) => {
                eg.cover_image.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true)
                    || eg.description.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true)
                    || eg.background_image.as_deref().map(|s| s.trim().is_empty()).unwrap_or(true)
            }
        }
    };

    for mut game in installed_games {
        if needs_enrichment(existing_map.get(&game.id)) {
            enrich_scanned_provider_game(&mut game, &igdb_creds).await;
        }
        preserve_and_detect_scanned_provenance(
            &mut game,
            &existing_map,
            &current_device_id,
        );
        let _ = db.upsert_game(&game);
        if let Some(app) = app_handle {
            let emitted = db.get_game_by_id(&game.id).ok().flatten().unwrap_or(game);
            let _ = app.emit("game-updated", &emitted);
        }
    }

    for mut game in uninstalled_games {
        if needs_enrichment(existing_map.get(&game.id)) {
            enrich_scanned_provider_game(&mut game, &igdb_creds).await;
        }
        preserve_and_detect_scanned_provenance(
            &mut game,
            &existing_map,
            &current_device_id,
        );
        let _ = db.upsert_game(&game);
        if let Some(app) = app_handle {
            let emitted = db.get_game_by_id(&game.id).ok().flatten().unwrap_or(game);
            let _ = app.emit("game-updated", &emitted);
        }
    }

    let mut updated_integration = db.get_integration(&prov).unwrap_or(integration);
    updated_integration.provider = prov;
    updated_integration.last_sync = Some(chrono::Local::now().format("%Y-%m-%d %H:%M").to_string());
    let _ = db.save_integration(&updated_integration);

    Ok(ScanResult {
        count: installed_count + uninstalled_count,
        installed: installed_count,
        uninstalled: uninstalled_count,
    })
}

#[tauri::command]
pub async fn sync_all_libraries(
    playtime_only: Option<bool>,
    app_handle: AppHandle,
    state: State<'_, AppState>,
) -> Result<ScanResult, String> {
    sync_all_libraries_core(Some(&app_handle), &state.db, playtime_only.unwrap_or(false)).await
}

pub async fn sync_all_libraries_core(
    app_handle: Option<&AppHandle>,
    db: &Arc<Database>,
    playtime_only: bool,
) -> Result<ScanResult, String> {
    // 1. Gaming-aware guard: if any game launched via OpenPlay is running, pause/defer immediately
    let sink = app_handle.map(|a| crate::launcher::LauncherEventSink::Tauri(a.clone()));
    let running = GameLauncher::get_running_games(sink.as_ref(), Some(db));
    if !running.is_empty() {
        eprintln!("[BackgroundSync] Deferred: active game process running: {:?}", running);
        return Ok(ScanResult { count: 0, installed: 0, uninstalled: 0 });
    }

    if let Some(app) = app_handle {
        let _ = app.emit("library-sync-started", serde_json::json!({ "playtime_only": playtime_only }));
    }

    if playtime_only {
        // Fast periodic playtime/recency sync (only updates timestamps, zero disk/metadata overhead)
        let mut total_updated = 0usize;
        let current_device_id = db.get_or_create_device_id().unwrap_or_default();

        // A. Steam: read localconfig.vdf in milliseconds
        if let Some(steam_dir) = SteamScanner::find_steam_install_dir() {
            let history = SteamScanner::get_user_play_history(&steam_dir);
            if let Ok(mut all_games) = db.get_all_games() {
                for g in &mut all_games {
                    if g.source.eq_ignore_ascii_case("steam") {
                        if let Some(ref sid) = g.source_id {
                            if let Some((pt, lp)) = history.get(sid) {
                                let allow_ext = !g.is_installed;
                                if apply_remote_play_update(
                                    g,
                                    lp.as_deref(),
                                    Some(*pt),
                                    allow_ext,
                                    &current_device_id,
                                ) {
                                    let _ = db.upsert_game(g);
                                    if let Some(app) = app_handle {
                                        let _ = app.emit("game-updated", &g);
                                    }
                                    total_updated += 1;
                                }
                            }
                        }
                    }
                }
            }
        }

        // B. Epic: fetch live cloud playtimes if authenticated
        let epic_int = db.get_integration("epic").unwrap_or_default();
        if epic_int.is_authenticated && epic_int.sync_playtime {
            if let (Some(aid), Some(tok)) = (epic_int.account_id.as_deref(), epic_int.access_token.as_deref()) {
                if let Ok(pts) = EpicScanner::fetch_playtime(aid, tok).await {
                    let last_played_map = EpicScanner::get_user_last_played();
                    if let Ok(mut all_games) = db.get_all_games() {
                        for g in &mut all_games {
                            if g.source.eq_ignore_ascii_case("epic") {
                                if let Some(ref sid) = g.source_id {
                                    let pt_opt = pts.get(sid).or_else(|| pts.get(&sid.to_lowercase())).copied();
                                    let lp_opt = last_played_map
                                        .get(sid)
                                        .or_else(|| last_played_map.get(&sid.to_lowercase()))
                                        .map(|s| s.as_str());
                                    let allow_ext = !g.is_installed;
                                    if apply_remote_play_update(
                                        g,
                                        lp_opt,
                                        pt_opt,
                                        allow_ext,
                                        &current_device_id,
                                    ) {
                                        let _ = db.upsert_game(g);
                                        if let Some(app) = app_handle {
                                            let _ = app.emit("game-updated", &g);
                                        }
                                        total_updated += 1;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // C. GOG: fetch cloud stats if authenticated
        let gog_int = db.get_integration("gog").unwrap_or_default();
        if gog_int.is_authenticated {
            if let (Some(u), Some(id), Some(tok)) = (gog_int.username.as_deref(), gog_int.account_id.as_deref(), gog_int.access_token.as_deref()) {
                let (cloud_pt, cloud_lp) = GogScanner::fetch_cloud_stats(u, id, tok).await;
                if let Ok(mut all_games) = db.get_all_games() {
                    for g in &mut all_games {
                        if g.source.eq_ignore_ascii_case("gog") {
                            if let Some(ref sid) = g.source_id {
                                let pt_opt = cloud_pt.get(sid).copied();
                                let lp_opt = cloud_lp.get(sid).map(|s| s.as_str());
                                let allow_ext = !g.is_installed;
                                if apply_remote_play_update(
                                    g,
                                    lp_opt,
                                    pt_opt,
                                    allow_ext,
                                    &current_device_id,
                                ) {
                                    let _ = db.upsert_game(g);
                                    if let Some(app) = app_handle {
                                        let _ = app.emit("game-updated", &g);
                                    }
                                    total_updated += 1;
                                }
                            }
                        }
                    }
                }
            }
        }

        // D. Xbox: fetch cloud stats if authenticated
        let xbox_int = db.get_integration("xbox").unwrap_or_default();
        if xbox_int.is_authenticated {
            if let (Some(xuid), Some(tok)) = (xbox_int.account_id.as_deref(), xbox_int.access_token.as_deref()) {
                if let Ok(cloud) = XboxScanner::fetch_cloud_library(xuid, tok).await {
                    if let Ok(mut all_games) = db.get_all_games() {
                        for g in &mut all_games {
                            if g.source.eq_ignore_ascii_case("xbox") {
                                if let Some(cg) = cloud.iter().find(|c| c.title.eq_ignore_ascii_case(&g.title)) {
                                    let allow_ext = !g.is_installed;
                                    if apply_remote_play_update(
                                        g,
                                        cg.last_played.as_deref(),
                                        Some(cg.playtime_seconds),
                                        allow_ext,
                                        &current_device_id,
                                    ) {
                                        let _ = db.upsert_game(g);
                                        if let Some(app) = app_handle {
                                            let _ = app.emit("game-updated", &g);
                                        }
                                        total_updated += 1;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if let Some(app) = app_handle {
            let _ = app.emit("library-sync-complete", serde_json::json!({
                "playtime_only": true,
                "updated": total_updated
            }));
        }

        return Ok(ScanResult {
            count: total_updated,
            installed: total_updated,
            uninstalled: 0,
        });
    }

    // Full Library Scan (on startup or manual refresh across all providers)
    let providers = ["steam", "epic", "gog", "xbox", "battlenet", "ea", "ubisoft", "riot", "amazon"];
    let mut total_res = ScanResult { count: 0, installed: 0, uninstalled: 0 };

    for p in providers {
        // Gaming guard check before each provider
        let sink = app_handle.map(|a| crate::launcher::LauncherEventSink::Tauri(a.clone()));
        let running = GameLauncher::get_running_games(sink.as_ref(), Some(db));
        if !running.is_empty() {
            eprintln!("[BackgroundSync] Aborting remaining sync: game launched ({:?})", running);
            break;
        }

        match scan_provider_library_core(p, app_handle, db).await {
            Ok(res) => {
                total_res.count += res.count;
                total_res.installed += res.installed;
                total_res.uninstalled += res.uninstalled;
            }
            Err(e) => {
                // Silent logging, never interrupt the user
                eprintln!("[BackgroundSync] Notice while scanning provider '{}': {}", p, e);
            }
        }
    }

    if let Some(app) = app_handle {
        let _ = app.emit("library-sync-complete", serde_json::json!({
            "playtime_only": false,
            "count": total_res.count,
            "installed": total_res.installed,
            "uninstalled": total_res.uninstalled
        }));
    }

    Ok(total_res)
}

/// Returns (Option<account_id>, Option<access_token>) ensuring the Epic OAuth token is valid and fresh
pub async fn ensure_fresh_epic_auth(db: &Database) -> (Option<String>, Option<String>) {
    let integration = db.get_integration("epic").unwrap_or_default();
    if !integration.is_authenticated {
        return (None, None);
    }
    let acc_id = match integration.account_id.clone() {
        Some(id) if !id.is_empty() => id,
        _ => return (None, None),
    };
    let token = integration.access_token.clone().unwrap_or_default();

    // Verify token validity by testing playtime endpoint
    match EpicScanner::fetch_playtime(&acc_id, &token).await {
        Ok(_) => (Some(acc_id), Some(token)),
        Err(_) => {
            if let Some(ref rtoken) = integration.refresh_token {
                if let Ok(new_auth) = EpicScanner::refresh_access_token(rtoken).await {
                    let mut updated = integration.clone();
                    updated.access_token = Some(new_auth.access_token.clone());
                    if new_auth.refresh_token.is_some() {
                        updated.refresh_token = new_auth.refresh_token;
                    }
                    let _ = db.save_integration(&updated);
                    return (Some(acc_id), Some(new_auth.access_token));
                }
            }
            (Some(acc_id), Some(token))
        }
    }
}

/// Fetches Epic cloud playtimes, transparently refreshing expired OAuth tokens if refresh_token is saved
pub async fn fetch_epic_playtimes_fresh(db: &Database) -> std::collections::HashMap<String, u64> {
    let integration = db.get_integration("epic").unwrap_or_default();
    if !integration.is_authenticated || !integration.sync_playtime {
        return std::collections::HashMap::new();
    }
    let (acc_id, token) = ensure_fresh_epic_auth(db).await;
    match (acc_id, token) {
        (Some(aid), Some(tok)) => EpicScanner::fetch_playtime(&aid, &tok).await.unwrap_or_default(),
        _ => std::collections::HashMap::new(),
    }
}

pub fn parse_epic_sandbox_from_notes(notes: Option<&str>, source_id: Option<&str>) -> Option<String> {
    if let Some(n) = notes {
        if n.contains("namespace:") {
            if let Some(val) = n.split("namespace:").nth(1).and_then(|s| s.split(';').next()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
                return Some(val);
            }
        }
        if n.contains("sandbox:") {
            if let Some(val) = n.split("sandbox:").nth(1).and_then(|s| s.split(';').next()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
                return Some(val);
            }
        }
    }
    if let Some(sid) = source_id {
        let trimmed = sid.trim();
        if !trimmed.is_empty() && !trimmed.contains(' ') {
            return Some(trimmed.to_string());
        }
    }
    None
}

#[tauri::command]
pub async fn get_connected_libraries(state: State<'_, AppState>) -> Result<Vec<ConnectedLibraryItem>, String> {
    let mut items = Vec::new();

    let providers = [
        ("steam", "Steam", "STEAM"),
        ("epic", "Epic Games", "EPIC"),
        ("gog", "GOG Galaxy", "GOG"),
        ("xbox", "Xbox / Game Pass", "XBOX"),
        ("battlenet", "Battle.net", "BNET"),
        ("ea", "EA App", "EA"),
        ("ubisoft", "Ubisoft Connect", "UPLAY"),
        ("riot", "Riot Games", "RIOT"),
        ("amazon", "Amazon Games", "AMZN"),
    ];

    let all_games = state.db.get_all_games().unwrap_or_default();
    let sources_in_db: std::collections::HashSet<String> = all_games
        .iter()
        .map(|g| g.source.trim().to_lowercase())
        .collect();

    for (p_id, p_name, p_badge) in providers {
        let integ = state.db.get_integration(p_id).unwrap_or_default();
        let has_games = sources_in_db.iter().any(|s| s.contains(p_id));

        let is_connected = if p_id == "steam" {
            integ.is_authenticated || has_games || scanner::steam::SteamScanner::find_steam_install_dir().is_some()
        } else if p_id == "epic" {
            integ.is_authenticated || has_games || scanner::epic::EpicScanner::find_epic_data_dir().is_some()
        } else {
            integ.is_authenticated || (integ.import_installed && has_games)
        };

        if is_connected {
            items.push(ConnectedLibraryItem {
                id: p_id.to_string(),
                name: p_name.to_string(),
                category: "store".to_string(),
                badge: p_badge.to_string(),
                is_authenticated: integ.is_authenticated,
                last_sync: integ.last_sync,
            });
        }
    }

    if items.is_empty() {
        items.push(ConnectedLibraryItem {
            id: "steam".to_string(),
            name: "Steam".to_string(),
            category: "store".to_string(),
            badge: "STEAM".to_string(),
            is_authenticated: false,
            last_sync: None,
        });
        items.push(ConnectedLibraryItem {
            id: "epic".to_string(),
            name: "Epic Games".to_string(),
            category: "store".to_string(),
            badge: "EPIC".to_string(),
            is_authenticated: false,
            last_sync: None,
        });
    }

    let cfg = state.db.get_app_config().unwrap_or_default();
    if let Some(ref ra_user) = cfg.retroachievements_username {
        if !ra_user.trim().is_empty() {
            items.push(ConnectedLibraryItem {
                id: "retroachievements".to_string(),
                name: "RetroAchievements".to_string(),
                category: "emulation".to_string(),
                badge: "RA".to_string(),
                is_authenticated: true,
                last_sync: None,
            });
        }
    }

    if let Ok(consoles) = state.db.get_configured_consoles() {
        for c in consoles {
            items.push(ConnectedLibraryItem {
                id: format!("console:{}", c.id),
                name: c.name,
                category: "emulation".to_string(),
                badge: c.manufacturer,
                is_authenticated: true,
                last_sync: None,
            });
        }
    }

    Ok(items)
}
