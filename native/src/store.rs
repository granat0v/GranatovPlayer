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
    /// Найдена на диске (Steam, Epic) — в списке помечается отдельно.
    #[serde(default)]
    pub installed: bool,
    /// Откуда взялась игра: "Steam", "Epic", "каталог".
    #[serde(default)]
    pub source: String,
    /// Папка установки, если нашли.
    #[serde(default)]
    pub path: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Settings {
    pub hotkey: String,
    pub quality: String,
    pub base_mode: String,
    pub base_res: String,
    pub stretch_desktop: bool,
    #[serde(default = "default_true")]
    pub auto_on_focus: bool,
    #[serde(default = "default_true")]
    pub restore_on_leave: bool,
    /// Мастер-выключатель цветокора.
    #[serde(default = "default_true")]
    pub color_enabled: bool,
    /// Где работает цветокор: "games" — только в игре, "always" — везде.
    #[serde(default = "default_scope")]
    pub color_scope: String,
    /// Насыщенность для режима «везде».
    #[serde(default = "default_saturation")]
    pub saturation: u32,
    pub overlay: bool,
    /// Затемнение экрана на время смены режима: без него картинка прыгает.
    #[serde(default = "default_true")]
    pub fade: bool,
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
                installed: false,
                source: "каталог".to_string(),
                path: String::new(),
            })
            .collect::<Vec<_>>();
        Settings {
            hotkey: "F8".to_string(),
            quality: "gpu".to_string(),
            base_mode: "auto".to_string(),
            base_res: "1280x960".to_string(),
            stretch_desktop: true,
            auto_on_focus: true,
            restore_on_leave: true,
            color_enabled: true,
            color_scope: "games".to_string(),
            saturation: 130,
            overlay: true,
            fade: true,
            active_game: "cs2".to_string(),
            games,
        }
    }

    /// Насыщенность, которая должна стоять на экране прямо сейчас.
    pub fn desired_saturation(&self, foreground: Option<&str>) -> u32 {
        if !self.color_enabled {
            return 100;
        }
        if self.color_scope == "always" {
            return self.saturation.clamp(0, 200);
        }
        foreground
            .and_then(|process| self.game_by_process(process))
            .map(|game| game.saturation.clamp(0, 200))
            .unwrap_or(100)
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

    /// Привести найденную игру к записи профиля: обновить exe/источник/папку.
    pub fn apply_found(&mut self, name: &str, exe: &str, path: &str, source: &str) {
        let lower_name = name.to_lowercase();
        let existing = self
            .games
            .iter()
            .position(|game| game.exe.iter().any(|item| item.eq_ignore_ascii_case(exe)))
            .or_else(|| {
                self.games.iter().position(|game| {
                    let own = game.name.to_lowercase();
                    !own.is_empty() && (own.contains(&lower_name) || lower_name.contains(&own))
                })
            });
        match existing {
            Some(index) => {
                let game = &mut self.games[index];
                if !game.exe.iter().any(|item| item.eq_ignore_ascii_case(exe)) {
                    game.exe.push(exe.to_string());
                }
                game.installed = true;
                game.source = source.to_string();
                if !path.is_empty() {
                    game.path = path.to_string();
                }
            }
            None => {
                let id = format!("found-{}", exe.to_lowercase().replace('.', "-"));
                if self.games.iter().any(|game| game.id == id) {
                    return;
                }
                self.games.push(Game {
                    id,
                    name: name.to_string(),
                    exe: vec![exe.to_string()],
                    letters: letters_of(name),
                    base: "auto".to_string(),
                    enabled: false,
                    saturation: 100,
                    installed: true,
                    source: source.to_string(),
                    path: path.to_string(),
                });
            }
        }
    }

    pub fn enabled_games(&self) -> impl Iterator<Item = &Game> {
        self.games.iter().filter(|game| game.enabled)
    }
}

/// `escape-from-tarkov.exe` → `Escape From Tarkov`.
pub fn pretty_name(exe: &str) -> String {
    let base = exe
        .trim_end_matches(".exe")
        .trim_end_matches(".EXE")
        .replace(['-', '_'], " ");
    let mut result = String::new();
    for word in base.split_whitespace() {
        if !result.is_empty() {
            result.push(' ');
        }
        let mut letters = word.chars();
        if let Some(first) = letters.next() {
            result.extend(first.to_uppercase());
            result.push_str(&letters.as_str().to_lowercase());
        }
    }
    if result.is_empty() {
        exe.to_string()
    } else {
        result
    }
}

/// Две буквы для значка игры: первые буквы слов, иначе первые два символа.
pub fn letters_of(name: &str) -> String {
    let words: Vec<&str> = name
        .split(|symbol: char| symbol.is_whitespace() || symbol == ':' || symbol == '-')
        .filter(|word| !word.is_empty())
        .collect();
    if words.len() >= 2 {
        let first = words[0].chars().next().unwrap_or('G');
        let second = words[1].chars().next().unwrap_or('S');
        return format!("{}{}", first.to_uppercase(), second.to_uppercase());
    }
    let mut letters: String = name.chars().filter(|symbol| symbol.is_alphanumeric()).take(2).collect();
    letters = letters.to_uppercase();
    if letters.is_empty() {
        "GR".to_string()
    } else {
        letters
    }
}

fn default_true() -> bool {
    true
}

fn default_scope() -> String {
    "games".to_string()
}

fn default_saturation() -> u32 {
    130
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
                            installed: false,
                            source: "каталог".to_string(),
                            path: String::new(),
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
    /// Масштаб драйвера «до растяга»: его тоже надо вернуть.
    #[serde(default)]
    pub scaling: Option<i32>,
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
