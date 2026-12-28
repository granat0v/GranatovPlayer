//! Раскладка окна: строка состояния сверху, библиотека слева, профиль справа.
//!
//! Никаких карточек-коробок: секции разделены волосяными линиями, у каждой
//! слева узкая колонка с надписью. Плотность выше, воздуха больше.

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
    egui::TopBottomPanel::top("top")
        .exact_height(52.0)
        .frame(
            Frame::none()
                .fill(t::BG)
                .inner_margin(egui::Margin::symmetric(20.0, 0.0)),
        )
        .show(ctx, |ui| {
            ui.horizontal_centered(|ui| {
                let (rect, _) = ui.allocate_exact_size(Vec2::splat(8.0), Sense::hover());
                ui.painter()
                    .circle_filled(rect.center(), 3.0, t::ACCENT);
                ui.add_space(8.0);
                ui.label(
                    RichText::new("grtvSprain")
                        .size(13.0)
                        .family(t::semi())
                        .color(t::TEXT),
                );
                ui.add_space(2.0);
                ui.label(RichText::new(env!("CARGO_PKG_VERSION")).size(10.0).color(t::FAINT));

                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    t::kbd(ui, &app.hotkey_label());
                    ui.add_space(10.0);
                    if app.color_test.is_some() {
                        t::state(ui, t::ACCENT_TEXT, "цветокор на экране");
                        ui.add_space(12.0);
                    }
                    let (color, text) = if app.stretched() {
                        (t::ON, "растянуто")
                    } else {
                        (t::FAINT, "не растянуто")
                    };
                    t::state(ui, color, text);
                });
            });
            let rect = ui.max_rect();
            ui.painter().add(egui::Shape::line_segment(
                [rect.left_bottom(), rect.right_bottom()],
                Stroke::new(1.0, t::HAIRLINE),
            ));
        });
}

// ── нижняя строка ──────────────────────────────────────────────────────────
fn status(app: &mut App, ctx: &egui::Context) {
    let text = app.error.clone().unwrap_or_else(|| app.status.clone());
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
                .inner_margin(egui::Margin::symmetric(20.0, 0.0)),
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

// ── библиотека ─────────────────────────────────────────────────────────────
fn rail(app: &mut App, ctx: &egui::Context) {
    let visible: Vec<usize> = app.visible_games();
    let active = app.store.settings.active_index();
    let total = app.store.settings.games.len();
    let found = app.store.settings.games.iter().filter(|game| game.installed).count();
    let mut clicked: Option<usize> = None;
    let mut rescan = false;

    egui::SidePanel::left("rail")
        .resizable(false)
        .exact_width(264.0)
        .frame(
            Frame::none()
                .fill(t::RAIL)
                .inner_margin(egui::Margin::symmetric(16.0, 14.0)),
        )
        .show(ctx, |ui| {
            let rect = ui.max_rect();
            ui.painter().add(egui::Shape::line_segment(
                [rect.right_top(), rect.right_bottom()],
                Stroke::new(1.0, t::HAIRLINE),
            ));
            ui.horizontal(|ui| {
                ui.label(t::micro("Библиотека"));
                ui.add_space(2.0);
                ui.label(
                    RichText::new(format!("{found}/{total}"))
                        .size(9.5)
                        .color(t::FAINT),
                );
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let label = if app.scanning { "ищу…" } else { "найти" };
                    if t::mini_button(ui, label)
                        .on_hover_text("Поиск игр в Steam и Epic")
                        .clicked()
                    {
                        rescan = true;
                    }
                });
            });
            ui.add_space(8.0);

            let field = egui::TextEdit::singleline(&mut app.query)
                .hint_text("Поиск")
                .desired_width(f32::INFINITY)
                .frame(false)
                .margin(egui::Margin::symmetric(0.0, 2.0));
            ui.add(field);
            ui.add_space(6.0);
            t::hairline(ui);
            ui.add_space(8.0);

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
                        ui.add_space(14.0);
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
        t::SURFACE
    } else if response.hovered() {
        t::SURFACE_2
    } else {
        Color32::TRANSPARENT
    };
    ui.painter().rect_filled(rect, egui::Rounding::same(6.0), fill);
    if selected {
        // акцентная засечка слева — вместо рамки вокруг строки
        let bar = egui::Rect::from_min_size(
            egui::pos2(rect.left() + 1.0, rect.center().y - 8.0),
            Vec2::new(2.0, 16.0),
        );
        ui.painter().rect_filled(bar, egui::Rounding::same(1.0), t::ACCENT);
    }

    ui.painter().text(
        egui::pos2(rect.left() + 14.0, rect.center().y),
        egui::Align2::LEFT_CENTER,
        letters.to_uppercase(),
        FontId::new(9.5, t::semi()),
        if selected {
            t::ACCENT_TEXT
        } else if installed {
            t::DIM
        } else {
            t::FAINT
        },
    );

    let mut right = rect.right() - 12.0;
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
            FontId::new(10.0, egui::FontFamily::Monospace),
            t::FAINT,
        );
        right -= 24.0;
    }

    ui.painter().text(
        egui::pos2(rect.left() + 40.0, rect.center().y),
        egui::Align2::LEFT_CENTER,
        name,
        FontId::new(12.0, egui::FontFamily::Proportional),
        if selected {
            t::TEXT
        } else if installed {
            t::DIM
        } else {
            t::FAINT
        },
    );
    response
}

