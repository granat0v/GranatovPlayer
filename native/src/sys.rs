//! Тонкий слой над Win32: мониторы, смена режима, гамма, активное окно, бинды.
//!
//! Здесь нет сторонних крейтов — только `extern "system"` и структуры Win32,
//! поэтому сборка не зависит от версий FFI-обёрток.

#![allow(non_snake_case, non_camel_case_types, dead_code)]

use std::ffi::c_void;
use std::mem;
use std::ptr;

pub type HWND = *mut c_void;
pub type HANDLE = *mut c_void;
pub type HDC = *mut c_void;
pub type BOOL = i32;

const ENUM_CURRENT_SETTINGS: u32 = u32::MAX;
const ENUM_REGISTRY_SETTINGS: u32 = u32::MAX - 1;

pub const CDS_UPDATEREGISTRY: u32 = 0x0000_0001;
/// Временная смена режима: реестр не трогаем, нативное разрешение панели не теряем.
pub const CDS_FULLSCREEN: u32 = 0x0000_0004;

pub const DM_PELSWIDTH: u32 = 0x0008_0000;
pub const DM_PELSHEIGHT: u32 = 0x0010_0000;
pub const DM_DISPLAYFREQUENCY: u32 = 0x0040_0000;
pub const DM_DISPLAYFIXEDOUTPUT: u32 = 0x2000_0000;

pub const DMDFO_DEFAULT: u32 = 0;
pub const DMDFO_STRETCH: u32 = 1;

const DISPLAY_DEVICE_ATTACHED_TO_DESKTOP: u32 = 0x0000_0001;
const DISPLAY_DEVICE_PRIMARY_DEVICE: u32 = 0x0000_0004;

const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;

pub const MOD_NOREPEAT: u32 = 0x4000;
pub const WM_HOTKEY: u32 = 0x0312;
pub const WM_QUIT: u32 = 0x0012;

pub const VK_F1: u32 = 0x70;

#[repr(C)]
#[derive(Clone, Copy)]
pub struct POINT {
    pub x: i32,
    pub y: i32,
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct MSG {
    pub hwnd: HWND,
    pub message: u32,
    pub wParam: usize,
    pub lParam: isize,
    pub time: u32,
    pub pt: POINT,
}

/// DEVMODEW: общий вид, поля-объединения разложены в массивы нужной длины.
#[repr(C)]
#[derive(Clone, Copy)]
pub struct DEVMODEW {
    pub dmDeviceName: [u16; 32],
    pub dmSpecVersion: u16,
    pub dmDriverVersion: u16,
    pub dmSize: u16,
    pub dmDriverExtra: u16,
    pub dmFields: u32,
    /// объединение «бумага / положение» (16 байт);
    /// для дисплея: индекс 2 — dmDisplayOrientation, индекс 3 — dmDisplayFixedOutput
    pub dm_union1: [u32; 4],
    pub dmColor: i16,
    pub dmDuplex: i16,
    pub dmYResolution: i16,
    pub dmTTOption: i16,
    pub dmCollate: i16,
    pub dmFormName: [u16; 32],
    pub dmLogPixels: u16,
    pub dmBitsPerPel: u32,
    pub dmPelsWidth: u32,
    pub dmPelsHeight: u32,
    pub dmDisplayFlags: u32,
    pub dmDisplayFrequency: u32,
    pub dmICMMethod: u32,
    pub dmICMIntent: u32,
    pub dmMediaType: u32,
    pub dmDitherType: u32,
    pub dmReserved1: u32,
    pub dmReserved2: u32,
    pub dmPanningWidth: u32,
    pub dmPanningHeight: u32,
}

impl DEVMODEW {
    pub fn empty() -> Self {
        let mut mode: DEVMODEW = unsafe { mem::zeroed() };
        mode.dmSize = mem::size_of::<DEVMODEW>() as u16;
        mode
    }

    pub fn fixed_output(&self) -> u32 {
        self.dm_union1[3]
    }

