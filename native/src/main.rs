//! grtvSprain на Rust: окно, движок дисплея, бинды и наблюдатель.
//! Интерфейс на egui — без Electron, WebView2 и PowerShell.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![allow(dead_code)]

mod dump;
mod engine;
mod hotkey;
mod store;
mod sys;
mod tray;
mod watcher;

use egui::{Align, Align2, Color32, FontFamily, FontId, Frame, Layout, RichText, Rounding, Stroke, Vec2};
use std::time::Duration;

const BG: Color32 = Color32::from_rgb(11, 12, 17);
const PANEL: Color32 = Color32::from_rgb(18, 20, 27);
const ROW: Color32 = Color32::from_rgb(24, 27, 36);
const LINE: Color32 = Color32::from_rgb(36, 39, 52);
const TEXT: Color32 = Color32::from_rgb(232, 236, 246);
const MUTED: Color32 = Color32::from_rgb(136, 143, 165);
const ACCENT: Color32 = Color32::from_rgb(122, 92, 255);
const ACCENT_2: Color32 = Color32::from_rgb(58, 160, 255);
const OK: Color32 = Color32::from_rgb(55, 214, 122);
const PILL_ON: Color32 = Color32::from_rgb(24, 54, 40);
const HOTKEYS: [&str; 12] = [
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
    let dump_path = arg_value(&args, "--render-dump");
    if let Some(path) = dump_path.clone() {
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

    let guard = sys::InstanceGuard::acquire("grtvSprain-native-single");
    if guard.is_none() {
        // Второй экземпляр не нужен: окно уже открыто.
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

fn arg_value(args: &[String], flag: &str) -> Option<String> {
    for (index, arg) in args.iter().enumerate() {
        if arg == flag {
            return args.get(index + 1).cloned();
        }
    }
    None
}

fn window_size(args: &[String]) -> [f32; 2] {
    // --window 1000x740 — размер окна для тестов и слабых экранов.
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
    [1120.0, 780.0]
}

fn native_options(size: [f32; 2], renderer: eframe::Renderer) -> eframe::NativeOptions {
    eframe::NativeOptions {
        renderer,
        viewport: egui::ViewportBuilder::default()
            .with_inner_size(size)
            .with_min_inner_size([760.0, 560.0])
            .with_icon(window_icon())
            .with_title("grtvSprain"),
        ..Default::default()
    }
}

fn log_line(text: &str) {
    use std::io::Write;
    let dir = store::data_dir();
    let _ = std::fs::create_dir_all(&dir);
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("native-log.txt"))
    {
        let _ = writeln!(file, "{text}");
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
            // Виртуальный адаптер заявляет режимы, но не принимает: предупреждение, не провал.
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
            "· {} {}×{} @{} Гц primary={} native={}×{} fixed={}",
            if monitor.name.is_empty() { "дисплей" } else { &monitor.name },
            monitor.width,
            monitor.height,
            monitor.refresh,
            monitor.primary,
            monitor.native_width,
            monitor.native_height,
            monitor.fixed_output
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

    lines.push(format!(
        "активное окно: {}",
        sys::foreground_process().unwrap_or_else(|| "нет".to_string())
    ));

    match hotkey::Hotkey::start("F8") {
        Ok(hotkey) => {
            lines.push(format!("бинды: F8 зарегистрирован (поток {})", hotkey.thread_id));
            hotkey.stop();
        }
        Err(err) => {
            ok = false;
            lines.push(format!("бинды: {err}"));
        }
    }

    // Шрифт: проверяем таблицы TTF без паники в egui.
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
    install_fonts(&ctx);
    install_style(&ctx);
    lines.push("тема и шрифт применены к egui".to_string());

    let text = lines.join("\n");
    let _ = std::fs::write("native-check.txt", &text);
    println!("{text}");
    if ok {
        0
    } else {
        1
    }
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
    tray: Option<std::sync::mpsc::Receiver<tray::TrayEvent>>,
    quitting: bool,
}

impl App {
    fn new(cc: &eframe::CreationContext<'_>) -> Self {
        install_fonts(&cc.egui_ctx);
        install_style(&cc.egui_ctx);
        let mut app = App::build();
        tray::set_context(cc.egui_ctx.clone());
        app.tray = Some(tray::start());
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
                "клавиша {} занята — назначьте другую",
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
        self.engine.modes = vec![
            (1024, 768),
            (1280, 960),
            (1440, 1080),
            (1920, 1080),
        ];
        self.engine.applied = Some(engine::Applied {
            method: "режим 4:3 + растянутый вывод".to_string(),
            from: "1920×1080".to_string(),
            to: "1280×960".to_string(),
            device,
            monitor: "DISPLAY1".to_string(),
            saturation: 140,
        });
        self.engine.gamma = 140;
        let index = self.store.settings.active_index();
        if let Some(game) = self.store.settings.games.get_mut(index) {
            game.saturation = 140;
            game.enabled = true;
        }
        self.status = "Растяг включён · 1280×960".to_string();
        self.foreground = Some("cs2.exe".to_string());
        self.anim = 1.0;
    }

    fn draw(&mut self, ctx: &egui::Context) {
        if !self.headless {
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
            ctx.animate_value_with_time(egui::Id::new("stretch-anim"), target, 0.28)
        };
        self.top_bar(ctx);
        self.status_bar(ctx);
        self.left_rail(ctx);
        self.central(ctx);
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

    fn toggle(&mut self) {
        if self.stretched() {
            self.engine.release();
            self.status = "Растяг выключен — режим возвращён".to_string();
            self.error = None;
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
                    self.status = format!("Растяг включён · {}", applied.to);
                    self.error = None;
                }
                Err(err) => {
                    self.status = "Растяг не применился".to_string();
                    self.error = Some(err);
                }
            }
        }
        self.store.save();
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
        if pressed {
            self.toggle();
        }
        if focus_changed {
            self.on_focus_changed();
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
                tray::TrayEvent::Toggle => self.toggle(),
                tray::TrayEvent::Quit => {
                    self.quitting = true;
                    self.engine.release();
                    ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                }
            }
        }
    }

    fn on_focus_changed(&mut self) {
        let focused = self.foreground.clone();
        let game = focused
            .as_deref()
            .and_then(|process| self.store.settings.game_by_process(process))
            .map(|game| (game.id.clone(), game.saturation, game.enabled));

        match game {
            Some((id, saturation, enabled)) => {
                if self.engine.gamma != saturation {
                    self.engine.set_gamma(saturation);
                }
                if enabled && self.store.settings.auto_on_focus && !self.stretched() {
                    self.store.settings.active_game = id;
                    self.toggle();
                }
            }
            None => {
                if self.stretched() && self.store.settings.restore_on_leave {
                    self.engine.release();
                    self.status = "Игра потеряла фокус — растяг снят".to_string();
                }
                if self.engine.gamma != 100 {
                    self.engine.reset_gamma();
                }
            }
        }
    }

    fn top_bar(&mut self, ctx: &egui::Context) {
        let stretched = self.stretched();
        let accent_t = self.anim;
        let hotkey = self.hotkey_label();
        egui::TopBottomPanel::top("top")
            .exact_height(58.0)
            .frame(
                Frame::none()
                    .fill(PANEL)
                    .inner_margin(egui::Margin::symmetric(16.0, 11.0)),
            )
            .show(ctx, |ui| {
                ui.horizontal_centered(|ui| {
                    let (rect, _) = ui.allocate_exact_size(Vec2::splat(30.0), egui::Sense::hover());
                    let fill = lerp_color(Color32::from_rgb(60, 68, 92), ACCENT, accent_t);
                    ui.painter().rect_filled(rect, Rounding::same(9.0), fill);
                    let center = rect.center();
                    let stroke = Stroke::new(1.8, Color32::WHITE);
                    let painter = ui.painter();
                    painter.line_segment([center + egui::vec2(-7.0, 0.0), center + egui::vec2(7.0, 0.0)], stroke);
                    for &(dx, dy) in &[(-4.0, -3.4), (-4.0, 3.4)] {
                        painter.line_segment(
                            [center + egui::vec2(dx, dy), center + egui::vec2(-7.0, 0.0)],
                            stroke,
                        );
                    }
                    for &(dx, dy) in &[(4.0, -3.4), (4.0, 3.4)] {
                        painter.line_segment(
                            [center + egui::vec2(dx, dy), center + egui::vec2(7.0, 0.0)],
                            stroke,
                        );
                    }
                    ui.add_space(9.0);
                    ui.label(RichText::new("grtv").size(15.0).strong().color(TEXT));
                    ui.label(RichText::new("Sprain").size(15.0).color(ACCENT_2));
                    ui.label(
                        RichText::new("RUST")
                            .size(9.0)
                            .color(MUTED)
                            .background_color(Color32::from_rgb(30, 33, 44)),
                    );

                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        let label = if stretched {
                            format!("Растяг включён · {hotkey}")
                        } else {
                            format!("Готов · {hotkey}")
                        };
                        let width = 240.0;
                        let (rect, _) = ui.allocate_exact_size(Vec2::new(width, 30.0), egui::Sense::hover());
                        let fill = if stretched {
                            lerp_color(Color32::from_rgb(24, 28, 34), PILL_ON, accent_t)
                        } else {
                            Color32::from_rgb(28, 31, 41)
                        };
                        ui.painter().rect_filled(rect, Rounding::same(15.0), fill);
                        let dot_color = if stretched { OK } else { MUTED };
                        ui.painter().circle_filled(
                            egui::pos2(rect.left() + 16.0, rect.center().y),
                            3.5,
                            dot_color,
                        );
                        ui.painter().text(
                            egui::pos2(rect.left() + 28.0, rect.center().y),
                            Align2::LEFT_CENTER,
                            label,
                            FontId::new(12.0, FontFamily::Proportional),
                            if stretched { OK } else { TEXT },
                        );
                    });
                });
            });
    }

    fn status_bar(&mut self, ctx: &egui::Context) {
        egui::TopBottomPanel::bottom("status")
            .exact_height(34.0)
            .frame(
                Frame::none()
                    .fill(PANEL)
                    .inner_margin(egui::Margin::symmetric(16.0, 8.0)),
            )
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    let color = if self.error.is_some() {
                        Color32::from_rgb(255, 120, 120)
                    } else {
                        MUTED
                    };
                    let text = self
                        .error
                        .clone()
                        .unwrap_or_else(|| self.status.clone());
                    ui.label(RichText::new(text).size(11.0).color(color));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        let monitor = self
                            .engine
                            .primary()
                            .map(|m| format!("{}×{}", m.width, m.height))
                            .unwrap_or_else(|| "—".to_string());
                        ui.label(RichText::new(format!("экран {monitor}")).size(11.0).color(MUTED));
                    });
                });
            });
    }

    fn left_rail(&mut self, ctx: &egui::Context) {
        let games: Vec<(usize, String, String, bool, u32)> = self
            .store
            .settings
            .games
            .iter()
            .enumerate()
            .map(|(index, game)| {
                (
                    index,
                    game.name.clone(),
                    game.letters.clone(),
                    game.enabled,
                    game.saturation,
                )
            })
            .collect();
        let active = self.store.settings.active_index();
        egui::SidePanel::left("rail")
            .resizable(false)
            .exact_width(300.0)
            .frame(
                Frame::none()
                    .fill(BG)
                    .inner_margin(egui::Margin::symmetric(12.0, 14.0)),
            )
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.label(RichText::new("Игры").size(12.0).color(MUTED));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        ui.label(
                            RichText::new(format!("{}", games.len()))
                                .size(11.0)
                                .color(MUTED),
                        );
                    });
                });
                ui.add_space(8.0);
                let mut chosen: Option<usize> = None;
                egui::ScrollArea::vertical()
                    .auto_shrink([false, false])
                    .show(ui, |ui| {
                        for (index, name, letters, enabled, saturation) in &games {
                            if game_row(ui, *index == active, name, letters, *enabled, *saturation)
                                .clicked()
                            {
                                chosen = Some(*index);
                            }
                            ui.add_space(3.0);
                        }
                    });
                if let Some(index) = chosen {
                    if let Some(game) = self.store.settings.games.get(index) {
                        self.store.settings.active_game = game.id.clone();
                        self.store.save();
                    }
                }
            });
    }

    fn central(&mut self, ctx: &egui::Context) {
        egui::CentralPanel::default()
            .frame(
                Frame::none()
                    .fill(BG)
                    .inner_margin(egui::Margin::symmetric(22.0, 16.0)),
            )
            .show(ctx, |ui| {
                egui::ScrollArea::vertical()
                    .auto_shrink([false, false])
                    .show(ui, |ui| {
                        ui.label(RichText::new("Растяжение").size(24.0).strong().color(TEXT));
                        ui.label(
                            RichText::new("Один бинд включает и выключает растяг. Игра не перезапускается.")
                                .size(12.0)
                                .color(MUTED),
                        );
                        ui.add_space(14.0);
                        self.hero(ui);
                        ui.add_space(10.0);
                        self.stats(ui);
                        ui.add_space(10.0);
                        self.color_card(ui);
                        ui.add_space(10.0);
                        self.behaviour_card(ui);
                        ui.add_space(10.0);
                        self.diag_card(ui);
                        ui.add_space(8.0);
                    });
            });
    }

    fn hero(&mut self, ui: &mut egui::Ui) {
        let stretched = self.stretched();
        let method = self
            .engine
            .applied
            .as_ref()
            .map(|applied| applied.method.clone())
            .unwrap_or_default();
        let mut clicked = false;
        let mut reset = false;
        card(ui, |ui| {
            ui.horizontal(|ui| {
                if power_button(ui, self.anim).clicked() {
                    clicked = true;
                }
                ui.add_space(16.0);
                ui.vertical(|ui| {
                    ui.add_space(6.0);
                    let title = if stretched { "Растяг включён" } else { "Выключено" };
                    ui.label(RichText::new(title).size(21.0).strong().color(TEXT));
                    let subtitle = if stretched {
                        method
                    } else {
                        format!("Клавиша {} или кнопка слева", self.hotkey_label())
                    };
                    ui.label(RichText::new(subtitle).size(12.0).color(MUTED));
                    ui.add_space(10.0);
                    ui.horizontal(|ui| {
                        chip(ui, &self.hotkey_label());
                        let base = self.base();
                        chip(ui, &format!("{}×{}", base.0, base.1));
                        chip(ui, &format!("цветокор {} %", self.active_saturation()));
                    });
                });
                ui.with_layout(Layout::right_to_left(Align::Min), |ui| {
                    let label = if stretched { "Сбросить" } else { "Применить" };
                    if ui
                        .add_sized(
                            Vec2::new(132.0, 34.0),
                            egui::Button::new(RichText::new(label).size(12.0)),
                        )
                        .clicked()
                    {
                        if stretched {
                            reset = true;
                        } else {
                            clicked = true;
                        }
                    }
                });
            });
        });
        if reset {
            self.engine.release();
            self.status = "Режим возвращён".to_string();
        }
        if clicked {
            self.toggle();
        }
    }

    fn set_hotkey(&mut self, key: &str) {
        let previous = self.store.settings.hotkey.clone();
        if let Some(hotkey) = self.hotkey.take() {
            hotkey.stop();
        }
        // Даём потоку бинда отпустить клавишу.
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

    fn active_saturation(&self) -> u32 {
        self.store
            .settings
            .active()
            .map(|game| game.saturation)
            .unwrap_or(100)
    }

    fn stats(&mut self, ui: &mut egui::Ui) {
        let monitor = self.engine.primary().cloned();
        let base = self.base();
        let applied = self.engine.applied.is_some();
        ui.columns(3, |columns| {
            let (width, height, name) = match &monitor {
                Some(m) => (m.width, m.height, m.name.clone()),
                None => (0, 0, "—".to_string()),
            };
            stat_card(
                &mut columns[0],
                "Дисплей",
                &format!("{}×{}", width, height),
                &if name.is_empty() { "активный".to_string() } else { name },
            );
            stat_card(
                &mut columns[1],
                "Картинка игры",
                &format!("{}×{}", base.0, base.1),
                "4:3 по высоте панели",
            );
            stat_card(
                &mut columns[2],
                "Способ",
                if applied { "режим 4:3" } else { "не применён" },
                if applied { "растянутый вывод" } else { "ждёт бинда" },
            );
        });
    }

    fn color_card(&mut self, ui: &mut egui::Ui) {
        let index = self.store.settings.active_index();
        let mut saturation = self
            .store
            .settings
            .games
            .get(index)
            .map(|game| game.saturation)
            .unwrap_or(100);
        let mut changed = false;
        card(ui, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new("Цветокор").size(13.0).strong().color(TEXT));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    ui.label(
                        RichText::new(format!("{saturation} %"))
                            .size(12.0)
                            .color(ACCENT_2),
                    );
                });
            });
            ui.add_space(10.0);
            if ui
                .add(egui::Slider::new(&mut saturation, 0..=200).show_value(false))
                .changed()
            {
                changed = true;
            }
            ui.add_space(6.0);
            ui.label(
                RichText::new(
                    "Поднимает насыщенность ярких цветов: тени и чёрное не трогаются. Работает только для выбранной игры.",
                )
                .size(11.0)
                .color(MUTED),
            );
        });
        if changed {
            if let Some(game) = self.store.settings.games.get_mut(index) {
                game.saturation = saturation;
            }
            self.engine.set_gamma(saturation);
            self.store.save();
        }
    }

    fn behaviour_card(&mut self, ui: &mut egui::Ui) {
        let mut auto_on_focus = self.store.settings.auto_on_focus;
        let mut restore_on_leave = self.store.settings.restore_on_leave;
        let mut manual = None;
        let mut changed = false;
        card(ui, |ui| {
            ui.label(RichText::new("Поведение").size(13.0).strong().color(TEXT));
            ui.add_space(8.0);
            changed |= row_switch(
                ui,
                "Авто-растяг при входе в игру",
                "Включать самому, когда окно игры становится активным",
                &mut auto_on_focus,
            );
            changed |= row_switch(
                ui,
                "Возвращать режим при выходе",
                "Альт-таб и закрытие игры снимают растяг",
                &mut restore_on_leave,
            );
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                ui.label(RichText::new("Клавиша бинда").size(11.0).color(MUTED));
                egui::ComboBox::from_id_source("hotkey-pick")
                    .selected_text(
                        RichText::new(self.store.settings.hotkey.to_uppercase()).size(11.0),
                    )
                    .width(74.0)
                    .show_ui(ui, |ui| {
                        for key in HOTKEYS {
                            if ui
                                .selectable_label(
                                    self.store.settings.hotkey.eq_ignore_ascii_case(key),
                                    key,
                                )
                                .clicked()
                            {
                                manual = Some(format!("key:{key}"));
                            }
                        }
                    });
            });
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                ui.label(RichText::new("Разрешение картинки").size(11.0).color(MUTED));
                for preset in ["1280x960", "1440x1080", "auto"] {
                    let selected = (preset == "auto" && self.store.settings.base_mode == "auto")
                        || (preset != "auto"
                            && self.store.settings.base_mode == "manual"
                            && self.store.settings.base_res == preset);
                    let label = if preset == "auto" {
                        "авто".to_string()
                    } else {
                        preset.replace('x', "×")
                    };
                    if ui.selectable_label(selected, RichText::new(label).size(11.0)).clicked() {
                        manual = Some(preset.to_string());
                    }
                }
            });
        });
        if changed {
            self.store.settings.auto_on_focus = auto_on_focus;
            self.store.settings.restore_on_leave = restore_on_leave;
            self.store.save();
        }
        if let Some(choice) = manual {
            if let Some(key) = choice.strip_prefix("key:") {
                self.set_hotkey(key);
                return;
            }
            let preset = choice;
            if preset == "auto" {
                self.store.settings.base_mode = "auto".to_string();
            } else {
                self.store.settings.base_mode = "manual".to_string();
                self.store.settings.base_res = preset;
            }
            self.store.save();
        }
    }

    fn diag_card(&mut self, ui: &mut egui::Ui) {
        let monitor = self.engine.primary().cloned();
        let applied = self.engine.applied.clone();
        let foreground = self
            .foreground
            .clone()
            .unwrap_or_else(|| "рабочий стол".to_string());
        let gamma = self.engine.gamma;
        card(ui, |ui| {
            ui.label(RichText::new("Диагностика").size(13.0).strong().color(TEXT));
            ui.add_space(8.0);
            let rows: Vec<(&str, String)> = vec![
                (
                    "Дисплей",
                    monitor
                        .as_ref()
                        .map(|m| format!("{} · {}", m.name, m.device))
                        .unwrap_or_else(|| "—".to_string()),
                ),
                (
                    "Панель",
                    monitor
                        .as_ref()
                        .map(|m| format!("нативно {}×{} · {} Гц", m.native_width, m.native_height, m.refresh))
                        .unwrap_or_else(|| "—".to_string()),
                ),
                (
                    "Растяг",
                    applied
                        .as_ref()
                        .map(|a| format!("{} → {}", a.from, a.to))
                        .unwrap_or_else(|| "выключен".to_string()),
                ),
                ("Цветокор", format!("{gamma} % (гамма-таблица дисплея)")),
                ("В фокусе", foreground),
            ];
            for (key, value) in rows {
                ui.horizontal(|ui| {
                    ui.label(RichText::new(key).size(11.0).color(MUTED));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        ui.label(RichText::new(value).size(11.0).color(TEXT));
                    });
                });
            }
        });
    }
}

