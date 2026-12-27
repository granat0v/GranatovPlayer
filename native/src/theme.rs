//! Визуальный язык приложения: палитра, типографика и готовые элементы.
//!
//! Правила простые: почти чёрный фон, один сдержанный акцент, тонкие
//! волосяные линии вместо рамок и теней, шаг сетки 8 px, три веса шрифта.

use egui::{
    Align, Align2, Color32, FontFamily, FontId, Frame, Layout, Response, RichText, Rounding, Sense,
    Stroke, Ui, Vec2,
};

// ── палитра ────────────────────────────────────────────────────────────────
pub const BG: Color32 = Color32::from_rgb(9, 10, 12);
pub const SURFACE: Color32 = Color32::from_rgb(15, 16, 19);
pub const SURFACE_2: Color32 = Color32::from_rgb(20, 22, 26);
pub const SURFACE_3: Color32 = Color32::from_rgb(26, 29, 34);
pub const HAIRLINE: Color32 = Color32::from_rgb(31, 34, 39);
pub const TEXT: Color32 = Color32::from_rgb(231, 233, 237);
pub const DIM: Color32 = Color32::from_rgb(138, 143, 152);
pub const FAINT: Color32 = Color32::from_rgb(93, 98, 108);
pub const ACCENT: Color32 = Color32::from_rgb(126, 116, 255);
pub const ACCENT_HAIRLINE: Color32 = Color32::from_rgb(56, 51, 96);
pub const ON: Color32 = Color32::from_rgb(61, 214, 140);
pub const ON_HAIRLINE: Color32 = Color32::from_rgb(30, 62, 47);
pub const DANGER: Color32 = Color32::from_rgb(229, 112, 110);

pub const RADIUS: f32 = 10.0;
pub const RADIUS_SM: f32 = 6.0;
pub const GAP: f32 = 8.0;

// ── типографика ────────────────────────────────────────────────────────────
pub fn semi() -> FontFamily {
    FontFamily::Name("semi".into())
}

pub fn title(text: impl Into<String>) -> RichText {
    RichText::new(text).size(19.0).family(semi()).color(TEXT)
}

pub fn subtitle(text: impl Into<String>) -> RichText {
    RichText::new(text).size(12.0).color(DIM)
}

pub fn label(text: impl Into<String>) -> RichText {
    RichText::new(text).size(12.5).family(semi()).color(TEXT)
}

pub fn body(text: impl Into<String>) -> RichText {
    RichText::new(text).size(12.0).color(DIM)
}

pub fn micro(text: impl Into<String>) -> RichText {
    RichText::new(text.into().to_uppercase())
        .size(9.5)
        .color(FAINT)
}

pub fn value(text: impl Into<String>) -> RichText {
    RichText::new(text).size(13.0).family(semi()).color(TEXT)
}

