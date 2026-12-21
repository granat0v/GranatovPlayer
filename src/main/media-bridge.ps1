# Мост фонового воспроизведения (System Media Transport Controls).
# Опрашивает системные медиа-сессии (YouTube/RuTube в браузере, Spotify и т.п.),
# печатает JSON-строки в stdout; команды из stdin (playpause/next/prev/stop)
# превращает в системные медиа-клавиши Windows — их слушает тот источник,
# который реально играет (браузер и др.).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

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

function AwaitResult($op) {
  $guard = 0
  while ($op.Status.ToString() -eq 'Started' -and $guard -lt 400) {
    Start-Sleep -Milliseconds 15
    $guard++
  }
  if ($op.Status.ToString() -eq 'Completed') { return $op.GetResults() }
  return $null
}

try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $manager = AwaitResult ([Windows.Media.Playback.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync())
} catch {
  [Console]::WriteLine('{"error":"smtc-init"}')
  [Console]::Out.Flush()
  $manager = $null
}
if (-not $manager) {
  [Console]::WriteLine('{"error":"smtc-null"}')
  [Console]::Out.Flush()
}

$lastThumbKey = ''
$thumbFile = Join-Path $env:TEMP 'gp-smtc-thumb.img'

while ($true) {
  try {
    $json = $null
    if ($manager) {
      $session = $manager.GetCurrentSession()
      if ($session) {
        $info = $session.GetPlaybackInfo()
        $timeline = $session.GetTimelineProperties()
        $props = AwaitResult ($session.TryGetMediaPropertiesAsync())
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
            try {
              $stream = AwaitResult ($props.Thumbnail.OpenReadAsync())
              if ($stream) {
                $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
                $fs = [System.IO.File]::Create($thumbFile)
                $net.CopyTo($fs)
                $fs.Close()
                $net.Close()
                $stream.Dispose()
                $thumbOut = $thumbFile
              }
            } catch {
              $thumbOut = $null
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
    [Console]::WriteLine('{"error":"poll"}')
    [Console]::Out.Flush()
  }
  Start-Sleep -Milliseconds 700
}
