//! Визуальный язык: палитра, шрифты и элементы управления.
//!
//! Правила: почти чёрный фон, один акцент, волосяные линии вместо рамок,
//! никаких градиентов, свечений, теней и эмодзи. Шаг сетки 8 px, радиусы
//! 6/8/12 только там, где элемент действительно нажимается.

use egui::{
    Align, Align2, Color32, FontFamily, FontId, Frame, Layout, Response, RichText, Rounding, Sense,
    Stroke, Ui, Vec2,
};

// ── палитра ────────────────────────────────────────────────────────────────
pub const BG: Color32 = Color32::from_rgb(10, 11, 13);
pub const RAIL: Color32 = Color32::from_rgb(7, 8, 10);
pub const SURFACE: Color32 = Color32::from_rgb(17, 19, 23);
pub const SURFACE_2: Color32 = Color32::from_rgb(23, 26, 31);
pub const SURFACE_3: Color32 = Color32::from_rgb(30, 34, 40);
pub const HAIRLINE: Color32 = Color32::from_rgb(35, 38, 44);
pub const HAIRLINE_SOFT: Color32 = Color32::from_rgb(25, 28, 33);
pub const TEXT: Color32 = Color32::from_rgb(236, 238, 241);
pub const DIM: Color32 = Color32::from_rgb(154, 160, 170);
pub const FAINT: Color32 = Color32::from_rgb(107, 114, 128);
pub const ACCENT: Color32 = Color32::from_rgb(126, 116, 255);
pub const ACCENT_TEXT: Color32 = Color32::from_rgb(185, 179, 255);
pub const ON: Color32 = Color32::from_rgb(61, 214, 140);
pub const DANGER: Color32 = Color32::from_rgb(229, 112, 110);

pub const GAP: f32 = 8.0;
pub const EYEBROW: f32 = 110.0;

// ── типографика ────────────────────────────────────────────────────────────
pub fn semi() -> FontFamily {
    FontFamily::Name("semi".into())
}

pub fn display(text: impl Into<String>) -> RichText {
    RichText::new(text).size(28.0).family(semi()).color(TEXT)
}

pub fn heading(text: impl Into<String>) -> RichText {
    RichText::new(text).size(14.0).family(semi()).color(TEXT)
}

pub fn label(text: impl Into<String>) -> RichText {
    RichText::new(text).size(12.5).family(semi()).color(TEXT)
}

pub fn body(text: impl Into<String>) -> RichText {
    RichText::new(text).size(11.5).color(DIM)
}

pub fn micro(text: impl Into<String>) -> RichText {
    RichText::new(text.into().to_uppercase())
        .size(9.5)
        .color(FAINT)
        .family(semi())
}

pub fn value(text: impl Into<String>) -> RichText {
    RichText::new(text).size(13.0).family(semi()).color(TEXT)
}