pub fn install(ctx: &egui::Context) {
    let mut fonts = egui::FontDefinitions::default();
    fonts.font_data.insert(
        "golos".to_owned(),
        egui::FontData::from_static(include_bytes!("../assets/GolosText.ttf")),
    );
    fonts.font_data.insert(
        "golos-med".to_owned(),
        egui::FontData::from_static(include_bytes!("../assets/GolosText-Medium.ttf")),
    );
    fonts.font_data.insert(
        "golos-semi".to_owned(),
        egui::FontData::from_static(include_bytes!("../assets/GolosText-SemiBold.ttf")),
    );
    if let Some(family) = fonts.families.get_mut(&FontFamily::Proportional) {
        family.insert(0, "golos-med".to_owned());
        family.push("golos".to_owned());
    }
    fonts.families.insert(
        semi(),
        vec![
            "golos-semi".to_owned(),
            "golos-med".to_owned(),
            "golos".to_owned(),
        ],
    );
    if let Some(family) = fonts.families.get_mut(&FontFamily::Monospace) {
        family.push("golos-med".to_owned());
    }
    ctx.set_fonts(fonts);

    let mut style = (*ctx.style()).clone();
    style.text_styles = [
        (
            egui::TextStyle::Heading,
            FontId::new(19.0, semi()),
        ),
        (
            egui::TextStyle::Body,
            FontId::new(12.5, FontFamily::Proportional),
        ),
        (
            egui::TextStyle::Button,
            FontId::new(12.0, FontFamily::Proportional),
        ),
        (
            egui::TextStyle::Small,
            FontId::new(11.0, FontFamily::Proportional),
        ),
        (
            egui::TextStyle::Monospace,
            FontId::new(11.5, FontFamily::Monospace),
        ),
    ]
    .into();
    style.spacing.item_spacing = Vec2::new(6.0, 6.0);
    style.spacing.button_padding = Vec2::new(10.0, 5.0);
    style.spacing.interact_size.y = 26.0;
    style.spacing.scroll.bar_width = 6.0;
    ctx.set_style(style);

    let mut visuals = egui::Visuals::dark();
    visuals.override_text_color = Some(TEXT);
    visuals.panel_fill = BG;
    visuals.window_fill = SURFACE;
    visuals.extreme_bg_color = Color32::from_rgb(7, 8, 10);
    visuals.faint_bg_color = SURFACE_2;
    visuals.selection.bg_fill = Color32::from_rgb(48, 44, 88);
    visuals.selection.stroke = Stroke::new(1.0, TEXT);
    visuals.hyperlink_color = ACCENT;
    visuals.window_rounding = Rounding::same(12.0);
    visuals.menu_rounding = Rounding::same(8.0);
    visuals.widgets.noninteractive.bg_fill = SURFACE;
    visuals.widgets.noninteractive.weak_bg_fill = SURFACE;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, HAIRLINE);
    visuals.widgets.inactive.bg_fill = SURFACE_2;
    visuals.widgets.inactive.weak_bg_fill = SURFACE_2;
    visuals.widgets.inactive.bg_stroke = Stroke::new(1.0, HAIRLINE);
    visuals.widgets.hovered.bg_fill = SURFACE_3;
    visuals.widgets.hovered.weak_bg_fill = SURFACE_3;
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0, Color32::from_rgb(44, 48, 56));
    visuals.widgets.active.bg_fill = Color32::from_rgb(33, 36, 42);
    visuals.widgets.active.weak_bg_fill = Color32::from_rgb(33, 36, 42);
    visuals.widgets.active.bg_stroke = Stroke::new(1.0, ACCENT_HAIRLINE);
    ctx.set_visuals(visuals);
}

pub fn hair() -> Stroke {
    Stroke::new(1.0, HAIRLINE)
}

/// Карточка: поверхность, волосяная рамка, внутренний отступ.
pub fn card(ui: &mut Ui, add: impl FnOnce(&mut Ui)) {
    Frame::none()
        .fill(SURFACE)
        .stroke(hair())
        .rounding(Rounding::same(RADIUS))
        .inner_margin(egui::Margin::symmetric(16.0, 14.0))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            add(ui);
        });
}

pub fn hairline(ui: &mut Ui) {
    ui.add_space(GAP);
    let width = ui.available_width();
    let (rect, _) = ui.allocate_exact_size(Vec2::new(width, 1.0), Sense::hover());
    ui.painter().rect_filled(rect, Rounding::same(0.0), HAIRLINE);
    ui.add_space(GAP);
}

/// Заголовок секции: микро-подпись + пояснение справа.
pub fn section_head(ui: &mut Ui, text: &str, note: Option<&str>) {
    ui.horizontal(|ui| {
        ui.label(micro(text));
        if let Some(note) = note {
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.label(RichText::new(note).size(10.5).color(FAINT));
            });
        }
    });
    ui.add_space(4.0);
}

pub fn chip(ui: &mut Ui, text: &str, tone: Tone) {
    let (fill, stroke, color) = match tone {
        Tone::Neutral => (SURFACE_2, HAIRLINE, DIM),
        Tone::Accent => (
            Color32::from_rgb(28, 26, 45),
            ACCENT_HAIRLINE,
            Color32::from_rgb(168, 160, 255),
        ),
        Tone::On => (ON_HAIRLINE, Color32::from_rgb(36, 74, 55), ON),
    };
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(10.5, FontFamily::Proportional),
        color,
    );
    let size = Vec2::new(galley.size().x + 14.0, 19.0);
    let (rect, _) = ui.allocate_exact_size(size, Sense::hover());
    ui.painter().rect_filled(rect, Rounding::same(5.0), fill);
    ui.painter()
        .rect_stroke(rect, Rounding::same(5.0), Stroke::new(1.0, stroke));
    ui.painter().galley(
        egui::pos2(rect.left() + 7.0, rect.center().y - galley.size().y / 2.0),
        galley,
        color,
    );
}

