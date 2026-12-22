# Мост фонового воспроизведения (System Media Transport Controls).
# Опрашивает системные медиа-сессии (YouTube/RuTube в браузере, Spotify и т.п.),
# печатает JSON-строки в stdout; команды из stdin (playpause/next/prev/stop)
# превращает в системные медиа-клавиши Windows — их слушает тот источник,
# который реально играет (браузер и др.).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function EmitError([string]$tag, $err) {
  $obj = [ordered]@{ error = ($tag + ': ' + [string]$err) }
  [Console]::WriteLine(($obj | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class GpMediaKeys {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void Send(byte vk) {
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
  }
}
'@

# Команды из stdin читает фоновый runspace, чтобы не блокировать опрос SMTC.
$cmdRunspace = [runspace]::CreateRunspace()
$cmdRunspace.Open()
$cmdPs = [powershell]::Create()
$cmdPs.Runspace = $cmdRunspace
[void]$cmdPs.AddScript({
  while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    switch ($line.Trim()) {
      'playpause' { [GpMediaKeys]::Send(0xB3) }
      'next'      { [GpMediaKeys]::Send(0xB0) }
      'prev'      { [GpMediaKeys]::Send(0xB1) }
      'stop'      { [GpMediaKeys]::Send(0xB2) }
    }
  }
})
[void]$cmdPs.BeginInvoke()

# WinRT SMTC: класс живёт в Windows.Media.Control (не Windows.Media.Playback!).
# Каноничный паттерн PowerShell 5.1: преобразование WinRT-типа через
# ContentType=WindowsRuntime + ожидание async через AsTask<T>.Result.
$manager = $null
$asTask = $null
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
  $asTask = @(
    [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and
      $_.GetParameters().Count -eq 1 -and
      $_.GetParameters()[0].ParameterType.Name -eq ('IAsyncOperation' + [char]96 + '1')
    }
  )[0]
  $mgrType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
  $manager = $asTask.MakeGenericMethod($mgrType).Invoke($null, @($mgrType::RequestAsync())).Result
} catch {
  EmitError 'smtc-init' $_.Exception
  $manager = $null
}
if (-not $manager) {
  EmitError 'smtc-null' 'менеджер SMTC не получен'
}

function Await($op, $type) {
  try {
    $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    $null = $t.Wait(5000)
    if ($t.IsCompleted) { return $t.Result }
  } catch {
    return $null
  }
  return $null
}

$lastThumbKey = ''
$thumbFile = Join-Path $env:TEMP 'gp-smtc-thumb.img'
$tick = 0

while ($true) {
  $tick++
  # Раз в минуту сбираем мусор: WinRT-обёртки (RCW) иначе копятся
  # и со временем начинают тормозить систему.
  if ($tick % 60 -eq 0) { [System.GC]::Collect() }
  try {
    $json = $null
    if ($manager) {
      $session = $manager.GetCurrentSession()
      if (-not $session) {
        # Текущая сессия не выбрана — берём первую реально играющую.
        foreach ($s in $manager.GetSessions()) {
          if ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing') {
            $session = $s
            break
          }
        }
      }
      if ($session) {
        $info = $session.GetPlaybackInfo()
        $timeline = $session.GetTimelineProperties()
        $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        $title = ''
        $artist = ''
        $album = ''
        if ($props) {
          $title = [string]$props.Title
          $artist = [string]$props.Artist
          $album = [string]$props.AlbumTitle
        }
        $playing = ($info.PlaybackStatus.ToString() -eq 'Playing')
        $pos = [math]::Round([double]$timeline.Position.TotalSeconds, 1)
        $dur = 0
        if ($timeline.EndTime.TotalSeconds -gt 0) {
          $dur = [math]::Round([double]$timeline.EndTime.TotalSeconds, 1)
        }
        $app = [string]$session.SourceAppUserModelId
        $thumbKey = "$title|$artist|$app"
        $thumbOut = $null
        if ($thumbKey -ne $lastThumbKey) {
          $lastThumbKey = $thumbKey
          if ($props -and $props.Thumbnail) {
            $stream = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
            if ($stream) {
              try {
                $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
                $fs = [System.IO.File]::Create($thumbFile)
                $net.CopyTo($fs)
                $fs.Close()
                $net.Close()
                $stream.Dispose()
                $thumbOut = $thumbFile
              } catch {
                $thumbOut = $null
              }
            }
          }
        }
        $obj = [ordered]@{
          active = $true
          playing = $playing
          title = $title
          artist = $artist
          album = $album
          app = $app
          position = $pos
          duration = $dur
          thumbKey = $thumbKey
        }
        if ($null -ne $thumbOut) { $obj.thumb = $thumbOut }
        $json = ($obj | ConvertTo-Json -Compress)
      }
    }
    if (-not $json) { $json = '{"active":false}' }
    [Console]::WriteLine($json)
    [Console]::Out.Flush()
  } catch {
    EmitError 'poll' $_.Exception
  }
  Start-Sleep -Milliseconds 1000
}