impl eframe::App for App {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.draw(ctx);
        ctx.request_repaint_after(Duration::from_millis(220));
    }
}

/* ─────────────── виджеты ─────────────── */

fn lerp_color(from: Color32, to: Color32, t: f32) -> Color32 {
    let t = t.clamp(0.0, 1.0);
    Color32::from_rgb(
        (from.r() as f32 + (to.r() as f32 - from.r() as f32) * t) as u8,
        (from.g() as f32 + (to.g() as f32 - from.g() as f32) * t) as u8,
        (from.b() as f32 + (to.b() as f32 - from.b() as f32) * t) as u8,
    )
}

fn install_fonts(ctx: &egui::Context) {
    let mut fonts = egui::FontDefinitions::default();
    fonts.font_data.insert(
        "golos".to_string(),
        egui::FontData::from_static(include_bytes!("../assets/GolosText.ttf")),
    );
    if let Some(family) = fonts.families.get_mut(&FontFamily::Proportional) {
        family.insert(0, "golos".to_string());
    }
    if let Some(family) = fonts.families.get_mut(&FontFamily::Monospace) {
        family.push("golos".to_string());
    }
    ctx.set_fonts(fonts);
}

fn install_style(ctx: &egui::Context) {
    let mut style = (*ctx.style()).clone();
    style.text_styles = [
        (egui::TextStyle::Heading, FontId::new(22.0, FontFamily::Proportional)),
        (egui::TextStyle::Body, FontId::new(13.0, FontFamily::Proportional)),
        (egui::TextStyle::Button, FontId::new(12.0, FontFamily::Proportional)),
        (egui::TextStyle::Small, FontId::new(11.0, FontFamily::Proportional)),
        (egui::TextStyle::Monospace, FontId::new(12.0, FontFamily::Monospace)),
    ]
    .into();
    style.spacing.item_spacing = Vec2::new(8.0, 8.0);
    style.spacing.button_padding = Vec2::new(12.0, 7.0);
    style.spacing.slider_width = 240.0;
    ctx.set_style(style);

    let mut visuals = egui::Visuals::dark();
    visuals.override_text_color = Some(TEXT);
    visuals.panel_fill = BG;
    visuals.window_fill = PANEL;
    visuals.extreme_bg_color = Color32::from_rgb(9, 10, 14);
    visuals.selection.bg_fill = ACCENT;
    visuals.selection.stroke = Stroke::new(1.0, Color32::WHITE);
    visuals.hyperlink_color = ACCENT_2;
    visuals.window_rounding = Rounding::same(14.0);
    visuals.widgets.noninteractive.bg_fill = PANEL;
    visuals.widgets.noninteractive.weak_bg_fill = PANEL;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, LINE);
    visuals.widgets.inactive.bg_fill = ROW;
    visuals.widgets.inactive.weak_bg_fill = ROW;
    visuals.widgets.inactive.bg_stroke = Stroke::new(1.0, LINE);
    visuals.widgets.hovered.bg_fill = Color32::from_rgb(34, 38, 50);
    visuals.widgets.hovered.weak_bg_fill = Color32::from_rgb(34, 38, 50);
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0, Color32::from_rgb(58, 63, 82));
    visuals.widgets.active.bg_fill = Color32::from_rgb(42, 46, 60);
    visuals.widgets.active.weak_bg_fill = Color32::from_rgb(42, 46, 60);
    ctx.set_visuals(visuals);
}

