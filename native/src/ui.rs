//! Раскладка окна: верхняя строка, список игр, основная панель.

use crate::theme as t;
use crate::App;
use egui::{Align, Color32, FontId, Frame, Layout, RichText, Sense, Stroke, Ui, Vec2};

pub fn draw(app: &mut App, ctx: &egui::Context) {
    top(app, ctx);
    status(app, ctx);
    rail(app, ctx);
    main_panel(app, ctx);
    crate::toast::draw(app, ctx);
}

// ── верхняя строка ─────────────────────────────────────────────────────────
fn top(app: &mut App, ctx: &egui::Context) {
    let stretched = app.stretched();
    egui::TopBottomPanel::top("top")
        .exact_height(48.0)
        .frame(
            Frame::none()
                .fill(t::BG)
                .inner_margin(egui::Margin::symmetric(16.0, 0.0)),
        )
        .show(ctx, |ui| {
            ui.horizontal_centered(|ui| {
                brand(ui);
                ui.add_space(6.0);
                ui.label(
                    RichText::new("grtvSprain")
                        .size(12.5)
                        .family(t::semi())
                        .color(t::TEXT),
                );
                t::chip(ui, "2.1", t::Tone::Neutral);

                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let (dot, text) = if stretched {
                        (t::ON, "Растяг включён")
                    } else {
                        (t::FAINT, "Растяг выключен")
                    };
                    ui.label(RichText::new(text).size(11.5).color(if stretched {
                        t::ON
                    } else {
                        t::DIM
                    }));
                    let (rect, _) = ui.allocate_exact_size(Vec2::splat(6.0), Sense::hover());
                    ui.painter().circle_filled(rect.center(), 2.5, dot);
                    ui.add_space(10.0);
                    t::kbd(ui, &app.hotkey_label());
                });
            });
            let rect = ui.max_rect();
            ui.painter().add(egui::Shape::line_segment(
                [rect.left_bottom(), rect.right_bottom()],
                Stroke::new(1.0, t::HAIRLINE),
            ));
        });
}

fn brand(ui: &mut Ui) {
    let (rect, _) = ui.allocate_exact_size(Vec2::splat(24.0), Sense::hover());
    ui.painter().rect_filled(
        rect,
        egui::Rounding::same(6.0),
        Color32::from_rgb(28, 26, 44),
    );
    ui.painter().rect_stroke(
        rect,
        egui::Rounding::same(6.0),
        Stroke::new(1.0, t::ACCENT_HAIRLINE),
    );
    ui.painter().text(
        rect.center(),
        egui::Align2::CENTER_CENTER,
        "4:3",
        FontId::new(8.5, t::semi()),
        Color32::from_rgb(178, 172, 255),
    );
}

// ── нижняя строка состояния ────────────────────────────────────────────────
fn status(app: &mut App, ctx: &egui::Context) {
    let text = app
        .error
        .clone()
        .unwrap_or_else(|| app.status.clone());
    let color = if app.error.is_some() { t::DANGER } else { t::FAINT };
    let monitor = app
        .engine
        .primary()
        .map(|monitor| format!("{}×{} · {} Гц", monitor.width, monitor.height, monitor.refresh))
        .unwrap_or_else(|| "дисплей не найден".to_string());
    egui::TopBottomPanel::bottom("status")
        .exact_height(30.0)
        .frame(
            Frame::none()
                .fill(t::BG)
                .inner_margin(egui::Margin::symmetric(16.0, 0.0)),
        )
        .show(ctx, |ui| {
            let rect = ui.max_rect();
            ui.painter().add(egui::Shape::line_segment(
                [rect.left_top(), rect.right_top()],
                Stroke::new(1.0, t::HAIRLINE),
            ));
            ui.horizontal_centered(|ui| {
                ui.label(RichText::new(text).size(10.5).color(color));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    ui.label(RichText::new(monitor).size(10.5).color(t::FAINT));
                });
            });
        });
}

