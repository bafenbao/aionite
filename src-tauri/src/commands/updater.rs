//! updater domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReleaseAssetInfo {
    pub name: String,
    pub download_url: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub is_update_available: bool,
    pub release_name: Option<String>,
    pub release_notes: Option<String>,
    pub published_at: Option<String>,
    pub html_url: Option<String>,
    pub download_url: Option<String>,
    pub assets: Vec<ReleaseAssetInfo>,
}

pub fn parse_version_tuple(v: &str) -> (u64, u64, u64) {
    let clean = v.trim().trim_start_matches(|c| c == 'v' || c == 'V');
    let mut parts = clean.split('.');
    let major = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|s| s.split(|c: char| !c.is_numeric()).next().and_then(|p| p.parse().ok())).unwrap_or(0);
    (major, minor, patch)
}

pub fn is_version_newer(latest: &str, current: &str) -> bool {
    let l = parse_version_tuple(latest);
    let c = parse_version_tuple(current);
    l > c
}

pub async fn check_for_app_updates_core() -> Result<UpdateCheckResult, String> {
    let current_version = crate::paths::env_non_empty(&[
        "AIONITE_DEBUG_APP_VERSION",
        "OPENPLAY_DEBUG_APP_VERSION",
    ])
    .unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string());
    let url = crate::paths::env_non_empty(&[
        "AIONITE_DEBUG_RELEASE_URL",
        "OPENPLAY_DEBUG_RELEASE_URL",
    ])
    .unwrap_or_else(|| {
        "https://api.github.com/repos/bafenbao/aionite/releases/latest".to_string()
    });
    let client = crate::http::client();

    let resp = client
        .get(&url)
        .timeout(std::time::Duration::from_secs(10))
        .header("User-Agent", format!("aioNite/{}", current_version))
        .header("Accept", "application/vnd.github.v3+json")
        .send()
        .await;

    match resp {
        Ok(res) => {
            if res.status() == reqwest::StatusCode::NOT_FOUND {
                return Ok(UpdateCheckResult {
                    current_version: current_version.clone(),
                    latest_version: current_version,
                    is_update_available: false,
                    release_name: None,
                    release_notes: Some("No releases published yet on GitHub. aioNite is up to date.".to_string()),
                    published_at: None,
                    html_url: Some("https://github.com/bafenbao/aionite/releases".to_string()),
                    download_url: None,
                    assets: vec![],
                });
            }

            if !res.status().is_success() {
                return Err(format!("GitHub API responded with status {}", res.status()));
            }

            let json: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;

            let tag = json.get("tag_name").and_then(|v| v.as_str()).unwrap_or("0.1.0").to_string();
            let clean_tag = tag.trim_start_matches(|c| c == 'v' || c == 'V').to_string();
            let release_name = json.get("name").and_then(|v| v.as_str()).map(|s| s.to_string());
            let release_notes = json.get("body").and_then(|v| v.as_str()).map(|s| s.to_string());
            let published_at = json.get("published_at").and_then(|v| v.as_str()).map(|s| s.to_string());
            let html_url = json.get("html_url").and_then(|v| v.as_str()).map(|s| s.to_string());

            let mut assets = Vec::new();
            let mut download_url = None;
            let mut best_priority: u8 = 0;

            if let Some(arr) = json.get("assets").and_then(|a| a.as_array()) {
                // Asset selection is intentionally name-prefix agnostic: it keys off the file
                // extension (and the OS token for zip assets), so releases published with the
                // pre-rename `OpenPlay-Setup-*` names and releases using the new
                // `aioNite-Setup-*` names receive exactly the same priority for one cycle.
                for a in arr {
                    let name = a.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let url = a.get("browser_download_url").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let size = a.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
                    if !name.is_empty() && !url.is_empty() {
                        let lower_name = name.to_lowercase();
                        let priority: u8 = {
                            #[cfg(target_os = "windows")]
                            {
                                // Prefer direct update zip for silent in-app update, then Windows setup .exe, then .msi
                                if lower_name.contains("update") && lower_name.contains("win") && lower_name.ends_with(".zip") {
                                    100
                                } else if lower_name.contains("win") && lower_name.ends_with(".zip") {
                                    90
                                } else if lower_name.ends_with(".exe") {
                                    80
                                } else if lower_name.ends_with(".msi") {
                                    60
                                } else {
                                    0
                                }
                            }
                            #[cfg(target_os = "linux")]
                            {
                                let is_appimage = std::env::var("APPIMAGE").is_ok();
                                if is_appimage && lower_name.ends_with(".appimage") {
                                    100
                                } else if lower_name.contains("update") && lower_name.contains("linux") && lower_name.ends_with(".zip") {
                                    95
                                } else if lower_name.contains("linux") && lower_name.ends_with(".zip") {
                                    85
                                } else if lower_name.ends_with(".appimage") {
                                    75
                                } else if lower_name.contains("setup") && lower_name.contains("linux") {
                                    65
                                } else if lower_name.ends_with(".deb") {
                                    40
                                } else {
                                    0
                                }
                            }
                            #[cfg(not(any(target_os = "windows", target_os = "linux")))]
                            {
                                if lower_name.ends_with(".zip") { 50 } else { 0 }
                            }
                        };

                        if priority > best_priority {
                            best_priority = priority;
                            download_url = Some(url.clone());
                        }
                        assets.push(ReleaseAssetInfo {
                            name,
                            download_url: url,
                            size,
                        });
                    }
                }
            }

            if download_url.is_none() {
                download_url = html_url.clone();
            }

            let is_newer = is_version_newer(&clean_tag, &current_version);

            Ok(UpdateCheckResult {
                current_version,
                latest_version: clean_tag,
                is_update_available: is_newer,
                release_name,
                release_notes,
                published_at,
                html_url,
                download_url,
                assets,
            })
        }
        Err(e) => Err(format!("Failed to connect to GitHub: {}", e)),
    }
}