// ── профиль ────────────────────────────────────────────────────────────────
fn main_panel(app: &mut App, ctx: &egui::Context) {
    egui::CentralPanel::default()
        .frame(
            Frame::none()
                .fill(t::BG)
                .inner_margin(egui::Margin::symmetric(26.0, 20.0)),
        )
        .show(ctx, |ui| {
            egui::ScrollArea::vertical()
                .auto_shrink([false, false])
                .show(ui, |ui| {
                    hero(app, ui);
                    ui.add_space(16.0);
                    facts(app, ui);
                    color_section(app, ui);
                    behaviour_section(app, ui);
                    diagnostics(app, ui);
                    ui.add_space(8.0);
                });
        });
}

fn hero(app: &mut App, ui: &mut Ui) {
    let index = app.store.settings.active_index();
    let (name, exe, source) = match app.store.settings.games.get(index) {
        Some(game) => (
            game.name.clone(),
            game.exe.first().cloned().unwrap_or_default(),
            game.source.clone(),
        ),
        None => ("Нет игры".to_string(), String::new(), String::new()),
    };
    let focused = app.foreground_game().is_some();
    let unknown = app.foreground.clone().filter(|process| {
        !process.eq_ignore_ascii_case("grtvsprain.exe")
            && app.store.settings.game_by_process(process).is_none()
    });
    let stretched = app.stretched();
    let mut toggle = false;
    let mut add = false;

    t::row(ui, 54.0, |ui| {
        ui.vertical(|ui| {
            ui.label(t::display(name));
            ui.add_space(3.0);
            let meta = if exe.is_empty() {
                "профиль игры".to_string()
            } else {
                format!(
                    "{} · {}",
                    exe,
                    if source.is_empty() { "каталог" } else { &source }
                )
            };
            ui.horizontal(|ui| {
                if focused {
                    t::state(ui, t::ON, "в фокусе");
                    ui.add_space(10.0);
                }
                ui.label(RichText::new(meta).size(11.0).color(t::FAINT));
            });
        });
        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
            let label = if stretched { "Вернуть" } else { "Растянуть" };
            if t::primary_button(ui, label, true).clicked() {
                toggle = true;
            }
            ui.add_space(8.0);
            t::kbd(ui, &app.hotkey_label());
            ui.add_space(10.0);
            if let Some(process) = &unknown {
                if t::ghost_button(ui, "+ окно")
                    .on_hover_text(format!("Добавить профиль для {process}"))
                    .clicked()
                {
                    add = true;
                }
            }
        });
    });

    if toggle {
        app.request_toggle();
    }
    if add {
        app.add_foreground();
    }
}

fn facts(app: &mut App, ui: &mut Ui) {
    let monitor = app.engine.primary().cloned();
    let applied = app.engine.applied.clone();
    let base = app.base();
    let saturation = app
        .store
        .settings
        .active()
        .map(|game| game.saturation)
        .unwrap_or(100);

    ui.add_space(6.0);
    t::hairline(ui);
    ui.add_space(12.0);
    let width = ui.available_width();
    let column = (width - 3.0 * 29.0) / 4.0;
    t::row(ui, 58.0, |ui| {
        let (current, refresh) = monitor
            .as_ref()
            .map(|monitor| {
                (
                    format!("{}×{}", monitor.width, monitor.height),
                    format!("{} Гц", monitor.refresh),
                )
            })
            .unwrap_or_else(|| ("—".to_string(), "—".to_string()));
        t::fact(ui, column, "Дисплей", &current, &refresh);
        t::vline(ui, 40.0);
        t::fact(
            ui,
            column,
            "Картинка",
            &format!("{}×{}", base.0, base.1),
            "4:3 по высоте панели",
        );
        t::vline(ui, 40.0);
        let (scaling, note) = match &applied {
            Some(applied) => (
                applied.scaling.clone(),
                if applied.stretched {
                    "полный экран".to_string()
                } else {
                    "проверьте масштаб в драйвере".to_string()
                },
            ),
            None => ("не применён".to_string(), "ждёт переключения".to_string()),
        };
        t::fact(ui, column, "Масштаб", &scaling, &note);
        t::vline(ui, 40.0);
        let (color, note) = if app.engine.gamma != 100 {
            (format!("{} %", app.engine.gamma), "на экране".to_string())
        } else {
            (format!("{} %", saturation), "включится в игре".to_string())
        };
        t::fact(ui, column, "Цвет", &color, &note);
    });
    ui.add_space(12.0);
    t::hairline(ui);
}