// ── список игр ─────────────────────────────────────────────────────────────
fn rail(app: &mut App, ctx: &egui::Context) {
    let visible: Vec<usize> = app.visible_games();
    let active = app.store.settings.active_index();
    let total = app.store.settings.games.len();
    let installed = app.store.settings.games.iter().filter(|game| game.installed).count();
    let mut clicked: Option<usize> = None;
    let mut rescan = false;

    egui::SidePanel::left("rail")
        .resizable(false)
        .exact_width(272.0)
        .frame(
            Frame::none()
                .fill(t::BG)
                .inner_margin(egui::Margin::symmetric(14.0, 12.0)),
        )
        .show(ctx, |ui| {
            let rect = ui.max_rect();
            ui.painter().add(egui::Shape::line_segment(
                [rect.right_top(), rect.right_bottom()],
                Stroke::new(1.0, t::HAIRLINE),
            ));
            ui.horizontal(|ui| {
                ui.label(t::micro("Игры"));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let label = if app.scanning { "ищу…" } else { "найти" };
                    if t::mini_button(ui, label)
                        .on_hover_text("Поиск игр в Steam и Epic")
                        .clicked()
                    {
                        rescan = true;
                    }
                    ui.label(
                        RichText::new(format!("{installed}/{total}"))
                            .size(10.5)
                            .color(t::FAINT),
                    );
                });
            });
            ui.add_space(8.0);

            ui.add_space(2.0);
            {
                let visuals = ui.visuals_mut();
                visuals.extreme_bg_color = t::SURFACE_2;
                visuals.widgets.inactive.bg_stroke = Stroke::new(1.0, t::HAIRLINE);
            }
            let search = egui::TextEdit::singleline(&mut app.query)
                .hint_text("Поиск игры")
                .desired_width(f32::INFINITY)
                .margin(egui::Margin::symmetric(9.0, 6.0));
            ui.add(search);
            ui.add_space(10.0);

            egui::ScrollArea::vertical()
                .auto_shrink([false, false])
                .show(ui, |ui| {
                    for index in &visible {
                        let game = &app.store.settings.games[*index];
                        if game_row(
                            ui,
                            *index == active,
                            &game.name,
                            &game.letters,
                            game.installed,
                            game.enabled,
                            game.saturation,
                        )
                        .clicked()
                        {
                            clicked = Some(*index);
                        }
                    }
                    if visible.is_empty() {
                        ui.add_space(12.0);
                        ui.label(RichText::new("Ничего не нашлось").size(11.0).color(t::FAINT));
                    }
                });
        });

    if let Some(index) = clicked {
        if let Some(game) = app.store.settings.games.get(index) {
            app.store.settings.active_game = game.id.clone();
            app.store.save();
        }
    }
    if rescan {
        app.start_scan();
    }
}

fn game_row(
    ui: &mut Ui,
    selected: bool,
    name: &str,
    letters: &str,
    installed: bool,
    enabled: bool,
    saturation: u32,
) -> egui::Response {
    let width = ui.available_width();
    let (rect, response) = ui.allocate_exact_size(Vec2::new(width, 32.0), Sense::click());
    let fill = if selected {
        Color32::from_rgb(23, 23, 31)
    } else if response.hovered() {
        t::SURFACE
    } else {
        Color32::TRANSPARENT
    };
    ui.painter().rect_filled(rect, egui::Rounding::same(7.0), fill);
    if selected {
        ui.painter().rect_stroke(
            rect,
            egui::Rounding::same(7.0),
            Stroke::new(1.0, Color32::from_rgb(43, 40, 64)),
        );
    }

    let badge = egui::Rect::from_min_size(rect.min + egui::vec2(4.0, 4.0), Vec2::splat(24.0));
    let badge_fill = if selected {
        Color32::from_rgb(34, 31, 56)
    } else {
        t::SURFACE_2
    };
    ui.painter()
        .rect_filled(badge, egui::Rounding::same(6.0), badge_fill);
    ui.painter().text(
        badge.center(),
        egui::Align2::CENTER_CENTER,
        letters,
        FontId::new(9.5, t::semi()),
        if selected {
            Color32::from_rgb(186, 180, 255)
        } else if installed {
            t::TEXT
        } else {
            t::DIM
        },
    );

    ui.painter().text(
        egui::pos2(rect.left() + 36.0, rect.center().y),
        egui::Align2::LEFT_CENTER,
        name,
        FontId::new(12.0, egui::FontFamily::Proportional),
        if installed || selected { t::TEXT } else { t::DIM },
    );

    let mut right = rect.right() - 8.0;
    if enabled {
        ui.painter()
            .circle_filled(egui::pos2(right, rect.center().y), 2.5, t::ON);
        right -= 12.0;
    }
    if saturation != 100 {
        ui.painter().text(
            egui::pos2(right, rect.center().y),
            egui::Align2::RIGHT_CENTER,
            format!("{saturation}"),
            FontId::new(10.5, egui::FontFamily::Monospace),
            t::DIM,
        );
    }
    response
}

