//! Движок: растяг 4:3 через смену режима вывода и цветокор через гамму дисплея.

use crate::store::{self, RestoreState};
use crate::sys::{self, Monitor, DMDFO_DEFAULT, DMDFO_STRETCH};
use std::collections::HashMap;

#[derive(Clone, Debug)]
pub struct Applied {
    pub method: String,
    pub from: String,
    pub to: String,
    pub device: String,
    pub monitor: String,
    pub saturation: u32,
    /// Как драйвер масштабирует картинку после смены режима.
    pub scaling: String,
    /// Масштаб действительно растянутый, а не «с полосами».
    pub stretched: bool,
}

pub struct Engine {
    pub monitors: Vec<Monitor>,
    /// Режимы, которые драйвер реально предлагает основному дисплею.
    pub modes: Vec<(u32, u32)>,
    pub applied: Option<Applied>,
    pub gamma: u32,
    pub error: Option<String>,
    /// Сколько раз игра сбрасывала гамму и мы возвращали её обратно.
    pub gamma_repairs: u32,
    ramps: HashMap<String, Vec<u16>>,
    target: Option<(String, Vec<u16>)>,
    /// Исходная калибровка дисплея — нужна, чтобы вернуть её после затемнения.
    original: Option<(String, Vec<u16>)>,
    /// Идёт затемнение: смена режима проходит в чёрном кадре.
    dimming: bool,
}

impl Engine {
    pub fn new() -> Self {
        let mut engine = Engine {
            monitors: sys::monitors(),
            modes: Vec::new(),
            applied: None,
            gamma: 100,
            error: None,
            gamma_repairs: 0,
            ramps: HashMap::new(),
            target: None,
            original: None,
            dimming: false,
        };
        engine.recover();
        engine.refresh();
        engine
    }

    /// Прошлый запуск мог упасть с включённым растягом — возвращаем как было.
    fn recover(&mut self) {
        if let Some(state) = store::take_restore() {
            let _ = sys::set_mode(&state.device, state.width, state.height, state.refresh, DMDFO_DEFAULT);
            if state.saturation != 100 {
                // Прошлый запуск упал с включённым цветокором: снимаем оттенок,
                // исходную калибровку Windows вернёт сама при следующей смене режима.
                sys::write_gamma(&state.device, &linear_ramp());
            }
            self.monitors = sys::monitors();
        }
    }

    pub fn refresh(&mut self) {
        self.monitors = sys::monitors();
        self.modes = self
            .primary()
            .map(|monitor| sys::available_modes(&monitor.device))
            .unwrap_or_default();
    }

    pub fn primary(&self) -> Option<&Monitor> {
        self.monitors
            .iter()
            .find(|monitor| monitor.primary)
            .or_else(|| self.monitors.first())
    }

    /// Целевое разрешение картинки: 4:3, которое ложится по высоте панели
    /// и обязательно есть в списке режимов драйвера.
    pub fn fit(&self, base_res: &str) -> (u32, u32) {
        let monitor = match self.primary() {
            Some(monitor) => monitor,
            None => return (1280, 960),
        };
        let wanted = match parse_res(base_res).filter(|(width, height)| width * 3 == height * 4) {
            Some(wanted) => wanted,
            None => {
                let height = monitor.height.max(480);
                let mut width = (height * 4 / 3) as u32;
                if width > monitor.width {
                    width = (monitor.width * 3 / 4) as u32;
                }
                (round_to_even(width), round_to_even(height))
            }
        };
        let four_three: Vec<(u32, u32)> = self
            .modes
            .iter()
            .copied()
            .filter(|(width, height)| width * 3 == height * 4)
            .filter(|(width, _)| *width <= monitor.width + 1)
            .collect();
        if four_three.is_empty() {
            return wanted;
        }
        let wanted_area = wanted.0 * wanted.1;
        // Самый близкий по площади 4:3 из доступных — тогда смена режима не свалится в код -2.
        let mut best = four_three[0];
        let mut best_diff = (best.0 * best.1).abs_diff(wanted_area);
        for mode in four_three.iter().skip(1) {
            let diff = (mode.0 * mode.1).abs_diff(wanted_area);
            if diff < best_diff {
                best = *mode;
                best_diff = diff;
            }
        }
        best
    }