fn color_section(app: &mut App, ui: &mut Ui) {
    let index = app.store.settings.active_index();
    let game_name = app
        .store
        .settings
        .games
        .get(index)
        .map(|game| game.name.clone())
        .unwrap_or_default();
    let everywhere = app.store.settings.color_scope == "always";
    let mut enabled = app.store.settings.color_enabled;
    let mut saturation = if everywhere {
        app.store.settings.saturation
    } else {
        app.store
            .settings
            .games
            .get(index)
            .map(|game| game.saturation)
            .unwrap_or(100)
    };
    let mut changed = false;
    let mut probe = false;
    let mut scope: Option<bool> = None;
    let repairs = app.engine.gamma_repairs;
    let on_screen = app.engine.gamma;
    let gain = t::chroma_gain(saturation);

    t::section(ui, "Цвет", Some("гамма"), |ui| {
        t::row(ui, 46.0, |ui| {
            ui.label(
                RichText::new(format!("{saturation}"))
                    .size(34.0)
                    .family(t::semi())
                    .color(if enabled { t::TEXT } else { t::FAINT }),
            );
            ui.add_space(2.0);
            ui.vertical(|ui| {
                ui.add_space(6.0);
                ui.label(RichText::new("%").size(13.0).color(t::FAINT));
            });
            ui.add_space(10.0);
            ui.vertical(|ui| {
                ui.add_space(6.0);
                let text = if !enabled {
                    "выключен".to_string()
                } else if gain == 0 {
                    "как есть".to_string()
                } else {
                    format!("цветность {gain:+} %")
                };
                ui.label(
                    RichText::new(text).size(10.5).color(if !enabled {
                        t::FAINT
                    } else if gain == 0 {
                        t::FAINT
                    } else {
                        t::ACCENT_TEXT
                    }),
                );
                ui.add_space(2.0);
                ui.label(
                    RichText::new(if on_screen != 100 {
                        format!("на экране {on_screen} %")
                    } else {
                        "насыщенность ярких цветов".to_string()
                    })
                    .size(10.0)
                    .color(t::FAINT),
                );
            });
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if t::ghost_button(ui, "проверить на экране").clicked() {
                    probe = true;
                }
                ui.add_space(10.0);
                if t::switch(ui, &mut enabled) {
                    changed = true;
                }
                ui.add_space(2.0);
                ui.label(
                    RichText::new(if enabled { "включён" } else { "выключен" })
                        .size(10.5)
                        .color(if enabled { t::DIM } else { t::FAINT }),
                );
            });
        });
        ui.add_space(10.0);
        if t::slider(ui, &mut saturation, 200) {
            changed = true;
        }
        ui.add_space(12.0);
        t::row(ui, 84.0, |ui| {
            t::curve_plot(ui, saturation, Vec2::new(196.0, 82.0));
            ui.add_space(16.0);
            ui.vertical(|ui| {
                let width = ui.available_width();
                ui.set_width(width);
                t::swatches(ui, saturation, 82.0);
            });
        });
        ui.add_space(12.0);
        t::row(ui, 26.0, |ui| {
            let items = [("в игре", !everywhere), ("везде", everywhere)];
            if let Some(picked) = t::segmented(ui, &items) {
                scope = Some(picked == 1);
            }
            ui.add_space(12.0);
            let note = if !enabled {
                "цветокор выключен целиком — гамма дисплея не трогается".to_string()
            } else if everywhere {
                "применяется всегда, даже на рабочем столе".to_string()
            } else {
                format!("ниже {} % яркости канал не меняется · включается, когда {game_name} в фокусе", (crate::engine::PIVOT * 100.0).round() as u32)
            };
            ui.label(RichText::new(note).size(10.0).color(t::FAINT));
            if repairs > 0 {
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    ui.label(
                        RichText::new(format!("гамма возвращена {repairs} раз"))
                            .size(10.0)
                            .color(t::FAINT),
                    );
                });
            }
        });
    });

    if let Some(everywhere) = scope {
        app.store.settings.color_scope = if everywhere {
            "always".to_string()
        } else {
            "games".to_string()
        };
        app.apply_color_for_foreground();
        app.store.save();
    }
    if changed {
        app.store.settings.color_enabled = enabled;
        if everywhere {
            app.store.settings.saturation = saturation;
        } else if let Some(game) = app.store.settings.games.get_mut(index) {
            game.saturation = saturation;
        }
        app.apply_color_for_foreground();
        app.store.save();
    }
    if probe {
        app.start_color_test();
    }
}

