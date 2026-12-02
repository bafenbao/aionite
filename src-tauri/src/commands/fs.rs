//! fs domain commands (split out of `lib.rs`; bodies unchanged).

use crate::*;

#[tauri::command]
pub async fn select_file(filter: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = rfd::AsyncFileDialog::new().set_title("Select File");
    if let Some(ref f) = filter {
        if f.contains(".exe") {
            #[cfg(target_os = "windows")]
            {
                dialog = dialog.add_filter("Executable (*.exe)", &["exe"]);
            }
            #[cfg(target_os = "linux")]
            {
                dialog = dialog
                    .add_filter("Linux Executables & Scripts (*, *.AppImage, *.sh, *.desktop, *.bin)", &["AppImage", "sh", "desktop", "bin", "run", "exe"])
                    .add_filter("All Files (*)", &["*"]);
            }
            #[cfg(not(any(target_os = "windows", target_os = "linux")))]
            {
                dialog = dialog.add_filter("All Files (*)", &["*"]);
            }
        } else if f.contains(".zip") {
            dialog = dialog.add_filter("ZIP Archive (*.zip)", &["zip"]);
        }
    }
    let handle = dialog.pick_file().await;
    Ok(handle.map(|h| h.path().to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn select_directory() -> Result<Option<String>, String> {
    let handle = rfd::AsyncFileDialog::new()
        .set_title("Select Folder")
        .pick_folder()
        .await;
    Ok(handle.map(|h| h.path().to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn select_multiple_files(filter: Option<String>) -> Result<Vec<String>, String> {
    let mut dialog = rfd::AsyncFileDialog::new().set_title("Select Files");
    if let Some(ref f) = filter {
        if f.contains(".exe") {
            #[cfg(target_os = "windows")]
            {
                dialog = dialog.add_filter("Executable (*.exe)", &["exe"]);
            }
            #[cfg(target_os = "linux")]
            {
                dialog = dialog
                    .add_filter("Linux Executables & Scripts (*, *.AppImage, *.sh, *.desktop, *.bin)", &["AppImage", "sh", "desktop", "bin", "run", "exe"])
                    .add_filter("All Files (*)", &["*"]);
            }
            #[cfg(not(any(target_os = "windows", target_os = "linux")))]
            {
                dialog = dialog.add_filter("All Files (*)", &["*"]);
            }
        } else if f.contains(".zip") {
            dialog = dialog.add_filter("ZIP Archive (*.zip)", &["zip"]);
        }
    }
    let handles = dialog.pick_files().await.unwrap_or_default();
    Ok(handles.into_iter().map(|h| h.path().to_string_lossy().to_string()).collect())
}

#[tauri::command]
pub fn open_in_explorer(path: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    let target = if p.is_file() {
        p.parent().unwrap_or(p)
    } else {
        p
    };

    if !target.exists() {
        return Err(format!("Path does not exist: {}", target.display()));
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(target)
            .spawn()
            .map_err(|e| format!("Failed to open Windows Explorer: {}", e))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = std::process::Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map_err(|e| format!("Failed to open file manager via xdg-open: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
pub fn get_filesystem_roots() -> Result<Vec<FsRootEntry>, String> {
    gamepad::get_filesystem_roots_core()
}

#[tauri::command]
pub fn list_directory_entries(
    path: Option<String>,
    include_files: bool,
    filter: Option<String>,
    show_hidden: Option<bool>,
) -> Result<FsDirectoryListing, String> {
    gamepad::list_directory_entries_core(path, include_files, filter, show_hidden.unwrap_or(false))
}

#[tauri::command]
pub fn get_native_gamepad_state(state: State<'_, AppState>) -> Result<NativeGamepadSnapshot, String> {
    state
        .native_gamepad
        .lock()
        .map(|g| g.clone())
        .map_err(|e| e.to_string())
}
