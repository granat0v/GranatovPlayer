//! grtvSprain на Rust: окно, движок дисплея, бинды и наблюдатель.
//! Интерфейс на egui — без Electron, WebView2 и PowerShell.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![allow(dead_code)]

mod discover;
mod dump;
mod engine;
mod hotkey;
mod store;
mod sys;
mod theme;
mod toast;
mod tray;
mod ui;
mod watcher;

use std::sync::mpsc::Receiver;
use std::time::{Duration, Instant};

pub const HOTKEYS: [&str; 12] = [
    "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12",
];

fn main() -> eframe::Result<()> {
    std::panic::set_hook(Box::new(|info| {
        log_line(&format!("паника: {info}"));
    }));
    let args: Vec<String> = std::env::args().collect();

    if args.iter().any(|arg| arg == "--check") {
        std::process::exit(run_check());
    }
    if args.iter().any(|arg| arg == "--selftest") {
        std::process::exit(run_selftest());
    }
    if let Some(path) = arg_value(&args, "--render-dump") {
        let size = window_size(&args);
        let mut app = App::build();
        if args.iter().any(|arg| arg == "--demo") {
            app.demo();
        }
        match dump::render(&mut app, size[0] as u32, size[1] as u32, &path) {
            Ok(()) => {
                println!("сохранено: {path}");
                std::process::exit(0);
            }
            Err(err) => {
                log_line(&format!("рендер не удался: {err}"));
                std::process::exit(2);
            }
        }
    }
    if let Some(path) = arg_value(&args, "--render-toast") {
        let size = toast::TOAST_SIZE;
        let result = dump::render_with(size.x as u32, size.y as u32, &path, |ctx| {
            egui::CentralPanel::default()
                .frame(egui::Frame::none())
                .show(ctx, |ui| {
                    toast::paint(ui, "Растяг включён", "1440×1080 · растянуто на панель", 1.0);
                });
        });
        match result {
            Ok(()) => std::process::exit(0),
            Err(err) => {
                log_line(&format!("рендер плашки не удался: {err}"));
                std::process::exit(2);
            }
        }
    }

    let guard = sys::InstanceGuard::acquire("grtvSprain-native-single");
    if guard.is_none() {
        log_line("второй экземпляр: выходим");
        return Ok(());
    }

    let size = window_size(&args);
    log_line("старт окна");
    let mut result = eframe::run_native(
        "grtvSprain",
        native_options(size, eframe::Renderer::Glow),
        Box::new(|cc| -> Box<dyn eframe::App> { Box::new(App::new(cc)) }),
    );
    if let Err(err) = &result {
        log_line(&format!("OpenGL не подошёл ({err}), пробуем DirectX 12"));
        result = eframe::run_native(
            "grtvSprain",
            native_options(size, eframe::Renderer::Wgpu),
            Box::new(|cc| -> Box<dyn eframe::App> { Box::new(App::new(cc)) }),
        );
    }
    if let Err(err) = &result {
        log_line(&format!("окно не открылось: {err}"));
    }
    result
}

struct App {
    store: store::Store,
    engine: engine::Engine,
    hotkey: Option<hotkey::Hotkey>,
    watcher: watcher::Watcher,
    foreground: Option<String>,
    status: String,
    error: Option<String>,
    anim: f32,
    /// Режим рендера в PNG: события окна и наблюдение за фокусом не нужны.
    headless: bool,
    tray: Option<Receiver<tray::TrayEvent>>,
    quitting: bool,
    query: String,
    scanning: bool,
    scan_rx: Option<Receiver<Vec<discover::Found>>>,
    toast: Option<(Instant, String, String)>,
    toast_ok: bool,
    /// Показ цветокора на рабочем столе для проверки «видно или нет».
    color_test: Option<Instant>,
    last_gamma_check: Instant,
    /// Процесс, для которого включён растяг: по нему понимаем, игра ещё жива
    /// или уже закрылась — альт-таб и сворачивание растяг не снимают.
    stretched_for: Option<String>,
}