#[tauri::command]
pub fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
pub async fn check_for_app_updates() -> Result<UpdateCheckResult, String> {
    check_for_app_updates_core().await
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateProgressPayload {
    pub downloaded: u64,
    pub total: u64,
    pub percentage: u32,
}

pub async fn download_app_update_core(
    download_url: &str,
    target_version: &str,
    on_progress: impl Fn(UpdateProgressPayload),
) -> Result<String, String> {
    let client = crate::http::client();

    let mut resp = client
        .get(download_url)
        .timeout(std::time::Duration::from_secs(300))
        .header("User-Agent", format!("aioNite/{}", env!("CARGO_PKG_VERSION")))
        .send()
        .await
        .map_err(|e| format!("Failed to connect to download URL: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Download failed with status HTTP {}", resp.status()));
    }

    let total = resp.content_length().unwrap_or(0);
    let temp_dir = std::env::temp_dir();
    let clean_version = target_version.trim_start_matches(|c| c == 'v' || c == 'V');

    // Preserve the real asset filename/extension from the download URL
    let url_filename = download_url
        .split('?')
        .next()
        .unwrap_or(download_url)
        .rsplit('/')
        .next()
        .unwrap_or("");
    let sanitized_name: String = url_filename
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .collect();

    let file_name = if !sanitized_name.is_empty() && sanitized_name.contains('.') {
        format!("aionite-update-{}-{}", clean_version, sanitized_name)
    } else if download_url.to_lowercase().ends_with(".zip") {
        format!("aioNite-Update-{}.zip", clean_version)
    } else if download_url.to_lowercase().ends_with(".appimage") {
        format!("aioNite-Update-{}.AppImage", clean_version)
    } else if download_url.to_lowercase().ends_with(".msi") {
        format!("aioNite-Setup-{}.msi", clean_version)
    } else {
        format!("aioNite-Setup-{}.exe", clean_version)
    };

    let dest_path = temp_dir.join(&file_name);
    let part_path = temp_dir.join(format!("{}.part", file_name));

    let mut file = std::fs::File::create(&part_path)
        .map_err(|e| format!("Failed to create destination file: {}", e))?;

    use std::io::Write;
    let mut downloaded: u64 = 0;
    let mut last_percentage: u32 = 0;

    on_progress(UpdateProgressPayload {
        downloaded: 0,
        total,
        percentage: 0,
    });

    while let Some(chunk) = resp.chunk().await.map_err(|e| format!("Error receiving chunk: {}", e))? {
        file.write_all(&chunk)
            .map_err(|e| format!("Error writing chunk to file: {}", e))?;
        downloaded += chunk.len() as u64;

        let percentage = if total > 0 {
            ((downloaded as f64 / total as f64) * 100.0).round() as u32
        } else {
            0
        };

        if percentage != last_percentage || downloaded == total {
            last_percentage = percentage;
            on_progress(UpdateProgressPayload {
                downloaded,
                total,
                percentage,
            });
        }
    }

    file.flush().map_err(|e| e.to_string())?;
    drop(file);

    if downloaded == 0 || (total > 0 && downloaded != total) {
        let _ = std::fs::remove_file(&part_path);
        return Err(format!(
            "Incomplete update download ({} of {} bytes received). Please try again.",
            downloaded, total
        ));
    }

    // Atomically move .part into final destination
    if dest_path.exists() {
        let _ = std::fs::remove_file(&dest_path);
    }
    std::fs::rename(&part_path, &dest_path)
        .map_err(|e| format!("Failed to finalize downloaded update: {}", e))?;

    on_progress(UpdateProgressPayload {
        downloaded,
        total: downloaded,
        percentage: 100,
    });

    Ok(dest_path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn download_app_update(
    download_url: String,
    target_version: String,
    app_handle: AppHandle,
) -> Result<String, String> {
    let handle = app_handle.clone();
    download_app_update_core(&download_url, &target_version, move |p| {
        let _ = handle.emit("app-update-progress", p);
    }).await
}

pub fn apply_update_and_restart_core(installer_path: &str) -> Result<(), String> {
    let path = std::path::PathBuf::from(installer_path);
    if !path.exists() {
        return Err("Installer file not found on disk".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let current_exe_str = current_exe.to_string_lossy().to_string();
        let install_dir = current_exe
            .parent()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        let installer_str = path.to_string_lossy().to_string();

        let install_cmd = if installer_str.to_lowercase().ends_with(".msi") {
            format!("start /wait \"\" msiexec /i \"{}\" /qn /norestart", installer_str)
        } else if !install_dir.is_empty() {
            // NSIS /D= must be the last parameter and without quotes
            format!("start /wait \"\" \"{}\" /S /D={}", installer_str, install_dir)
        } else {
            format!("start /wait \"\" \"{}\" /S", installer_str)
        };

        // Write a self-deleting batch script to %TEMP% so Rust's CRT argument quote-escaping
        // (`\"` -> `\\` in cmd.exe) never corrupts paths or triggers "Windows cannot find '\\'".
        let script_path = std::env::temp_dir().join("aionite_apply_update.cmd");
        let script_contents = format!(
            "@echo off\r\n\
             ping 127.0.0.1 -n 3 >nul\r\n\
             {}\r\n\
             ping 127.0.0.1 -n 2 >nul\r\n\
             start \"\" \"{}\"\r\n\
             (goto) 2>nul & del \"%~f0\"\r\n",
            install_cmd, current_exe_str
        );

        std::fs::write(&script_path, script_contents)
            .map_err(|e| format!("Failed to write update script: {}", e))?;

        std::process::Command::new("cmd")
            .args(["/C", &script_path.to_string_lossy()])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to launch updater: {}", e))?;

        std::process::exit(0);
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("In-app update restart is currently supported on Windows".to_string())
    }
}

#[tauri::command]
pub async fn apply_update_and_restart(
    installer_path: String,
    _app_handle: AppHandle,
) -> Result<(), String> {
    apply_update_and_restart_core(&installer_path)
}
