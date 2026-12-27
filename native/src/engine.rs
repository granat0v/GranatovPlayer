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
}

pub struct Engine {
    pub monitors: Vec<Monitor>,
    /// Режимы, которые драйвер реально предлагает основному дисплею.
    pub modes: Vec<(u32, u32)>,
    pub applied: Option<Applied>,
    pub gamma: u32,
    pub error: Option<String>,
    ramps: HashMap<String, Vec<u16>>,
}

impl Engine {
    pub fn new() -> Self {
        let mut engine = Engine {
            monitors: sys::monitors(),
            modes: Vec::new(),
            applied: None,
            gamma: 100,
            error: None,
            ramps: HashMap::new(),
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

    /// Включить растяг: 4:3 + растянутый вывод панели + цветокор игры.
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
        store::write_restore(&RestoreState {
            device: monitor.device.clone(),
            width: monitor.native_width.max(monitor.width),
            height: monitor.native_height.max(monitor.height),
            refresh: monitor.refresh,
            saturation,
        });

        // Драйвер может не принять расчётный режим — пробуем 4:3 из его списка, от большего к меньшему.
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
        let mut method = "режим 4:3 + растянутый вывод";
        let mut last_error = String::new();
        let mut applied = false;
        'outer: for attempt in attempts {
            for (fixed, label) in [
                (DMDFO_STRETCH, "режим 4:3 + растянутый вывод"),
                (DMDFO_DEFAULT, "режим 4:3, растяжение на драйвере"),
            ] {
                match sys::set_mode(&monitor.device, attempt.0, attempt.1, monitor.refresh, fixed) {
                    Ok(()) => {
                        chosen = attempt;
                        method = label;
                        applied = true;
                        break 'outer;
                    }
                    Err(err) => last_error = err,
                }
            }
        }
        if !applied {
            store::clear_restore();
            return Err(last_error);
        }
        self.refresh();
        let applied = Applied {
            method: method.to_string(),
            from,
            to: format!("{}×{}", chosen.0, chosen.1),
            device: monitor.device,
            monitor: if monitor.name.is_empty() {
                "Дисклей".to_string()
            } else {
                monitor.name
            },
            saturation,
        };
        self.applied = Some(applied.clone());
        self.error = None;
        Ok(applied)
    }

    /// Вернуть исходный режим и цвет.
    pub fn release(&mut self) {
        self.reset_gamma();
        if let Some(state) = store::read_restore() {
            let _ = sys::set_mode(&state.device, state.width, state.height, state.refresh, DMDFO_DEFAULT);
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
        let ramp = build_ramp(&original, percent);
        if sys::write_gamma(&device, &ramp) {
            self.gamma = percent;
            self.error = None;
        } else {
            self.error = Some("драйвер не принял гамма-таблицу".to_string());
        }
    }

    pub fn reset_gamma(&mut self) {
        if self.ramps.is_empty() {
            self.gamma = 100;
            return;
        }
        let saved: Vec<(String, Vec<u16>)> = self.ramps.drain().collect();
        for (device, ramp) in saved {
            sys::write_gamma(&device, &ramp);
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
/// `f(v) = v + k·v⁴·(1−v)²`, где `k = 5.5·t`, `t = (percent−100)/100`.
/// Усиление растёт от теней к светлым тонам (при v=0.2 прибавка ~0.03 %),
/// в нуле и в белом кривая точная: f(0)=0, f(1)=1. Производная положительна
/// при любом k ≤ 9, поэтому в белом нет излома и выжигания: раньше
/// `v + k·v⁵·(1−v)` заходила за 1.0 и самые яркие пиксели упирались в белый.
pub fn curve(value: f32, percent: u32) -> f32 {
    let t = (percent as f32 - 100.0) / 100.0;
    let v = value.clamp(0.0, 1.0);
    if t >= 0.0 {
        let boost = 5.5 * t * v.powi(4) * (1.0 - v).powi(2);
        (v + boost).clamp(0.0, 1.0)
    } else {
        let soft = v * v * (3.0 - 2.0 * v);
        (v + t * (soft - v)).clamp(0.0, 1.0)
    }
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