pub fn mono(text: impl Into<String>) -> RichText {
    RichText::new(text)
        .size(11.0)
        .family(FontFamily::Monospace)
        .color(DIM)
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
        (egui::TextStyle::Heading, FontId::new(14.0, semi())),
        (egui::TextStyle::Body, FontId::new(12.0, FontFamily::Proportional)),
        (egui::TextStyle::Button, FontId::new(12.0, FontFamily::Proportional)),
        (egui::TextStyle::Small, FontId::new(10.5, FontFamily::Proportional)),
        (egui::TextStyle::Monospace, FontId::new(11.0, FontFamily::Monospace)),
    ]
    .into();
    style.spacing.item_spacing = Vec2::new(6.0, 6.0);
    style.spacing.button_padding = Vec2::new(10.0, 5.0);
    style.spacing.interact_size.y = 24.0;
    style.spacing.scroll.bar_width = 5.0;
    ctx.set_style(style);

    let mut visuals = egui::Visuals::dark();
    visuals.override_text_color = Some(TEXT);
    visuals.panel_fill = BG;
    visuals.window_fill = SURFACE;
    visuals.extreme_bg_color = Color32::from_rgb(8, 9, 11);
    visuals.faint_bg_color = SURFACE_2;
    visuals.selection.bg_fill = Color32::from_rgb(44, 40, 82);
    visuals.selection.stroke = Stroke::new(1.0, TEXT);
    visuals.hyperlink_color = ACCENT;
    visuals.window_rounding = Rounding::same(10.0);
    visuals.menu_rounding = Rounding::same(8.0);
    visuals.widgets.noninteractive.bg_fill = BG;
    visuals.widgets.noninteractive.weak_bg_fill = BG;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, HAIRLINE_SOFT);
    visuals.widgets.inactive.bg_fill = SURFACE_2;
    visuals.widgets.inactive.weak_bg_fill = SURFACE_2;
    visuals.widgets.inactive.bg_stroke = Stroke::new(1.0, HAIRLINE);
    visuals.widgets.hovered.bg_fill = SURFACE_3;
    visuals.widgets.hovered.weak_bg_fill = SURFACE_3;
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0, Color32::from_rgb(48, 52, 60));
    visuals.widgets.active.bg_fill = Color32::from_rgb(38, 42, 49);
    visuals.widgets.active.weak_bg_fill = Color32::from_rgb(38, 42, 49);
    visuals.widgets.active.bg_stroke = Stroke::new(1.0, Color32::from_rgb(66, 60, 120));
    ctx.set_visuals(visuals);
}

pub fn hair() -> Stroke {
    Stroke::new(1.0, HAIRLINE)
}

/// Строка фиксированной высоты: контент по центру, ширина — вся доступная.
/// Без этого `Layout::right_to_left` растягивает строку на всю панель.
pub fn row(ui: &mut Ui, height: f32, add: impl FnOnce(&mut Ui)) {
    let width = ui.available_width();
    ui.allocate_ui_with_layout(
        Vec2::new(width, height),
        Layout::left_to_right(Align::Center),
        |ui| {
            ui.set_width(width);
            add(ui);
        },
    );
}

/// Волосяная линия на всю ширину.
pub fn hairline(ui: &mut Ui) {
    let width = ui.available_width();
    let (rect, _) = ui.allocate_exact_size(Vec2::new(width, 1.0), Sense::hover());
    ui.painter().rect_filled(rect, Rounding::same(0.0), HAIRLINE);
}

/// Линия с отступом сверху и снизу.
pub fn rule(ui: &mut Ui, space: f32) {
    ui.add_space(space);
    hairline(ui);
    ui.add_space(space);
}

/// Секция в редакционном стиле: слева узкая колонка с надписью, справа — суть.
/// Никакой «карточки»: разделяет только волосяная линия над заголовком.
pub fn section(ui: &mut Ui, title: &str, note: Option<&str>, add: impl FnOnce(&mut Ui)) {
    hairline(ui);
    ui.add_space(14.0);
    ui.horizontal_top(|ui| {
        ui.allocate_ui_with_layout(
            Vec2::new(EYEBROW, 28.0),
            Layout::top_down(Align::Min),
            |ui| {
                ui.add_space(2.0);
                ui.label(micro(title));
                if let Some(note) = note {
                    ui.add_space(2.0);
                    ui.label(RichText::new(note).size(10.0).color(FAINT));
                }
            },
        );
        ui.vertical(|ui| {
            ui.set_width(ui.available_width());
            add(ui);
        });
    });
    ui.add_space(16.0);
}