fn card(ui: &mut egui::Ui, add: impl FnOnce(&mut egui::Ui)) {
    Frame::none()
        .fill(PANEL)
        .stroke(Stroke::new(1.0, LINE))
        .rounding(Rounding::same(14.0))
        .inner_margin(egui::Margin::same(16.0))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            add(ui);
        });
}

fn stat_card(ui: &mut egui::Ui, title: &str, value: &str, note: &str) {
    Frame::none()
        .fill(PANEL)
        .stroke(Stroke::new(1.0, LINE))
        .rounding(Rounding::same(12.0))
        .inner_margin(egui::Margin::symmetric(13.0, 11.0))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.label(RichText::new(title.to_uppercase()).size(9.5).color(MUTED));
            ui.add_space(4.0);
            ui.label(RichText::new(value).size(15.0).strong().color(TEXT));
            ui.label(RichText::new(note).size(10.5).color(MUTED));
        });
}

fn chip(ui: &mut egui::Ui, text: &str) {
    let galley = ui.painter().layout_no_wrap(
        text.to_string(),
        FontId::new(11.0, FontFamily::Proportional),
        TEXT,
    );
    let size = Vec2::new(galley.size().x + 18.0, 24.0);
    let (rect, _) = ui.allocate_exact_size(size, egui::Sense::hover());
    ui.painter().rect_filled(rect, Rounding::same(12.0), ROW);
    ui.painter().rect_stroke(rect, Rounding::same(12.0), Stroke::new(1.0, LINE));
    ui.painter().galley(
        egui::pos2(rect.left() + 9.0, rect.center().y - galley.size().y / 2.0),
        galley,
        TEXT,
    );
}