#[derive(Clone, Copy)]
pub enum Tone {
    Neutral,
    Accent,
    On,
}

#[derive(Clone, Copy)]
pub enum Kind {
    Primary,
    Ghost,
}

pub fn button(ui: &mut Ui, text: &str, kind: Kind) -> Response {
    let (fill, stroke, color) = match kind {
        Kind::Primary => (
            Color32::from_rgb(30, 28, 48),
            ACCENT_HAIRLINE,
            Color32::from_rgb(178, 172, 255),
        ),
        Kind::Ghost => (SURFACE_2, HAIRLINE, TEXT),
    };
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(12.0, FontFamily::Proportional),
        color,
    );
    let size = Vec2::new(galley.size().x + 24.0, 28.0);
    let (rect, response) = ui.allocate_exact_size(size, Sense::click());
    let hovered = response.hovered();
    let fill = if hovered {
        lighten(fill, 6)
    } else {
        fill
    };
    ui.painter().rect_filled(rect, Rounding::same(7.0), fill);
    ui.painter()
        .rect_stroke(rect, Rounding::same(7.0), Stroke::new(1.0, stroke));
    ui.painter().galley(
        egui::pos2(
            rect.center().x - galley.size().x / 2.0,
            rect.center().y - galley.size().y / 2.0,
        ),
        galley,
        color,
    );
    response
}

/// Переключатель 34×20 с плавным ходом.
pub fn switch(ui: &mut Ui, value: &mut bool) -> bool {
    let (rect, mut response) = ui.allocate_exact_size(Vec2::new(34.0, 20.0), Sense::click());
    let mut changed = false;
    if response.clicked() {
        *value = !*value;
        response.mark_changed();
        changed = true;
    }
    let t = ui.ctx().animate_bool_with_time(response.id, *value, 0.12);
    let track = if response.hovered() {
        mix(SURFACE_3, ACCENT, t)
    } else {
        mix(Color32::from_rgb(38, 41, 48), ACCENT, t)
    };
    ui.painter().rect_filled(rect, Rounding::same(10.0), track);
    if t < 0.5 {
        ui.painter()
            .rect_stroke(rect, Rounding::same(10.0), hair());
    }
    let x = rect.left() + 10.0 + (rect.width() - 20.0) * t;
    ui.painter()
        .circle_filled(egui::pos2(x, rect.center().y), 7.0, Color32::from_rgb(238, 239, 242));
    changed
}

/// Ползунок 0…max с шагом 5 и тонкой дорожкой.
pub fn slider(ui: &mut Ui, value: &mut u32, max: u32) -> bool {
    let width = ui.available_width();
    let (rect, mut response) =
        ui.allocate_exact_size(Vec2::new(width, 24.0), Sense::click_and_drag());
    let track_left = rect.left() + 6.0;
    let track_right = rect.right() - 6.0;
    if response.dragged() || response.clicked() {
        if let Some(position) = ui.ctx().pointer_interact_pos() {
            let t = ((position.x - track_left) / (track_right - track_left)).clamp(0.0, 1.0);
            let next = (((t * max as f32).round() as u32) / 5 * 5).min(max);
            if next != *value {
                *value = next;
                response.mark_changed();
            }
        }
    }
    let t = *value as f32 / max as f32;
    let x = track_left + (track_right - track_left) * t;
    let active = response.hovered() || response.dragged();

    let track = egui::Rect::from_min_max(
        egui::pos2(track_left, rect.center().y - 1.5),
        egui::pos2(track_right, rect.center().y + 1.5),
    );
    ui.painter()
        .rect_filled(track, Rounding::same(2.0), Color32::from_rgb(36, 39, 46));
    // нейтральная засечка на 100 %
    let neutral = track_left + (track_right - track_left) * (100.0 / max as f32);
    ui.painter().rect_filled(
        egui::Rect::from_min_max(
            egui::pos2(neutral - 0.5, rect.center().y - 4.5),
            egui::pos2(neutral + 0.5, rect.center().y + 4.5),
        ),
        Rounding::same(0.0),
        FAINT,
    );
    let filled = egui::Rect::from_min_max(track.min, egui::pos2(x, track.max.y));
    ui.painter().rect_filled(
        filled,
        Rounding::same(2.0),
        if active { ACCENT } else { Color32::from_rgb(96, 88, 190) },
    );
    ui.painter()
        .circle_filled(egui::pos2(x, rect.center().y), 6.5, BG);
    ui.painter().circle_filled(
        egui::pos2(x, rect.center().y),
        5.0,
        if active {
            Color32::WHITE
        } else {
            Color32::from_rgb(212, 214, 220)
        },
    );
    response.changed()
}