/// Сплошная кнопка основного действия.
pub fn primary_button(ui: &mut Ui, text: &str, enabled: bool) -> Response {
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(12.0, semi()),
        Color32::from_rgb(12, 12, 18),
    );
    let size = Vec2::new(galley.size().x + 28.0, 32.0);
    let (rect, response) = ui.allocate_exact_size(size, Sense::click());
    let base = if enabled { ACCENT } else { Color32::from_rgb(48, 46, 70) };
    let fill = if !enabled {
        base
    } else if response.is_pointer_button_down_on() {
        darken(base, 12)
    } else if response.hovered() {
        lighten(base, 14)
    } else {
        base
    };
    let text_color = if enabled {
        Color32::from_rgb(12, 12, 18)
    } else {
        Color32::from_rgb(150, 148, 168)
    };
    ui.painter().rect_filled(rect, Rounding::same(8.0), fill);
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(12.0, semi()),
        text_color,
    );
    ui.painter().galley(
        egui::pos2(
            rect.center().x - galley.size().x / 2.0,
            rect.center().y - galley.size().y / 2.0,
        ),
        galley,
        text_color,
    );
    response
}

/// Кнопка второго плана: только рамка.
pub fn ghost_button(ui: &mut Ui, text: &str) -> Response {
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(11.5, FontFamily::Proportional),
        TEXT,
    );
    let size = Vec2::new(galley.size().x + 24.0, 30.0);
    let (rect, response) = ui.allocate_exact_size(size, Sense::click());
    let fill = if response.hovered() { SURFACE_2 } else { Color32::TRANSPARENT };
    ui.painter().rect_filled(rect, Rounding::same(8.0), fill);
    ui.painter()
        .rect_stroke(rect, Rounding::same(8.0), Stroke::new(1.0, HAIRLINE));
    ui.painter().galley(
        egui::pos2(
            rect.center().x - galley.size().x / 2.0,
            rect.center().y - galley.size().y / 2.0,
        ),
        galley,
        if response.hovered() { TEXT } else { DIM },
    );
    response
}

/// Тихая текстовая кнопка.
pub fn mini_button(ui: &mut Ui, text: &str) -> Response {
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(10.5, FontFamily::Proportional),
        DIM,
    );
    let (rect, response) =
        ui.allocate_exact_size(Vec2::new(galley.size().x + 14.0, 20.0), Sense::click());
    let fill = if response.hovered() { SURFACE_2 } else { Color32::TRANSPARENT };
    ui.painter().rect_filled(rect, Rounding::same(5.0), fill);
    let color = if response.hovered() { TEXT } else { DIM };
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(10.5, FontFamily::Proportional),
        color,
    );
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

/// Переключатель 36×20.
pub fn switch(ui: &mut Ui, value: &mut bool) -> bool {
    let (rect, mut response) = ui.allocate_exact_size(Vec2::new(36.0, 20.0), Sense::click());
    let mut changed = false;
    if response.clicked() {
        *value = !*value;
        response.mark_changed();
        changed = true;
    }
    let t = ui.ctx().animate_bool_with_time(response.id, *value, 0.12);
    let track = mix(Color32::from_rgb(42, 46, 53), ACCENT, t);
    ui.painter().rect_filled(rect, Rounding::same(10.0), track);
    if t < 0.5 {
        ui.painter().rect_stroke(rect, Rounding::same(10.0), hair());
    }
    let x = rect.left() + 10.0 + (rect.width() - 20.0) * t;
    ui.painter()
        .circle_filled(egui::pos2(x, rect.center().y), 7.0, Color32::from_rgb(240, 241, 244));
    changed
}

