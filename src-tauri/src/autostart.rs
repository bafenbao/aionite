//! Login / autostart registration.
//!
//! State names use the new `aioNite` identity. Entries written by pre-rename builds
//! (the `OpenPlay` Windows Run value and `openplay.desktop`) are still detected and are
//! cleaned up when autostart is toggled, so a user never ends up with two autostart entries.

pub struct AutostartManager;

/// Windows HKCU Run value name for the current identity.
#[cfg(target_os = "windows")]
const RUN_VALUE: &str = "aioNite";
/// Windows HKCU Run value name used by pre-rename builds.
#[cfg(target_os = "windows")]
const LEGACY_RUN_VALUE: &str = "OpenPlay";
/// XDG autostart desktop entry for the current identity.
#[cfg(target_os = "linux")]
const DESKTOP_FILE: &str = "aionite.desktop";
/// XDG autostart desktop entry used by pre-rename builds.
#[cfg(target_os = "linux")]
const LEGACY_DESKTOP_FILE: &str = "openplay.desktop";

#[cfg(target_os = "windows")]
fn windows_run_value_installed(name: &str) -> bool {
    let output = std::process::Command::new("reg")
        .args([
            "query",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
            "/v",
            name,
        ])
        .output();
    match output {
        Ok(out) if out.status.success() => {
            String::from_utf8_lossy(&out.stdout).contains(name)
        }
        _ => false,
    }
}

#[cfg(target_os = "windows")]
fn windows_delete_run_value(name: &str) {
    let _ = std::process::Command::new("reg")
        .args([
            "delete",
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
            "/v",
            name,
            "/f",
        ])
        .status();
}

impl AutostartManager {
    /// Checks whether autostart is currently enabled for aioNite on the current platform.
    pub fn is_enabled() -> bool {
        #[cfg(target_os = "windows")]
        {
            // Query Windows Run registry in HKCU (zero elevation needed).
            // A registration left behind by a pre-rename build counts as enabled.
            windows_run_value_installed(RUN_VALUE) || windows_run_value_installed(LEGACY_RUN_VALUE)
        }

        #[cfg(target_os = "linux")]
        {
            // Standard XDG Autostart specification: ~/.config/autostart/<name>.desktop
            if let Some(config_dir) = dirs::config_dir() {
                let autostart_dir = config_dir.join("autostart");
                return autostart_dir.join(DESKTOP_FILE).exists()
                    || autostart_dir.join(LEGACY_DESKTOP_FILE).exists();
            }
            false
        }

        #[cfg(not(any(target_os = "windows", target_os = "linux")))]
        {
            false
        }
    }

    /// Enables or disables autostart on system boot for the current platform.
    pub fn set_enabled(enabled: bool) -> Result<(), String> {
        let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;

        #[cfg(target_os = "windows")]
        {
            if enabled {
                let exe_str = current_exe.to_string_lossy().to_string();
                let reg_val = format!("\"{}\"", exe_str);
                let status = std::process::Command::new("reg")
                    .args([
                        "add",
                        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                        "/v",
                        RUN_VALUE,
                        "/t",
                        "REG_SZ",
                        "/d",
                        &reg_val,
                        "/f",
                    ])
                    .status()
                    .map_err(|e| format!("Failed to execute reg.exe: {}", e))?;

                if !status.success() {
                    return Err("Failed to register aioNite in Windows Run registry".to_string());
                }
                // Drop the pre-rename registration so only one autostart entry remains.
                windows_delete_run_value(LEGACY_RUN_VALUE);
            } else {
                windows_delete_run_value(RUN_VALUE);
                windows_delete_run_value(LEGACY_RUN_VALUE);
            }
            Ok(())
        }

        #[cfg(target_os = "linux")]
        {
            let config_dir =
                dirs::config_dir().ok_or_else(|| "Could not locate ~/.config directory".to_string())?;
            let autostart_dir = config_dir.join("autostart");
            let desktop_file = autostart_dir.join(DESKTOP_FILE);
            let legacy_desktop_file = autostart_dir.join(LEGACY_DESKTOP_FILE);

            if enabled {
                if !autostart_dir.exists() {
                    std::fs::create_dir_all(&autostart_dir).map_err(|e| e.to_string())?;
                }

                let exe_str = current_exe.to_string_lossy();
                let desktop_content = format!(
                    "[Desktop Entry]\n\
                    Type=Application\n\
                    Name=aioNite\n\
                    GenericName=Game Launcher\n\
                    Comment=Open-source offline-first cross-platform game library\n\
                    Exec=\"{}\"\n\
                    Terminal=false\n\
                    Categories=Game;Utility;\n\
                    X-GNOME-Autostart-enabled=true\n",
                    exe_str
                );

                std::fs::write(&desktop_file, desktop_content).map_err(|e| e.to_string())?;
                // Remove the pre-rename autostart entry if one is still present.
                if legacy_desktop_file.exists() {
                    let _ = std::fs::remove_file(&legacy_desktop_file);
                }
            } else {
                if desktop_file.exists() {
                    let _ = std::fs::remove_file(&desktop_file);
                }
                if legacy_desktop_file.exists() {
                    let _ = std::fs::remove_file(&legacy_desktop_file);
                }
            }
            Ok(())
        }

        #[cfg(not(any(target_os = "windows", target_os = "linux")))]
        {
            Err("Autostart is currently supported on Windows and Linux".to_string())
        }
    }
}