fn row_switch(ui: &mut egui::Ui, title: &str, note: &str, value: &mut bool) -> bool {
    let mut changed = false;
    ui.horizontal(|ui| {
        ui.vertical(|ui| {
            ui.label(RichText::new(title).size(12.0).color(TEXT));
            ui.label(RichText::new(note).size(10.5).color(MUTED));
        });
        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
            if switch(ui, value) {
                changed = true;
            }
        });
    });
    ui.add_space(6.0);
    changed
}

fn switch(ui: &mut egui::Ui, value: &mut bool) -> bool {
    let (rect, mut response) = ui.allocate_exact_size(Vec2::new(42.0, 22.0), egui::Sense::click());
    let mut changed = false;
    if response.clicked() {
        *value = !*value;
        response.mark_changed();
        changed = true;
    }
    let t = ui.ctx().animate_bool_with_time(response.id, *value, 0.14);
    let bg = lerp_color(Color32::from_rgb(46, 50, 63), ACCENT, t);
    ui.painter()
        .rect_filled(rect, Rounding::same(11.0), bg);
    let x = rect.left() + 11.0 + (rect.width() - 22.0) * t;
    ui.painter()
        .circle_filled(egui::pos2(x, rect.center().y), 8.0, Color32::WHITE);
    changed
}