/// Ползунок 0…max с шагом 5.
pub fn slider(ui: &mut Ui, value: &mut u32, max: u32) -> bool {
    let width = ui.available_width();
    let (rect, mut response) =
        ui.allocate_exact_size(Vec2::new(width, 26.0), Sense::click_and_drag());
    let track_left = rect.left() + 7.0;
    let track_right = rect.right() - 7.0;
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
        egui::pos2(track_left, rect.center().y - 2.0),
        egui::pos2(track_right, rect.center().y + 2.0),
    );
    ui.painter()
        .rect_filled(track, Rounding::same(2.0), Color32::from_rgb(40, 44, 51));
    // засечка нейтрали — 100 %
    let neutral = track_left + (track_right - track_left) * (100.0 / max as f32);
    ui.painter().rect_filled(
        egui::Rect::from_min_max(
            egui::pos2(neutral - 0.5, rect.center().y - 5.0),
            egui::pos2(neutral + 0.5, rect.center().y + 5.0),
        ),
        Rounding::same(0.0),
        FAINT,
    );
    ui.painter().rect_filled(
        egui::Rect::from_min_max(track.min, egui::pos2(x, track.max.y)),
        Rounding::same(2.0),
        if active { ACCENT } else { Color32::from_rgb(104, 96, 200) },
    );
    ui.painter().circle_filled(egui::pos2(x, rect.center().y), 7.0, BG);
    ui.painter().circle_filled(
        egui::pos2(x, rect.center().y),
        5.5,
        if active { Color32::WHITE } else { Color32::from_rgb(216, 218, 224) },
    );
    response.changed()
}

/// Строка настройки: заголовок, пояснение, переключатель справа.
pub fn setting_row(ui: &mut Ui, title: &str, note: &str, value: &mut bool) -> bool {
    let mut changed = false;
    row(ui, 36.0, |ui| {
        ui.vertical(|ui| {
            ui.label(label(title));
            ui.add_space(1.0);
            ui.label(RichText::new(note).size(10.5).color(FAINT));
        });
        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
            if switch(ui, value) {
                changed = true;
            }
        });
    });
    changed
}

/// Клавиша-подсказка.
pub fn kbd(ui: &mut Ui, text: &str) {
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(10.0, FontFamily::Monospace),
        DIM,
    );
    let size = Vec2::new(galley.size().x + 12.0, 18.0);
    let (rect, _) = ui.allocate_exact_size(size, Sense::hover());
    ui.painter().rect_filled(rect, Rounding::same(4.0), SURFACE_2);
    ui.painter().rect_stroke(rect, Rounding::same(4.0), hair());
    ui.painter().galley(
        egui::pos2(
            rect.center().x - galley.size().x / 2.0,
            rect.center().y - galley.size().y / 2.0,
        ),
        galley,
        DIM,
    );
}

/// Точка состояния с подписью.
pub fn state(ui: &mut Ui, color: Color32, text: &str) {
    let galley = ui.painter().layout_no_wrap(
        text.to_owned(),
        FontId::new(11.0, FontFamily::Proportional),
        color,
    );
    let width = galley.size().x + 14.0;
    let (rect, _) = ui.allocate_exact_size(Vec2::new(width, 16.0), Sense::hover());
    ui.painter()
        .circle_filled(egui::pos2(rect.left() + 3.0, rect.center().y), 2.5, color);
    ui.painter().galley(
        egui::pos2(rect.left() + 12.0, rect.center().y - galley.size().y / 2.0),
        galley,
        color,
    );
}