    pub fn set_fixed_output(&mut self, value: u32) {
        self.dm_union1[3] = value;
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct DISPLAY_DEVICEW {
    pub cb: u32,
    pub DeviceName: [u16; 32],
    pub DeviceString: [u16; 128],
    pub StateFlags: u32,
    pub DeviceID: [u16; 128],
    pub DeviceKey: [u16; 128],
}

#[link(name = "user32")]
extern "system" {
    fn EnumDisplayDevicesW(
        lpDevice: *const u16,
        iDevNum: u32,
        lpDisplayDevice: *mut DISPLAY_DEVICEW,
        dwFlags: u32,
    ) -> BOOL;
    fn EnumDisplaySettingsExW(
        lpszDeviceName: *const u16,
        iModeNum: u32,
        lpDevMode: *mut DEVMODEW,
        dwFlags: u32,
    ) -> BOOL;
    fn ChangeDisplaySettingsExW(
        lpszDeviceName: *const u16,
        lpDevMode: *const DEVMODEW,
        hwnd: HWND,
        dwflags: u32,
        lParam: *mut c_void,
    ) -> i32;
    fn GetForegroundWindow() -> HWND;
    fn GetWindowThreadProcessId(hWnd: HWND, lpdwProcessId: *mut u32) -> u32;
    fn RegisterHotKey(hWnd: HWND, id: i32, fsModifiers: u32, vk: u32) -> BOOL;
    fn UnregisterHotKey(hWnd: HWND, id: i32) -> BOOL;
    fn GetMessageW(lpMsg: *mut MSG, hWnd: HWND, wMsgFilterMin: u32, wMsgFilterMax: u32) -> i32;
    fn PostThreadMessageW(idThread: u32, Msg: u32, wParam: usize, lParam: isize) -> BOOL;
    fn GetCurrentThreadId() -> u32;
}

/// Запись из снимка процессов: имя exe, pid, родитель.
#[repr(C)]
#[derive(Clone, Copy)]
pub struct PROCESSENTRY32W {
    pub dwSize: u32,
    pub cntUsage: u32,
    pub th32ProcessID: u32,
    pub th32DefaultHeapID: usize,
    pub th32ModuleID: u32,
    pub cntThreads: u32,
    pub th32ParentProcessID: u32,
    pub pcPriClassBase: i32,
    pub dwFlags: u32,
    pub szExeFile: [u16; 260],
}

const TH32CS_SNAPPROCESS: u32 = 0x0000_0002;

#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(dwDesiredAccess: u32, bInheritHandle: BOOL, dwProcessId: u32) -> HANDLE;
    fn QueryFullProcessImageNameW(
        hProcess: HANDLE,
        dwFlags: u32,
        lpExeName: *mut u16,
        lpdwSize: *mut u32,
    ) -> BOOL;
    fn CloseHandle(hObject: HANDLE) -> BOOL;
    fn CreateMutexW(
        lpMutexAttributes: *mut c_void,
        bInitialOwner: BOOL,
        lpName: *const u16,
    ) -> HANDLE;
    fn GetLastError() -> u32;
    fn CreateToolhelp32Snapshot(dwFlags: u32, th32ProcessID: u32) -> HANDLE;
    fn Process32FirstW(snapshot: HANDLE, entry: *mut PROCESSENTRY32W) -> BOOL;
    fn Process32NextW(snapshot: HANDLE, entry: *mut PROCESSENTRY32W) -> BOOL;
}

#[link(name = "gdi32")]
extern "system" {
    fn CreateDCW(
        pwszDriver: *const u16,
        pwszDevice: *const u16,
        pszPort: *const u16,
        pdm: *const DEVMODEW,
    ) -> HDC;
    fn DeleteDC(hdc: HDC) -> BOOL;
    fn GetDeviceGammaRamp(hdc: HDC, lpRamp: *mut u16) -> BOOL;
    fn SetDeviceGammaRamp(hdc: HDC, lpRamp: *const u16) -> BOOL;
}

/// Имя первого дисплея, если перечисление не вернуло ничего.
pub fn default_device() -> String {
    r"\\.\DISPLAY1".to_string()
}

pub fn to_wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

fn from_wide(buffer: &[u16]) -> String {
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..end])
}

/// Один дисплей и его текущий режим.
#[derive(Clone, Debug)]
pub struct Monitor {
    pub device: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub refresh: u32,
    pub primary: bool,
    pub fixed_output: u32,
    pub native_width: u32,
    pub native_height: u32,
}

