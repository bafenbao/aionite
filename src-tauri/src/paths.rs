//! Centralised application path resolution, plus the one-time migration from the
//! inherited "OpenPlay" on-disk identity to "aioNite".
//!
//! Data-loss policy for this module: legacy (`OpenPlay`) paths are only ever **read from or
//! copied from**. Nothing here renames or deletes files written by an older build; the old
//! database, its `-wal`/`-shm` siblings and the old data directory stay untouched.

use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

/// Brand token for the on-disk data directory (was `OpenPlay`).
pub const APP_DIR_NAME: &str = "aioNite";
/// Brand token of the inherited on-disk data directory.
pub const LEGACY_APP_DIR_NAME: &str = "OpenPlay";
/// SQLite database file name (was `openplay.db`).
pub const DB_FILE_NAME: &str = "aionite.db";
/// SQLite database file name used by older builds.
pub const LEGACY_DB_FILE_NAME: &str = "openplay.db";

fn platform_data_dir() -> PathBuf {
    dirs::data_dir().unwrap_or_else(|| PathBuf::from("."))
}

fn platform_local_data_dir() -> PathBuf {
    dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."))
}

/// `%APPDATA%/aioNite` (Windows) / `~/.local/share/aioNite` (Linux) / `~/Library/Application Support/aioNite` (macOS).
pub fn app_data_dir() -> PathBuf {
    platform_data_dir().join(APP_DIR_NAME)
}

/// The pre-rename data directory, e.g. `%APPDATA%/OpenPlay`. Read-only for this build.
pub fn legacy_data_dir() -> PathBuf {
    platform_data_dir().join(LEGACY_APP_DIR_NAME)
}

pub fn app_local_data_dir() -> PathBuf {
    platform_local_data_dir().join(APP_DIR_NAME)
}

pub fn legacy_local_data_dir() -> PathBuf {
    platform_local_data_dir().join(LEGACY_APP_DIR_NAME)
}

/// Resolve a path relative to the application data directory.
///
/// The new (`aioNite`) location wins whenever it already exists. If it does not exist yet but
/// the legacy (`OpenPlay`) counterpart does, the legacy path is returned so user content
/// (artwork, themes, plugins, wine prefixes, safety backups, installer seed, …) keeps working
/// after the rename instead of appearing lost. Nothing is copied or deleted.
pub fn data_path(rel: impl AsRef<Path>) -> PathBuf {
    resolve_preferring_new(app_data_dir(), legacy_data_dir(), rel.as_ref())
}

/// Same rule as [`data_path`], against the *local* data directory (caches).
pub fn local_data_path(rel: impl AsRef<Path>) -> PathBuf {
    resolve_preferring_new(app_local_data_dir(), legacy_local_data_dir(), rel.as_ref())
}

fn resolve_preferring_new(new_root: PathBuf, legacy_root: PathBuf, rel: &Path) -> PathBuf {
    let new_path = new_root.join(rel);
    if new_path.exists() {
        return new_path;
    }
    let legacy_path = legacy_root.join(rel);
    if legacy_path.exists() {
        return legacy_path;
    }
    new_path
}

/// First non-empty environment variable among `names`, in order.
pub fn env_non_empty(names: &[&str]) -> Option<String> {
    for name in names {
        if let Ok(value) = std::env::var(name) {
            if !value.trim().is_empty() {
                return Some(value);
            }
        }
    }
    None
}

/// Absolute path of the SQLite database.
///
/// Resolution order (rename-map §data-loss 1):
/// 1. `$AIONITE_DB_PATH`
/// 2. `$OPENPLAY_DB_PATH` (legacy override, still honoured for CI/tests)
/// 3. `<data_dir>/aioNite/aionite.db`, after migrating an existing
///    `<data_dir>/OpenPlay/openplay.db` when the new file is absent.
pub fn resolve_db_path() -> PathBuf {
    if let Some(override_path) = env_non_empty(&["AIONITE_DB_PATH", "OPENPLAY_DB_PATH"]) {
        return PathBuf::from(override_path);
    }

    let target = app_data_dir().join(DB_FILE_NAME);
    match migrate_legacy_db(&target) {
        Ok(true) => {}
        Ok(false) => {}
        Err(err) => eprintln!(
            "[aionite] legacy database migration skipped ({}); continuing with {:?}",
            err, target
        ),
    }
    target
}

/// Copy `<data_dir>/OpenPlay/openplay.db` (plus `-wal`/`-shm`) to `target` when `target` does
/// not exist yet. Returns `true` when a migration happened.
pub fn migrate_legacy_db(target: &Path) -> std::io::Result<bool> {
    migrate_legacy_db_from(&legacy_data_dir(), target)
}

/// Same as [`migrate_legacy_db`] but with an explicit legacy root (used by tests and by callers
/// that resolve the data directory themselves).
pub fn migrate_legacy_db_from(legacy_root: &Path, target: &Path) -> std::io::Result<bool> {
    if target.exists() {
        return Ok(false);
    }
    migrate_legacy_db_files(&legacy_root.join(LEGACY_DB_FILE_NAME), target)
}