/// Сегменты выбора: рамка одна на всех, выбранный — поверхность.
pub fn segmented(ui: &mut Ui, items: &[(&str, bool)]) -> Option<usize> {
    let mut picked = None;
    let height = 26.0;
    let widths: Vec<f32> = items
        .iter()
        .map(|(text, _)| {
            ui.painter()
                .layout_no_wrap(
                    (*text).to_owned(),
                    FontId::new(11.0, FontFamily::Proportional),
                    DIM,
                )
                .size()
                .x
                + 20.0
        })
        .collect();
    let total: f32 = widths.iter().sum::<f32>() + (items.len().saturating_sub(1)) as f32;
    let (outer, _) = ui.allocate_exact_size(Vec2::new(total, height), Sense::hover());
    ui.painter()
        .rect_filled(outer, Rounding::same(8.0), SURFACE);
    ui.painter()
        .rect_stroke(outer, Rounding::same(8.0), Stroke::new(1.0, HAIRLINE_SOFT));
    let mut x = outer.left();
    for (index, (text, selected)) in items.iter().enumerate() {
        let rect = egui::Rect::from_min_size(
            egui::pos2(x, outer.top()),
            Vec2::new(widths[index], height),
        );
        let response = ui.interact(rect, ui.id().with(("seg", index)), Sense::click());
        if *selected || response.hovered() {
            ui.painter().rect_filled(
                rect.shrink(2.0),
                Rounding::same(6.0),
                if *selected { SURFACE_3 } else { SURFACE_2 },
            );
        }
        ui.painter().text(
            rect.center(),
            Align2::CENTER_CENTER,
            *text,
            FontId::new(11.0, FontFamily::Proportional),
            if *selected { TEXT } else { DIM },
        );
        if response.clicked() {
            picked = Some(index);
        }
        x += widths[index] + 1.0;
    }
    picked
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

fn darken(color: Color32, amount: u8) -> Color32 {
    Color32::from_rgb(
        color.r().saturating_sub(amount),
        color.g().saturating_sub(amount),
        color.b().saturating_sub(amount),
    )
}

/// График кривой: по горизонтали — значение канала, по вертикали — после
/// цветокора. Прямая — «как есть», подпись снизу — где начинается эффект.
pub fn curve_plot(ui: &mut Ui, percent: u32, size: Vec2) {
    let (rect, _) = ui.allocate_exact_size(size, Sense::hover());
    ui.painter()
        .rect_filled(rect, Rounding::same(8.0), Color32::from_rgb(13, 14, 17));
    ui.painter()
        .rect_stroke(rect, Rounding::same(8.0), Stroke::new(1.0, HAIRLINE_SOFT));
    let inner = rect.shrink(10.0);
    for step in 1..4 {
        let fraction = step as f32 / 4.0;
        let x = inner.left() + inner.width() * fraction;
        let y = inner.top() + inner.height() * fraction;
        ui.painter().line_segment(
            [egui::pos2(x, inner.top()), egui::pos2(x, inner.bottom())],
            Stroke::new(1.0, Color32::from_rgb(23, 25, 30)),
        );
        ui.painter().line_segment(
            [egui::pos2(inner.left(), y), egui::pos2(inner.right(), y)],
            Stroke::new(1.0, Color32::from_rgb(23, 25, 30)),
        );
    }
    ui.painter().line_segment(
        [
            egui::pos2(inner.left(), inner.bottom()),
            egui::pos2(inner.right(), inner.top()),
        ],
        Stroke::new(1.0, Color32::from_rgb(52, 56, 64)),
    );
    let steps = 80;
    let mut previous: Option<egui::Pos2> = None;
    for step in 0..=steps {
        let value = step as f32 / steps as f32;
        let output = crate::engine::curve(value, percent);
        let point = egui::pos2(
            inner.left() + inner.width() * value,
            inner.bottom() - inner.height() * output,
        );
        if let Some(prev) = previous {
            ui.painter().line_segment([prev, point], Stroke::new(1.8, ACCENT));
        }
        previous = Some(point);
    }
    // Порог, ниже которого кривая совпадает с прямой.
    let pivot_x = inner.left() + inner.width() * crate::engine::PIVOT;
    ui.painter().line_segment(
        [
            egui::pos2(pivot_x, inner.top()),
            egui::pos2(pivot_x, inner.bottom()),
        ],
        Stroke::new(1.0, Color32::from_rgb(38, 41, 48)),
    );
    ui.painter().text(
        egui::pos2(inner.left(), rect.bottom() - 1.0),
        Align2::LEFT_BOTTOM,
        "тени не трогаем",
        FontId::new(8.5, FontFamily::Proportional),
        FAINT,
    );
}

/// Образцы «как есть / как будет»: полосы цвета и подписи.
pub fn swatches(ui: &mut Ui, percent: u32, height: f32) {
    let samples = [
        Color32::from_rgb(208, 74, 74),
        Color32::from_rgb(216, 158, 62),
        Color32::from_rgb(86, 176, 108),
        Color32::from_rgb(74, 132, 214),
        Color32::from_rgb(134, 96, 214),
        Color32::from_rgb(206, 92, 168),
    ];
    let width = ui.available_width();
    let (rect, _) = ui.allocate_exact_size(Vec2::new(width, height), Sense::hover());
    let gutter = 30.0;
    let row = ((height - 5.0) / 2.0).max(8.0);
    let cell = (width - gutter - 5.0 * 4.0) / 6.0;
    for (index, sample) in samples.iter().enumerate() {
        let left = rect.left() + gutter + index as f32 * (cell + 4.0);
        let top = egui::Rect::from_min_size(egui::pos2(left, rect.top()), Vec2::new(cell, row));
        let bottom = egui::Rect::from_min_size(
            egui::pos2(left, rect.top() + row + 4.0),
            Vec2::new(cell, row),
        );
        ui.painter().rect_filled(top, Rounding::same(4.0), *sample);
        ui.painter()
            .rect_filled(bottom, Rounding::same(4.0), boost(*sample, percent));
    }
    ui.painter().text(
        egui::pos2(rect.left(), rect.top() + row / 2.0),
        Align2::LEFT_CENTER,
        "до",
        FontId::new(9.0, FontFamily::Proportional),
        FAINT,
    );
    ui.painter().text(
        egui::pos2(rect.left(), rect.top() + row + 4.0 + row / 2.0),
        Align2::LEFT_CENTER,
        "после",
        FontId::new(9.0, FontFamily::Proportional),
        if percent == 100 { FAINT } else { ACCENT_TEXT },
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

/// Насколько выросла цветность на типичном насыщенном цвете.
///
/// Считается той же кривой, что уходит в гамма-таблицу: удобно показать
/// «+17 % цветности» вместо абстрактных процентов.
pub fn chroma_gain(percent: u32) -> i32 {
    let sample = Color32::from_rgb(208, 74, 74);
    let chroma = |color: Color32| -> i32 {
        let channels = [color.r(), color.g(), color.b()];
        let max = channels.iter().copied().max().unwrap_or(0) as i32;
        let min = channels.iter().copied().min().unwrap_or(0) as i32;
        max - min
    };
    let before = chroma(sample).max(1);
    let after = chroma(boost(sample, percent));
    ((after - before) as f32 / before as f32 * 100.0).round() as i32
}

/// Строка факта: микроподпись, значение и пояснение.
pub fn fact(ui: &mut Ui, width: f32, label_text: &str, value_text: &str, note: &str) {
    ui.allocate_ui_with_layout(
        Vec2::new(width, 58.0),
        Layout::top_down(Align::Min),
        |ui| {
            ui.label(micro(label_text));
            ui.add_space(3.0);
            ui.label(value_text_style(value_text));
            ui.add_space(1.0);
            ui.label(RichText::new(note).size(10.0).color(FAINT));
        },
    );
}

fn value_text_style(text: &str) -> RichText {
    RichText::new(text.to_owned())
        .size(14.0)
        .family(semi())
        .color(TEXT)
}

/// Тонкая вертикальная черта между колонками.
pub fn vline(ui: &mut Ui, height: f32) {
    ui.add_space(14.0);
    let (rect, _) = ui.allocate_exact_size(Vec2::new(1.0, height), Sense::hover());
    ui.painter()
        .vline(rect.center().x, rect.y_range(), Stroke::new(1.0, HAIRLINE_SOFT));
    ui.add_space(14.0);
}

/// Пустая заглушка фиксированной ширины, чтобы egui не прыгал.
pub fn spacer(ui: &mut Ui, width: f32, height: f32) {
    let (rect, _) = ui.allocate_exact_size(Vec2::new(width, height), Sense::hover());
    ui.painter().rect_filled(rect, Rounding::same(0.0), Color32::TRANSPARENT);
}

/// Обёртка панели без рамок.
pub fn panel_frame(fill: Color32) -> Frame {
    Frame::none().fill(fill)
}