// ── основная панель ────────────────────────────────────────────────────────
fn main_panel(app: &mut App, ctx: &egui::Context) {
    egui::CentralPanel::default()
        .frame(
            Frame::none()
                .fill(t::BG)
                .inner_margin(egui::Margin::symmetric(20.0, 16.0)),
        )
        .show(ctx, |ui| {
            egui::ScrollArea::vertical()
                .auto_shrink([false, false])
                .show(ui, |ui| {
                    header(app, ui);
                    ui.add_space(8.0);
                    control_card(app, ui);
                    ui.add_space(8.0);
                    color_card(app, ui);
                    ui.add_space(8.0);
                    behaviour_card(app, ui);
                    ui.add_space(8.0);
                    diagnostics_card(app, ui);
                    ui.add_space(6.0);
                });
        });
}

fn header(app: &mut App, ui: &mut Ui) {
    let index = app.store.settings.active_index();
    let (name, exe, source, installed) = match app.store.settings.games.get(index) {
        Some(game) => (
            game.name.clone(),
            game.exe.first().cloned().unwrap_or_default(),
            game.source.clone(),
            game.installed,
        ),
        None => ("Нет игры".to_string(), String::new(), String::new(), false),
    };
    let focused = app.foreground_game().is_some();
    let unknown_foreground = app.foreground.clone().filter(|process| {
        !process.eq_ignore_ascii_case("grtvsprain.exe")
            && app.store.settings.game_by_process(process).is_none()
    });
    let mut add_foreground = false;
    ui.horizontal(|ui| {
        ui.vertical(|ui| {
            ui.label(t::title(name));
            let note = if exe.is_empty() {
                "профиль игры".to_string()
            } else {
                format!("{exe} · {}", if source.is_empty() { "каталог" } else { &source })
            };
            ui.label(RichText::new(note).size(11.0).color(t::FAINT));
        });
        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
            if focused {
                t::chip(ui, "в фокусе", t::Tone::On);
            }
            if installed {
                t::chip(ui, "найдена", t::Tone::Neutral);
            }
            if let Some(process) = &unknown_foreground {
                let label = format!("добавить {process}");
                if t::mini_button(ui, &label)
                    .on_hover_text("Сделать профиль из активного окна")
                    .clicked()
                {
                    add_foreground = true;
                }
            }
        });
    });
    if add_foreground {
        app.add_foreground();
    }
}

