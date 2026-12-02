use serde::Serialize;
use serde_json::Value;
use std::sync::Mutex;
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;
use tokio::process::Command;

static ORIGINAL_AUDIO_SINK: Mutex<Option<String>> = Mutex::new(None);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOutputInfo {
    pub id: String,
    pub label: String,
    pub is_default: bool,
}

#[tauri::command]
pub fn get_system_info() -> Value {
    serde_json::json!({
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "version": env!("CARGO_PKG_VERSION")
    })
}

#[tauri::command]
pub async fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let allowed = ["http://", "https://", "steam://", "com.epicgames.launcher://"]
        .iter()
        .any(|prefix| url.starts_with(prefix));
    if !allowed {
        return Err("Unsupported external URL scheme".to_string());
    }

    app.opener()
        .open_url(&url, None::<&str>)
        .map_err(|e| e.to_string())
}

async fn run_pactl(args: &[&str]) -> Result<String, String> {
    let output = Command::new("pactl")
        .args(args)
        .output()
        .await
        .map_err(|e| format!("Failed to run pactl: {}", e))?;

    if !output.status.success() {
        return Err(format!(
            "pactl {} failed: {}",
            args.join(" "),
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

async fn get_default_sink() -> Option<String> {
    run_pactl(&["get-default-sink"])
        .await
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn parse_pactl_sinks(stdout: &str, default_sink: Option<&str>) -> Vec<AudioOutputInfo> {
    let mut outputs = Vec::new();
    for block in stdout.split("\nSink #") {
        let name = block
            .lines()
            .find_map(|line| line.trim().strip_prefix("Name:"))
            .map(str::trim)
            .filter(|name| !name.is_empty() && *name != "auto_null");
        let Some(id) = name else { continue };
        let label = block
            .lines()
            .find_map(|line| line.trim().strip_prefix("Description:"))
            .map(str::trim)
            .filter(|label| !label.is_empty())
            .unwrap_or(id);

        outputs.push(AudioOutputInfo {
            id: id.to_string(),
            label: label.to_string(),
            is_default: default_sink == Some(id),
        });
    }
    outputs
}

fn parse_pactl_json(value: &Value, default_sink: Option<&str>) -> Vec<AudioOutputInfo> {
    let Some(sinks) = value.as_array() else {
        return Vec::new();
    };

    sinks
        .iter()
        .filter_map(|sink| {
            let id = sink.get("name").and_then(Value::as_str)?.trim();
            if id.is_empty() || id == "auto_null" {
                return None;
            }

            let properties = sink.get("properties").unwrap_or(&Value::Null);
            let label = ["description", "device.description", "node.description"]
                .iter()
                .find_map(|key| {
                    sink
                        .get(*key)
                        .and_then(Value::as_str)
                        .or_else(|| properties.get(*key).and_then(Value::as_str))
                        .map(str::trim)
                        .filter(|label| !label.is_empty())
                })
                .unwrap_or(id);

            Some(AudioOutputInfo {
                id: id.to_string(),
                label: label.to_string(),
                is_default: default_sink == Some(id),
            })
        })
        .collect()
}

#[tauri::command]
pub async fn get_audio_outputs() -> Result<Vec<AudioOutputInfo>, String> {
    #[cfg(not(target_os = "linux"))]
    {
        Ok(Vec::new())
    }

    #[cfg(target_os = "linux")]
    {
        let default_sink = get_default_sink().await;
        if let Ok(stdout) = run_pactl(&["-f", "json", "list", "sinks"]).await {
            if let Ok(value) = serde_json::from_str::<Value>(&stdout) {
                let outputs = parse_pactl_json(&value, default_sink.as_deref());
                if !outputs.is_empty() {
                    return Ok(outputs);
                }
            }
        }

        let stdout = run_pactl(&["list", "sinks"]).await?;
        Ok(parse_pactl_sinks(&stdout, default_sink.as_deref()))
    }
}

async fn move_active_streams(target_sink: &str) {
    let Ok(stdout) = run_pactl(&["list", "short", "sink-inputs"]).await else {
        return;
    };

    for line in stdout.lines() {
        let Some(index) = line.split_whitespace().next() else {
            continue;
        };
        if index.chars().all(|c| c.is_ascii_digit()) {
            let _ = run_pactl(&["move-sink-input", index, target_sink]).await;
        }
    }
}

#[tauri::command]
pub async fn set_audio_output(sink_id: Option<String>) -> Result<bool, String> {
    #[cfg(not(target_os = "linux"))]
    {
        let _ = sink_id;
        Ok(false)
    }

    #[cfg(target_os = "linux")]
    {
        let Some(sink_id) = sink_id.filter(|id| !id.is_empty() && id != "auto") else {
            return Ok(false);
        };

        if let Some(current) = get_default_sink().await {
            let mut original = ORIGINAL_AUDIO_SINK.lock().unwrap();
            if original.is_none() {
                *original = Some(current);
            }
        }

        for _ in 0..7 {
            if run_pactl(&["set-default-sink", &sink_id]).await.is_ok() {
                move_active_streams(&sink_id).await;
                return Ok(true);
            }
            tokio::time::sleep(std::time::Duration::from_millis(400)).await;
        }

        Ok(false)
    }
}

#[tauri::command]
pub async fn restore_audio_output() -> Result<(), String> {
    #[cfg(not(target_os = "linux"))]
    {
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        let original = ORIGINAL_AUDIO_SINK.lock().unwrap().take();
        if let Some(sink) = original {
            run_pactl(&["set-default-sink", &sink]).await?;
            move_active_streams(&sink).await;
        }
        Ok(())
    }
}

#[cfg(target_os = "linux")]
pub fn restore_audio_output_sync() {
    let Some(sink) = ORIGINAL_AUDIO_SINK.lock().unwrap().take() else {
        return;
    };

    let _ = std::process::Command::new("pactl")
        .args(["set-default-sink", &sink])
        .status();
    if let Ok(output) = std::process::Command::new("pactl")
        .args(["list", "short", "sink-inputs"])
        .output()
    {
        for line in String::from_utf8_lossy(&output.stdout).lines() {
            let Some(index) = line.split_whitespace().next() else {
                continue;
            };
            if index.chars().all(|c| c.is_ascii_digit()) {
                let _ = std::process::Command::new("pactl")
                    .args(["move-sink-input", index, &sink])
                    .status();
            }
        }
    }
}

#[cfg(not(target_os = "linux"))]
pub fn restore_audio_output_sync() {}
