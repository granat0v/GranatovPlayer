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

    // ─────────── константы ───────────
    private const uint QDC_ALL_PATHS = 0x00000001;
    private const uint DISPLAYCONFIG_PATH_ACTIVE = 0x00000001;
    private const uint SDC_APPLY = 0x00000080;
    private const uint SDC_USE_SUPPLIED_DISPLAY_CONFIG = 0x00000020;
    private const uint SDC_SAVE_TO_DATABASE = 0x00000200;
    private const uint SDC_ALLOW_CHANGES = 0x00000400;
    private const uint SDC_VIRTUAL_MODE_AWARE = 0x00008000;
    private const uint MODE_IDX_INVALID = 0xFFFFFFFF;
    private const uint DEVICE_INFO_GET_SOURCE_NAME = 1;
    private const uint DEVICE_INFO_GET_TARGET_NAME = 2;
    private const int ENUM_CURRENT_SETTINGS = -1;
    private const uint CDS_UPDATEREGISTRY = 0x00000001;
    private const int DM_PELSWIDTH = 0x00080000;
    private const int DM_PELSHEIGHT = 0x00100000;
    private const int DM_DISPLAYFREQUENCY = 0x00400000;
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
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowTextW(IntPtr hWnd, StringBuilder text, int count);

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

    public static int StructCheck()
    {
        // Контроль раскладки: если размеры не совпали с MSDN — структуры собраны неверно.
        int paths = Marshal.SizeOf(typeof(PATH_INFO));
        int modes = Marshal.SizeOf(typeof(MODE_INFO));
        if (paths != 72 || modes != 64) return paths * 1000 + modes;
        return 0;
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

    public static List<MonitorDto> Monitors()
    {
        var list = new List<MonitorDto>();
        PATH_INFO[] paths;
        MODE_INFO[] modes;
        if (!Query(out paths, out modes)) return list;

        for (int i = 0; i < paths.Length; i++)
        {
            PATH_INFO path = paths[i];
            if ((path.flags & DISPLAYCONFIG_PATH_ACTIVE) == 0) continue;
            if (path.targetInfo.targetAvailable == 0) continue;

            var src = new SOURCE_DEVICE_NAME();
            src.type = DEVICE_INFO_GET_SOURCE_NAME;
            src.size = (uint)Marshal.SizeOf(typeof(SOURCE_DEVICE_NAME));
            src.adapterId = path.sourceInfo.adapterId;
            src.id = path.sourceInfo.id;

            var tgt = new TARGET_DEVICE_NAME();
            tgt.type = DEVICE_INFO_GET_TARGET_NAME;
            tgt.size = (uint)Marshal.SizeOf(typeof(TARGET_DEVICE_NAME));
            tgt.adapterId = path.targetInfo.adapterId;
            tgt.id = path.targetInfo.targetId;

            int srcErr = GetSourceName(ref src);
            int tgtErr = GetTargetName(ref tgt);

            var dto = new MonitorDto();
            dto.id = PathKey(path);
            dto.gdi = srcErr == 0 ? src.viewGdiDeviceName : "";
            dto.name = tgtErr == 0 ? tgt.friendlyName : "Дисплей";
            dto.scaling = ScalingName(path.targetInfo.scaling);
            dto.active = true;
            dto.primary = (path.sourceInfo.statusFlags & 0x1) != 0;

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
            if (dto.refresh == 0) dto.refresh = 60;
            list.Add(dto);
        }
        return list;
    }

    public static int SetScaling(string monitorId, string scalingName)
    {
        PATH_INFO[] paths;
        MODE_INFO[] modes;
        if (!Query(out paths, out modes)) return -1;

        uint scaling = ScalingValue(scalingName);
        bool found = false;
        for (int i = 0; i < paths.Length; i++)
        {
            if ((paths[i].flags & DISPLAYCONFIG_PATH_ACTIVE) == 0) continue;
            if (!string.IsNullOrEmpty(monitorId) && monitorId != PathKey(paths[i])) continue;
            paths[i].targetInfo.scaling = scaling;
            found = true;
        }
        if (!found) return -2;

        uint flags = SDC_APPLY | SDC_USE_SUPPLIED_DISPLAY_CONFIG | SDC_ALLOW_CHANGES | SDC_SAVE_TO_DATABASE | SDC_VIRTUAL_MODE_AWARE;
        return SetDisplayConfig((uint)paths.Length, paths, (uint)modes.Length, modes, flags);
    }

    public static ModeDto CurrentMode(string gdi)
    {
        var mode = new DEVMODE();
        mode.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
        if (!EnumDisplaySettingsEx(gdi, ENUM_CURRENT_SETTINGS, ref mode, 0)) return null;
        var dto = new ModeDto();
        dto.width = mode.dmPelsWidth;
        dto.height = mode.dmPelsHeight;
        dto.refresh = mode.dmDisplayFrequency;
        return dto;
    }

    public static int SetMode(string gdi, int width, int height, int refresh)
    {
        var mode = new DEVMODE();
        mode.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
        mode.dmDeviceName = new string(new char[32]);
        if (!EnumDisplaySettingsEx(gdi, ENUM_CURRENT_SETTINGS, ref mode, 0)) return -1;
        mode.dmPelsWidth = width;
        mode.dmPelsHeight = height;
        mode.dmFields = DM_PELSWIDTH | DM_PELSHEIGHT;
        if (refresh > 0)
        {
            mode.dmDisplayFrequency = refresh;
            mode.dmFields |= DM_DISPLAYFREQUENCY;
        }
        int result = ChangeDisplaySettingsEx(gdi, ref mode, IntPtr.Zero, CDS_UPDATEREGISTRY, IntPtr.Zero);
        return result == DISP_CHANGE_SUCCESSFUL ? 0 : result;
    }

    public static List<ModeDto> Modes(string gdi)
    {
        var list = new List<ModeDto>();
        var seen = new HashSet<string>();
        for (int i = 0; i < 400; i++)
        {
            var mode = new DEVMODE();
            mode.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
            if (!EnumDisplaySettingsEx(gdi, i, ref mode, 0)) break;
            string key = mode.dmPelsWidth + "x" + mode.dmPelsHeight;
            if (!seen.Add(key)) continue;
            var dto = new ModeDto();
            dto.width = mode.dmPelsWidth;
            dto.height = mode.dmPelsHeight;
            dto.refresh = mode.dmDisplayFrequency;
            list.Add(dto);
        }
        return list;
    }

    public static ForegroundDto Foreground()
    {
        var dto = new ForegroundDto();
        IntPtr hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return dto;
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        dto.pid = (int)pid;
        try { dto.process = Process.GetProcessById((int)pid).ProcessName + ".exe"; } catch { dto.process = ""; }
        var sb = new StringBuilder(512);
        GetWindowTextW(hwnd, sb, sb.Capacity);
        dto.title = sb.ToString();
        return dto;
    }

    public static string SelfTestInfo()
    {
        return "paths=" + Marshal.SizeOf(typeof(PATH_INFO)) + ";modes=" + Marshal.SizeOf(typeof(MODE_INFO)) +
               ";devmode=" + Marshal.SizeOf(typeof(DEVMODE)) + ";target=" + Marshal.SizeOf(typeof(TARGET_DEVICE_NAME));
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
      }
    })
  } catch {
    $errorText = $_.Exception.Message
  }
  return @{ ok = ($null -eq $errorText); monitors = $monitors; error = $errorText; struct = [GrtvDisplay]::SelfTestInfo() }
}

