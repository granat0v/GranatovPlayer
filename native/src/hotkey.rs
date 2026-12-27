//! Глобальная горячая клавиша через RegisterHotKey в отдельном потоке.

use crate::sys;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::thread;
use std::time::Duration;

pub struct Hotkey {
    /// Приходит `true` на каждое нажатие.
    pub events: Receiver<bool>,
    pub thread_id: u32,
    pub label: String,
}

impl Hotkey {
    pub fn start(accelerator: &str) -> Result<Hotkey, String> {
        let vk = sys::parse_key(accelerator)
            .ok_or_else(|| format!("клавиша «{}» не поддерживается", accelerator))?;
        let (events_tx, events_rx) = channel::<bool>();
        let (id_tx, id_rx) = channel::<u32>();

        thread::spawn(move || {
            let thread_id = sys::current_thread_id();
            let _ = id_tx.send(thread_id);
            let _ = sys::register_hotkey(vk, events_tx);
        });

        let thread_id = id_rx.recv_timeout(Duration::from_millis(600)).unwrap_or(0);
        match events_rx.recv_timeout(Duration::from_millis(1200)) {
            Ok(_) => Ok(Hotkey {
                events: events_rx,
                thread_id,
                label: accelerator.to_uppercase(),
            }),
            Err(RecvTimeoutError::Disconnected) => Err(format!(
                "клавиша {} занята другой программой",
                accelerator.to_uppercase()
            )),
            Err(RecvTimeoutError::Timeout) => Err("клавиша не зарегистрировалась".to_string()),
        }
    }

    pub fn stop(&self) {
        if self.thread_id != 0 {
            sys::quit_thread(self.thread_id);
        }
    }
}

impl Drop for Hotkey {
    fn drop(&mut self) {
        self.stop();
    }
}