impl App {
    fn new(cc: &eframe::CreationContext<'_>) -> Self {
        theme::install(&cc.egui_ctx);
        let mut app = App::build();
        tray::set_context(cc.egui_ctx.clone());
        app.tray = Some(tray::start());
        app.start_scan();
        app
    }

    fn build() -> Self {
        let store = store::Store::load();
        let engine = engine::Engine::new();
        let hotkey = match hotkey::Hotkey::start(&store.settings.hotkey) {
            Ok(hotkey) => Some(hotkey),
            Err(err) => {
                eprintln!("бинды: {err}");
                None
            }
        };
        let hotkey_error = if hotkey.is_none() {
            Some(format!(
                "клавиша {} занята — выберите другую",
                store.settings.hotkey.to_uppercase()
            ))
        } else {
            None
        };
        App {
            store,
            engine,
            hotkey,
            watcher: watcher::Watcher::start(),
            foreground: None,
            status: "Готово".to_string(),
            error: hotkey_error,
            anim: 0.0,
            headless: false,
            tray: None,
            quitting: false,
            query: String::new(),
            scanning: false,
            scan_rx: None,
            toast: None,
            toast_ok: true,
            color_test: None,
            last_gamma_check: Instant::now(),
            stretched_for: None,
        }
    }

    /// Состояние «растяг включён» для скриншотов: движок при этом не трогаем.
    fn demo(&mut self) {
        self.headless = true;
        let device = sys::default_device();
        // Для скриншота показываем обычный ноутбук 1920×1080, а не экран сборочной машины.
        self.engine.monitors = vec![sys::Monitor {
            device: device.clone(),
            name: "DISPLAY1".to_string(),
            width: 1920,
            height: 1080,
            refresh: 144,
            primary: true,
            fixed_output: 0,
            native_width: 1920,
            native_height: 1080,
        }];
        self.engine.modes = vec![(1024, 768), (1280, 960), (1440, 1080), (1920, 1080)];
        self.engine.applied = Some(engine::Applied {
            method: "4:3 на панель, растянуто GPU".to_string(),
            from: "1920×1080".to_string(),
            to: "1280×960".to_string(),
            device,
            monitor: "DISPLAY1".to_string(),
            saturation: 140,
            scaling: "растянуто на панель".to_string(),
            stretched: true,
        });
        self.engine.gamma = 140;
        let index = self.store.settings.active_index();
        if let Some(game) = self.store.settings.games.get_mut(index) {
            game.saturation = 140;
            game.enabled = true;
            game.installed = true;
            game.source = "Steam".to_string();
        }
        self.status = "Растяг включён · 1280×960".to_string();
        self.foreground = Some("cs2.exe".to_string());
        self.anim = 1.0;
    }

    fn draw(&mut self, ctx: &egui::Context) {
        if !self.headless {
            self.tick();
            self.pump_events();
            self.pump_tray(ctx);
            if ctx.input(|input| input.viewport().close_requested()) && !self.quitting {
                ctx.send_viewport_cmd(egui::ViewportCommand::CancelClose);
                ctx.send_viewport_cmd(egui::ViewportCommand::Visible(false));
                self.status = "Свёрнуто в трей".to_string();
            }
        }
        let target = if self.stretched() { 1.0 } else { 0.0 };
        self.anim = if self.headless {
            target
        } else {
            ctx.animate_value_with_time(egui::Id::new("stretch-anim"), target, 0.22)
        };
        ui::draw(self, ctx);
    }

    fn base(&self) -> (u32, u32) {
        self.engine.fit(&self.store.settings.base_res)
    }

    fn hotkey_label(&self) -> String {
        self.store.settings.hotkey.to_uppercase()
    }

    fn stretched(&self) -> bool {
        self.engine.applied.is_some()
    }

    fn foreground_game(&self) -> Option<&store::Game> {
        self.foreground
            .as_deref()
            .and_then(|process| self.store.settings.game_by_process(process))
    }