    /// Включить растяг: картинка 4:3 растянута на все пиксели панели.
    ///
    /// Сначала пробуем DisplayConfig — там масштаб задаётся явно (STRETCHED),
    /// и полос по бокам не будет даже если в панели драйвера стоит «аспект».
    /// Если драйвер не дал, падаем на смену режима с DMDFO_STRETCH.
    pub fn apply(&mut self, base: (u32, u32), saturation: u32) -> Result<Applied, String> {
        let monitor = match self.primary() {
            Some(monitor) => monitor.clone(),
            None => return Err("не найден активный дисплей".to_string()),
        };
        let from = format!("{}×{}", monitor.width, monitor.height);
        if self.applied.is_some() && monitor.width == base.0 && monitor.height == base.1 {
            self.error = None;
            return Ok(self.applied.clone().unwrap());
        }
        let original_scaling = sys::display_scaling(&monitor.device);
        store::write_restore(&RestoreState {
            device: monitor.device.clone(),
            width: monitor.native_width.max(monitor.width),
            height: monitor.native_height.max(monitor.height),
            refresh: monitor.refresh,
            saturation,
            scaling: original_scaling.map(|scaling| scaling as i32),
        });

        // Драйвер может не принять расчётный режим — пробуем 4:3 из его списка.
        let mut attempts = vec![base];
        let mut spares: Vec<(u32, u32)> = self
            .modes
            .iter()
            .copied()
            .filter(|(width, height)| width * 3 == height * 4 && width * height < base.0 * base.1)
            .filter(|mode| *mode != base)
            .collect();
        spares.sort_by_key(|(width, height)| std::cmp::Reverse(width * height));
        attempts.extend(spares);

        let mut chosen = base;
        let mut method = String::new();
        let mut last_error = String::new();
        let device = monitor.device.clone();
        let panel = (monitor.native_width.max(monitor.width), monitor.native_height.max(monitor.height));
        'outer: for attempt in attempts {
            // 1. Картинка 4:3 на нативной панели — растяжение делает GPU.
            if attempt.0 < panel.0 || attempt.1 < panel.1 {
                match sys::set_stretch(&device, attempt.0, attempt.1, sys::DISPLAYCONFIG_SCALING_STRETCHED) {
                    Ok(()) => {
                        if reached(&device, attempt) {
                            chosen = attempt;
                            method = "4:3 на панель, растянуто GPU".to_string();
                            break 'outer;
                        }
                        last_error = format!("{}×{}: режим не подтвердился", attempt.0, attempt.1);
                    }
                    Err(err) => last_error = err,
                }
            }
            // 2. Классическая смена режима с растянутым выводом.
            for (fixed, label) in [
                (DMDFO_STRETCH, "режим 4:3 + растянутый вывод"),
                (DMDFO_DEFAULT, "режим 4:3, масштаб драйвера"),
            ] {
                match sys::set_mode(&device, attempt.0, attempt.1, monitor.refresh, fixed) {
                    Ok(()) => {
                        if reached(&device, attempt) {
                            chosen = attempt;
                            method = label.to_string();
                            break 'outer;
                        }
                        last_error = format!("{}×{}: режим не подтвердился", attempt.0, attempt.1);
                    }
                    Err(err) => last_error = err,
                }
            }
        }
        if method.is_empty() {
            store::clear_restore();
            return Err(if last_error.is_empty() {
                "драйвер не принял ни один режим 4:3".to_string()
            } else {
                last_error
            });
        }
        self.refresh();
        let scaling = sys::display_scaling(&device).unwrap_or(sys::DISPLAYCONFIG_SCALING_IDENTITY);
        let stretched = scaling == sys::DISPLAYCONFIG_SCALING_STRETCHED;
        let applied = Applied {
            method,
            from,
            to: format!("{}×{}", chosen.0, chosen.1),
            device,
            monitor: if monitor.name.is_empty() {
                "дисплей".to_string()
            } else {
                monitor.name
            },
            saturation,
            scaling: sys::scaling_name(scaling).to_string(),
            stretched,
        };
        self.applied = Some(applied.clone());
        self.error = None;
        Ok(applied)
    }

    /// Вернуть исходный режим и цвет.
    pub fn release(&mut self) {
        self.reset_gamma();
        if let Some(state) = store::read_restore() {
            let scaling = state.scaling.map(|scaling| scaling as u32);
            if sys::restore_config(&state.device, state.width, state.height, scaling).is_err() {
                let _ = sys::set_mode(&state.device, state.width, state.height, state.refresh, DMDFO_DEFAULT);
            }
        } else if let Some(monitor) = self.primary().cloned() {
            let _ = sys::set_mode(
                &monitor.device,
                monitor.native_width,
                monitor.native_height,
                monitor.refresh,
                DMDFO_DEFAULT,
            );
        }
        store::clear_restore();
        self.refresh();
        self.applied = None;
    }

    pub fn toggle(&mut self, base: (u32, u32), saturation: u32) -> Result<Option<Applied>, String> {
        if self.applied.is_some() {
            self.release();
            Ok(None)
        } else {
            self.apply(base, saturation).map(Some)
        }
    }

    /// Цветокор: гамма-таблица основного дисплея, 0 FPS нагрузки.
    /// Вызывать только когда в фокусе игра с ненулевой насыщенностью.
    pub fn set_gamma(&mut self, percent: u32) {
        let percent = percent.clamp(0, 200);
        if percent == 100 {
            self.reset_gamma();
            return;
        }
        let device = match self.primary() {
            Some(monitor) => monitor.device.clone(),
            None => {
                self.error = Some("не найден активный дисплей".to_string());
                return;
            }
        };
        let original = self
            .ramps
            .entry(device.clone())
            .or_insert_with(|| sys::read_gamma(&device).unwrap_or_else(linear_ramp))
            .clone();
        self.original = Some((device.clone(), original.clone()));
        let ramp = build_ramp(&original, percent);
        if sys::write_gamma(&device, &ramp) {
            self.gamma = percent;
            self.error = None;
            self.target = Some((device, ramp));
        } else {
            self.error = Some(
                "дисплей не принял гамма-таблицу — чаще всего это включённый HDR"
                    .to_string(),
            );
        }
    }

    /// Игра при старте в полноэкранном режиме часто пишет свою гамму поверх
    /// нашей. Держим таблицу под контролем: сравниваем и возвращаем свою.
    pub fn ensure_gamma(&mut self) -> bool {
        let (device, ramp) = match &self.target {
            Some((device, ramp)) => (device.clone(), ramp.clone()),
            None => return false,
        };
        let current = sys::read_gamma(&device);
        if current.as_deref() == Some(ramp.as_slice()) {
            return false;
        }
        if sys::write_gamma(&device, &ramp) {
            self.gamma_repairs += 1;
            true
        } else {
            false
        }
    }

    /// Что должно быть на экране, когда затемнение снимется.
    fn wanted_ramp(&mut self) -> Option<(String, Vec<u16>)> {
        if let Some((device, ramp)) = &self.target {
            return Some((device.clone(), ramp.clone()));
        }
        if let Some((device, ramp)) = &self.original {
            return Some((device.clone(), ramp.clone()));
        }
        let device = self.primary()?.device.clone();
        let ramp = sys::read_gamma(&device).unwrap_or_else(linear_ramp);
        self.original = Some((device.clone(), ramp.clone()));
        Some((device, ramp))
    }

    /// Затемнить экран на `level` (0…1) через гамма-таблицу.
    ///
    /// Так смена режима проходит в чёрном кадре: игрок видит плавное затухание,
    /// а не вспышку драйвера при переключении разрешения. Окно-оверлей тут не
    /// нужен, поэтому затемнение работает и когда окно свёрнуто в трей.
    pub fn screen_dim(&mut self, level: f32) {
        let (device, base) = match self.wanted_ramp() {
            Some(pair) => pair,
            None => return,
        };
        self.dimming = true;
        let level = level.clamp(0.0, 1.0);
        let mut ramp = vec![0u16; 768];
        for index in 0..768 {
            let value = base.get(index).copied().unwrap_or(0) as f32 * (1.0 - level);
            ramp[index] = value.round().clamp(0.0, 65535.0) as u16;
        }
        sys::write_gamma(&device, &ramp);
    }

    /// Идёт затемнение: возврат гаммы должен подождать.
    pub fn dim_active(&self) -> bool {
        self.dimming
    }

    /// Снять затемнение и показать то, что должно быть: цветокор или
    /// исходную калибровку дисплея.
    pub fn screen_restore(&mut self) {
        self.dimming = false;
        if self.target.is_some() {
            let _ = self.ensure_gamma();
        } else if let Some((device, ramp)) = self.original.clone() {
            sys::write_gamma(&device, &ramp);
        }
    }

    pub fn reset_gamma(&mut self) {
        self.target = None;
        if self.ramps.is_empty() {
            self.gamma = 100;
            return;
        }
        let saved: Vec<(String, Vec<u16>)> = self.ramps.drain().collect();
        for (device, ramp) in &saved {
            sys::write_gamma(device, ramp);
        }
        if let Some(first) = saved.first() {
            self.original = Some(first.clone());
        }
        self.gamma = 100;
    }

}