fn behaviour_section(app: &mut App, ui: &mut Ui) {
    let mut auto = app.store.settings.auto_on_focus;
    let mut restore = app.store.settings.restore_on_leave;
    let mut overlay = app.store.settings.overlay;
    let mut fade = app.store.settings.fade;
    let mut changed = false;
    let mut choice: Option<&'static str> = None;
    let mut resolution: Option<&'static str> = None;
    let base_mode = app.store.settings.base_mode.clone();
    let base_res = app.store.settings.base_res.clone();

    t::section(ui, "Поведение", None, |ui| {
        changed |= t::setting_row(
            ui,
            "Растягивать при входе в игру",
            "когда окно игры становится активным",
            &mut auto,
        );
        t::rule(ui, 10.0);
        changed |= t::setting_row(
            ui,
            "Возвращать режим, когда игра закрылась",
            "альт-таб и сворачивание растяг не снимают",
            &mut restore,
        );
        t::rule(ui, 10.0);
        changed |= t::setting_row(
            ui,
            "Плавная смена режима",
            "затемнение на мгновение: картинка не прыгает",
            &mut fade,
        );
        t::rule(ui, 10.0);
        changed |= t::setting_row(
            ui,
            "Плашка при переключении",
            "короткое уведомление внизу экрана",
            &mut overlay,
        );
        t::rule(ui, 12.0);
        t::row(ui, 30.0, |ui| {
            ui.label(RichText::new("Клавиша").size(12.0).color(t::DIM));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                egui::ComboBox::from_id_source("hotkey")
                    .selected_text(
                        RichText::new(app.store.settings.hotkey.to_uppercase()).size(11.0),
                    )
                    .width(64.0)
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
            });
        });
        ui.add_space(10.0);
        t::row(ui, 30.0, |ui| {
            ui.label(RichText::new("Разрешение картинки").size(12.0).color(t::DIM));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let items = [
                    ("1440×1080", base_mode == "manual" && base_res == "1440x1080"),
                    ("1280×960", base_mode == "manual" && base_res == "1280x960"),
                    ("авто", base_mode == "auto"),
                ];
                if let Some(index) = t::segmented(ui, &items) {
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
        app.store.settings.fade = fade;
        app.store.save();
    }
    if let Some(key) = choice {
        app.set_hotkey(key);
    }
}

fn diagnostics(app: &mut App, ui: &mut Ui) {
    let monitor = app.engine.primary().cloned();
    let applied = app.engine.applied.clone();
    let foreground = app
        .foreground
        .clone()
        .unwrap_or_else(|| "рабочий стол".to_string());
    let configured = app
        .engine
        .primary()
        .map(|monitor| crate::sys::display_config_summary(&monitor.device))
        .unwrap_or_else(|| "—".to_string());

    t::section(ui, "Служебное", None, |ui| {
        egui::CollapsingHeader::new(
            RichText::new("Диагностика моста к дисплею")
                .size(11.0)
                .family(t::semi())
                .color(t::DIM),
        )
        .id_source("diag")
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
                                    "дисплей"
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
                                "нативно {}×{} · {} режимов в драйвере",
                                monitor.native_width,
                                monitor.native_height,
                                app.engine.modes.len()
                            )
                        })
                        .unwrap_or_else(|| "—".to_string()),
                ),
                ("DisplayConfig", configured),
                (
                    "Растяг",
                    applied
                        .as_ref()
                        .map(|applied| {
                            format!(
                                "{} → {} · {}",
                                applied.from, applied.to, applied.method
                            )
                        })
                        .unwrap_or_else(|| "выключен".to_string()),
                ),
                (
                    "Цвет",
                    format!(
                        "{} % · гамма-таблица · возвратов {}",
                        app.engine.gamma, app.engine.gamma_repairs
                    ),
                ),
                (
                    "Гамма-запись",
                    app.engine
                        .error
                        .clone()
                        .unwrap_or_else(|| "принимается дисплеем".to_string()),
                ),
                ("В фокусе", foreground),
            ];
            ui.add_space(6.0);
            for (key, value) in rows {
                t::row(ui, 20.0, |ui| {
                    ui.allocate_ui_with_layout(
                        Vec2::new(110.0, 18.0),
                        Layout::left_to_right(Align::Center),
                        |ui| {
                            ui.label(RichText::new(key).size(10.5).color(t::FAINT));
                        },
                    );
                    ui.label(RichText::new(value).size(11.0).color(t::DIM));
                });
            }
        });
    });
}