    /// Игры для списка: поиск по названию и exe, найденные — сверху.
    fn visible_games(&self) -> Vec<usize> {
        let needle = self.query.trim().to_lowercase();
        let mut list: Vec<usize> = self
            .store
            .settings
            .games
            .iter()
            .enumerate()
            .filter(|(_, game)| {
                if needle.is_empty() {
                    return true;
                }
                game.name.to_lowercase().contains(&needle)
                    || game.exe.iter().any(|exe| exe.to_lowercase().contains(&needle))
            })
            .map(|(index, _)| index)
            .collect();
        list.sort_by_key(|index| {
            let game = &self.store.settings.games[*index];
            (!game.installed, game.name.to_lowercase())
        });
        list
    }

    /// Переключение по бинду, из трея или кнопкой.
    ///
    /// С включённой плавностью смена режима идёт в затемнении: гамма-таблица
    /// за 120 мс гасит экран, в чёрном кадре меняется режим, потом картинка
    /// возвращается за 270 мс. Так не видно вспышки драйвера при смене
    /// разрешения — именно она выглядит как «прыжок».
    pub fn request_toggle(&mut self) {
        if self.headless || !self.store.settings.fade {
            self.toggle();
            return;
        }
        const DIM_STEPS: u32 = 10;
        for step in 1..=DIM_STEPS {
            self.engine.screen_dim(step as f32 / DIM_STEPS as f32);
            std::thread::sleep(Duration::from_millis(12));
        }
        self.toggle();
        // Драйверу нужно время перестроить вывод: держим чёрный кадр.
        std::thread::sleep(Duration::from_millis(110));
        const LIFT_STEPS: u32 = 15;
        for step in (0..LIFT_STEPS).rev() {
            self.engine.screen_dim(step as f32 / LIFT_STEPS as f32);
            std::thread::sleep(Duration::from_millis(18));
        }
        self.engine.screen_restore();
    }

    /// Насыщенность, которая должна стоять на экране прямо сейчас.
    fn desired_saturation(&self) -> u32 {
        self.store
            .settings
            .desired_saturation(self.foreground.as_deref())
    }

    /// Раз в секунду: держим цветокор на экране и проверяем, жива ли игра.
    ///
    /// Игра может сбросить гамму своей при старте — тогда возвращаем нашу.
    /// Игра могла закрыться, пока фокус был в другом окне — тогда возвращаем режим.
    fn tick(&mut self) {
        if self.last_gamma_check.elapsed() < Duration::from_millis(900) {
            return;
        }
        self.last_gamma_check = Instant::now();
        if !self.engine.dim_active() && self.color_test.is_none() {
            let wanted = self.desired_saturation();
            if wanted != self.engine.gamma {
                self.engine.set_gamma(wanted);
                if let Some(err) = self.engine.error.clone() {
                    self.error = Some(err);
                } else if wanted != 100 {
                    self.status = format!("Цветокор {wanted} %");
                }
            } else if wanted != 100 && self.engine.ensure_gamma() {
                self.status = format!(
                    "Игра сбросила гамму — вернул цветокор ({} раз)",
                    self.engine.gamma_repairs
                );
            }
        }
        if self.stretched() && self.store.settings.restore_on_leave {
            let alive = self
                .stretched_for
                .as_deref()
                .filter(|process| !process.is_empty())
                .map(sys::process_running)
                .unwrap_or(false);
            if !alive {
                self.engine.release();
                self.stretched_for = None;
                self.status = "Игра закрылась — режим возвращён".to_string();
            }
        }
    }

    /// Проверка цветокора прямо на рабочем столе: 5 секунд и снимаем.
    pub fn start_color_test(&mut self) {
        let saturation = if self.store.settings.color_enabled {
            match self.store.settings.color_scope.as_str() {
                "always" => self.store.settings.saturation,
                _ => self
                    .store
                    .settings
                    .active()
                    .map(|game| game.saturation)
                    .unwrap_or(100),
            }
        } else {
            100
        };
        if saturation == 100 {
            self.status = "Проверять нечего: цветокор выключен или 100 %".to_string();
            self.say("Цветокор не включён", "Тумблер и ползунок — выше", false);
            return;
        }
        self.engine.set_gamma(saturation);
        self.color_test = Some(Instant::now());
        self.status = format!("Проверка цветокора: {saturation} % на 5 секунд");
        self.say("Цветокор на экране", &format!("{saturation} % · 5 секунд"), true);
    }

