//! Плашка внизу экрана: короткое подтверждение переключения.
//!
//! Рисуется в отдельном прозрачном окне поверх всех, живёт 2.2 с.

use crate::theme as t;
use crate::App;
use egui::{Color32, FontId, Stroke, Vec2};

const LIFE: f32 = 2.2;

pub fn draw(app: &mut App, ctx: &egui::Context) {
    if !app.store.settings.overlay || app.headless {
        return;
    }
    let (started, title, note) = match &app.toast {
        Some((started, title, note)) => (*started, title.clone(), note.clone()),
        None => return,
    };
    let elapsed = started.elapsed().as_secs_f32();
    if elapsed > LIFE {
        app.toast = None;
        return;
    }
    let alpha = if elapsed < 0.12 {
        elapsed / 0.12
    } else if elapsed > LIFE - 0.45 {
        ((LIFE - elapsed) / 0.45).clamp(0.0, 1.0)
    } else {
        1.0
    };
    ctx.request_repaint_after(std::time::Duration::from_millis(16));

    let size = Vec2::new(304.0, 50.0);
    let screen = ctx
        .input(|input| input.viewport().monitor_size)
        .unwrap_or_else(|| ctx.input(|input| input.screen_rect().size()));
    let position = egui::pos2(
        (screen.x - size.x) / 2.0,
        screen.y - size.y - 56.0,
    );

    let builder = egui::ViewportBuilder::default()
        .with_title("grtvSprain")
        .with_decorations(false)
        .with_transparent(true)
        .with_always_on_top()
        .with_resizable(false)
        .with_inner_size(size)
        .with_position(position)
        .with_taskbar(false)
        .with_close_button(false);

    let id = egui::ViewportId::from_hash_of("grtv-toast");
    ctx.show_viewport_immediate(id, builder, |ctx, _class| {
        egui::CentralPanel::default()
            .frame(egui::Frame::none())
            .show(ctx, |ui| {
                paint(ui, &title, &note, alpha);
            });
    });
}

/// Содержимое плашки — отдельно, чтобы его можно было отрисовать и в скриншот.
pub fn paint(ui: &mut egui::Ui, title: &str, note: &str, alpha: f32) {
    let rect = ui.max_rect();
    let alpha = alpha.clamp(0.0, 1.0);
    let painter = ui.painter();
    painter.rect_filled(
        rect,
        egui::Rounding::same(12.0),
        Color32::from_rgba_unmultiplied(17, 18, 22, (242.0 * alpha) as u8),
    );
    painter.rect_stroke(
        rect,
        egui::Rounding::same(12.0),
        Stroke::new(
            1.0,
            Color32::from_rgba_unmultiplied(46, 50, 58, (255.0 * alpha) as u8),
        ),
    );
    let bar = egui::Rect::from_min_size(
        rect.min + egui::vec2(10.0, 12.0),
        Vec2::new(2.5, rect.height() - 24.0),
    );
    painter.rect_filled(
        bar,
        egui::Rounding::same(2.0),
        Color32::from_rgba_unmultiplied(61, 214, 140, (255.0 * alpha) as u8),
    );

    let text_color = Color32::from_rgba_unmultiplied(231, 233, 237, (255.0 * alpha) as u8);
    let note_color = Color32::from_rgba_unmultiplied(138, 143, 152, (255.0 * alpha) as u8);
    painter.text(
        egui::pos2(rect.left() + 22.0, rect.center().y - 8.0),
        egui::Align2::LEFT_CENTER,
        title,
        FontId::new(12.5, t::semi()),
        text_color,
    );
    painter.text(
        egui::pos2(rect.left() + 22.0, rect.center().y + 8.0),
        egui::Align2::LEFT_CENTER,
        note,
        FontId::new(10.5, egui::FontFamily::Proportional),
        note_color,
    );

    // справа — значок состояния: кольцо питания
    let center = egui::pos2(rect.right() - 26.0, rect.center().y);
    let color = Color32::from_rgba_unmultiplied(61, 214, 140, (230.0 * alpha) as u8);
    painter.circle_stroke(center, 7.0, Stroke::new(1.4, color));
    painter.line_segment(
        [
            center + egui::vec2(0.0, -10.0),
            center + egui::vec2(0.0, -4.0),
        ],
        Stroke::new(1.6, color),
    );
}