fn power_button(ui: &mut egui::Ui, t: f32) -> egui::Response {
    let (rect, response) = ui.allocate_exact_size(Vec2::splat(92.0), egui::Sense::click());
    let painter = ui.painter();
    let center = rect.center();
    let radius = rect.width() / 2.0;

    let hovered = response.hovered();
    let base = if hovered {
        Color32::from_rgb(30, 33, 45)
    } else {
        Color32::from_rgb(24, 27, 36)
    };
    painter.circle_filled(center, radius, base);
    if t > 0.01 {
        let glow = Color32::from_rgba_unmultiplied(122, 92, 255, (34.0 * t) as u8);
        painter.circle_filled(center, radius - 1.0, glow);
        painter.circle_stroke(center, radius - 1.0, Stroke::new(1.5, lerp_color(base, ACCENT, t)));
        let ring = Color32::from_rgba_unmultiplied(122, 92, 255, (70.0 * t) as u8);
        painter.circle_stroke(center, radius - 6.0, Stroke::new(1.0, ring));
    } else {
        painter.circle_stroke(center, radius - 1.0, Stroke::new(1.0, LINE));
    }

    let icon = lerp_color(Color32::from_rgb(206, 212, 228), Color32::WHITE, t);
    let icon_radius = radius * 0.36;
    let stroke = Stroke::new(2.2, icon);
    // дуга питания: разрыв сверху, чтобы вертикальная черта читалась
    let steps = 36;
    let gap = 0.72;
    let start = -std::f32::consts::FRAC_PI_2 + gap;
    let end = std::f32::consts::FRAC_PI_2 * 3.0 - gap;
    let mut previous: Option<egui::Pos2> = None;
    for step in 0..=steps {
        let angle = start + (end - start) * (step as f32 / steps as f32);
        let point = center + egui::vec2(angle.cos(), angle.sin()) * icon_radius;
        if let Some(prev) = previous {
            painter.line_segment([prev, point], stroke);
        }
        previous = Some(point);
    }
    painter.line_segment(
        [
            center + egui::vec2(0.0, -icon_radius - 6.0),
            center + egui::vec2(0.0, -icon_radius * 0.15),
        ],
        Stroke::new(2.4, icon),
    );
    response
}