/// Строка настройки: заголовок, пояснение, переключатель справа.
pub fn setting_row(ui: &mut Ui, title: &str, note: &str, value: &mut bool) -> bool {
    let mut changed = false;
    ui.horizontal(|ui| {
        ui.vertical(|ui| {
            ui.add_space(2.0);
            ui.label(label(title));
            ui.label(RichText::new(note).size(11.0).color(FAINT));
        });
        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
            if switch(ui, value) {
                changed = true;
            }
        });
    });
    changed
}

/// Маленькая кнопка в шапке списка.
pub fn mini_button(ui: &mut Ui, text: &str) -> Response {
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(10.0, FontFamily::Proportional),
        DIM,
    );
    let (rect, response) = ui.allocate_exact_size(
        Vec2::new(galley.size().x + 16.0, 20.0),
        Sense::click(),
    );
    let fill = if response.hovered() {
        SURFACE_3
    } else {
        SURFACE_2
    };
    ui.painter().rect_filled(rect, Rounding::same(5.0), fill);
    ui.painter()
        .rect_stroke(rect, Rounding::same(5.0), hair());
    ui.painter().galley(
        egui::pos2(
            rect.center().x - galley.size().x / 2.0,
            rect.center().y - galley.size().y / 2.0,
        ),
        galley,
        DIM,
    );
    response
}

/// Ключ-подсказка: `F8`.
pub fn kbd(ui: &mut Ui, text: &str) {
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(10.5, FontFamily::Monospace),
        DIM,
    );
    let size = Vec2::new(galley.size().x + 12.0, 18.0);
    let (rect, _) = ui.allocate_exact_size(size, Sense::hover());
    ui.painter()
        .rect_filled(rect, Rounding::same(4.0), SURFACE_2);
    ui.painter()
        .rect_stroke(rect, Rounding::same(4.0), hair());
    ui.painter().galley(
        egui::pos2(
            rect.center().x - galley.size().x / 2.0,
            rect.center().y - galley.size().y / 2.0,
        ),
        galley,
        DIM,
    );
}

/// Значок игры: две буквы в квадрате.
pub fn monogram(ui: &mut Ui, letters: &str, selected: bool, installed: bool) {
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(24.0), Sense::hover());
    let fill = if selected {
        Color32::from_rgb(34, 31, 56)
    } else {
        SURFACE_2
    };
    ui.painter().rect_filled(rect, Rounding::same(6.0), fill);
    if selected {
        ui.painter()
            .rect_stroke(rect, Rounding::same(6.0), Stroke::new(1.0, ACCENT_HAIRLINE));
    }
    ui.painter().text(
        rect.center(),
        Align2::CENTER_CENTER,
        letters,
        FontId::new(9.5, semi()),
        if selected {
            Color32::from_rgb(186, 180, 255)
        } else if installed {
            TEXT
        } else {
            DIM
        },
    );
}

pub fn mix(from: Color32, to: Color32, t: f32) -> Color32 {
    let t = t.clamp(0.0, 1.0);
    Color32::from_rgba_premultiplied(
        (from.r() as f32 + (to.r() as f32 - from.r() as f32) * t) as u8,
        (from.g() as f32 + (to.g() as f32 - from.g() as f32) * t) as u8,
        (from.b() as f32 + (to.b() as f32 - from.b() as f32) * t) as u8,
        (from.a() as f32 + (to.a() as f32 - from.a() as f32) * t) as u8,
    )
}

fn lighten(color: Color32, amount: u8) -> Color32 {
    Color32::from_rgb(
        color.r().saturating_add(amount),
        color.g().saturating_add(amount),
        color.b().saturating_add(amount),
    )
}

