//! Значок в области уведомлений: своё скрытое окно Win32 и цикл сообщений
//! в отдельном потоке. Меню: открыть, включить/выключить растяг, выход.

#![allow(non_snake_case)]

use crate::sys;
use std::ffi::c_void;
use std::mem;
use std::ptr;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::OnceLock;

type HWND = *mut c_void;
type HINSTANCE = *mut c_void;
type HICON = *mut c_void;
type HMENU = *mut c_void;
type HCURSOR = *mut c_void;
type HBRUSH = *mut c_void;
type BOOL = i32;

const WM_DESTROY: u32 = 0x0002;
const WM_NULL: u32 = 0x0000;
const WM_APP: u32 = 0x8000;
const WM_RBUTTONUP: u32 = 0x0205;
const WM_LBUTTONUP: u32 = 0x0202;

const NIM_ADD: u32 = 0x0000;
const NIM_DELETE: u32 = 0x0002;
const NIF_MESSAGE: u32 = 0x0001;
const NIF_ICON: u32 = 0x0002;
const NIF_TIP: u32 = 0x0004;

const MF_STRING: u32 = 0x0000;
const TPM_RETURNCMD: u32 = 0x0100;
const TPM_RIGHTBUTTON: u32 = 0x0002;

const CMD_OPEN: usize = 1;
const CMD_TOGGLE: usize = 2;
const CMD_QUIT: usize = 3;

#[derive(Clone, Copy, Debug)]
pub enum TrayEvent {
    Show,
    Toggle,
    Quit,
}

static EVENTS: OnceLock<Sender<TrayEvent>> = OnceLock::new();
static CONTEXT: OnceLock<eframe::egui::Context> = OnceLock::new();

/// Окно нужно разбудить, даже когда оно скрыто в трее.
pub fn set_context(ctx: eframe::egui::Context) {
    let _ = CONTEXT.set(ctx);
}

fn send(event: TrayEvent) {
    if let Some(sender) = EVENTS.get() {
        let _ = sender.send(event);
    }
    if let Some(ctx) = CONTEXT.get() {
        ctx.request_repaint();
    }
}

pub fn start() -> Receiver<TrayEvent> {
    let (sender, receiver) = channel();
    let _ = EVENTS.set(sender);
    std::thread::spawn(|| unsafe { run() });
    receiver
}

#[repr(C)]
struct GUID {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
}

#[repr(C)]
struct NOTIFYICONDATAW {
    cbSize: u32,
    hWnd: HWND,
    uID: u32,
    uFlags: u32,
    uCallbackMessage: u32,
    hIcon: HICON,
    szTip: [u16; 128],
    dwState: u32,
    dwStateMask: u32,
    szInfo: [u16; 256],
    uVersion: u32,
    szInfoTitle: [u16; 64],
    dwInfoFlags: u32,
    guidItem: GUID,
    hBalloonIcon: HICON,
}

#[repr(C)]
struct WNDCLASSW {
    style: u32,
    lpfnWndProc: Option<unsafe extern "system" fn(HWND, u32, usize, isize) -> isize>,
    cbClsExtra: i32,
    cbWndExtra: i32,
    hInstance: HINSTANCE,
    hIcon: HICON,
    hCursor: HCURSOR,
    hbrBackground: HBRUSH,
    lpszMenuName: *const u16,
    lpszClassName: *const u16,
}

#[repr(C)]
struct POINT {
    x: i32,
    y: i32,
}

#[repr(C)]
struct MSG {
    hwnd: HWND,
    message: u32,
    wParam: usize,
    lParam: isize,
    time: u32,
    pt: POINT,
}

#[link(name = "user32")]
extern "system" {
    fn RegisterClassW(class: *const WNDCLASSW) -> u16;
    fn CreateWindowExW(
        ex_style: u32,
        class_name: *const u16,
        window_name: *const u16,
        style: u32,
        x: i32,
        y: i32,
        width: i32,
        height: i32,
        parent: HWND,
        menu: HMENU,
        instance: HINSTANCE,
        param: *mut c_void,
    ) -> HWND;
    fn DefWindowProcW(hwnd: HWND, msg: u32, wparam: usize, lparam: isize) -> isize;
    fn GetMessageW(msg: *mut MSG, hwnd: HWND, min: u32, max: u32) -> i32;
    fn TranslateMessage(msg: *const MSG) -> BOOL;
    fn DispatchMessageW(msg: *const MSG) -> isize;
    fn PostQuitMessage(code: i32);
    fn PostMessageW(hwnd: HWND, msg: u32, wparam: usize, lparam: isize) -> BOOL;
    fn SetForegroundWindow(hwnd: HWND) -> BOOL;
    fn GetCursorPos(point: *mut POINT) -> BOOL;
    fn CreatePopupMenu() -> HMENU;
    fn AppendMenuW(menu: HMENU, flags: u32, id: usize, text: *const u16) -> BOOL;
    fn TrackPopupMenu(
        menu: HMENU,
        flags: u32,
        x: i32,
        y: i32,
        reserved: i32,
        hwnd: HWND,
        rect: *const c_void,
    ) -> i32;
    fn DestroyMenu(menu: HMENU) -> BOOL;
    fn CreateIconFromResourceEx(
        bits: *const u8,
        size: u32,
        icon: BOOL,
        version: u32,
        width: i32,
        height: i32,
        flags: u32,
    ) -> HICON;
}

#[link(name = "kernel32")]
extern "system" {
    fn GetModuleHandleW(name: *const u16) -> HINSTANCE;
}

#[link(name = "shell32")]
extern "system" {
    fn Shell_NotifyIconW(message: u32, data: *const NOTIFYICONDATAW) -> BOOL;
}