/// Все активные дисплеи с текущим режимом.
pub fn monitors() -> Vec<Monitor> {
    let mut list = Vec::new();
    let mut index = 0u32;
    loop {
        let mut device: DISPLAY_DEVICEW = unsafe { mem::zeroed() };
        device.cb = mem::size_of::<DISPLAY_DEVICEW>() as u32;
        let ok = unsafe { EnumDisplayDevicesW(ptr::null(), index, &mut device, 0) };
        if ok == 0 {
            break;
        }
        index += 1;
        if device.StateFlags & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP == 0 {
            continue;
        }
        let gdi = from_wide(&device.DeviceName);
        let name = from_wide(&device.DeviceString);
        let mut current = DEVMODEW::empty();
        let wide = to_wide(&gdi);
        if unsafe { EnumDisplaySettingsExW(wide.as_ptr(), ENUM_CURRENT_SETTINGS, &mut current, 0) } == 0 {
            continue;
        }
        let mut native = DEVMODEW::empty();
        let (mut nw, mut nh) = (current.dmPelsWidth, current.dmPelsHeight);
        if unsafe { EnumDisplaySettingsExW(wide.as_ptr(), ENUM_REGISTRY_SETTINGS, &mut native, 0) } != 0 {
            if native.dmPelsWidth >= nw && native.dmPelsHeight >= nh {
                nw = native.dmPelsWidth;
                nh = native.dmPelsHeight;
            }
        }
        list.push(Monitor {
            device: gdi,
            name,
            width: current.dmPelsWidth,
            height: current.dmPelsHeight,
            refresh: if current.dmDisplayFrequency < 20 || current.dmDisplayFrequency > 500 {
                60
            } else {
                current.dmDisplayFrequency
            },
            primary: device.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE != 0,
            fixed_output: current.fixed_output(),
            native_width: nw,
            native_height: nh,
        });
    }
    if list.is_empty() {
        // Совсем плохой случай: виртуальная машина без EnumDisplayDevices.
        list.push(Monitor {
            device: "\\\\.\\DISPLAY1".to_string(),
            name: "Дисплей".to_string(),
            width: 1920,
            height: 1080,
            refresh: 60,
            primary: true,
            fixed_output: DMDFO_DEFAULT,
            native_width: 1920,
            native_height: 1080,
        });
    }
    list
}

/// Все режимы, которые драйвер предлагает для дисплея.
pub fn available_modes(device: &str) -> Vec<(u32, u32)> {
    let wide = to_wide(device);
    let mut list: Vec<(u32, u32)> = Vec::new();
    let mut index = 0u32;
    loop {
        let mut mode = DEVMODEW::empty();
        if unsafe { EnumDisplaySettingsExW(wide.as_ptr(), index, &mut mode, 0) } == 0 {
            break;
        }
        index += 1;
        if index > 4096 {
            break;
        }
        let size = (mode.dmPelsWidth, mode.dmPelsHeight);
        if size.0 < 320 || size.1 < 200 {
            continue;
        }
        if !list.contains(&size) {
            list.push(size);
        }
    }
    list
}

/// Переключить режим дисплея. `fixed` — DMDFO_STRETCH / DMDFO_DEFAULT.
pub fn set_mode(
    device: &str,
    width: u32,
    height: u32,
    refresh: u32,
    fixed: u32,
) -> Result<(), String> {
    let wide = to_wide(device);
    let mut mode = DEVMODEW::empty();
    if unsafe { EnumDisplaySettingsExW(wide.as_ptr(), ENUM_CURRENT_SETTINGS, &mut mode, 0) } == 0 {
        mode = DEVMODEW::empty();
    }
    mode.dmPelsWidth = width;
    mode.dmPelsHeight = height;
    mode.dmDisplayFrequency = if refresh < 20 || refresh > 500 { 60 } else { refresh };
    mode.set_fixed_output(fixed);
    let full = DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYFREQUENCY | DM_DISPLAYFIXEDOUTPUT;
    let safe = DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYFIXEDOUTPUT;
    // Сначала с частотой обновления: 1440×1080@144 обычно есть в списке режимов.
    mode.dmFields = full;
    let mut code = unsafe {
        ChangeDisplaySettingsExW(
            wide.as_ptr(),
            &mode,
            ptr::null_mut(),
            CDS_FULLSCREEN,
            ptr::null_mut(),
        )
    };
    if code != 0 {
        // Не поддержал частоту — просим у драйвера режим по умолчанию.
        mode.dmFields = safe;
        mode.dmDisplayFrequency = 0;
        let wide_retry = to_wide(device);
        code = unsafe {
            ChangeDisplaySettingsExW(
                wide_retry.as_ptr(),
                &mode,
                ptr::null_mut(),
                CDS_FULLSCREEN,
                ptr::null_mut(),
            )
        };
    }
    if code == 0 {
        Ok(())
    } else {
        Err(format!("ChangeDisplaySettingsEx: код {}", code))
    }
}

