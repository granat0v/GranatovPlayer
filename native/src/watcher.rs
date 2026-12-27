//! Наблюдение за активным окном: нужно для авто-растяга и цветокора «только в игре».

use crate::sys;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

/// Интервал опроса: 0.9 с, когда окно приложения открыто, и 1.6 с в фоне.
pub struct Watcher {
    pub changes: Receiver<Option<String>>,
    stop: Arc<AtomicBool>,
}

impl Watcher {
    pub fn start() -> Watcher {
        let (tx, rx) = channel::<Option<String>>();
        let stop = Arc::new(AtomicBool::new(false));
        let flag = stop.clone();
        thread::spawn(move || {
            let mut last: Option<Option<String>> = None;
            loop {
                if flag.load(Ordering::Relaxed) {
                    break;
                }
                let current = sys::foreground_process();
                if last.as_ref() != Some(&current) {
                    last = Some(current.clone());
                    if tx.send(current).is_err() {
                        break;
                    }
                }
                thread::sleep(Duration::from_millis(900));
            }
        });
        Watcher { changes: rx, stop }
    }

    pub fn shutdown(&self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

impl Drop for Watcher {
    fn drop(&mut self) {
        self.shutdown();
    }
}