    fn toggle(&mut self) {
        if self.stretched() {
            self.engine.release();
            self.stretched_for = None;
            self.status = "Растяг выключен — режим возвращён".to_string();
            self.error = None;
            self.say("Растяг выключен", "Режим дисплея вернулся", true);
        } else {
            let base = self.base();
            let saturation = self
                .store
                .settings
                .active()
                .map(|game| game.saturation)
                .unwrap_or(100);
            match self.engine.apply(base, saturation) {
                Ok(applied) => {
                    self.stretched_for = self
                        .foreground
                        .clone()
                        .or_else(|| {
                            self.store
                                .settings
                                .active()
                                .and_then(|game| game.exe.first().cloned())
                        })
                        .filter(|process| !process.eq_ignore_ascii_case("grtvsprain.exe"));
                    self.status = format!("Растяг включён · {}", applied.to);
                    self.error = None;
                    let note = format!("{} · {}", applied.to, applied.method);
                    self.say("Растяг включён", &note, true);
                }
                Err(err) => {
                    self.status = "Растяг не применился".to_string();
                    self.error = Some(err.clone());
                    self.say("Растяг не применился", &err, false);
                }
            }
        }
        self.store.save();
    }

    fn say(&mut self, title: &str, note: &str, ok: bool) {
        self.toast = Some((Instant::now(), title.to_string(), note.to_string()));
        self.toast_ok = ok;
    }

    fn set_hotkey(&mut self, key: &str) {
        let previous = self.store.settings.hotkey.clone();
        if let Some(hotkey) = self.hotkey.take() {
            hotkey.stop();
        }
        std::thread::sleep(Duration::from_millis(60));
        match hotkey::Hotkey::start(key) {
            Ok(hotkey) => {
                self.hotkey = Some(hotkey);
                self.store.settings.hotkey = key.to_string();
                self.status = format!("Бинд: {}", key.to_uppercase());
                self.error = None;
                self.store.save();
            }
            Err(err) => {
                self.hotkey = hotkey::Hotkey::start(&previous).ok();
                self.error = Some(format!("{key}: {err}"));
            }
        }
    }

    /// Добавить процесс из активного окна как профиль игры.
    fn add_foreground(&mut self) {
        let process = match self.foreground.clone() {
            Some(process) => process,
            None => return,
        };
        if process.eq_ignore_ascii_case("grtvsprain.exe") {
            self.status = "Это окно самого grtvSprain".to_string();
            return;
        }
        let name = store::pretty_name(&process);
        self.store.settings.apply_found(&name, &process, "", "окно");
        if let Some(game) = self
            .store
            .settings
            .games
            .iter()
            .find(|game| game.exe.iter().any(|exe| exe.eq_ignore_ascii_case(&process)))
        {
            self.store.settings.active_game = game.id.clone();
        }
        self.store.save();
        self.status = format!("Добавлено: {name}");
    }

