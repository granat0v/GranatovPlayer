//! Настройки и профили игр: один JSON в %APPDATA%\grtvSprain.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

const CATALOG: &str = include_str!("../assets/games.json");
const ENABLED_BY_DEFAULT: [&str; 6] = ["cs2", "valorant", "dota2", "apex", "pubg", "fortnite"];

#[derive(Deserialize, Clone)]
pub struct CatalogGame {
    pub id: String,
    pub name: String,
    pub exe: Vec<String>,
    pub letters: String,
    pub base: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Game {
    pub id: String,
    pub name: String,
    pub exe: Vec<String>,
    pub letters: String,
    pub base: String,
    pub enabled: bool,
    pub saturation: u32,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Settings {
    pub hotkey: String,
    pub quality: String,
    pub base_mode: String,
    pub base_res: String,
    pub stretch_desktop: bool,
    pub auto_on_focus: bool,
    pub restore_on_leave: bool,
    pub overlay: bool,
    pub active_game: String,
    pub games: Vec<Game>,
}

impl Settings {
    fn from_catalog() -> Self {
        let catalog: Vec<CatalogGame> =
            serde_json::from_str(CATALOG).unwrap_or_else(|_| Vec::new());
        let games = catalog
            .into_iter()
            .map(|game| Game {
                enabled: ENABLED_BY_DEFAULT.contains(&game.id.as_str()),
                id: game.id,
                name: game.name,
                exe: game.exe,
                letters: game.letters,
                base: game.base,
                saturation: 100,
            })
            .collect::<Vec<_>>();
        Settings {
            hotkey: "F8".to_string(),
            quality: "gpu".to_string(),
            base_mode: "auto".to_string(),
            base_res: "1280x960".to_string(),
            stretch_desktop: true,
            auto_on_focus: false,
            restore_on_leave: true,
            overlay: false,
            active_game: "cs2".to_string(),
            games,
        }
    }

    pub fn active(&self) -> Option<&Game> {
        self.games
            .iter()
            .find(|game| game.id == self.active_game)
            .or_else(|| self.games.first())
    }

    pub fn active_index(&self) -> usize {
        self.games
            .iter()
            .position(|game| game.id == self.active_game)
            .unwrap_or(0)
    }

    pub fn saturation_of(&self, game_id: &str) -> u32 {
        self.games
            .iter()
            .find(|game| game.id == game_id)
            .map(|game| game.saturation)
            .unwrap_or(100)
    }

    pub fn game_by_process(&self, process: &str) -> Option<&Game> {
        let needle = process.to_lowercase();
        self.games.iter().find(|game| {
            game.exe
                .iter()
                .any(|exe| exe.to_lowercase() == needle)
        })
    }

    pub fn enabled_games(&self) -> impl Iterator<Item = &Game> {
        self.games.iter().filter(|game| game.enabled)
    }
}

pub fn data_dir() -> PathBuf {
    let base = std::env::var("APPDATA").unwrap_or_else(|_| ".".to_string());
    PathBuf::from(base).join("grtvSprain")
}

fn settings_path() -> PathBuf {
    data_dir().join("native-settings.json")
}

pub struct Store {
    pub settings: Settings,
}

impl Store {
    pub fn load() -> Self {
        let path = settings_path();
        let settings = fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str::<Settings>(&text).ok())
            .map(|mut saved| {
                // Дозаполняем игры из каталога: обновление не должно ломать профиль.
                let catalog: Vec<CatalogGame> =
                    serde_json::from_str(CATALOG).unwrap_or_else(|_| Vec::new());
                for item in catalog {
                    if !saved.games.iter().any(|game| game.id == item.id) {
                        saved.games.push(Game {
                            enabled: false,
                            id: item.id,
                            name: item.name,
                            exe: item.exe,
                            letters: item.letters,
                            base: item.base,
                            saturation: 100,
                        });
                    }
                }
                saved
            })
            .unwrap_or_else(Settings::from_catalog);
        Store { settings }
    }

    pub fn save(&self) {
        let dir = data_dir();
        let _ = fs::create_dir_all(&dir);
        if let Ok(text) = serde_json::to_string_pretty(&self.settings) {
            let _ = fs::write(settings_path(), text);
        }
    }
}

/// Состояние «до растяга», чтобы вернуть режим даже после падения.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct RestoreState {
    pub device: String,
    pub width: u32,
    pub height: u32,
    pub refresh: u32,
    pub saturation: u32,
}

fn restore_path() -> PathBuf {
    data_dir().join("native-restore.json")
}

pub fn write_restore(state: &RestoreState) {
    let dir = data_dir();
    let _ = fs::create_dir_all(&dir);
    if let Ok(text) = serde_json::to_string(state) {
        let _ = fs::write(restore_path(), text);
    }
}

pub fn read_restore() -> Option<RestoreState> {
    let text = fs::read_to_string(restore_path()).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn take_restore() -> Option<RestoreState> {
    let path = restore_path();
    let text = fs::read_to_string(&path).ok()?;
    let _ = fs::remove_file(&path);
    serde_json::from_str(&text).ok()
}

pub fn clear_restore() {
    let _ = fs::remove_file(restore_path());
}