fn control_card(app: &mut App, ui: &mut Ui) {
    let stretched = app.stretched();
    let applied = app.engine.applied.clone();
    let base = app.base();
    let monitor = app.engine.primary().cloned();
    let anim = app.anim;
    let mut toggle = false;

    t::card(ui, |ui| {
        ui.horizontal(|ui| {
            if power_button(ui, stretched, anim).clicked() {
                toggle = true;
            }
            ui.add_space(12.0);
            ui.vertical(|ui| {
                ui.add_space(2.0);
                ui.label(
                    RichText::new(if stretched { "Растяг включён" } else { "Растяг выключен" })
                        .size(14.0)
                        .family(t::semi())
                        .color(t::TEXT),
                );
                let note = if stretched {
                    applied
                        .as_ref()
                        .map(|applied| applied.method.clone())
                        .unwrap_or_default()
                } else {
                    format!("Клавиша {} работает в игре и в этом окне", app.hotkey_label())
                };
                ui.label(RichText::new(note).size(11.0).color(t::FAINT));
            });
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let label = if stretched { "Выключить" } else { "Включить" };
                let kind = if stretched { t::Kind::Ghost } else { t::Kind::Primary };
                if t::button(ui, label, kind).clicked() {
                    toggle = true;
                }
                t::kbd(ui, &app.hotkey_label());
            });
        });

        t::hairline(ui);
        ui.horizontal(|ui| {
            let (width, height, refresh) = monitor
                .as_ref()
                .map(|monitor| (monitor.width, monitor.height, monitor.refresh))
                .unwrap_or((0, 0, 0));
            let column = (ui.available_width() - 44.0) / 3.0;
            stat(ui, column, "Дисплей", &format!("{width}×{height}"), &format!("{refresh} Гц"));
            divider(ui);
            stat(ui, column, "Картинка", &format!("{}×{}", base.0, base.1), "4:3 по высоте");
            divider(ui);
            let method = applied
                .as_ref()
                .map(|applied| {
                    if applied.method.contains("драйвере") {
                        "драйвер"
                    } else {
                        "растянутый вывод"
                    }
                })
                .unwrap_or("не применён");
            stat(ui, column, "Способ", method, if stretched { "активен" } else { "ждёт бинда" });
        });
    });

    if toggle {
        app.toggle();
    }
}

fn stat(ui: &mut Ui, width: f32, label: &str, value: &str, note: &str) {
    ui.vertical(|ui| {
        ui.set_width(width);
        ui.label(t::micro(label));
        ui.add_space(2.0);
        ui.label(RichText::new(value).size(13.5).family(t::semi()).color(t::TEXT));
        ui.label(RichText::new(note).size(10.0).color(t::FAINT));
    });
}

fn divider(ui: &mut Ui) {
    ui.add_space(12.0);
    let (rect, _) = ui.allocate_exact_size(Vec2::new(1.0, 32.0), Sense::hover());
    ui.painter().vline(
        rect.center().x,
        rect.y_range(),
        Stroke::new(1.0, Color32::from_rgb(28, 31, 37)),
    );
    ui.add_space(12.0);
}

fn power_button(ui: &mut Ui, on: bool, anim: f32) -> egui::Response {
    let (rect, response) = ui.allocate_exact_size(Vec2::splat(40.0), Sense::click());
    let hovered = response.hovered();
    let fill = if on {
        t::mix(Color32::from_rgb(20, 24, 22), t::ON_HAIRLINE, anim)
    } else if hovered {
        t::SURFACE_3
    } else {
        t::SURFACE_2
    };
    ui.painter().rect_filled(rect, egui::Rounding::same(10.0), fill);
    ui.painter().rect_stroke(
        rect,
        egui::Rounding::same(10.0),
        Stroke::new(
            1.0,
            if on {
                t::mix(t::HAIRLINE, Color32::from_rgb(42, 92, 66), anim)
            } else if hovered {
                Color32::from_rgb(50, 54, 62)
            } else {
                t::HAIRLINE
            },
        ),
    );

    let color = if on {
        t::mix(t::DIM, t::ON, anim)
    } else if hovered {
        t::TEXT
    } else {
        t::DIM
    };
    let center = rect.center();
    let radius = 8.0;
    let stroke = Stroke::new(1.6, color);
    let gap = 0.65;
    let start = -std::f32::consts::FRAC_PI_2 + gap;
    let end = std::f32::consts::FRAC_PI_2 * 3.0 - gap;
    let steps = 26;
    let mut previous: Option<egui::Pos2> = None;
    for step in 0..=steps {
        let angle = start + (end - start) * (step as f32 / steps as f32);
        let point = center + egui::vec2(angle.cos(), angle.sin()) * radius;
        if let Some(prev) = previous {
            ui.painter().line_segment([prev, point], stroke);
        }
        previous = Some(point);
    }
    ui.painter().line_segment(
        [
            center + egui::vec2(0.0, -radius - 3.0),
            center + egui::vec2(0.0, -radius + 3.0),
        ],
        Stroke::new(1.8, color),
    );
    response
}