impl Drop for Engine {
    fn drop(&mut self) {
        if self.applied.is_some() {
            self.release();
        } else {
            self.reset_gamma();
        }
    }
}

fn parse_res(text: &str) -> Option<(u32, u32)> {
    let mut parts = text.split(['x', '×', 'х']);
    let width = parts.next()?.trim().parse::<u32>().ok()?;
    let height = parts.next()?.trim().parse::<u32>().ok()?;
    if width < 320 || height < 200 {
        return None;
    }
    Some((width, height))
}

fn round_to_even(value: u32) -> u32 {
    value - (value % 2)
}

fn linear_ramp() -> Vec<u16> {
    let mut ramp = vec![0u16; 768];
    for channel in 0..3 {
        for index in 0..256 {
            let value = (index as f32 / 255.0 * 65535.0).round() as u16;
            ramp[channel * 256 + index] = value;
        }
    }
    ramp
}

/// Кривая насыщенности канала.
///
/// Ниже `PIVOT` кривая совпадает с прямой — тени и чёрное не трогаются вовсе.
/// Выше пивота канал уходит вверх по монотонному кубическому Эрмиту: наклон
/// в начале `m0 = 1 + 1.95·t`, в конце `m1 = 1 − 0.55·t`. Наклон в начале не
/// превышает трёх (условие монотонности Фритча–Карлсона), поэтому производная
/// нигде не отрицательна: `f(0)=0`, `f(1)=1`, без излома и выжженного белого.
///
/// Абсолютные величины при 200 %: `0.5 → 0.65`, `0.7 → 0.90`, `0.9 → 0.965`,
/// насыщенный красный `208,74,74 → 240,74,74` — цветность +24 %.
pub const PIVOT: f32 = 0.35;