/// Запущен ли процесс с таким именем: по нему понимаем, что игра ещё жива,
/// а не просто потеряла фокус на альт-табе.
pub fn process_running(exe: &str) -> bool {
    if exe.is_empty() {
        return false;
    }
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot.is_null() || snapshot as isize == -1 {
            return false;
        }
        let mut entry: PROCESSENTRY32W = mem::zeroed();
        entry.dwSize = mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut ok = Process32FirstW(snapshot, &mut entry) != 0;
        let mut found = false;
        while ok {
            if from_wide(&entry.szExeFile).eq_ignore_ascii_case(exe) {
                found = true;
                break;
            }
            ok = Process32NextW(snapshot, &mut entry) != 0;
        }
        CloseHandle(snapshot);
        found
    }
}

/// exe активного окна в нижнем регистре (например, `cs2.exe`).
pub fn foreground_process() -> Option<String> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 {
            return None;
        }
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let mut buffer = [0u16; 1024];
        let mut size = buffer.len() as u32;
        let ok = QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut size);
        CloseHandle(process);
        if ok == 0 {
            return None;
        }
        let full = from_wide(&buffer[..size as usize]);
        let file = full.rsplit(['\\', '/']).next().unwrap_or("").to_lowercase();
        if file.is_empty() {
            None
        } else {
            Some(file)
        }
    }
}

/// Гамма-таблица дисплея: 256 значений на канал.
fn with_dc<T>(device: &str, action: impl FnOnce(HDC) -> T) -> Option<T> {
    let wide = to_wide(device);
    unsafe {
        let dc = CreateDCW(ptr::null(), wide.as_ptr(), ptr::null(), ptr::null());
        if dc.is_null() {
            return None;
        }
        let result = action(dc);
        DeleteDC(dc);
        Some(result)
    }
}

pub fn read_gamma(device: &str) -> Option<Vec<u16>> {
    with_dc(device, |dc| {
        let mut ramp = vec![0u16; 768];
        let ok = unsafe { GetDeviceGammaRamp(dc, ramp.as_mut_ptr()) };
        if ok == 0 {
            None
        } else {
            Some(ramp)
        }
    })
    .flatten()
}

pub fn write_gamma(device: &str, ramp: &[u16]) -> bool {
    with_dc(device, |dc| unsafe { SetDeviceGammaRamp(dc, ramp.as_ptr()) != 0 }).unwrap_or(false)
}

/// Единственный экземпляр приложения: именованный мьютекс.
pub struct InstanceGuard(HANDLE);

impl InstanceGuard {
    pub fn acquire(name: &str) -> Option<Self> {
        let wide = to_wide(name);
        let handle = unsafe { CreateMutexW(ptr::null_mut(), 0, wide.as_ptr()) };
        if handle.is_null() {
            return None;
        }
        let already = unsafe { GetLastError() } == 183; // ERROR_ALREADY_EXISTS
        if already {
            unsafe {
                CloseHandle(handle);
            }
            None
        } else {
            Some(InstanceGuard(handle))
        }
    }
}

impl Drop for InstanceGuard {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0);
        }
    }
}

/// Поток с очередью сообщений: нужен для RegisterHotKey.
pub struct HotkeyThread {
    pub thread_id: u32,
    pub vk: u32,
}

pub fn register_hotkey(vk: u32, sender: std::sync::mpsc::Sender<bool>) -> Result<(), String> {
    unsafe {
        if RegisterHotKey(ptr::null_mut(), 1, MOD_NOREPEAT, vk) == 0 {
            return Err("клавиша занята другой программой".to_string());
        }
        let _ = sender.send(true);
        let mut msg: MSG = mem::zeroed();
        loop {
            let result = GetMessageW(&mut msg, ptr::null_mut(), 0, 0);
            if result <= 0 {
                break;
            }
            if msg.message == WM_HOTKEY {
                let _ = sender.send(true);
            }
        }
        UnregisterHotKey(ptr::null_mut(), 1);
    }
    Ok(())
}