/// Copy `legacy` and its `-wal`/`-shm` siblings to `target`, creating the parent directory.
///
/// * returns `Ok(false)` when there is nothing to migrate (target already exists or no legacy DB);
/// * never overwrites an existing destination file;
/// * never deletes or truncates the source files.
pub fn migrate_legacy_db_files(legacy: &Path, target: &Path) -> std::io::Result<bool> {
    if target.exists() || !legacy.is_file() {
        return Ok(false);
    }
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }
    for suffix in ["", "-wal", "-shm"] {
        let src = with_suffix(legacy, suffix);
        if !src.is_file() {
            continue;
        }
        let dst = with_suffix(target, suffix);
        if dst.exists() {
            continue;
        }
        fs::copy(&src, &dst)?;
    }
    eprintln!(
        "[aionite] migrated legacy database {:?} -> {:?} (legacy files kept in place)",
        legacy, target
    );
    Ok(true)
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    if suffix.is_empty() {
        return path.to_path_buf();
    }
    let mut raw: OsString = path.as_os_str().to_os_string();
    raw.push(suffix);
    PathBuf::from(raw)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn scratch_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "aionite_paths_test_{}_{}",
            label,
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_file(path: &Path, bytes: &[u8]) {
        let mut f = fs::File::create(path).unwrap();
        f.write_all(bytes).unwrap();
    }

    #[test]
    fn migration_copies_db_and_wal_siblings_without_deleting_legacy() {
        let root = scratch_dir("migrate");
        let legacy_dir = root.join(LEGACY_APP_DIR_NAME);
        let new_dir = root.join(APP_DIR_NAME);
        fs::create_dir_all(&legacy_dir).unwrap();

        let legacy_db = legacy_dir.join(LEGACY_DB_FILE_NAME);
        write_file(&legacy_db, b"legacy-db-bytes");
        write_file(&with_suffix(&legacy_db, "-wal"), b"legacy-wal");
        write_file(&with_suffix(&legacy_db, "-shm"), b"legacy-shm");

        let target = new_dir.join(DB_FILE_NAME);
        assert!(!target.exists());
        assert!(migrate_legacy_db_files(&legacy_db, &target).unwrap());

        assert_eq!(fs::read(&target).unwrap(), b"legacy-db-bytes");
        assert_eq!(
            fs::read(with_suffix(&target, "-wal")).unwrap(),
            b"legacy-wal"
        );
        assert_eq!(
            fs::read(with_suffix(&target, "-shm")).unwrap(),
            b"legacy-shm"
        );

        // The legacy files must still be there (migration copies, never moves/deletes).
        assert!(legacy_db.is_file());
        assert_eq!(fs::read(&legacy_db).unwrap(), b"legacy-db-bytes");
        assert!(with_suffix(&legacy_db, "-wal").is_file());

        // Second run is a no-op and must not clobber the migrated database.
        write_file(&legacy_db, b"changed-after-migration");
        assert!(!migrate_legacy_db_files(&legacy_db, &target).unwrap());
        assert_eq!(fs::read(&target).unwrap(), b"legacy-db-bytes");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn migration_is_skipped_when_target_already_exists() {
        let root = scratch_dir("existing");
        let legacy_db = root.join("legacy").join(LEGACY_DB_FILE_NAME);
        fs::create_dir_all(legacy_db.parent().unwrap()).unwrap();
        write_file(&legacy_db, b"legacy");
        let target = root.join("new").join(DB_FILE_NAME);
        fs::create_dir_all(target.parent().unwrap()).unwrap();
        write_file(&target, b"current");

        assert!(!migrate_legacy_db_files(&legacy_db, &target).unwrap());
        assert_eq!(fs::read(&target).unwrap(), b"current");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn data_path_prefers_existing_new_location_then_legacy() {
        let root = scratch_dir("resolve");
        let new_root = root.join(APP_DIR_NAME);
        let legacy_root = root.join(LEGACY_APP_DIR_NAME);

        // Neither exists -> new path is returned (caller creates it).
        assert_eq!(
            resolve_preferring_new(new_root.clone(), legacy_root.clone(), Path::new("themes")),
            new_root.join("themes")
        );

        // Only legacy exists -> legacy is used so old user content is not orphaned.
        fs::create_dir_all(legacy_root.join("themes")).unwrap();
        assert_eq!(
            resolve_preferring_new(new_root.clone(), legacy_root.clone(), Path::new("themes")),
            legacy_root.join("themes")
        );

        // Both exist -> new wins.
        fs::create_dir_all(new_root.join("themes")).unwrap();
        assert_eq!(
            resolve_preferring_new(new_root.clone(), legacy_root.clone(), Path::new("themes")),
            new_root.join("themes")
        );

        let _ = fs::remove_dir_all(&root);
    }
}