    fn start_scan(&mut self) {
        if self.scanning {
            return;
        }
        self.scanning = true;
        let (sender, receiver) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let found = discover::scan();
            let _ = sender.send(found);
        });
        self.scan_rx = Some(receiver);
        self.status = "Ищу игры в Steam и Epic".to_string();
    }

    fn pump_events(&mut self) {
        let mut pressed = false;
        if let Some(hotkey) = &self.hotkey {
            while hotkey.events.try_recv().is_ok() {
                pressed = true;
            }
        }
        let mut focus_changed = false;
        while let Ok(process) = self.watcher.changes.try_recv() {
            self.foreground = process;
            focus_changed = true;
        }
        let mut scanned: Option<Vec<discover::Found>> = None;
        if let Some(receiver) = &self.scan_rx {
            while let Ok(found) = receiver.try_recv() {
                scanned = Some(found);
            }
        }
        if pressed {
            self.request_toggle();
        }
        if let Some(found) = scanned {
            self.merge_found(found);
        }
        if focus_changed {
            self.on_focus_changed();
        }
    }

    fn merge_found(&mut self, found: Vec<discover::Found>) {
        let count = found.len();
        for item in found {
            self.store
                .settings
                .apply_found(&item.name, &item.exe, &item.path, item.source);
        }
        self.scanning = false;
        self.scan_rx = None;
        self.store.save();
        self.status = if count == 0 {
            "На диске ничего не нашлось — остаётся каталог".to_string()
        } else {
            format!("Найдено на диске: {count}")
        };
    }

    /// Цветокор живёт только в игре: включаем, если в фокусе игра с профилем.
    fn apply_color_for_foreground(&mut self) {
        let saturation = self.desired_saturation();
        if self.engine.gamma != saturation {
            self.engine.set_gamma(saturation);
        }
        // Ошибку записи гаммы видно в строке состояния: молча не работает — плохо.
        match (&self.engine.error, saturation) {
            (Some(err), _) => self.error = Some(err.clone()),
            (None, 100) => {
                if self.error.as_deref().map(|text| text.contains("гамма")).unwrap_or(false) {
                    self.error = None;
                }
            }
            (None, _) => {
                if self.error.as_deref().map(|text| text.contains("гамма")).unwrap_or(false) {
                    self.error = None;
                }
            }
        }
    }

    /// Фокус ушёл или пришёл. Растяг при альт-табе и сворачивании остаётся:
    /// его снимает только закрытие игры (см. `tick`).
    fn on_focus_changed(&mut self) {
        self.apply_color_for_foreground();

        let info = self
            .foreground_game()
            .map(|game| (game.id.clone(), game.enabled, game.name.clone()));
        match info {
            Some((id, enabled, name)) => {
                if enabled && self.store.settings.auto_on_focus && !self.stretched() {
                    self.store.settings.active_game = id;
                    self.toggle();
                }
                if self.engine.gamma != 100 {
                    self.status = format!("{name}: цветокор {} %", self.engine.gamma);
                }
            }
            None => {
                let mut note = String::new();
                if self.stretched() {
                    let alive = self
                        .stretched_for
                        .as_deref()
                        .filter(|process| !process.is_empty())
                        .map(sys::process_running)
                        .unwrap_or(false);
                    note = if alive {
                        "Растяг остаётся — игра ещё запущена".to_string()
                    } else if self.store.settings.restore_on_leave {
                        self.engine.release();
                        self.stretched_for = None;
                        "Игра закрылась — режим возвращён".to_string()
                    } else {
                        "Растяг остаётся — игра закрыта".to_string()
                    };
                }
                if !note.is_empty() {
                    self.status = note;
                } else if self.engine.gamma != 100 {
                    self.status = "Рабочий стол — цветокор снят".to_string();
                }
            }
        }
    }

    fn pump_tray(&mut self, ctx: &egui::Context) {
        let mut events = Vec::new();
        if let Some(receiver) = &self.tray {
            while let Ok(event) = receiver.try_recv() {
                events.push(event);
            }
        }
        for event in events {
            match event {
                tray::TrayEvent::Show => {
                    self.quitting = false;
                    ctx.send_viewport_cmd(egui::ViewportCommand::Visible(true));
                    ctx.send_viewport_cmd(egui::ViewportCommand::Minimized(false));
                    ctx.send_viewport_cmd(egui::ViewportCommand::Focus);
                }
                tray::TrayEvent::Toggle => self.request_toggle(),
                tray::TrayEvent::Quit => {
                    self.quitting = true;
                    self.engine.release();
                    ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                }
            }
        }
    }
}

impl eframe::App for App {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.draw(ctx);
        if let Some(started) = self.color_test {
            if started.elapsed() > Duration::from_secs(5) {
                self.color_test = None;
                if self.foreground_game().is_none() {
                    self.engine.reset_gamma();
                }
            }
        }
        let wait = if self.toast.is_some() || self.color_test.is_some() {
            Duration::from_millis(16)
        } else {
            Duration::from_millis(160)
        };
        ctx.request_repaint_after(wait);
    }

    /// Прозрачный клир нужен плашке и затемнению: иначе под ними чёрный прямоугольник.
    fn clear_color(&self, _visuals: &egui::Visuals) -> [f32; 4] {
        if self.toast.is_some() || self.headless {
            [0.0, 0.0, 0.0, 0.0]
        } else {
            [9.0 / 255.0, 10.0 / 255.0, 12.0 / 255.0, 1.0]
        }
    }
}

