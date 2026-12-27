//! Плашка внизу экрана и затемнение на время смены режима.
//!
//! Оба окна прозрачные и поверх всех: у плашки не должно быть чёрного
//! прямоугольника под скруглениями, а затемнение не должно перекрывать
//! рабочий стол после переключения.

use crate::theme as t;
use crate::App;
use egui::{Color32, FontId, Stroke, Vec2};

const LIFE: f32 = 2.4;
/// Размер плашки: содержимое рисуется в это окно целиком, без полей.
pub const TOAST_SIZE: Vec2 = Vec2::new(336.0, 58.0);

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

    let screen = ctx
        .input(|input| input.viewport().monitor_size)
        .unwrap_or_else(|| ctx.input(|input| input.screen_rect().size()));
    let position = egui::pos2(
        ((screen.x - TOAST_SIZE.x) / 2.0).max(0.0),
        (screen.y - TOAST_SIZE.y - 56.0).max(0.0),
    );

    let builder = egui::ViewportBuilder::default()
        .with_title("grtvSprain")
        .with_decorations(false)
        .with_transparent(true)
        .with_always_on_top()
        .with_resizable(false)
        .with_inner_size(TOAST_SIZE)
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

/// Затемнение экрана на время смены режима: гаснем, меняем, возвращаем.
pub fn draw_fade(app: &mut App, ctx: &egui::Context) {
    if app.headless {
        return;
    }
    let alpha = match &app.fade {
        Some(fade) => fade.alpha(),
        None => return,
    };
    if alpha <= 0.002 {
        return;
    }
    let (width, height) = crate::sys::screen_size();
    if width < 320 || height < 240 {
        return;
    }
    let builder = egui::ViewportBuilder::default()
        .with_title("grtvSprain")
        .with_decorations(false)
        .with_transparent(true)
        .with_always_on_top()
        .with_resizable(false)
        .with_inner_size(Vec2::new(width as f32, height as f32))
        .with_position(egui::pos2(0.0, 0.0))
        .with_taskbar(false)
        .with_close_button(false);
    let id = egui::ViewportId::from_hash_of("grtv-fade");
    ctx.show_viewport_immediate(id, builder, |ctx, _class| {
        egui::CentralPanel::default()
            .frame(egui::Frame::none())
            .show(ctx, |ui| {
                ui.painter().rect_filled(
                    ui.max_rect(),
                    egui::Rounding::same(0.0),
                    Color32::from_black_alpha((alpha * 255.0).round().clamp(0.0, 255.0) as u8),
                );
            });
    });
}

/// Содержимое плашки — отдельно, чтобы его можно было отрисовать и в скриншот.
pub fn paint(ui: &mut egui::Ui, title: &str, note: &str, alpha: f32) {
    let rect = ui.max_rect();
    let alpha = alpha.clamp(0.0, 1.0);
    let painter = ui.painter();
    let tint = |r: u8, g: u8, b: u8, a: f32| {
        Color32::from_rgba_unmultiplied(r, g, b, (a * alpha * 255.0).round().clamp(0.0, 255.0) as u8)
    };

    // Подложка чуть светлее игрового фона и полупрозрачная: плашка «висит»
    // над картинкой, а не выглядит дырой.
    painter.rect_filled(rect, egui::Rounding::same(13.0), tint(27, 29, 35, 0.94));
    painter.rect_stroke(
        rect.shrink(0.5),
        egui::Rounding::same(13.0),
        Stroke::new(1.0, tint(62, 68, 78, 0.9)),
    );

    // Слева — акцентная засечка, она же индикатор состояния.
    let bar = egui::Rect::from_min_size(
        egui::pos2(rect.left() + 13.0, rect.center().y - 11.0),
        Vec2::new(2.5, 22.0),
    );
    painter.rect_filled(bar, egui::Rounding::same(2.0), tint(126, 116, 255, 1.0));

    painter.text(
        egui::pos2(rect.left() + 27.0, rect.center().y - 8.0),
        egui::Align2::LEFT_CENTER,
        title,
        FontId::new(12.5, t::semi()),
        tint(235, 237, 241, 1.0),
    );
    painter.text(
        egui::pos2(rect.left() + 27.0, rect.center().y + 9.0),
        egui::Align2::LEFT_CENTER,
        note,
        FontId::new(10.5, egui::FontFamily::Proportional),
        tint(146, 152, 162, 1.0),
    );

    // Справа — точка «включено».
    painter.circle_filled(
        egui::pos2(rect.right() - 22.0, rect.center().y),
        3.0,
        tint(61, 214, 140, 1.0),
    );
}