unsafe fn run() {
    let class_name = sys::to_wide("grtvSprainTray");
    let hinstance = GetModuleHandleW(ptr::null());
    let class = WNDCLASSW {
        style: 0,
        lpfnWndProc: Some(window_proc),
        cbClsExtra: 0,
        cbWndExtra: 0,
        hInstance: hinstance,
        hIcon: ptr::null_mut(),
        hCursor: ptr::null_mut(),
        hbrBackground: ptr::null_mut(),
        lpszMenuName: ptr::null(),
        lpszClassName: class_name.as_ptr(),
    };
    if RegisterClassW(&class) == 0 {
        crate::log_line("трей: класс окна не зарегистрирован");
        return;
    }
    let title = sys::to_wide("grtvSprain");
    let hwnd = CreateWindowExW(
        0,
        class_name.as_ptr(),
        title.as_ptr(),
        0,
        0,
        0,
        0,
        0,
        ptr::null_mut(),
        ptr::null_mut(),
        hinstance,
        ptr::null_mut(),
    );
    if hwnd.is_null() {
        crate::log_line("трей: скрытое окно не создано");
        return;
    }

    let icon = icon_from_ico(include_bytes!("../assets/icon.ico"));
    let mut tip = [0u16; 128];
    for (index, unit) in sys::to_wide("grtvSprain — растяг и цветокор")
        .into_iter()
        .take(127)
        .enumerate()
    {
        tip[index] = unit;
    }
    let mut data = NOTIFYICONDATAW {
        cbSize: mem::size_of::<NOTIFYICONDATAW>() as u32,
        hWnd: hwnd,
        uID: 1,
        uFlags: NIF_MESSAGE | NIF_ICON | NIF_TIP,
        uCallbackMessage: WM_APP + 1,
        hIcon: icon,
        szTip: tip,
        dwState: 0,
        dwStateMask: 0,
        szInfo: [0; 256],
        uVersion: 0,
        szInfoTitle: [0; 64],
        dwInfoFlags: 0,
        guidItem: GUID {
            data1: 0,
            data2: 0,
            data3: 0,
            data4: [0; 8],
        },
        hBalloonIcon: ptr::null_mut(),
    };
    if Shell_NotifyIconW(NIM_ADD, &data) == 0 {
        crate::log_line("трей: значок не добавлен");
    }

    let mut message: MSG = mem::zeroed();
    loop {
        let result = GetMessageW(&mut message, ptr::null_mut(), 0, 0);
        if result <= 0 {
            break;
        }
        TranslateMessage(&message);
        DispatchMessageW(&message);
    }
    Shell_NotifyIconW(NIM_DELETE, &data);
}

unsafe extern "system" fn window_proc(hwnd: HWND, msg: u32, wparam: usize, lparam: isize) -> isize {
    match msg {
        value if value == WM_APP + 1 => {
            let mouse = (lparam as u32) & 0xFFFF;
            if mouse == WM_RBUTTONUP || mouse == WM_LBUTTONUP {
                show_menu(hwnd);
            }
            0
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

unsafe fn show_menu(hwnd: HWND) {
    let menu = CreatePopupMenu();
    if menu.is_null() {
        return;
    }
    AppendMenuW(menu, MF_STRING, CMD_OPEN, sys::to_wide("Открыть grtvSprain").as_ptr());
    AppendMenuW(
        menu,
        MF_STRING,
        CMD_TOGGLE,
        sys::to_wide("Включить / выключить растяг").as_ptr(),
    );
    AppendMenuW(menu, MF_STRING, CMD_QUIT, sys::to_wide("Выход").as_ptr());

    let mut point = POINT { x: 0, y: 0 };
    GetCursorPos(&mut point);
    SetForegroundWindow(hwnd);
    let command = TrackPopupMenu(
        menu,
        TPM_RETURNCMD | TPM_RIGHTBUTTON,
        point.x,
        point.y,
        0,
        hwnd,
        ptr::null(),
    );
    PostMessageW(hwnd, WM_NULL, 0, 0);
    DestroyMenu(menu);

    match command as usize {
        CMD_OPEN => send(TrayEvent::Show),
        CMD_TOGGLE => send(TrayEvent::Toggle),
        CMD_QUIT => send(TrayEvent::Quit),
        _ => {}
    }
}

/// Иконка из .ico: берём самую большую картинку, BMP или PNG внутри файла.
unsafe fn icon_from_ico(bytes: &[u8]) -> HICON {
    if bytes.len() < 6 {
        return ptr::null_mut();
    }
    let count = u16::from_le_bytes([bytes[4], bytes[5]]) as usize;
    let mut best = (0usize, 0usize, 0usize);
    for index in 0..count {
        let base = 6 + index * 16;
        if base + 16 > bytes.len() {
            break;
        }
        let width = if bytes[base] == 0 { 256 } else { bytes[base] as usize };
        let height = if bytes[base + 1] == 0 { 256 } else { bytes[base + 1] as usize };
        let size = u32::from_le_bytes([
            bytes[base + 8],
            bytes[base + 9],
            bytes[base + 10],
            bytes[base + 11],
        ]) as usize;
        let offset = u32::from_le_bytes([
            bytes[base + 12],
            bytes[base + 13],
            bytes[base + 14],
            bytes[base + 15],
        ]) as usize;
        if size == 0 || offset + size > bytes.len() {
            continue;
        }
        if width * height > best.0 {
            best = (width * height, offset, size);
        }
    }
    if best.1 == 0 {
        return ptr::null_mut();
    }
    CreateIconFromResourceEx(
        bytes[best.1..].as_ptr(),
        best.2 as u32,
        1,
        0x0003_0000,
        0,
        0,
        0,
    )
}