// ── служебное ──────────────────────────────────────────────────────────────
pub fn log_line(text: &str) {
    use std::io::Write;
    let directory = store::data_dir();
    let _ = std::fs::create_dir_all(&directory);
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(directory.join("native-log.txt"))
    {
        let _ = writeln!(file, "{text}");
    }
}

fn arg_value(args: &[String], flag: &str) -> Option<String> {
    for (index, arg) in args.iter().enumerate() {
        if arg == flag {
            return args.get(index + 1).cloned();
        }
    }
    None
}

fn window_size(args: &[String]) -> [f32; 2] {
    for (index, arg) in args.iter().enumerate() {
        if arg == "--window" {
            if let Some(value) = args.get(index + 1) {
                let mut parts = value.split(['x', '×']);
                if let (Some(width), Some(height)) = (parts.next(), parts.next()) {
                    if let (Ok(width), Ok(height)) =
                        (width.trim().parse::<f32>(), height.trim().parse::<f32>())
                    {
                        if width >= 640.0 && height >= 480.0 {
                            return [width, height];
                        }
                    }
                }
            }
        }
    }
    [1120.0, 820.0]
}

fn native_options(size: [f32; 2], renderer: eframe::Renderer) -> eframe::NativeOptions {
    eframe::NativeOptions {
        renderer,
        viewport: egui::ViewportBuilder::default()
            .with_inner_size(size)
            .with_min_inner_size([860.0, 560.0])
            .with_icon(window_icon())
            .with_title("grtvSprain"),
        ..Default::default()
    }
}

fn window_icon() -> egui::IconData {
    let fallback = egui::IconData {
        rgba: vec![255; 4],
        width: 1,
        height: 1,
    };
    let bytes = include_bytes!("../assets/icon.png");
    let decoder = png::Decoder::new(std::io::Cursor::new(&bytes[..]));
    let mut reader = match decoder.read_info() {
        Ok(reader) => reader,
        Err(_) => return fallback,
    };
    let mut buffer = vec![0; reader.output_buffer_size()];
    let info = match reader.next_frame(&mut buffer) {
        Ok(info) => info,
        Err(_) => return fallback,
    };
    let mut rgba = buffer[..info.buffer_size()].to_vec();
    if info.color_type == png::ColorType::Rgb {
        let mut expanded = Vec::with_capacity(rgba.len() / 3 * 4);
        for pixel in rgba.chunks_exact(3) {
            expanded.extend_from_slice(pixel);
            expanded.push(255);
        }
        rgba = expanded;
    }
    if rgba.len() != (info.width * info.height * 4) as usize {
        return fallback;
    }
    egui::IconData {
        rgba,
        width: info.width,
        height: info.height,
    }
}