fn color_card(app: &mut App, ui: &mut Ui) {
    let index = app.store.settings.active_index();
    let game_name = app
        .store
        .settings
        .games
        .get(index)
        .map(|game| game.name.clone())
        .unwrap_or_default();
    let mut saturation = app
        .store
        .settings
        .games
        .get(index)
        .map(|game| game.saturation)
        .unwrap_or(100);
    let mut changed = false;
    let applied_now = app.engine.gamma;

    t::card(ui, |ui| {
        ui.horizontal(|ui| {
            ui.label(t::label("Цветокор"));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.label(
                    RichText::new(format!("{saturation} %"))
                        .size(12.0)
                        .family(egui::FontFamily::Monospace)
                        .color(t::TEXT),
                );
                if applied_now != 100 {
                    t::chip(ui, "на экране", t::Tone::On);
                }
            });
        });
        ui.add_space(2.0);
        ui.label(
            RichText::new("Насыщенность ярких цветов: тени и чёрное не трогаются, белое не выгорает.")
                .size(11.0)
                .color(t::FAINT),
        );
        ui.add_space(8.0);
        if t::slider(ui, &mut saturation, 200) {
            changed = true;
        }
        ui.add_space(10.0);
        ui.horizontal(|ui| {
            t::curve_plot(ui, saturation, Vec2::new(126.0, 60.0));
            ui.add_space(14.0);
            ui.vertical(|ui| {
                let width = ui.available_width();
                ui.set_width(width);
                t::swatches(ui, saturation, 60.0);
            });
        });
        ui.add_space(8.0);
        ui.horizontal(|ui| {
            ui.label(RichText::new("Включается").size(10.5).color(t::FAINT));
            ui.label(
                RichText::new(format!("только когда {game_name} в фокусе"))
                    .size(10.5)
                    .color(t::DIM),
            );
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.label(RichText::new("0 FPS").size(10.0).family(t::semi()).color(t::ON));
            });
        });
    });

    if changed {
        if let Some(game) = app.store.settings.games.get_mut(index) {
            game.saturation = saturation;
        }
        app.apply_color_for_foreground();
        app.store.save();
    }
}

fn behaviour_card(app: &mut App, ui: &mut Ui) {
    let mut auto = app.store.settings.auto_on_focus;
    let mut restore = app.store.settings.restore_on_leave;
    let mut overlay = app.store.settings.overlay;
    let mut changed = false;
    let mut choice: Option<&'static str> = None;
    let mut resolution: Option<&'static str> = None;
    let current_mode = app.store.settings.base_mode.clone();
    let current_res = app.store.settings.base_res.clone();

    t::card(ui, |ui| {
        ui.horizontal(|ui| {
            ui.label(t::label("Поведение"));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                egui::ComboBox::from_id_source("hotkey")
                    .selected_text(
                        RichText::new(app.store.settings.hotkey.to_uppercase()).size(11.0),
                    )
                    .width(62.0)
                    .show_ui(ui, |ui| {
                        for key in crate::HOTKEYS {
                            if ui
                                .selectable_label(
                                    app.store.settings.hotkey.eq_ignore_ascii_case(key),
                                    key,
                                )
                                .clicked()
                            {
                                choice = Some(key);
                            }
                        }
                    });
                ui.label(RichText::new("бинда").size(10.5).color(t::FAINT));
            });
        });
        ui.add_space(10.0);
        changed |= t::setting_row(
            ui,
            "Авто-растяг при входе в игру",
            "включать, когда окно игры становится активным",
            &mut auto,
        );
        ui.add_space(8.0);
        changed |= t::setting_row(
            ui,
            "Возвращать режим при выходе",
            "альт-таб и закрытие игры снимают растяг",
            &mut restore,
        );
        ui.add_space(8.0);
        changed |= t::setting_row(
            ui,
            "Плашка при переключении",
            "короткое уведомление внизу экрана",
            &mut overlay,
        );
        t::hairline(ui);
        ui.horizontal(|ui| {
            ui.label(RichText::new("Разрешение картинки").size(11.0).color(t::DIM));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let items = [
                    ("1440×1080", current_mode == "manual" && current_res == "1440x1080"),
                    ("1280×960", current_mode == "manual" && current_res == "1280x960"),
                    ("авто", current_mode == "auto"),
                ];
                if let Some(index) = segmented(ui, &items) {
                    resolution = Some(["1440x1080", "1280x960", "auto"][index]);
                }
            });
        });
    });

    if let Some(preset) = resolution {
        if preset == "auto" {
            app.store.settings.base_mode = "auto".to_string();
        } else {
            app.store.settings.base_mode = "manual".to_string();
            app.store.settings.base_res = preset.to_string();
        }
        app.store.save();
    }

    if changed {
        app.store.settings.auto_on_focus = auto;
        app.store.settings.restore_on_leave = restore;
        app.store.settings.overlay = overlay;
        app.store.save();
    }
    if let Some(key) = choice {
        app.set_hotkey(key);
    }
}

