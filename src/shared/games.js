/* Каталог игр — общий файл для движка (main) и интерфейса (renderer).
   exe нужны для авто-детекта и режима «только когда игра в фокусе». */
(function (root) {
  const games = [
    { id: 'cs2', name: 'Counter-Strike 2', exe: ['cs2.exe'], letters: 'CS', accent: 'violet', base: '1280x960' },
    { id: 'valorant', name: 'VALORANT', exe: ['VALORANT-Win64-Shipping.exe'], letters: 'VL', accent: 'orange', base: '1280x960' },
    { id: 'dota2', name: 'Dota 2', exe: ['dota2.exe'], letters: 'D2', accent: 'violet', base: '1280x960' },
    { id: 'pubg', name: 'PUBG: BATTLEGROUNDS', exe: ['TslGame.exe'], letters: 'PB', accent: 'orange', base: '1280x960' },
    { id: 'apex', name: 'Apex Legends', exe: ['r5apex.exe', 'r5apex_dx12.exe'], letters: 'AX', accent: 'orange', base: '1280x960' },
    { id: 'fortnite', name: 'Fortnite', exe: ['FortniteClient-Win64-Shipping.exe'], letters: 'FN', accent: 'violet', base: '1280x960' },
    { id: 'warzone', name: 'Call of Duty', exe: ['cod.exe', 'ModernWarfare.exe'], letters: 'COD', accent: 'orange', base: '1280x960' },
    { id: 'r6', name: 'Rainbow Six Siege', exe: ['RainbowSix.exe'], letters: 'R6', accent: 'violet', base: '1024x768' },
    { id: 'overwatch', name: 'Overwatch 2', exe: ['Overwatch.exe'], letters: 'OW', accent: 'orange', base: '1280x960' },
    { id: 'gta5', name: 'GTA V', exe: ['GTA5.exe', 'PlayGTAV.exe'], letters: 'GT', accent: 'violet', base: '1280x960' },
    { id: 'fivem', name: 'FiveM', exe: ['FiveM_GTAProcess.exe'], letters: '5M', accent: 'orange', base: '1280x960' },
    { id: 'tarkov', name: 'Escape from Tarkov', exe: ['EscapeFromTarkov.exe'], letters: 'EFT', accent: 'violet', base: '1280x960' },
    { id: 'rust', name: 'Rust', exe: ['RustClient.exe'], letters: 'RS', accent: 'orange', base: '1280x960' },
    { id: 'tf2', name: 'Team Fortress 2', exe: ['hl2.exe'], letters: 'TF', accent: 'violet', base: '1024x768' },
    { id: 'lol', name: 'League of Legends', exe: ['League of Legends.exe'], letters: 'LoL', accent: 'violet', base: '1280x960' },
    { id: 'deadlock', name: 'Deadlock', exe: ['deadlock.exe'], letters: 'DL', accent: 'orange', base: '1280x960' },
    { id: 'rivals', name: 'Marvel Rivals', exe: ['MarvelRivals.exe'], letters: 'MR', accent: 'violet', base: '1280x960' },
    { id: 'wot', name: 'Мир танков', exe: ['WorldOfTanks.exe'], letters: 'WoT', accent: 'orange', base: '1280x960' },
    { id: 'robrun', name: 'RobRun', exe: ['RobRun.exe', 'RobRun-Win64-Shipping.exe', 'RobRunClient.exe'], letters: 'RR', accent: 'orange', base: '1280x960' },
    { id: 'roblox', name: 'Roblox', exe: ['RobloxPlayerBeta.exe'], letters: 'RB', accent: 'violet', base: '1280x720' },
    { id: 'mta', name: 'MTA: San Andreas', exe: ['gta_sa.exe', 'proxy_sa.exe'], letters: 'MTA', accent: 'orange', base: '1024x768' }
  ];

  if (typeof module !== 'undefined' && module.exports) module.exports = games;
  else {
    root.GS = root.GS || {};
    root.GS.catalog = games;
  }
})(typeof window !== 'undefined' ? window : globalThis);