pub fn current_thread_id() -> u32 {
    unsafe { GetCurrentThreadId() }
}

pub fn quit_thread(thread_id: u32) {
    unsafe {
        PostThreadMessageW(thread_id, WM_QUIT, 0, 0);
    }
}

/// Виртуальный код клавиши из строки вида «F8», «K», «5».
pub fn parse_key(name: &str) -> Option<u32> {
    let upper = name.trim().to_uppercase();
    if let Some(rest) = upper.strip_prefix('F') {
        if let Ok(number) = rest.parse::<u32>() {
            if (1..=12).contains(&number) {
                return Some(VK_F1 + number - 1);
            }
        }
    }
    let bytes = upper.as_bytes();
    if bytes.len() == 1 {
        let ch = bytes[0];
        if ch.is_ascii_uppercase() || ch.is_ascii_digit() {
            return Some(ch as u32);
        }
    }
    None
}

// ── растяжение через DisplayConfig ─────────────────────────────────────────
//
// `ChangeDisplaySettingsEx` задаёт режим, но как панель масштабирует картинку,
// решает драйвер («полный экран / сохранять пропорции / по центру» в панели
// NVIDIA, AMD или Intel). Поэтому 4:3 растягиваем напрямую: источник — картинка
// 4:3, цель — нативные пиксели панели, масштаб STRETCHED. Тогда ни чёрных
// полос, ни лишних смен режима.

pub const DISPLAYCONFIG_SCALING_IDENTITY: u32 = 1;
pub const DISPLAYCONFIG_SCALING_STRETCHED: u32 = 3;
pub const DISPLAYCONFIG_SCALING_ASPECT: u32 = 4;