/// График кривой: по горизонтали — значение канала, по вертикали — после
/// цветокора. Диагональ — «как есть».
pub fn curve_plot(ui: &mut Ui, percent: u32, size: Vec2) {
    let (rect, _) = ui.allocate_exact_size(size, Sense::hover());
    ui.painter()
        .rect_filled(rect, Rounding::same(6.0), Color32::from_rgb(12, 13, 16));
    ui.painter()
        .rect_stroke(rect, Rounding::same(6.0), hair());
    let inner = rect.shrink(7.0);
    for step in 1..4 {
        let fraction = step as f32 / 4.0;
        let x = inner.left() + inner.width() * fraction;
        let y = inner.top() + inner.height() * fraction;
        ui.painter().line_segment(
            [egui::pos2(x, inner.top()), egui::pos2(x, inner.bottom())],
            Stroke::new(1.0, Color32::from_rgb(22, 24, 29)),
        );
        ui.painter().line_segment(
            [egui::pos2(inner.left(), y), egui::pos2(inner.right(), y)],
            Stroke::new(1.0, Color32::from_rgb(22, 24, 29)),
        );
    }
    ui.painter().line_segment(
        [
            egui::pos2(inner.left(), inner.bottom()),
            egui::pos2(inner.right(), inner.top()),
        ],
        Stroke::new(1.0, Color32::from_rgb(48, 52, 60)),
    );
    let steps = 72;
    let mut previous: Option<egui::Pos2> = None;
    for step in 0..=steps {
        let value = step as f32 / steps as f32;
        let output = crate::engine::curve(value, percent);
        let point = egui::pos2(
            inner.left() + inner.width() * value,
            inner.bottom() - inner.height() * output,
        );
        if let Some(prev) = previous {
            ui.painter()
                .line_segment([prev, point], Stroke::new(1.6, ACCENT));
        }
        previous = Some(point);
    }
}

/// Образцы «как есть / как будет»: две полосы и подпись.
pub fn swatches(ui: &mut Ui, percent: u32, height: f32) {
    let samples = [
        Color32::from_rgb(186, 86, 86),
        Color32::from_rgb(196, 150, 70),
        Color32::from_rgb(84, 164, 108),
        Color32::from_rgb(78, 126, 190),
        Color32::from_rgb(130, 98, 196),
        Color32::from_rgb(190, 100, 160),
    ];
    let width = ui.available_width();
    let (rect, _) = ui.allocate_exact_size(Vec2::new(width, height), Sense::hover());
    let caption = 12.0;
    let row = ((height - caption - 5.0) / 2.0).max(8.0);
    let cell = (width - 5.0 * 4.0) / 6.0;
    for (index, sample) in samples.iter().enumerate() {
        let left = rect.left() + index as f32 * (cell + 4.0);
        let top = egui::Rect::from_min_size(egui::pos2(left, rect.top()), Vec2::new(cell, row));
        let bottom = egui::Rect::from_min_size(
            egui::pos2(left, rect.top() + row + 3.0),
            Vec2::new(cell, row),
        );
        ui.painter()
            .rect_filled(top, Rounding::same(3.0), *sample);
        ui.painter()
            .rect_filled(bottom, Rounding::same(3.0), boost(*sample, percent));
    }
    let baseline = rect.bottom() - caption / 2.0;
    ui.painter().text(
        egui::pos2(rect.left(), baseline),
        Align2::LEFT_CENTER,
        "как есть",
        FontId::new(9.0, FontFamily::Proportional),
        FAINT,
    );
    ui.painter().text(
        egui::pos2(rect.right(), baseline),
        Align2::RIGHT_CENTER,
        if percent == 100 {
            "без изменений".to_string()
        } else {
            format!("{percent} %")
        },
        FontId::new(9.0, FontFamily::Proportional),
        FAINT,
    );
}

/// Тот же расчёт, что и в гамма-таблице, — только для предпросмотра.
pub fn boost(color: Color32, percent: u32) -> Color32 {
    let channel = |value: u8| -> u8 {
        let scaled = crate::engine::curve(value as f32 / 255.0, percent);
        (scaled * 255.0).round().clamp(0.0, 255.0) as u8
    };
    Color32::from_rgb(channel(color.r()), channel(color.g()), channel(color.b()))
}