if ($SelfTest) {
  # Самопроверка для CI: компиляция C#, раскладка структур, чтение дисплеев и фокуса.
  $layout = [GrtvDisplay]::StructCheck()
  $state = Get-StatePayload
  $fg = [GrtvDisplay]::Foreground()
  Send-Json @{
    ok = ($layout -eq 0 -and $state.ok)
    layout = $layout
    struct = $state.struct
    monitors = $state.monitors
    foreground = @{ process = $fg.process; title = $fg.title }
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
        $err = [GrtvDisplay]::SetScaling($request.monitor, $request.mode)
        $state = Get-StatePayload
        Send-Json @{ id = $id; ok = ($err -eq 0); code = $err; monitors = $state.monitors; error = $(if ($err -eq 0) { $null } else { "SetDisplayConfig: $err" }) }
      }

      'setMode' {
        $err = [GrtvDisplay]::SetMode($request.gdi, [int]$request.width, [int]$request.height, [int]$request.refresh)
        $state = Get-StatePayload
        Send-Json @{ id = $id; ok = ($err -eq 0); code = $err; monitors = $state.monitors; error = $(if ($err -eq 0) { $null } else { "ChangeDisplaySettingsEx: $err" }) }
      }

      'currentMode' {
        $mode = [GrtvDisplay]::CurrentMode($request.gdi)
        Send-Json @{ id = $id; ok = ($null -ne $mode); mode = $mode }
      }

      'modes' {
        $modes = @([GrtvDisplay]::Modes($request.gdi))
        Send-Json @{ id = $id; ok = $true; modes = $modes }
      }

      'foreground' {
        $fg = [GrtvDisplay]::Foreground()
        Send-Json @{ id = $id; ok = $true; process = $fg.process; title = $fg.title; pid = $fg.pid }
      }

      'struct' {
        Send-Json @{ id = $id; ok = ($true); layout = [GrtvDisplay]::StructCheck(); struct = [GrtvDisplay]::SelfTestInfo() }
      }

      default { Send-Json @{ id = $id; ok = $false; error = "неизвестная команда: $cmd" } }
    }
  } catch {
    Send-Json @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
}
