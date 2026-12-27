# grtvSprain — мост к Windows Display API.
# Живёт одним процессом: команды читаются построчно из stdin, ответ — JSON в stdout.
# Компиляция C# через Add-Type происходит один раз при старте (около 0.6 с).
param([switch]$SelfTest)

$ErrorActionPreference = 'Stop'
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  $stdout = [Console]::Out
} catch {
  $stdout = $null
}

$source = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class GrtvDisplay
{
    // ─────────── структуры DisplayConfig ───────────
    [StructLayout(LayoutKind.Sequential)]
    public struct LUID { public uint LowPart; public int HighPart; }

    [StructLayout(LayoutKind.Sequential)]
    public struct RATIONAL { public uint Numerator; public uint Denominator; }

    [StructLayout(LayoutKind.Sequential)]
    public struct PATH_SOURCE_INFO
    {
        public LUID adapterId;
        public uint id;
        public uint modeInfoIdx;
        public uint statusFlags;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct PATH_TARGET_INFO
    {
        public LUID adapterId;
        public uint targetId;
        public uint modeInfoIdx;
        public uint outputTechnology;
        public uint rotation;
        public uint scaling;
        public RATIONAL refreshRate;
        public uint scanLineOrdering;
        public int targetAvailable;
        public uint statusFlags;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct PATH_INFO
    {
        public PATH_SOURCE_INFO sourceInfo;
        public PATH_TARGET_INFO targetInfo;
        public uint flags;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct VIDEO_SIGNAL_INFO
    {
        public ulong pixelRate;
        public RATIONAL hSyncFreq;
        public RATIONAL vSyncFreq;
        public uint activeWidth;
        public uint activeHeight;
        public uint totalWidth;
        public uint totalHeight;
        public uint videoStandard;
        public uint scanLineOrdering;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct TARGET_MODE { public VIDEO_SIGNAL_INFO signalInfo; }

    [StructLayout(LayoutKind.Sequential)]
    public struct SOURCE_MODE
    {
        public uint width;
        public uint height;
        public uint pixelFormat;
        public int positionX;
        public int positionY;
    }

    // Объединение режимов: по MSDN это 48 байт (target mode — самый большой).
    [StructLayout(LayoutKind.Explicit, Size = 48)]
    public struct MODE_UNION
    {
        [FieldOffset(0)] public TARGET_MODE targetMode;
        [FieldOffset(0)] public SOURCE_MODE sourceMode;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MODE_INFO
    {
        public uint infoType;
        public uint id;
        public LUID adapterId;
        public MODE_UNION mode;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct SOURCE_DEVICE_NAME
    {
        public uint type;
        public uint size;
        public LUID adapterId;
        public uint id;
        public uint sourceFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string viewGdiDeviceName;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct TARGET_DEVICE_NAME
    {
        public uint type;
        public uint size;
        public LUID adapterId;
        public uint id;
        public uint modeInfoIdx;
        public uint targetFlags;
        public uint outputTechnology;
        public uint edidManufactureId;
        public uint edidProductCodeId;
        public uint connectorInstance;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string friendlyName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string monitorPath;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DEVMODE
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public short dmSpecVersion;
        public short dmDriverVersion;
        public short dmSize;
        public short dmDriverExtra;
        public int dmFields;
        public int dmPositionX;
        public int dmPositionY;
        public int dmDisplayOrientation;
        public int dmDisplayFixedOutput;
        public short dmColor;
        public short dmDuplex;
        public short dmYResolution;
        public short dmTTOption;
        public short dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel;
        public int dmPelsWidth;
        public int dmPelsHeight;
        public int dmDisplayFlags;
        public int dmDisplayFrequency;
        public int dmICMMethod;
        public int dmICMIntent;
        public int dmMediaType;
        public int dmDitherType;
        public int dmReserved1;
        public int dmReserved2;
        public int dmPanningWidth;
        public int dmPanningHeight;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT
    {
        public int left;
        public int top;
        public int right;
        public int bottom;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct MONITORINFOEX
    {
        public uint cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT
    {
        public int x;
        public int y;
    }

    // ─────────── константы ───────────
    private const uint QDC_ALL_PATHS = 0x00000001;
    private const uint DISPLAYCONFIG_PATH_ACTIVE = 0x00000001;
    private const uint SDC_APPLY = 0x00000080;
    private const uint SDC_VALIDATE = 0x00000040;
    private const uint SDC_USE_SUPPLIED_DISPLAY_CONFIG = 0x00000020;
    private const uint SDC_SAVE_TO_DATABASE = 0x00000200;
    private const uint SDC_ALLOW_CHANGES = 0x00000400;
    private const uint MODE_IDX_INVALID = 0xFFFFFFFF;
    private const uint DEVICE_INFO_GET_SOURCE_NAME = 1;
    private const uint DEVICE_INFO_GET_TARGET_NAME = 2;
    private const uint OUTPUT_TECHNOLOGY_INTERNAL = 0x80000000;
    private const int ENUM_CURRENT_SETTINGS = -1;
    private const int ENUM_REGISTRY_SETTINGS = -2;
    private const uint CDS_UPDATEREGISTRY = 0x00000001;
    private const int DM_PELSWIDTH = 0x00080000;
    private const int DM_PELSHEIGHT = 0x00100000;
    private const int DM_DISPLAYFREQUENCY = 0x00400000;
    private const int DM_DISPLAYFIXEDOUTPUT = 0x20000000;
    private const int DMDFO_DEFAULT = 0;
    private const int DMDFO_STRETCH = 1;
    private const int DMDFO_CENTER = 2;
    private const int DISP_CHANGE_SUCCESSFUL = 0;

    [DllImport("user32.dll")]
    private static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPath, out uint numMode);

    [DllImport("user32.dll")]
    private static extern int QueryDisplayConfig(
        uint flags,
        ref uint numPathArrayElements,
        [Out] PATH_INFO[] pathArray,
        ref uint numModeInfoArrayElements,
        [Out] MODE_INFO[] modeInfoArray,
        IntPtr currentTopologyId);

    [DllImport("user32.dll")]
    private static extern int SetDisplayConfig(
        uint numPathArrayElements,
        [In] PATH_INFO[] pathArray,
        uint numModeInfoArrayElements,
        [In] MODE_INFO[] modeInfoArray,
        uint flags);

    [DllImport("user32.dll", EntryPoint = "DisplayConfigGetDeviceInfo")]
    private static extern int GetSourceName(ref SOURCE_DEVICE_NAME deviceName);

    [DllImport("user32.dll", EntryPoint = "DisplayConfigGetDeviceInfo")]
    private static extern int GetTargetName(ref TARGET_DEVICE_NAME deviceName);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool EnumDisplaySettingsEx(string deviceName, int modeNum, ref DEVMODE devMode, uint flags);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int ChangeDisplaySettingsEx(string deviceName, ref DEVMODE devMode, IntPtr hwnd, uint flags, IntPtr param);

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromPoint(POINT point, uint flags);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFOEX info);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowTextW(IntPtr hWnd, StringBuilder text, int count);

    // ─────────── цветокор: гамма-таблица дисплея ───────────
    // Матрицу насыщенности Windows отдать не может, а полноэкранный магнификатор
    // (MagSetFullscreenColorEffect) заставляет DWM перерисовывать весь экран —
    // в играх это минус десятки кадров. Поэтому цветокор идёт через аппаратную
    // гамма-таблицу вывода: её применяет скан-аут GPU, кадры не страдают.
    [DllImport("gdi32.dll")]
    private static extern bool SetDeviceGammaRamp(IntPtr hdc, ushort[] ramp);

    [DllImport("gdi32.dll")]
    private static extern bool GetDeviceGammaRamp(IntPtr hdc, [In, Out] ushort[] ramp);

    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateDC(string driver, string device, string port, IntPtr init);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteDC(IntPtr hdc);

    // ─────────── DTO для JSON ───────────
    public class MonitorDto
    {
        public string id;
        public string gdi;
        public string name;
        public int width;
        public int height;
        public int refresh;
        public string scaling;
        public bool primary;
        public bool active;
        public bool internalPanel;
        public int nativeWidth;
        public int nativeHeight;
        public int fixedOutput;
    }

    public class ModeDto
    {
        public int width;
        public int height;
        public int refresh;
    }

    public class ForegroundDto
    {
        public string process;
        public string title;
        public int pid;
    }

    public class ApplyResult
    {
        public bool ok;
        public string method;
        public int code;
        public string scaling;
        public int fixedOutput;
        public string detail;
    }

    public static int StructCheck()
    {
        // Контроль раскладки: если размеры не совпали с MSDN — структуры собраны неверно.
        int paths = Marshal.SizeOf(typeof(PATH_INFO));
        int modes = Marshal.SizeOf(typeof(MODE_INFO));
        if (paths != 72 || modes != 64) return paths * 1000 + modes;
        return 0;
    }

    public static string SelfTestInfo()
    {
        return "paths=" + Marshal.SizeOf(typeof(PATH_INFO)) + ";modes=" + Marshal.SizeOf(typeof(MODE_INFO)) +
               ";devmode=" + Marshal.SizeOf(typeof(DEVMODE)) + ";target=" + Marshal.SizeOf(typeof(TARGET_DEVICE_NAME));
    }

    private static string ScalingName(uint scaling)
    {
        switch (scaling)
        {
            case 1: return "identity";
            case 2: return "centered";
            case 3: return "stretch";
            case 4: return "aspectratio";
            default: return "unknown";
        }
    }

    public static uint ScalingValue(string name)
    {
        switch ((name ?? "").ToLowerInvariant())
        {
            case "identity": return 1;
            case "centered": return 2;
            case "stretch": return 3;
            case "stretched": return 3;
            case "aspectratio": return 4;
            case "aspect": return 4;
            default: return 4;
        }
    }

    private static string FixedOutputName(int value)
    {
        switch (value)
        {
            case 0: return "default";
            case 1: return "stretch";
            case 2: return "center";
            default: return "unknown";
        }
    }

    public static int FixedOutputValue(string name)
    {
        switch ((name ?? "").ToLowerInvariant())
        {
            case "stretch": return DMDFO_STRETCH;
            case "center":
            case "centered": return DMDFO_CENTER;
            default: return DMDFO_DEFAULT;
        }
    }

    /* GDI-имя основного монитора: \\.\DISPLAY1 у того, где левый верхний угол (0,0). */
    private static string PrimaryGdi()
    {
        POINT origin = new POINT();
        IntPtr monitor = MonitorFromPoint(origin, 1); // MONITOR_DEFAULTTOPRIMARY
        if (monitor == IntPtr.Zero) return "";
        MONITORINFOEX info = new MONITORINFOEX();
        info.cbSize = (uint)Marshal.SizeOf(typeof(MONITORINFOEX));
        info.szDevice = new string(new char[32]);
        if (!GetMonitorInfo(monitor, ref info)) return "";
        return info.szDevice;
    }

    /* Если DisplayConfigGetDeviceInfo не отдал GDI-имя, подбираем его по
       текущему разрешению: без имени не работают ChangeDisplaySettingsEx
       и панельный путь, то есть весь растяг. */
    private static string GuessGdi(int width, int height, string primaryGdi)
    {
        for (int i = 1; i <= 6; i++)
        {
            string name = "\\\\.\\DISPLAY" + i;
            DEVMODE mode;
            if (!TryReadMode(name, ENUM_CURRENT_SETTINGS, out mode)) continue;
            if (mode.dmPelsWidth == width && mode.dmPelsHeight == height) return name;
        }
        return primaryGdi;
    }

    private static bool Query(out PATH_INFO[] paths, out MODE_INFO[] modes)
    {
        paths = new PATH_INFO[0];
        modes = new MODE_INFO[0];
        uint numPath;
        uint numMode;
        int err = GetDisplayConfigBufferSizes(QDC_ALL_PATHS, out numPath, out numMode);
        if (err != 0 || numPath == 0) return false;

        paths = new PATH_INFO[numPath];
        modes = new MODE_INFO[numMode];
        uint pathCount = numPath;
        uint modeCount = numMode;
        err = QueryDisplayConfig(QDC_ALL_PATHS, ref pathCount, paths, ref modeCount, modes, IntPtr.Zero);
        if (err != 0) return false;
        Array.Resize(ref paths, (int)pathCount);
        Array.Resize(ref modes, (int)modeCount);
        return true;
    }

    private static string PathKey(PATH_INFO path)
    {
        return path.targetInfo.adapterId.LowPart + ":" + path.targetInfo.adapterId.HighPart + ":" + path.targetInfo.targetId;
    }

    /* DEVMODE — значимый тип, поэтому читаем через out: компилятор Add-Type
       (C# 5) не разрешает return null из метода, возвращающего структуру. */
    private static bool TryReadMode(string gdi, int which, out DEVMODE mode)
    {
        mode = new DEVMODE();
        mode.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
        mode.dmDeviceName = new string(new char[32]);
        return EnumDisplaySettingsEx(gdi, which, ref mode, 0);
    }

    public static List<MonitorDto> Monitors()
    {
        List<MonitorDto> list = new List<MonitorDto>();
        PATH_INFO[] paths;
        MODE_INFO[] modes;
        if (!Query(out paths, out modes)) return list;

        string primaryGdi = PrimaryGdi();
        if (String.IsNullOrEmpty(primaryGdi)) primaryGdi = "\\\\.\\DISPLAY1";
        for (int i = 0; i < paths.Length; i++)
        {
            PATH_INFO path = paths[i];
            if ((path.flags & DISPLAYCONFIG_PATH_ACTIVE) == 0) continue;
            if (path.targetInfo.targetAvailable == 0) continue;

            SOURCE_DEVICE_NAME src = new SOURCE_DEVICE_NAME();
            src.type = DEVICE_INFO_GET_SOURCE_NAME;
            src.size = (uint)Marshal.SizeOf(typeof(SOURCE_DEVICE_NAME));
            src.adapterId = path.sourceInfo.adapterId;
            src.id = path.sourceInfo.id;

            TARGET_DEVICE_NAME tgt = new TARGET_DEVICE_NAME();
            tgt.type = DEVICE_INFO_GET_TARGET_NAME;
            tgt.size = (uint)Marshal.SizeOf(typeof(TARGET_DEVICE_NAME));
            tgt.adapterId = path.targetInfo.adapterId;
            tgt.id = path.targetInfo.targetId;

            int srcErr = GetSourceName(ref src);
            int tgtErr = GetTargetName(ref tgt);

            MonitorDto dto = new MonitorDto();
            dto.id = PathKey(path);
            dto.gdi = srcErr == 0 ? src.viewGdiDeviceName : "";
            dto.name = tgtErr == 0 && !String.IsNullOrEmpty(tgt.friendlyName) ? tgt.friendlyName : "Дисплей";
            dto.internalPanel = tgtErr == 0 && tgt.outputTechnology == OUTPUT_TECHNOLOGY_INTERNAL;
            dto.scaling = ScalingName(path.targetInfo.scaling);
            dto.active = true;
            dto.primary = false;

            if (path.sourceInfo.modeInfoIdx != MODE_IDX_INVALID && path.sourceInfo.modeInfoIdx < modes.Length)
            {
                MODE_INFO mi = modes[path.sourceInfo.modeInfoIdx];
                if (mi.infoType == 1)
                {
                    dto.width = (int)mi.mode.sourceMode.width;
                    dto.height = (int)mi.mode.sourceMode.height;
                }
            }
            if (path.targetInfo.modeInfoIdx != MODE_IDX_INVALID && path.targetInfo.modeInfoIdx < modes.Length)
            {
                MODE_INFO mi = modes[path.targetInfo.modeInfoIdx];
                if (mi.infoType == 2 && mi.mode.targetMode.signalInfo.vSyncFreq.Denominator != 0)
                {
                    dto.refresh = (int)Math.Round((double)mi.mode.targetMode.signalInfo.vSyncFreq.Numerator / mi.mode.targetMode.signalInfo.vSyncFreq.Denominator);
                }
            }
            // Виртуальные адаптеры иногда отдают мусорную частоту — приводим к норме.
            if (dto.refresh < 20 || dto.refresh > 500) dto.refresh = 60;

            if (!String.IsNullOrEmpty(dto.gdi))
            {
                DEVMODE native;
                if (TryReadMode(dto.gdi, ENUM_REGISTRY_SETTINGS, out native))
                {
                    dto.nativeWidth = native.dmPelsWidth;
                    dto.nativeHeight = native.dmPelsHeight;
                }
                DEVMODE current;
                if (TryReadMode(dto.gdi, ENUM_CURRENT_SETTINGS, out current)) dto.fixedOutput = current.dmDisplayFixedOutput;
            }
            if (String.IsNullOrEmpty(dto.gdi)) dto.gdi = GuessGdi(dto.width, dto.height, primaryGdi);
            dto.primary = !String.IsNullOrEmpty(dto.gdi) && String.Equals(dto.gdi, primaryGdi, StringComparison.OrdinalIgnoreCase);
            if (dto.nativeWidth == 0) dto.nativeWidth = dto.width;
            if (dto.nativeHeight == 0) dto.nativeHeight = dto.height;
            list.Add(dto);
        }
        return list;
    }

    // ─────────── масштабирование: несколько стратегий ───────────
    private static ApplyResult TryDisplayConfig(string monitorId, uint scaling, uint extraFlags, bool validate)
    {
        ApplyResult result = new ApplyResult();
        result.scaling = ScalingName(scaling);
        result.method = "displayconfig";

        PATH_INFO[] paths;
        MODE_INFO[] modes;
        if (!Query(out paths, out modes))
        {
            result.ok = false;
            result.code = -1;
            result.detail = "QueryDisplayConfig";
            return result;
        }

        bool found = false;
        for (int i = 0; i < paths.Length; i++)
        {
            if ((paths[i].flags & DISPLAYCONFIG_PATH_ACTIVE) == 0) continue;
            if (!String.IsNullOrEmpty(monitorId) && monitorId != PathKey(paths[i])) continue;
            paths[i].targetInfo.scaling = scaling;
            found = true;
        }
        if (!found)
        {
            result.ok = false;
            result.code = -2;
            result.detail = "нет активного пути для дисплея";
            return result;
        }

        // SDC_VALIDATE только проверяет конфигурацию — режим не меняется.
        uint flags = SDC_USE_SUPPLIED_DISPLAY_CONFIG | extraFlags | (validate ? SDC_VALIDATE : SDC_APPLY);
        int code = SetDisplayConfig((uint)paths.Length, paths, (uint)modes.Length, modes, flags);
        result.ok = code == 0;
        result.code = code;
        result.detail = code == 0 ? "ok" : "SetDisplayConfig=" + code;
        return result;
    }

    public static int ApplyFixedOutput(string monitorId, int fixedOutput)
    {
        List<MonitorDto> monitors = Monitors();
        int touched = -1;
        for (int i = 0; i < monitors.Count; i++)
        {
            MonitorDto monitor = monitors[i];
            if (String.IsNullOrEmpty(monitor.gdi)) continue;
            if (!String.IsNullOrEmpty(monitorId) && monitor.id != monitorId) continue;

            DEVMODE mode;
            if (!TryReadMode(monitor.gdi, ENUM_CURRENT_SETTINGS, out mode)) continue;
            mode.dmDisplayFixedOutput = fixedOutput;
            mode.dmFields = mode.dmFields | DM_DISPLAYFIXEDOUTPUT;
            int code = ChangeDisplaySettingsEx(monitor.gdi, ref mode, IntPtr.Zero, CDS_UPDATEREGISTRY, IntPtr.Zero);
            if (code == DISP_CHANGE_SUCCESSFUL) touched = 0;
            else if (touched < 0) touched = code;
        }
        return touched;
    }

    /* Порядок стратегий: GPU-скейлер → GPU без записи в базу → фиксированный
       вывод панели (ноутбуки, где SetDisplayConfig отдаёт 87). */
    public static ApplyResult ApplyScaling(string monitorId, string scalingName)
    {
        uint scaling = ScalingValue(scalingName);

        ApplyResult result = TryDisplayConfig(monitorId, scaling, SDC_ALLOW_CHANGES | SDC_SAVE_TO_DATABASE, false);
        if (result.ok)
        {
            result.method = "gpu";
            return result;
        }
        int firstCode = result.code;

        ApplyResult second = TryDisplayConfig(monitorId, scaling, SDC_ALLOW_CHANGES, false);
        if (second.ok)
        {
            second.method = "gpu-temp";
            return second;
        }

        int fixedOutput = scaling == 3 ? DMDFO_STRETCH : (scaling == 2 ? DMDFO_CENTER : DMDFO_DEFAULT);
        int panelCode = ApplyFixedOutput(monitorId, fixedOutput);

        ApplyResult panel = new ApplyResult();
        panel.scaling = ScalingName(scaling);
        panel.fixedOutput = fixedOutput;
        panel.code = panelCode;
        if (panelCode == 0)
        {
            panel.ok = true;
            panel.method = fixedOutput == DMDFO_STRETCH ? "panel" : "panel-default";
            panel.detail = "gpu=" + firstCode + ";panel=ok";
            return panel;
        }

        panel.ok = false;
        panel.method = "none";
        panel.detail = "gpu=" + firstCode + ";panel=" + panelCode;
        return panel;
    }

    /* Безопасная проверка для CI: спрашиваем Windows, приняла бы она режим,
       ничего не переключая. */
    public static ApplyResult ValidateScaling(string monitorId, string scalingName)
    {
        return TryDisplayConfig(monitorId, ScalingValue(scalingName), SDC_ALLOW_CHANGES, true);
    }

    public static List<ModeDto> Modes(string gdi)
    {
        List<ModeDto> list = new List<ModeDto>();
        HashSet<string> seen = new HashSet<string>();
        for (int i = 0; i < 400; i++)
        {
            DEVMODE mode;
            if (!TryReadMode(gdi, i, out mode)) break;
            string key = mode.dmPelsWidth + "x" + mode.dmPelsHeight;
            if (!seen.Add(key)) continue;
            ModeDto dto = new ModeDto();
            dto.width = mode.dmPelsWidth;
            dto.height = mode.dmPelsHeight;
            dto.refresh = mode.dmDisplayFrequency;
            list.Add(dto);
        }
        return list;
    }

    public static ModeDto CurrentMode(string gdi)
    {
        DEVMODE mode;
        if (!TryReadMode(gdi, ENUM_CURRENT_SETTINGS, out mode)) return null;
        ModeDto dto = new ModeDto();
        dto.width = mode.dmPelsWidth;
        dto.height = mode.dmPelsHeight;
        dto.refresh = mode.dmDisplayFrequency;
        return dto;
    }

    public class SetModeResult
    {
        public bool ok;
        public int code;
        public int fixedOutput;
        public int width;
        public int height;
        public int refresh;
    }

    /* Смена разрешения с одновременной установкой режима «растянуть» —
       так работает растяг на панелях ноутбуков, где GPU-скейлер недоступен. */
    public static SetModeResult SetMode(string gdi, int width, int height, int refresh, string fixedOutputName)
    {
        SetModeResult result = new SetModeResult();
        DEVMODE mode;
        if (!TryReadMode(gdi, ENUM_CURRENT_SETTINGS, out mode))
        {
            result.code = -1;
            return result;
        }
        mode.dmPelsWidth = width;
        mode.dmPelsHeight = height;
        mode.dmFields = DM_PELSWIDTH | DM_PELSHEIGHT;
        if (refresh > 0)
        {
            mode.dmDisplayFrequency = refresh;
            mode.dmFields = mode.dmFields | DM_DISPLAYFREQUENCY;
        }
        if (!String.IsNullOrEmpty(fixedOutputName))
        {
            mode.dmDisplayFixedOutput = FixedOutputValue(fixedOutputName);
            mode.dmFields = mode.dmFields | DM_DISPLAYFIXEDOUTPUT;
        }
        int code = ChangeDisplaySettingsEx(gdi, ref mode, IntPtr.Zero, CDS_UPDATEREGISTRY, IntPtr.Zero);
        result.code = code;
        result.ok = code == DISP_CHANGE_SUCCESSFUL;
        result.fixedOutput = mode.dmDisplayFixedOutput;
        result.width = width;
        result.height = height;
        result.refresh = refresh;
        return result;
    }

    public class ColorResult
    {
        public bool ok;
        public int value;
        public string detail;
    }

    /* Снимок исходной таблицы: возвращаем ровно её, чтобы не терять калибровку
       монитора и настройки ночного света. */
    private static readonly Dictionary<string, ushort[]> colorRamps = new Dictionary<string, ushort[]>();
    // Трогали ли мы таблицу в этом процессе: если нет — нечего и возвращать,
    // иначе затрём чужую калибровку (f.lux, ночной свет, профиль монитора).
    private static bool colorTouched = false;

    private static string[] ColorDevices()
    {
        List<string> names = new List<string>();
        try
        {
            foreach (MonitorDto monitor in Monitors())
            {
                if (String.IsNullOrEmpty(monitor.gdi)) continue;
                if (!names.Contains(monitor.gdi)) names.Add(monitor.gdi);
            }
        }
        catch
        {
            /* мониторы могут не ответить — берём стандартные имена */
        }
        if (names.Count == 0)
        {
            for (int i = 1; i <= 4; i++) names.Add("\\\\.\\DISPLAY" + i);
        }
        return names.ToArray();
    }

    private static ushort RampValue(double value)
    {
        if (value < 0) value = 0;
        if (value > 1) value = 1;
        return (ushort)Math.Round(value * 65535.0);
    }

    /* Насыщенность ярких цветов без выкрашивания теней.
       Выше 100 % добавляем усиление, которое растёт вместе с яркостью канала:
       насыщенные и светлые цвета расходятся сильнее, тени (ниже ~0.2) остаются
       нетронутыми, чёрное и белое держатся на месте. Серая шкала при этом
       поднимается всего на пару процентов — картинка не «мылится».
       Ниже 100 % — симметричное выцветание, тоже без провала в чёрное. */
    private static ushort[] BuildRamp(ushort[] original, int percent)
    {
        double strength = (percent - 100) / 100.0;
        double boost = 1.8 * strength;
        ushort[] ramp = new ushort[768];
        for (int i = 0; i < 768; i++)
        {
            double baseValue = original != null ? original[i] / 65535.0 : (i % 256) / 255.0;
            double value;
            if (strength >= 0)
            {
                double v2 = baseValue * baseValue;
                double gain = v2 * v2 * baseValue * (1.0 - baseValue); // v^5 * (1 - v)
                value = baseValue + boost * gain;
            }
            else
            {
                double soft = baseValue * baseValue * (3.0 - 2.0 * baseValue);
                value = baseValue + strength * (soft - baseValue);
            }
            ramp[i] = RampValue(value);
        }
        return ramp;
    }

    /* 100 — как есть, 0 — почти ч/б, 200 — максимальная сочность. */
    public static ColorResult SetSaturation(int percent)
    {
        ColorResult result = new ColorResult();
        if (percent < 0) percent = 0;
        if (percent > 200) percent = 200;
        result.value = percent;
        try
        {
            int applied = 0;
            string problem = null;
            foreach (string device in ColorDevices())
            {
                IntPtr dc = CreateDC(null, device, null, IntPtr.Zero);
                if (dc == IntPtr.Zero) continue;
                try
                {
                    ushort[] original;
                    if (!colorRamps.TryGetValue(device, out original))
                    {
                        original = new ushort[768];
                        if (!GetDeviceGammaRamp(dc, original)) original = null;
                        colorRamps[device] = original;
                    }
                    if (SetDeviceGammaRamp(dc, BuildRamp(original, percent)))
                    {
                        applied++;
                        colorTouched = true;
                    }
                    else problem = "драйвер не принял гамма-таблицу";
                }
                finally
                {
                    DeleteDC(dc);
                }
            }
            result.ok = applied > 0;
            result.detail = result.ok ? "gamma:" + applied : (problem ?? "дисплеи не найдены");
        }
        catch (Exception error)
        {
            result.ok = false;
            result.detail = error.Message;
        }
        return result;
    }

    public static ColorResult ResetColor()
    {
        ColorResult result = new ColorResult();
        result.value = 100;
        if (!colorTouched && colorRamps.Count == 0)
        {
            result.ok = true;
            result.detail = "не применялось";
            return result;
        }
        try
        {
            // Возвращаем снимок, а если его нет (прошлый запуск упал) — линейную
            // таблицу, чтобы на экране не осталось чужой «сочности».
            foreach (string device in ColorDevices())
            {
                IntPtr dc = CreateDC(null, device, null, IntPtr.Zero);
                if (dc == IntPtr.Zero) continue;
                try
                {
                    ushort[] ramp;
                    if (!colorRamps.TryGetValue(device, out ramp) || ramp == null) ramp = BuildRamp(null, 100);
                    SetDeviceGammaRamp(dc, ramp);
                }
                finally
                {
                    DeleteDC(dc);
                }
            }
            colorRamps.Clear();
            colorTouched = false;
            result.ok = true;
            result.detail = "ok";
        }
        catch (Exception error)
        {
            result.ok = false;
            result.detail = error.Message;
        }
        return result;
    }

    /* Проверяем, что драйвер вообще отдаёт гамма-таблицу. */
    public static bool ColorAvailable()
    {
        try
        {
            IntPtr dc = CreateDC(null, "\\\\.\\DISPLAY1", null, IntPtr.Zero);
            if (dc == IntPtr.Zero) return false;
            try
            {
                ushort[] ramp = new ushort[768];
                return GetDeviceGammaRamp(dc, ramp);
            }
            finally
            {
                DeleteDC(dc);
            }
        }
        catch
        {
            return false;
        }
    }

    public static ForegroundDto Foreground()
    {
        ForegroundDto dto = new ForegroundDto();
        IntPtr hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return dto;
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        dto.pid = (int)pid;
        try { dto.process = Process.GetProcessById((int)pid).ProcessName + ".exe"; } catch { dto.process = ""; }
        StringBuilder sb = new StringBuilder(512);
        GetWindowTextW(hwnd, sb, sb.Capacity);
        dto.title = sb.ToString();
        return dto;
    }
}
'@

try {
  Add-Type -TypeDefinition $source -Language CSharp | Out-Null
} catch {
  $err = @{ ok = $false; error = 'add-type: ' + $_.Exception.Message } | ConvertTo-Json -Compress
  if ($stdout) { $stdout.WriteLine($err) } else { Write-Output $err }
  exit 1
}

function Send-Json($object) {
  $json = $object | ConvertTo-Json -Compress -Depth 8
  if ($stdout) { $stdout.WriteLine($json) } else { Write-Output $json }
}

function Get-StatePayload {
  $monitors = @()
  $errorText = $null
  try {
    $monitors = @([GrtvDisplay]::Monitors() | ForEach-Object {
      @{
        id = $_.id
        gdi = $_.gdi
        name = $_.name
        width = $_.width
        height = $_.height
        refresh = $_.refresh
        scaling = $_.scaling
        primary = $_.primary
        internalPanel = $_.internalPanel
        nativeWidth = $_.nativeWidth
        nativeHeight = $_.nativeHeight
        fixedOutput = $_.fixedOutput
      }
    })
  } catch {
    $errorText = $_.Exception.Message
  }
  return @{ ok = ($null -eq $errorText); monitors = $monitors; error = $errorText; struct = [GrtvDisplay]::SelfTestInfo() }
}

# Любые приложения с окном: имя процесса, заголовок, путь (если доступен).
function Get-WindowApps {
  $blocked = @(
    'explorer', 'grtvsprain', 'searchhost', 'startmenuexperiencehost', 'shellexperiencehost',
    'textinputhost', 'applicationframehost', 'systemsettings', 'lockapp', 'dwm', 'taskmgr',
    'powershell', 'windowsterminal', 'conhost', 'runtimebroker', 'nvidia share', 'msedgewebview2'
  )
  $apps = @()
  try {
    $list = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 }
    foreach ($p in $list) {
      $name = $p.ProcessName
      if ($blocked -contains $name.ToLowerInvariant()) { continue }
      $title = $p.MainWindowTitle
      if ([string]::IsNullOrWhiteSpace($title)) { continue }
      $path = $null
      try { $path = $p.Path } catch { $path = $null }
      $apps += @{
        process = $name + '.exe'
        title = $title
        pid = $p.Id
        path = $path
      }
    }
  } catch { }
  return $apps
}

if ($SelfTest) {
  # Самопроверка для CI: компиляция C#, раскладка структур, чтение дисплеев,
  # фокуса и — отдельно — что стратегии масштабирования вообще отвечают кодом,
  # а не падают всем приложением.
  $layout = [GrtvDisplay]::StructCheck()
  $state = Get-StatePayload
  $fg = [GrtvDisplay]::Foreground()
  $probe = $null
  try {
    # Только SDC_VALIDATE: экран не переключается, ответ драйвера виден в логе.
    $probe = [GrtvDisplay]::ValidateScaling($null, 'stretch')
    $aspect = [GrtvDisplay]::ValidateScaling($null, 'aspectratio')
  } catch {
    $probe = @{ ok = $false; method = 'exception'; detail = $_.Exception.Message }
    $aspect = $null
  }
  Send-Json @{
    ok = ($layout -eq 0 -and $state.ok)
    layout = $layout
    struct = $state.struct
    monitors = $state.monitors
    foreground = @{ process = $fg.process; title = $fg.title }
    windows = @(Get-WindowApps).Count
    colorAvailable = [GrtvDisplay]::ColorAvailable()
    scalingProbe = @{ ok = $probe.ok; method = $probe.method; code = $probe.code; detail = $probe.detail; aspectCode = $(if ($aspect) { $aspect.code } else { $null }) }
    stateError = $state.error
  }
  exit 0
}

# ─────────── основной цикл: строки JSON из stdin ───────────
$stdin = [Console]::In
while ($true) {
  $line = $stdin.ReadLine()
  if ($null -eq $line) { break }
  $line = $line.Trim()
  if ($line.Length -eq 0) { continue }

  $id = 0
  try {
    $request = $line | ConvertFrom-Json
    $id = $request.id
    $cmd = $request.cmd

    switch ($cmd) {
      'ping' { Send-Json @{ id = $id; ok = $true; pong = $true } }

      'monitors' {
        $state = Get-StatePayload
        Send-Json @{ id = $id; ok = $state.ok; monitors = $state.monitors; error = $state.error; struct = $state.struct }
      }

      'scaling' {
        $result = [GrtvDisplay]::ApplyScaling($request.monitor, $request.mode)
        $state = Get-StatePayload
        Send-Json @{
          id = $id
          ok = $result.ok
          method = $result.method
          code = $result.code
          detail = $result.detail
          fixedOutput = $result.fixedOutput
          monitors = $state.monitors
          error = $(if ($result.ok) { $null } else { "масштабирование: " + $result.detail })
        }
      }

      'setMode' {
        $result = [GrtvDisplay]::SetMode($request.gdi, [int]$request.width, [int]$request.height, [int]$request.refresh, $request.fixedOutput)
        $state = Get-StatePayload
        Send-Json @{
          id = $id
          ok = $result.ok
          code = $result.code
          fixedOutput = $result.fixedOutput
          monitors = $state.monitors
          error = $(if ($result.ok) { $null } else { "ChangeDisplaySettingsEx: " + $result.code })
        }
      }

      'currentMode' {
        $mode = [GrtvDisplay]::CurrentMode($request.gdi)
        Send-Json @{ id = $id; ok = ($null -ne $mode); mode = $mode }
      }

      'modes' {
        $modes = @([GrtvDisplay]::Modes($request.gdi))
        Send-Json @{ id = $id; ok = $true; modes = $modes }
      }

      'fixedOutput' {
        $code = [GrtvDisplay]::ApplyFixedOutput($request.monitor, [int]$request.value)
        $state = Get-StatePayload
        Send-Json @{ id = $id; ok = ($code -eq 0); code = $code; monitors = $state.monitors }
      }

      'color' {
        $result = [GrtvDisplay]::SetSaturation([int]$request.value)
        Send-Json @{ id = $id; ok = $result.ok; value = $result.value; detail = $result.detail }
      }

      'colorReset' {
        $result = [GrtvDisplay]::ResetColor()
        Send-Json @{ id = $id; ok = $result.ok; detail = $result.detail }
      }

      'foreground' {
        $fg = [GrtvDisplay]::Foreground()
        Send-Json @{ id = $id; ok = $true; process = $fg.process; title = $fg.title; pid = $fg.pid }
      }

      'windows' {
        Send-Json @{ id = $id; ok = $true; apps = @(Get-WindowApps) }
      }

      'struct' {
        Send-Json @{ id = $id; ok = $true; layout = [GrtvDisplay]::StructCheck(); struct = [GrtvDisplay]::SelfTestInfo() }
      }

      default { Send-Json @{ id = $id; ok = $false; error = "неизвестная команда: $cmd" } }
    }
  } catch {
    Send-Json @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
}

# Приложение закрывается — возвращаем экрану обычный цвет.
try { [void][GrtvDisplay]::ResetColor() } catch { }