pub fn curve(value: f32, percent: u32) -> f32 {
    let v = value.clamp(0.0, 1.0);
    let t = (percent.clamp(0, 200) as f32 - 100.0) / 100.0;
    if t.abs() < 0.001 || v <= PIVOT {
        return v;
    }
    let m0 = (1.0 + 1.95 * t).max(0.03);
    let m1 = (1.0 - 0.55 * t).max(0.03);
    let height = 1.0 - PIVOT;
    let u = (v - PIVOT) / height;
    let (u2, u3) = (u * u, u * u * u);
    let h10 = u3 - 2.0 * u2 + u;
    let h01 = -2.0 * u3 + 3.0 * u2;
    let h11 = u3 - u2;
    let result = PIVOT + height * (h10 * m0 + h01 + h11 * m1);
    result.clamp(0.0, 1.0)
}

/// Проверка, что режим действительно применился: спрашиваем Windows.
fn reached(device: &str, mode: (u32, u32)) -> bool {
    sys::monitors()
        .into_iter()
        .find(|monitor| monitor.device.eq_ignore_ascii_case(device))
        .map(|monitor| (monitor.width, monitor.height) == mode)
        .unwrap_or(false)
}

fn build_ramp(original: &[u16], percent: u32) -> Vec<u16> {
    let mut ramp = vec![0u16; 768];
    for index in 0..768 {
        let base = original
            .get(index)
            .map(|value| *value as f32 / 65535.0)
            .unwrap_or((index % 256) as f32 / 255.0);
        let value = curve(base, percent);
        ramp[index] = (value * 65535.0).round() as u16;
    }
    ramp
}
