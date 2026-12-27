//! Поиск игр на диске: библиотеки Steam и манифесты Epic Games.
//!
//! Работает в отдельном потоке: обход пары десятков папок не должен
//! подвешивать окно.

use std::fs;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug)]
pub struct Found {
    pub name: String,
    pub exe: String,
    pub path: String,
    pub source: &'static str,
}

const SKIP: [&str; 12] = [
    "unins",
    "crash",
    "report",
    "setup",
    "vcredist",
    "dxsetup",
    "dotnet",
    "unitycrashhandler",
    "eac_",
    "battleye",
    "easyanticheat",
    "zksync",
];

pub fn scan() -> Vec<Found> {
    let mut found = Vec::new();
    steam(&mut found);
    epic(&mut found);
    found.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    let mut seen: Vec<String> = Vec::new();
    found.retain(|item| {
        let key = item.exe.to_lowercase();
        if seen.contains(&key) {
            false
        } else {
            seen.push(key);
            true
        }
    });
    found
}

fn steam(found: &mut Vec<Found>) {
    for root in steam_roots() {
        for library in library_folders(&root) {
            let apps = library.join("steamapps");
            let entries = match fs::read_dir(&apps) {
                Ok(entries) => entries,
                Err(_) => continue,
            };
            for entry in entries.flatten() {
                let file = entry.file_name().to_string_lossy().to_lowercase();
                if !file.starts_with("appmanifest_") || !file.ends_with(".acf") {
                    continue;
                }
                let text = match fs::read_to_string(entry.path()) {
                    Ok(text) => text,
                    Err(_) => continue,
                };
                let name = field(&text, "name").unwrap_or_default();
                let install = field(&text, "installdir").unwrap_or_default();
                if install.is_empty() {
                    continue;
                }
                let directory = apps.join("common").join(&install);
                if !directory.is_dir() {
                    continue;
                }
                if let Some(exe) = find_exe(&directory) {
                    found.push(Found {
                        name: if name.is_empty() { install } else { name },
                        exe,
                        path: directory.display().to_string(),
                        source: "Steam",
                    });
                }
            }
        }
    }
}

fn steam_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    for variable in ["ProgramFiles(x86)", "ProgramFiles"] {
        if let Ok(base) = std::env::var(variable) {
            roots.push(PathBuf::from(base).join("Steam"));
        }
    }
    for guess in ["C:\\Steam", "D:\\Steam", "C:\\Program Files (x86)\\Steam"] {
        roots.push(PathBuf::from(guess));
    }
    let mut unique: Vec<PathBuf> = Vec::new();
    for root in roots {
        if root.join("steamapps").is_dir() && !unique.contains(&root) {
            unique.push(root);
        }
    }
    unique
}

/// Папки библиотек из `libraryfolders.vdf` плюс сама папка Steam.
fn library_folders(root: &Path) -> Vec<PathBuf> {
    let mut list = vec![root.to_path_buf()];
    let vdf = root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(text) = fs::read_to_string(&vdf) {
        for line in text.lines() {
            let trimmed = line.trim();
            if !trimmed.starts_with("\"path\"") {
                continue;
            }
            if let Some(value) = quoted(trimmed, 1) {
                let path = PathBuf::from(value);
                if path.join("steamapps").is_dir() && !list.contains(&path) {
                    list.push(path);
                }
            }
        }
    }
    list
}

fn epic(found: &mut Vec<Found>) {
    let manifests = PathBuf::from("C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests");
    let entries = match fs::read_dir(&manifests) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        if entry.path().extension().and_then(|part| part.to_str()) != Some("item") {
            continue;
        }
        let text = match fs::read_to_string(entry.path()) {
            Ok(text) => text,
            Err(_) => continue,
        };
        let name = json_field(&text, "DisplayName").unwrap_or_default();
        let location = json_field(&text, "InstallLocation").unwrap_or_default();
        if name.is_empty() || location.is_empty() {
            continue;
        }
        let directory = PathBuf::from(&location);
        if !directory.is_dir() {
            continue;
        }
        if let Some(exe) = find_exe(&directory) {
            found.push(Found {
                name,
                exe,
                path: directory.display().to_string(),
                source: "Epic",
            });
        }
    }
}

/// Самый крупный .exe в папке игры (глубина — три уровня).
fn find_exe(directory: &Path) -> Option<String> {
    let mut best: Option<(u64, String)> = None;
    walk(directory, 0, &mut best);
    best.map(|(_, name)| name)
}

fn walk(directory: &Path, depth: u32, best: &mut Option<(u64, String)>) {
    if depth > 2 {
        return;
    }
    let entries = match fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_lowercase();
        let path = entry.path();
        if path.is_dir() {
            if matches!(
                name.as_str(),
                "redist" | "_commonredist" | "directx" | "support" | "docs" | "tools"
            ) {
                continue;
            }
            walk(&path, depth + 1, best);
            continue;
        }
        if !name.ends_with(".exe") || SKIP.iter().any(|skip| name.contains(skip)) {
            continue;
        }
        let size = entry.metadata().map(|meta| meta.len()).unwrap_or(0);
        if best.as_ref().map(|(best, _)| size > *best).unwrap_or(true) {
            *best = Some((size, name));
        }
    }
}

/// Значение из VDF: `"name"\t\t"Counter-Strike 2"`.
fn field(text: &str, key: &str) -> Option<String> {
    let needle = format!("\"{key}\"");
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with(&needle) {
            return quoted(trimmed, 1);
        }
    }
    None
}

/// `index`-я строка в кавычках (0 — первая).
fn quoted(line: &str, index: usize) -> Option<String> {
    let mut parts = line.split('"');
    parts.next();
    let mut current = 0;
    while let Some(part) = parts.next() {
        if current == index {
            return Some(part.to_string());
        }
        current += 1;
        parts.next();
    }
    None
}

/// Поле из JSON манифеста Epic без внешних зависимостей.
fn json_field(text: &str, key: &str) -> Option<String> {
    let needle = format!("\"{key}\"");
    let position = text.find(&needle)?;
    let rest = &text[position + needle.len()..];
    let start = rest.find('"')? + 1;
    let tail = &rest[start..];
    let end = tail.find('"')?;
    Some(tail[..end].to_string())
}