/// Проверка моста к дисплею на живой машине: режим 4:3, гамма, возврат.
fn run_selftest() -> i32 {
    let mut lines: Vec<String> = Vec::new();
    let mut ok = true;
    let monitors = sys::monitors();
    let monitor = match monitors
        .iter()
        .find(|monitor| monitor.primary)
        .or_else(|| monitors.first())
    {
        Some(monitor) => monitor.clone(),
        None => {
            println!("нет дисплеев");
            return 1;
        }
    };
    lines.push(format!(
        "старт: {} {}×{} (нативно {}×{})",
        monitor.device, monitor.width, monitor.height, monitor.native_width, monitor.native_height
    ));

    let modes = sys::available_modes(&monitor.device);
    lines.push(format!("режимов у драйвера: {}", modes.len()));
    let current = (monitor.width, monitor.height);
    let mut candidates: Vec<(u32, u32)> = modes
        .iter()
        .copied()
        .filter(|mode| *mode != current && mode.1 <= monitor.height)
        .collect();
    candidates.sort_by_key(|(width, height)| {
        let four_three = if width * 3 == height * 4 {
            1_000_000_000u64
        } else {
            0
        };
        std::cmp::Reverse(four_three + (*width as u64 * *height as u64))
    });

    let mut switched = false;
    let mut failures: Vec<String> = Vec::new();
    let mut tried = 0;
    for candidate in candidates.iter().take(4) {
        tried += 1;
        match sys::set_mode(
            &monitor.device,
            candidate.0,
            candidate.1,
            monitor.refresh,
            sys::DMDFO_STRETCH,
        ) {
            Ok(()) => {
                let reached = sys::monitors()
                    .into_iter()
                    .find(|item| item.device == monitor.device)
                    .map(|item| (item.width, item.height) == *candidate)
                    .unwrap_or(false);
                lines.push(format!(
                    "растяг {}×{}: {}",
                    candidate.0,
                    candidate.1,
                    if reached {
                        "режим применён"
                    } else {
                        "режим не подтвердился"
                    }
                ));
                if reached {
                    switched = true;
                    break;
                }
                ok = false;
            }
            Err(err) => failures.push(format!("{}×{} — {err}", candidate.0, candidate.1)),
        }
    }
    if !switched {
        if failures.len() == tried && tried > 0 {
            lines.push(format!(
                "растяг: драйвер не принял режимы ({}), проверка пропущена",
                failures.join("; ")
            ));
        } else {
            lines.push("растяг: других режимов драйвер не предлагает, проверка пропущена".to_string());
        }
    }

    let original = sys::read_gamma(&monitor.device);
    let mut engine = engine::Engine::new();
    engine.set_gamma(150);
    let boosted = sys::read_gamma(&monitor.device);
    let changed = match (&original, &boosted) {
        (Some(before), Some(after)) => before != after,
        _ => false,
    };
    lines.push(format!(
        "цветокор 150 %: {}",
        if changed { "гамма изменилась" } else { "гамма не изменилась" }
    ));
    if !changed {
        ok = false;
    }
    // Кривая цветокора: монотонная, точная в нуле и в белом, тени не трогает.
    let mut curve_ok = true;
    let mut detail = String::new();
    for percent in [0u32, 140, 200] {
        let mut previous = 0.0;
        for step in 0..=2000 {
            let value = engine::curve(step as f32 / 2000.0, percent);
            if value + 1e-6 < previous || value > 1.0 || value < 0.0 {
                curve_ok = false;
            }
            previous = value;
        }
        if engine::curve(0.0, percent) != 0.0 || (engine::curve(1.0, percent) - 1.0).abs() > 1e-6 {
            curve_ok = false;
        }
        if (engine::curve(0.2, percent) - 0.2).abs() > 1e-6 {
            curve_ok = false;
        }
        detail.push_str(&format!("{percent}% "));
    }
    lines.push(format!(
        "кривая {detail}: {}",
        if curve_ok {
            "монотонная, тени на месте, белое = 1.0"
        } else {
            "сломана"
        }
    ));
    if !curve_ok {
        ok = false;
    }
    lines.push(format!("масштаб панели: {}", sys::display_config_summary(&monitor.device)));

    // Пробуем растяг через DisplayConfig на живом адаптере: путь записи
    // объединений в MODE_INFO проверяется только так.
    let scaling_before = sys::display_scaling(&monitor.device);
    let attempt = sys::set_stretch(
        &monitor.device,
        monitor.width,
        monitor.height,
        sys::DISPLAYCONFIG_SCALING_STRETCHED,
    );
    let scaling_after = sys::display_scaling(&monitor.device);
    lines.push(format!(
        "растяг через DisplayConfig: {} (масштаб был {:?}, стал {:?})",
        match &attempt {
            Ok(()) => "принят".to_string(),
            Err(err) => err.clone(),
        },
        scaling_before,
        scaling_after
    ));
    let restored = sys::restore_config(
        &monitor.device,
        monitor.native_width.max(monitor.width),
        monitor.native_height.max(monitor.height),
        scaling_before,
    );
    lines.push(format!(
        "возврат масштаба: {}",
        match restored {
            Ok(()) => "выполнен".to_string(),
            Err(err) => err,
        }
    ));

    engine.reset_gamma();
    let restored = sys::read_gamma(&monitor.device);
    if let (Some(before), Some(after)) = (&original, &restored) {
        let same = before == after;
        lines.push(format!(
            "возврат цвета: {}",
            if same { "исходная гамма" } else { "гамма не совпала" }
        ));
        if !same {
            ok = false;
        }
    }

    let _ = sys::set_mode(
        &monitor.device,
        monitor.native_width.max(1024),
        monitor.native_height.max(768),
        monitor.refresh,
        sys::DMDFO_DEFAULT,
    );
    let back = sys::monitors()
        .into_iter()
        .find(|item| item.device == monitor.device);
    lines.push(format!(
        "возврат режима: {}",
        back.map(|item| format!("{}×{}", item.width, item.height))
            .unwrap_or_else(|| "дисплей пропал".to_string())
    ));

    let text = lines.join("\n");
    let _ = std::fs::write("native-selftest.txt", &text);
    println!("{text}");
    if ok {
        0
    } else {
        1
    }
}