fn segmented(ui: &mut Ui, items: &[(&str, bool)]) -> Option<usize> {
    let mut picked = None;
    let height = 24.0;
    let widths: Vec<f32> = items
        .iter()
        .map(|(text, _)| {
            ui.painter()
                .layout_no_wrap(
                    (*text).to_owned(),
                    FontId::new(10.5, egui::FontFamily::Proportional),
                    t::DIM,
                )
                .size()
                .x
                + 18.0
        })
        .collect();
    ui.horizontal(|ui| {
        for (index, (text, selected)) in items.iter().enumerate() {
            let (rect, response) =
                ui.allocate_exact_size(Vec2::new(widths[index], height), Sense::click());
            let fill = if *selected {
                t::SURFACE_3
            } else if response.hovered() {
                t::SURFACE_2
            } else {
                Color32::TRANSPARENT
            };
            ui.painter().rect_filled(rect, egui::Rounding::same(6.0), fill);
            ui.painter().rect_stroke(
                rect,
                egui::Rounding::same(6.0),
                Stroke::new(
                    1.0,
                    if *selected {
                        Color32::from_rgb(52, 56, 66)
                    } else {
                        t::HAIRLINE
                    },
                ),
            );
            ui.painter().text(
                rect.center(),
                egui::Align2::CENTER_CENTER,
                *text,
                FontId::new(10.5, egui::FontFamily::Proportional),
                if *selected { t::TEXT } else { t::DIM },
            );
            if response.clicked() {
                picked = Some(index);
            }
            ui.add_space(4.0);
        }
    });
    picked
}

fn diagnostics_card(app: &mut App, ui: &mut Ui) {
    let monitor = app.engine.primary().cloned();
    let applied = app.engine.applied.clone();
    let gamma = app.engine.gamma;
    let foreground = app
        .foreground
        .clone()
        .unwrap_or_else(|| "рабочий стол".to_string());
    t::card(ui, |ui| {
        egui::CollapsingHeader::new(
            RichText::new("Диагностика").size(11.0).family(t::semi()).color(t::DIM),
        )
        .show(ui, |ui| {
            let rows: Vec<(&str, String)> = vec![
                (
                    "Дисплей",
                    monitor
                        .as_ref()
                        .map(|monitor| {
                            format!(
                                "{} · {}",
                                if monitor.name.is_empty() {
                                    "дисклей"
                                } else {
                                    &monitor.name
                                },
                                monitor.device
                            )
                        })
                        .unwrap_or_else(|| "—".to_string()),
                ),
                (
                    "Панель",
                    monitor
                        .as_ref()
                        .map(|monitor| {
                            format!(
                                "нативно {}×{} · {} режимов",
                                monitor.native_width,
                                monitor.native_height,
                                app.engine.modes.len()
                            )
                        })
                        .unwrap_or_else(|| "—".to_string()),
                ),
                (
                    "Растяг",
                    applied
                        .as_ref()
                        .map(|applied| format!("{} → {}", applied.from, applied.to))
                        .unwrap_or_else(|| "выключен".to_string()),
                ),
                ("Цветокор", format!("{gamma} % · гамма-таблица")),
                ("В фокусе", foreground),
            ];
            for (key, value) in rows {
                ui.horizontal(|ui| {
                    ui.label(RichText::new(key).size(10.5).color(t::FAINT));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        ui.label(RichText::new(value).size(11.0).color(t::DIM));
                    });
                });
            }
        });
    });
}