// QDC_ALL_PATHS (0x1) и QDC_ONLY_ACTIVE_PATHS (0x2) вместе не принимаются:
// GetDisplayConfigBufferSizes отвечает 87 (ERROR_INVALID_PARAMETER).
const QDC_ALL_PATHS: u32 = 0x1;
const QDC_ONLY_ACTIVE_PATHS: u32 = 0x2;
const SDC_TOPOLOGY_SUPPLIED: u32 = 0x10;
const SDC_USE_SUPPLIED_DISPLAY_CONFIG: u32 = 0x20;
const SDC_APPLY: u32 = 0x80;
const SDC_ALLOW_CHANGES: u32 = 0x400;
const SDC_FORCE_MODE_ENUMERATION: u32 = 0x1000;
const DEVICE_INFO_GET_SOURCE_NAME: u32 = 1;
const MODE_INFO_SOURCE: u32 = 1;

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct Luid {
    pub low: u32,
    pub high: i32,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct Rational {
    pub numerator: u32,
    pub denominator: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct PathSource {
    pub adapter: Luid,
    pub id: u32,
    pub mode_index: u32,
    pub status_flags: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct PathTarget {
    pub adapter: Luid,
    pub id: u32,
    pub mode_index: u32,
    pub output_technology: u32,
    pub rotation: u32,
    pub scaling: u32,
    pub refresh: Rational,
    pub scan_line_ordering: u32,
    pub available: i32,
    pub status_flags: u32,
}

/// Один путь «источник → выход». 72 байта, как в Win32.
#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct DisplayPath {
    pub source: PathSource,
    pub target: PathTarget,
    pub flags: u32,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct ScreenPoint {
    pub x: i32,
    pub y: i32,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct SourceMode {
    pub width: u32,
    pub height: u32,
    pub pixel_format: u32,
    pub position: ScreenPoint,
}

/// Объединение режимов занимает 48 байт — держим его как сырые слова,
/// чтобы не спорить с раскладкой вложенных структур.
#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct ModeInfo {
    pub info_type: u32,
    pub id: u32,
    pub adapter: Luid,
    pub data: [u64; 6],
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct DeviceInfoHeader {
    kind: u32,
    size: u32,
    adapter: Luid,
    id: u32,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct SourceDeviceName {
    header: DeviceInfoHeader,
    name: [u16; 32],
}

impl Default for SourceDeviceName {
    fn default() -> Self {
        SourceDeviceName {
            header: DeviceInfoHeader::default(),
            name: [0; 32],
        }
    }
}

#[link(name = "user32")]
extern "system" {
    fn GetDisplayConfigBufferSizes(flags: u32, paths: *mut u32, modes: *mut u32) -> i32;
    fn QueryDisplayConfig(
        flags: u32,
        paths: *mut u32,
        path_array: *mut DisplayPath,
        modes: *mut u32,
        mode_array: *mut ModeInfo,
        current: *mut u32,
    ) -> i32;
    fn SetDisplayConfig(
        paths: u32,
        path_array: *const DisplayPath,
        modes: u32,
        mode_array: *const ModeInfo,
        flags: u32,
    ) -> i32;
    fn DisplayConfigGetDeviceInfo(header: *mut DeviceInfoHeader) -> i32;
    fn GetSystemMetrics(index: i32) -> i32;
}

/// Размер рабочего стола в пикселях: нужен для плашки и затемнения.
pub fn screen_size() -> (u32, u32) {
    let width = unsafe { GetSystemMetrics(0) }.max(0) as u32;
    let height = unsafe { GetSystemMetrics(1) }.max(0) as u32;
    (width, height)
}

fn read_source_mode(mode: &ModeInfo) -> SourceMode {
    unsafe { ptr::read(&mode.data as *const [u64; 6] as *const SourceMode) }
}

fn write_source_mode(mode: &mut ModeInfo, source: SourceMode) {
    unsafe {
        ptr::write(
            &mut mode.data as *mut [u64; 6] as *mut SourceMode,
            source,
        );
    }
}

fn path_device_name(source: &PathSource) -> String {
    let mut info = SourceDeviceName::default();
    info.header.kind = DEVICE_INFO_GET_SOURCE_NAME;
    info.header.size = mem::size_of::<SourceDeviceName>() as u32;
    info.header.adapter = source.adapter;
    info.header.id = source.id;
    let code = unsafe { DisplayConfigGetDeviceInfo(&mut info.header) };
    if code != 0 {
        return String::new();
    }
    from_wide(&info.name)
}

/// Одна попытка получить конфигурацию с заданными флагами.
fn query_once(flags: u32) -> Result<(Vec<DisplayPath>, Vec<ModeInfo>), String> {
    let (mut path_count, mut mode_count) = (0u32, 0u32);
    let code = unsafe { GetDisplayConfigBufferSizes(flags, &mut path_count, &mut mode_count) };
    if code != 0 {
        return Err(format!("buffer({flags}): {code}"));
    }
    if path_count == 0 {
        return Err(format!("buffer({flags}): путей 0, режимов {mode_count}"));
    }
    let mut paths = vec![DisplayPath::default(); path_count as usize];
    let mut modes = vec![ModeInfo::default(); mode_count as usize];
    let mode_pointer = if mode_count == 0 {
        ptr::null_mut()
    } else {
        modes.as_mut_ptr()
    };
    let code = unsafe {
        QueryDisplayConfig(
            flags,
            &mut path_count,
            paths.as_mut_ptr(),
            &mut mode_count,
            mode_pointer,
            ptr::null_mut(),
        )
    };
    if code != 0 {
        return Err(format!("query({flags}): {code}"));
    }
    paths.truncate(path_count as usize);
    modes.truncate(mode_count as usize);
    Ok((paths, modes))
}

/// Полная конфигурация дисплеев: пути и режимы, как их видит Windows.
///
/// Флаги перебираем: на виртуальных адаптерах и в удалённых сессиях
/// `QDC_ONLY_ACTIVE_PATHS` иногда отвечает 87, а `QDC_ALL_PATHS` проходит.
fn query_config() -> Result<(Vec<DisplayPath>, Vec<ModeInfo>), String> {
    let mut errors: Vec<String> = Vec::new();
    for flags in [QDC_ONLY_ACTIVE_PATHS, QDC_ALL_PATHS] {
        match query_once(flags) {
            Ok(config) => return Ok(config),
            Err(err) => errors.push(err),
        }
    }
    Err(format!(
        "DisplayConfig недоступен: {} · {}",
        errors.join(", "),
        display_config_sizes()
    ))
}

/// Как сейчас масштабирует драйвер: STRETCHED, ASPECT, IDENTITY…
pub fn display_scaling(device: &str) -> Option<u32> {
    let (paths, _) = query_config().ok()?;
    paths
        .iter()
        .find(|path| path_device_name(&path.source).eq_ignore_ascii_case(device))
        .map(|path| path.target.scaling)
        .filter(|scaling| *scaling != 0)
}

pub fn scaling_name(scaling: u32) -> &'static str {
    match scaling {
        DISPLAYCONFIG_SCALING_IDENTITY => "пиксель в пиксель",
        DISPLAYCONFIG_SCALING_STRETCHED => "растянуто на панель",
        DISPLAYCONFIG_SCALING_ASPECT => "с полосами",
        5 => "своё",
        _ => "не задано",
    }
}

/// Картинка 4:3 на весь экран: источник `width×height`, панель — свои пиксели.
///
/// Именно это и есть «растянутый вывод»: чёрных полос не будет, потому что
/// масштаб задаём явно, а не оставляем драйверу.
pub fn set_stretch(device: &str, width: u32, height: u32, scaling: u32) -> Result<(), String> {
    let (mut paths, mut modes) = query_config()?;
    let index = paths
        .iter()
        .position(|path| path_device_name(&path.source).eq_ignore_ascii_case(device))
        .ok_or_else(|| format!("{device}: путь к дисплею не найден"))?;
    let mode_index = paths[index].source.mode_index as usize;
    if mode_index >= modes.len() || modes[mode_index].info_type != MODE_INFO_SOURCE {
        return Err("DisplayConfig: у пути нет режима источника".to_string());
    }
    let current = read_source_mode(&modes[mode_index]);
    write_source_mode(
        &mut modes[mode_index],
        SourceMode {
            width,
            height,
            pixel_format: current.pixel_format,
            position: ScreenPoint { x: 0, y: 0 },
        },
    );
    paths[index].target.scaling = scaling;
    paths[index].source.status_flags = 0;

    // Без SDC_SAVE_TO_DATABASE: конфигурация живёт до перезагрузки и не
    // остаётся в системе, если приложение упало.
    let mut flags = SDC_APPLY | SDC_USE_SUPPLIED_DISPLAY_CONFIG | SDC_ALLOW_CHANGES;
    let mut code = unsafe {
        SetDisplayConfig(
            paths.len() as u32,
            paths.as_ptr(),
            modes.len() as u32,
            modes.as_ptr(),
            flags,
        )
    };
    if code != 0 {
        // Некоторые драйверы требуют пересчитать список режимов.
        flags |= SDC_FORCE_MODE_ENUMERATION;
        code = unsafe {
            SetDisplayConfig(
                paths.len() as u32,
                paths.as_ptr(),
                modes.len() as u32,
                modes.as_ptr(),
                flags,
            )
        };
    }
    if code == 0 {
        Ok(())
    } else {
        Err(format!("SetDisplayConfig {width}×{height}: код {code}"))
    }
}

/// Вернуть нативное разрешение и прежний масштаб драйвера.
pub fn restore_config(device: &str, width: u32, height: u32, scaling: Option<u32>) -> Result<(), String> {
    set_stretch(
        device,
        width,
        height,
        scaling.unwrap_or(DISPLAYCONFIG_SCALING_ASPECT),
    )
}

/// Проверка раскладки структур — печатается в `--check`, чтобы ловить ABI.
pub fn display_config_sizes() -> String {
    format!(
        "path={} mode={} source={} target={} luid={}",
        mem::size_of::<DisplayPath>(),
        mem::size_of::<ModeInfo>(),
        mem::size_of::<SourceMode>(),
        mem::size_of::<PathTarget>(),
        mem::size_of::<Luid>()
    )
}

pub fn display_config_summary(device: &str) -> String {
    match query_config() {
        Ok((paths, _)) => {
            let found = paths
                .iter()
                .find(|path| path_device_name(&path.source).eq_ignore_ascii_case(device));
            match found {
                Some(path) => format!(
                    "путей {}, масштаб: {}",
                    paths.len(),
                    scaling_name(path.target.scaling)
                ),
                None => format!("путей {}, наш дисплей не найден", paths.len()),
            }
        }
        Err(err) => err,
    }
}

/// Топология без изменений: пересобрать пути, если драйвер сбил масштаб.
pub fn apply_topology() -> bool {
    let flags = SDC_APPLY | SDC_TOPOLOGY_SUPPLIED | SDC_ALLOW_CHANGES;
    unsafe { SetDisplayConfig(0, ptr::null(), 0, ptr::null(), flags) == 0 }
}