/// Диагностика без окна: мониторы, гамма, активное окно, бинд, шрифт.
fn run_check() -> i32 {
    let mut lines: Vec<String> = Vec::new();
    let mut ok = true;

    let monitors = sys::monitors();
    lines.push(format!("дисплеев: {}", monitors.len()));
    for monitor in &monitors {
        lines.push(format!(
            "· {} {}×{} @{} Гц primary={} native={}×{}",
            if monitor.name.is_empty() {
                "дисплей"
            } else {
                &monitor.name
            },
            monitor.width,
            monitor.height,
            monitor.refresh,
            monitor.primary,
            monitor.native_width,
            monitor.native_height
        ));
    }
    if monitors.is_empty() {
        ok = false;
        lines.push("ошибка: нет активных дисплеев".to_string());
    }

    let device = monitors
        .first()
        .map(|monitor| monitor.device.clone())
        .unwrap_or_else(sys::default_device);
    match sys::read_gamma(&device) {
        Some(ramp) => lines.push(format!(
            "гамма: чтение ок, {} значений, белый={}",
            ramp.len(),
            ramp.get(255).copied().unwrap_or(0)
        )),
        None => {
            ok = false;
            lines.push(format!("гамма: чтение не удалось ({device})"));
        }
    }

    lines.push(format!("displayconfig: {}", sys::display_config_sizes()));
    lines.push(format!(
        "масштаб панели: {}",
        sys::display_config_summary(&device)
    ));

    lines.push(format!(
        "активное окно: {}",
        sys::foreground_process().unwrap_or_else(|| "нет".to_string())
    ));

    match hotkey::Hotkey::start("F8") {
        Ok(hotkey) => {
            lines.push(format!(
                "бинды: F8 зарегистрирован (поток {})",
                hotkey.thread_id
            ));
            hotkey.stop();
        }
        Err(err) => {
            ok = false;
            lines.push(format!("бинды: {err}"));
        }
    }

    let font = include_bytes!("../assets/GolosText.ttf");
    let tables = if font.len() > 12 {
        u16::from_be_bytes([font[4], font[5]]) as usize
    } else {
        0
    };
    if tables >= 8 {
        lines.push(format!("шрифт: {} таблиц, {} КБ", tables, font.len() / 1024));
    } else {
        ok = false;
        lines.push("шрифт: файл повреждён".to_string());
    }

    let ctx = egui::Context::default();
    theme::install(&ctx);
    lines.push("тема и шрифты применены к egui".to_string());

    let games = store::Store::load().settings.games.len();
    lines.push(format!("каталог: {games} игр"));

    let text = lines.join("\n");
    let _ = std::fs::write("native-check.txt", &text);
    println!("{text}");
    if ok {
        0
    } else {
        1
    }
}