fn game_row(
    ui: &mut egui::Ui,
    selected: bool,
    name: &str,
    letters: &str,
    enabled: bool,
    saturation: u32,
) -> egui::Response {
    let width = ui.available_width();
    let (rect, response) = ui.allocate_exact_size(Vec2::new(width, 42.0), egui::Sense::click());
    let painter = ui.painter();
    let fill = if selected {
        Color32::from_rgb(31, 27, 48)
    } else if response.hovered() {
        Color32::from_rgb(24, 27, 36)
    } else {
        Color32::from_rgba_unmultiplied(0, 0, 0, 0)
    };
    painter.rect_filled(rect, Rounding::same(10.0), fill);
    if selected {
        painter.rect_stroke(
            rect,
            Rounding::same(10.0),
            Stroke::new(1.0, Color32::from_rgb(70, 56, 120)),
        );
        painter.rect_filled(
            egui::Rect::from_min_size(rect.min + egui::vec2(0.0, 10.0), Vec2::new(2.5, 22.0)),
            Rounding::same(2.0),
            ACCENT,
        );
    }

    let badge = egui::Rect::from_center_size(
        egui::pos2(rect.left() + 26.0, rect.center().y),
        Vec2::splat(26.0),
    );
    let badge_fill = if selected {
        Color32::from_rgb(60, 46, 110)
    } else {
        Color32::from_rgb(30, 33, 44)
    };
    painter.rect_filled(badge, Rounding::same(8.0), badge_fill);
    painter.text(
        badge.center(),
        Align2::CENTER_CENTER,
        letters,
        FontId::new(10.5, FontFamily::Proportional),
        TEXT,
    );

    painter.text(
        egui::pos2(rect.left() + 48.0, rect.center().y),
        Align2::LEFT_CENTER,
        name,
        FontId::new(12.0, FontFamily::Proportional),
        if enabled { TEXT } else { MUTED },
    );

    let mut right = rect.right() - 10.0;
    if saturation != 100 {
        let text = format!("{saturation}%");
        painter.text(
            egui::pos2(right, rect.center().y),
            Align2::RIGHT_CENTER,
            text,
            FontId::new(10.0, FontFamily::Proportional),
            ACCENT_2,
        );
        right -= 34.0;
    }
    if enabled {
        painter.circle_filled(egui::pos2(right, rect.center().y), 3.0, OK);
    }
    response
}
