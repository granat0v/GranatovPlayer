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
                let linear = linear_ramp();
                sys::write_gamma(&state.device, &linear);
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
        self.set_gamma(saturation);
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

    /// Цветокор: гамма-таблица дисплея, 0 FPS нагрузки.
    pub fn set_gamma(&mut self, percent: u32) {
        let percent = percent.clamp(0, 200);
        if percent == 100 {
            self.reset_gamma();
            return;
        }
        let devices = self.devices();
        let mut ok = 0;
        for device in &devices {
            let original = self
                .ramps
                .entry(device.clone())
                .or_insert_with(|| sys::read_gamma(device).unwrap_or_else(linear_ramp))
                .clone();
            let ramp = build_ramp(&original, percent);
            if sys::write_gamma(device, &ramp) {
                ok += 1;
            }
        }
        if ok == 0 {
            self.error = Some("драйвер не принял гамма-таблицу".to_string());
        } else {
            self.gamma = percent;
            self.error = None;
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

    fn devices(&self) -> Vec<String> {
        let mut list: Vec<String> = self
            .monitors
            .iter()
            .map(|monitor| monitor.device.clone())
            .collect();
        if list.is_empty() {
            list.push("\\\\.\\DISPLAY1".to_string());
        }
        list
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

/// Кривая насыщенности: усиление растёт к светлым тонам, тени не трогаются.
fn build_ramp(original: &[u16], percent: u32) -> Vec<u16> {
    let strength = (percent as f32 - 100.0) / 100.0;
    let boost = 1.8 * strength;
    let mut ramp = vec![0u16; 768];
    for index in 0..768 {
        let base = original
            .get(index)
            .map(|value| *value as f32 / 65535.0)
            .unwrap_or((index % 256) as f32 / 255.0);
        let value = if strength >= 0.0 {
            let v2 = base * base;
            let gain = v2 * v2 * base * (1.0 - base);
            base + boost * gain
        } else {
            let soft = base * base * (3.0 - 2.0 * base);
            base + strength * (soft - base)
        };
        ramp[index] = (value.clamp(0.0, 1.0) * 65535.0).round() as u16;
    }
    ramp
}
