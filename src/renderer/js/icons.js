// Набор линейных иконок: viewBox 24, обводка 2.25 (=1.5px при 16px),
// цвет наследуется от текста. Без эмодзи, без набора из коробки.
const PATHS = {
  play: '<path d="M8 5.4v13.2a.6.6 0 0 0 .93.5l10.4-6.6a.6.6 0 0 0 0-1L8.93 4.9A.6.6 0 0 0 8 5.4Z" fill="currentColor" stroke="none"/>',
  pause:
    '<rect x="6.8" y="5" width="3.6" height="14" rx="1.3" fill="currentColor" stroke="none"/>' +
    '<rect x="13.6" y="5" width="3.6" height="14" rx="1.3" fill="currentColor" stroke="none"/>',
  prev:
    '<path d="M17.5 6.2v11.6a.6.6 0 0 1-.93.5L7.6 12.5a.6.6 0 0 1 0-1l8.97-5.8a.6.6 0 0 1 .93.5Z" fill="currentColor" stroke="none"/>' +
    '<rect x="5" y="6" width="2.3" height="12" rx="1.1" fill="currentColor" stroke="none"/>',
  next:
    '<path d="M6.5 6.2v11.6a.6.6 0 0 0 .93.5l8.97-5.8a.6.6 0 0 0 0-1L7.43 5.7a.6.6 0 0 0-.93.5Z" fill="currentColor" stroke="none"/>' +
    '<rect x="16.7" y="6" width="2.3" height="12" rx="1.1" fill="currentColor" stroke="none"/>',
  volume:
    '<path d="M4 9.5h3.3L12 5.9v12.2L7.3 14.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"/>' +
    '<path d="M15.4 9.3a4 4 0 0 1 0 5.4"/><path d="M18.1 6.7a7.6 7.6 0 0 1 0 10.6"/>',
  volumeOff:
    '<path d="M4 9.5h3.3L12 5.9v12.2L7.3 14.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"/>' +
    '<path d="M15.5 9.8 20.5 15M20.5 9.8l-5 5.2"/>',
  subtitles:
    '<rect x="3" y="5.5" width="18" height="13" rx="3"/>' +
    '<path d="M6.5 14.4h5M14.3 14.4h3.2M6.5 10.4h3.4M12.8 10.4h4.7"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="3"/><rect x="12" y="11" width="7" height="6" rx="1.6" fill="currentColor" stroke="none"/>',
  expand:
    '<path d="M4 9.2V5.4A1.4 1.4 0 0 1 5.4 4h3.8M14.8 4h3.8A1.4 1.4 0 0 1 20 5.4v3.8M20 14.8v3.8a1.4 1.4 0 0 1-1.4 1.4h-3.8M9.2 20H5.4A1.4 1.4 0 0 1 4 18.6v-3.8"/>',
  contract:
    '<path d="M9.2 4v3.8A1.4 1.4 0 0 1 7.8 9.2H4M16.2 9.2h3.8A1.4 1.4 0 0 0 21 7.8V4M14.8 20v-3.8a1.4 1.4 0 0 1 1.4-1.4H20M7.8 14.8H4A1.4 1.4 0 0 1 3 13.4V9.6"/>',
  more: '<circle cx="5.6" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="18.4" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  search: '<circle cx="11" cy="11" r="6.2"/><path d="m15.7 15.7 4.3 4.3"/>',
  folder:
    '<path d="M3 7.6A2.6 2.6 0 0 1 5.6 5h3.5a2 2 0 0 1 1.5.7l1 1.3h6.8A2.6 2.6 0 0 1 21 9.6v6.8A2.6 2.6 0 0 1 18.4 19H5.6A2.6 2.6 0 0 1 3 16.4V7.6Z"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2.6"/><path d="M7.6 5v14M16.4 5v14M3 12h18M3 8.6h4.6M3 15.4h4.6M16.4 8.6H21M16.4 15.4H21"/>',
  music:
    '<path d="M9.6 17.9V6.6a1 1 0 0 1 .8-1l6.8-1.6a1 1 0 0 1 1.2 1v10.4"/>' +
    '<circle cx="7.1" cy="17.9" r="2.5"/><circle cx="16.2" cy="15.4" r="2.5"/>',
  ontop: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.6"/><path d="M16 8.5V6.6A2.6 2.6 0 0 0 13.4 4H6.6A2.6 2.6 0 0 0 4 6.6v6.8A2.6 2.6 0 0 0 6.6 16h1.9"/>',
  sliders: '<path d="M3.5 7.5h8M16.7 7.5h3.8M3.5 16.5h3.8M12.7 16.5h7.8"/><circle cx="14.2" cy="7.5" r="2.4"/><circle cx="10.2" cy="16.5" r="2.4"/>',
  hide: '<path d="M5.5 12h13"/>',
  close: '<path d="m6.8 6.8 10.4 10.4M17.2 6.8 6.8 17.2"/>',
  check: '<path d="m4.8 12.6 4.8 4.8L19.4 6.8"/>',
  chevron: '<path d="m9.5 6 6 6-6 6"/>',
  loop:
    '<path d="m17.2 3.6 3.2 3.2-3.2 3.2"/><path d="M20.4 6.8H8.2A4.7 4.7 0 0 0 3.5 11.5v1"/><path d="M6.8 20.4 3.6 17.2l3.2-3.2"/><path d="M3.6 17.2h12.2a4.7 4.7 0 0 0 4.7-4.7v-1"/>',
  queue: '<path d="M4 6.5h11M4 11.5h11M4 16.5h7"/><path d="M16.8 12.4v6.2l5.2-3.1-5.2-3.1Z" fill="currentColor" stroke="none"/>',
  note:
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3.4"/><path d="M10.2 15.6V8.9l5.4-1.3v6.6"/><circle cx="8.4" cy="15.6" r="1.7"/><circle cx="13.8" cy="14.2" r="1.7"/>',
  file: '<path d="M6 4.5h7.2L18.5 9.8v9.7A1.5 1.5 0 0 1 17 21H6a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 6 4.5Z"/><path d="M13 4.8V10h5.2"/>'
};

export function icon(name, size) {
  const path = PATHS[name] || '';
  const px = size || 16;
  return (
    '<svg viewBox="0 0 24 24" width="' +
    px +
    '" height="' +
    px +
    '" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    path +
    '</svg>'
  );
}
