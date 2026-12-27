import type { CSSProperties } from 'react';

/**
 * The icon set.
 *
 * ForgeRoutine's design.html icons, ported verbatim, plus the ones Job
 * Hunter's screens need drawn on the same 24px grid. Inline SVG paths rather
 * than an icon package: the stroke weight and geometry are part of the
 * design. Everything renders with currentColor, so an icon takes the text
 * colour of whatever it sits in.
 */
const PATHS = {
  // ---- from ForgeRoutine's design.html ----
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9a1 1 0 0 0 1 1H10v-6h4v6h3.5a1 1 0 0 0 1-1v-9"/>',
  routine:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17"/><path d="M8 3v4M16 3v4"/><path d="M8 13.5l1.8 1.8L12.5 12"/>',
  learn:
    '<path d="M4 5.5c2.5-1.3 5.5-1.3 8 0v13.5c-2.5-1.3-5.5-1.3-8 0Z"/><path d="M20 5.5c-2.5-1.3-5.5-1.3-8 0v13.5c2.5-1.3 5.5-1.3 8 0Z"/>',
  practice:
    '<polyline points="8 9 4 13 8 17"/><polyline points="16 9 20 13 16 17"/><line x1="13.5" y1="6" x2="10.5" y2="20"/>',
  interview:
    '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><line x1="12" y1="17.5" x2="12" y2="21.5"/><line x1="8.5" y1="21.5" x2="15.5" y2="21.5"/>',
  skills:
    '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M6 8.5v7"/><path d="M8.3 6.9 15.7 10.6"/><path d="M8.3 17.1 15.7 13.4"/>',
  tech: '<rect x="8" y="8" width="8" height="8" rx="1.5"/><rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><line x1="8" y1="1.5" x2="8" y2="3.5"/><line x1="16" y1="1.5" x2="16" y2="3.5"/><line x1="8" y1="20.5" x2="8" y2="22.5"/><line x1="16" y1="20.5" x2="16" y2="22.5"/><line x1="1.5" y1="8" x2="3.5" y2="8"/><line x1="1.5" y1="16" x2="3.5" y2="16"/><line x1="20.5" y1="8" x2="22.5" y2="8"/><line x1="20.5" y1="16" x2="22.5" y2="16"/>',
  progress:
    '<line x1="4" y1="20" x2="4" y2="12"/><line x1="10" y1="20" x2="10" y2="6"/><line x1="16" y1="20" x2="16" y2="14"/><line x1="21" y1="20" x2="21" y2="4"/>',
  settings:
    '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.9a7.6 7.6 0 0 0 0-3.8l2-1.5-2-3.5-2.4.7a7.6 7.6 0 0 0-3.3-1.9L13.2 2h-4l-.5 2.4a7.6 7.6 0 0 0-3.3 1.9l-2.4-.7-2 3.5 2 1.5a7.6 7.6 0 0 0 0 3.8l-2 1.5 2 3.5 2.4-.7a7.6 7.6 0 0 0 3.3 1.9l.5 2.3h4l.5-2.3a7.6 7.6 0 0 0 3.3-1.9l2.4.7 2-3.5Z"/>',
  search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.2" y2="16.2"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>',
  chevronDown: '<polyline points="6 9 12 15 18 9"/>',
  chevronRight: '<polyline points="9 6 15 12 9 18"/>',
  chevronLeft: '<polyline points="15 6 9 12 15 18"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  send: '<line x1="21" y1="3" x2="10" y2="14"/><polygon points="21 3 14 21 10 14 3 10 21 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  flame:
    '<path d="M12 2.5c1 3 4.5 5 4.5 9.5a4.5 4.5 0 0 1-9 0c0-1.4.6-2.3 1.2-3.2.2 1 .9 1.7 1.6 1.7.9 0 1.4-.9 1-1.8-.6-1.5-1.3-2.7-1.3-4.7 0-.6.4-1.1 1-1.5Z"/>',
  alert:
    '<path d="M12 3 2 20h20Z"/><line x1="12" y1="9" x2="12" y2="14"/><circle cx="12" cy="17.2" r="0.4" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="9.2"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="7.7" r="0.4" fill="currentColor"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  star: '<polygon points="12 2.5 15 9 22 10 17 15 18.2 21.5 12 18.3 5.8 21.5 7 15 2 10 9 9 12 2.5"/>',
  code: '<polyline points="9 8 4 12.5 9 17"/><polyline points="15 8 20 12.5 15 17"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 6.8 6.8 0 0 0 20 14.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><line x1="12" y1="1.5" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22.5"/><line x1="4.2" y1="4.2" x2="6" y2="6"/><line x1="18" y1="18" x2="19.8" y2="19.8"/><line x1="1.5" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22.5" y2="12"/><line x1="4.2" y1="19.8" x2="6" y2="18"/><line x1="18" y1="6" x2="19.8" y2="4.2"/>',
  mic: '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><line x1="12" y1="17.5" x2="12" y2="21.5"/>',
  arrowRight: '<line x1="4" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/>',
  more: '<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  folder:
    '<path d="M3.5 6.5a1 1 0 0 1 1-1H9l2 2.2h8.5a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1Z"/>',
  filter: '<polygon points="4 4 20 4 14 12.5 14 19 10 21 10 12.5 4 4"/>',
  refresh:
    '<polyline points="17 2.5 21 6.5 17 10.5"/><path d="M3 12.5a8.5 8.5 0 0 1 15-5.5l3 -.5"/><polyline points="7 21.5 3 17.5 7 13.5"/><path d="M21 11.5a8.5 8.5 0 0 1-15 5.5l-3 .5"/>',
  help: '<circle cx="12" cy="12" r="9.2"/><path d="M9.2 9.2a2.8 2.8 0 1 1 3.9 2.6c-.9.4-1.4 1-1.4 2.1"/><circle cx="12" cy="17.3" r="0.4" fill="currentColor"/>',
  keyboard:
    '<rect x="2.5" y="6" width="19" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="10.2"/><line x1="9.5" y1="10" x2="9.5" y2="10.2"/><line x1="13" y1="10" x2="13" y2="10.2"/><line x1="16.5" y1="10" x2="16.5" y2="10.2"/><line x1="8" y1="14" x2="16" y2="14"/>',
  monitor:
    '<rect x="2.5" y="4" width="19" height="13" rx="2"/><line x1="8" y1="20.5" x2="16" y2="20.5"/><line x1="12" y1="17" x2="12" y2="20.5"/>',
  tablet:
    '<rect x="5" y="2.5" width="14" height="19" rx="2"/><line x1="12" y1="18.5" x2="12" y2="18.6"/>',
  smartphone:
    '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><line x1="12" y1="18" x2="12" y2="18.1"/>',
  zap: '<polygon points="13 2 4 14 11 14 10 22 20 9 13 9 13 2"/>',
  logout:
    '<path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3"/><polyline points="15 8 20 12.5 15 17"/><line x1="20" y1="12.5" x2="8.5" y2="12.5"/>',
  trend: '<polyline points="3 17 9 10.5 13.5 14 21 5"/><polyline points="15 5 21 5 21 11"/>',
  layers:
    '<polygon points="12 3 21 8 12 13 3 8 12 3"/><polyline points="3 13 12 18 21 13"/><polyline points="3 17.5 12 22.5 21 17.5"/>',
  cpu: '<rect x="7" y="7" width="10" height="10" rx="1.5"/><rect x="3" y="3" width="18" height="18" rx="2.5"/><line x1="9" y1="1" x2="9" y2="3"/><line x1="15" y1="1" x2="15" y2="3"/><line x1="9" y1="21" x2="9" y2="23"/><line x1="15" y1="21" x2="15" y2="23"/><line x1="1" y1="9" x2="3" y2="9"/><line x1="1" y1="15" x2="3" y2="15"/><line x1="21" y1="9" x2="23" y2="9"/><line x1="21" y1="15" x2="23" y2="15"/>',
  database:
    '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.66 3.58 3 8 3s8-1.34 8-3v-13"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>',
  git: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5v7"/><path d="M18 15.5V11a5 5 0 0 0-5-5H8.5"/>',
  bug: '<path d="M9 8.5v-1a3 3 0 0 1 6 0v1"/><rect x="6.5" y="8.5" width="11" height="10.5" rx="5.5"/><line x1="2" y1="10.5" x2="6.5" y2="12.5"/><line x1="22" y1="10.5" x2="17.5" y2="12.5"/><line x1="2" y1="18.5" x2="6.5" y2="16"/><line x1="22" y1="18.5" x2="17.5" y2="16"/><line x1="12" y1="8.5" x2="12" y2="19"/>',
  target:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  wifi_off:
    '<line x1="2" y1="2" x2="22" y2="22"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M5 12.5a10 10 0 0 1 3.5-2.4"/><path d="M12.8 6.5A12 12 0 0 1 19 8.9"/><path d="M2.5 9a15 15 0 0 1 2.5-2"/><line x1="12" y1="20" x2="12" y2="20.1"/>',
  shield:
    '<path d="M12 2.5 20 6v6c0 5-3.4 8.4-8 9.5-4.6-1.1-8-4.5-8-9.5V6Z"/><polyline points="8.5 12 11 14.5 15.5 9.5"/>',
  eye: '<path d="M2 12.5S5.5 5.5 12 5.5 22 12.5 22 12.5 18.5 19.5 12 19.5 2 12.5 2 12.5Z"/><circle cx="12" cy="12.5" r="3"/>',
  brain:
    '<path d="M9 4.5a3 3 0 0 0-3 3v.3A3.2 3.2 0 0 0 4.5 13a3.2 3.2 0 0 0 1 5.5A3 3 0 0 0 8.5 21H9a3 3 0 0 0 3-3v-10a3 3 0 0 0-3-3Z"/><path d="M15 4.5a3 3 0 0 1 3 3v.3a3.2 3.2 0 0 1 1.5 5.2 3.2 3.2 0 0 1-1 5.5A3 3 0 0 1 15.5 21H15a3 3 0 0 1-3-3v-10a3 3 0 0 1 3-3Z"/>',
  download:
    '<path d="M12 3v13"/><polyline points="6.5 11 12 16.5 17.5 11"/><line x1="4" y1="20.5" x2="20" y2="20.5"/>',
  link: '<path d="M9.5 14.5 14.5 9.5"/><path d="M11 6.5 13 4.6a3.6 3.6 0 0 1 5 5l-2 2"/><path d="M13 17.5 11 19.4a3.6 3.6 0 0 1-5-5l2-2"/>',
  circleSlash: '<circle cx="12" cy="12" r="9"/><line x1="5.5" y1="18.5" x2="18.5" y2="5.5"/>',
  fastForward:
    '<polygon points="4 4.5 12 12.5 4 20.5 4 4.5"/><polygon points="12 4.5 20 12.5 12 20.5 12 4.5"/>',
  volume:
    '<polygon points="3 9.5 8 9.5 13 5 13 20 8 15.5 3 15.5 3 9.5"/><path d="M17 8.5a5.5 5.5 0 0 1 0 8"/>',

  // ---- added for Offerpath (same 24px grid and stroke) ----
  eyeOff:
    '<path d="M10.7 5.6A9.6 9.6 0 0 1 12 5.5c6.5 0 10 7 10 7a17 17 0 0 1-2.2 3"/><path d="M14.1 14.6a3 3 0 0 1-4.2-4.2"/><path d="M17.5 17.9A10.3 10.3 0 0 1 12 19.5c-6.5 0-10-7-10-7a17.2 17.2 0 0 1 4.5-5.3"/><line x1="2" y1="2" x2="22" y2="22"/>',
  pause:
    '<rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/>',
  stop: '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/>',
  bookmark: '<path d="M18.5 21 12 17l-6.5 4V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2Z"/>',
  bookmarkCheck:
    '<path d="M18.5 21 12 17l-6.5 4V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2Z"/><polyline points="9 10 11 12 15 8"/>',
  building:
    '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4M10 10h4M10 14h4M10 18h4"/>',
  file: '<path d="M14.5 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7.5Z"/><polyline points="14.5 2.5 14.5 7.5 19.5 7.5"/>',
  fileText:
    '<path d="M14.5 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7.5Z"/><polyline points="14.5 2.5 14.5 7.5 19.5 7.5"/><line x1="8.5" y1="12.5" x2="15.5" y2="12.5"/><line x1="8.5" y1="16.5" x2="15.5" y2="16.5"/><line x1="8.5" y1="8.5" x2="10.5" y2="8.5"/>',
  filePlus:
    '<path d="M14.5 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7.5Z"/><polyline points="14.5 2.5 14.5 7.5 19.5 7.5"/><line x1="12" y1="11.5" x2="12" y2="17.5"/><line x1="9" y1="14.5" x2="15" y2="14.5"/>',
  fileUp:
    '<path d="M14.5 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7.5Z"/><polyline points="14.5 2.5 14.5 7.5 19.5 7.5"/><line x1="12" y1="18" x2="12" y2="11.5"/><polyline points="9 14.5 12 11.5 15 14.5"/>',
  mail: '<rect x="2.5" y="4.5" width="19" height="15" rx="2"/><path d="m3 6.5 9 6.5 9-6.5"/>',
  wand: '<path d="M4 20 15.5 8.5"/><path d="m14 7 3 3"/><path d="M18 2.5v3M16.5 4h3"/><path d="M20 9.5v2M19 10.5h2"/><path d="M9 3.5v2M8 4.5h2"/>',
  sparkles:
    '<path d="M11 3.5 12.6 8.4a2 2 0 0 0 1.3 1.3L18.5 11.2l-4.6 1.5a2 2 0 0 0-1.3 1.3L11 18.9l-1.6-4.9a2 2 0 0 0-1.3-1.3L3.5 11.2l4.6-1.5a2 2 0 0 0 1.3-1.3Z"/><path d="M19 2.5v4M17 4.5h4"/><path d="M19 17v3M17.5 18.5h3"/>',
  arrowLeft: '<line x1="20" y1="12" x2="5" y2="12"/><polyline points="11 6 5 12 11 18"/>',
  externalLink:
    '<path d="M14.5 3.5h6v6"/><line x1="10" y1="14" x2="20.5" y2="3.5"/><path d="M18.5 13.5v5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2h5"/>',
  calendar:
    '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17"/><path d="M8 3v4M16 3v4"/><path d="M7.5 13h2M11 13h2M14.5 13h2M7.5 16.5h2M11 16.5h2"/>',
  calendarPlus:
    '<path d="M20.5 12.5V6.5a2 2 0 0 0-2-2h-13a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h7"/><path d="M3.5 9.5h17"/><path d="M8 2.5v4M16 2.5v4"/><path d="M18.5 15.5v6M15.5 18.5h6"/>',
  pencil:
    '<path d="M17 3.5a2.1 2.1 0 0 1 3 3L8 18.5l-4.5 1.5L5 15.5Z"/><line x1="14.5" y1="6" x2="17.5" y2="9"/>',
  trash:
    '<path d="M3.5 6.5h17"/><path d="M18.5 6.5v13a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-13"/><path d="M8.5 6.5v-2a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
  save: '<path d="M15.5 3.5H5.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-10Z"/><path d="M7.5 3.5v4.5h7.5"/><rect x="7.5" y="13" width="9" height="7.5" rx="1"/>',
  imagePlus:
    '<path d="M20.5 12v6.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2H12"/><circle cx="9" cy="9" r="2"/><path d="m20.5 15.5-3.6-3.6a2 2 0 0 0-2.8 0L5 21"/><path d="M18.5 2.5v6M15.5 5.5h6"/>',
  listOrdered:
    '<line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>',
  xCircle:
    '<circle cx="12" cy="12" r="9.2"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
  checkCircle: '<circle cx="12" cy="12" r="9.2"/><polyline points="8.5 12 11 14.5 15.5 9.5"/>',
  dot: '<circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none"/>',
  copy: '<rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2"/><path d="M4.5 15.5a1.5 1.5 0 0 1-1.5-1.5V4.5A1.5 1.5 0 0 1 4.5 3H14a1.5 1.5 0 0 1 1.5 1.5"/>',
  login:
    '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><polyline points="10 7.5 14.5 12 10 16.5"/><line x1="14.5" y1="12" x2="3.5" y2="12"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
  userPlus:
    '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="16" y1="11" x2="22" y2="11"/>',
  mapPin:
    '<path d="M19.5 10c0 5-5.5 10.5-7.5 11.5C10 20.5 4.5 15 4.5 10a7.5 7.5 0 0 1 15 0Z"/><circle cx="12" cy="10" r="2.6"/>',
  briefcase:
    '<rect x="2.5" y="6.5" width="19" height="14" rx="2"/><path d="M8.5 6.5v-2a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2"/><path d="M2.5 12.5h19"/>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="2.5"/><path d="M12 8V4.5H9"/><line x1="2" y1="13.5" x2="4" y2="13.5"/><line x1="20" y1="13.5" x2="22" y2="13.5"/><line x1="9" y1="12.5" x2="9" y2="14.5"/><line x1="15" y1="12.5" x2="15" y2="14.5"/>',
  globe:
    '<circle cx="12" cy="12" r="9.2"/><path d="M12 2.8a14 14 0 0 0 0 18.4 14 14 0 0 0 0-18.4"/><line x1="2.8" y1="12" x2="21.2" y2="12"/>',
  dashboard:
    '<rect x="3.5" y="3.5" width="7" height="9" rx="1.2"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.2"/><rect x="13.5" y="11.5" width="7" height="9" rx="1.2"/><rect x="3.5" y="15.5" width="7" height="5" rx="1.2"/>',
  route:
    '<circle cx="6" cy="18.5" r="2.5"/><circle cx="18" cy="5.5" r="2.5"/><path d="M8.5 18.5h8a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7h8"/>',
  cloud: '<path d="M17.5 19.5H8a6 6 0 1 1 5.8-7.5h1.2a3.75 3.75 0 0 1 2.5 7.5Z"/>',
  cloudOff:
    '<path d="M17.5 19.5H8a6 6 0 0 1-3-11.2"/><path d="M10 6.2A6 6 0 0 1 13.8 12h1.2a3.75 3.75 0 0 1 4.4 6"/><line x1="2" y1="2" x2="22" y2="22"/>',
  inbox:
    '<polyline points="21.5 12.5 16 12.5 14.5 15.5 9.5 15.5 8 12.5 2.5 12.5"/><path d="M5.5 5.6 2.5 12.5v6a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2v-6l-3-6.9a2 2 0 0 0-1.8-1.1H7.3a2 2 0 0 0-1.8 1.1Z"/>',
  terminal:
    '<polyline points="4.5 17 10 11.5 4.5 6"/><line x1="12" y1="18.5" x2="19.5" y2="18.5"/>',
  command:
    '<path d="M9 6.5v11M15 6.5v11M6.5 9h11M6.5 15h11"/><path d="M9 6.5a2.5 2.5 0 1 0-2.5 2.5M15 6.5a2.5 2.5 0 1 1 2.5 2.5M9 17.5a2.5 2.5 0 1 1-2.5-2.5M15 17.5a2.5 2.5 0 1 0 2.5-2.5"/>',
  upload:
    '<path d="M12 16.5v-13"/><polyline points="6.5 9 12 3.5 17.5 9"/><line x1="4" y1="20.5" x2="20" y2="20.5"/>',
  arrowUp: '<line x1="12" y1="20" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/>',
  arrowDown: '<line x1="12" y1="4" x2="12" y2="19"/><polyline points="6 13 12 19 18 13"/>',
  grip: '<circle cx="9" cy="6" r="1.1"/><circle cx="15" cy="6" r="1.1"/><circle cx="9" cy="12" r="1.1"/><circle cx="15" cy="12" r="1.1"/><circle cx="9" cy="18" r="1.1"/><circle cx="15" cy="18" r="1.1"/>',
  // A web page with a hero and cards: the portfolio site.
  layout:
    '<rect x="3" y="3.5" width="18" height="17" rx="2"/><path d="M3 8h18"/><rect x="6" y="11" width="12" height="3" rx="0.8"/><path d="M6 17h5M13 17h5"/>',
  // ---- the redesign's side menu (canvas "Desktop side menu") ----
  queue: '<path d="M4 5h16M4 12h16M4 19h10"/><polyline points="16.5 17.5 18.5 19.5 22 15.5"/>',
  review: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><polyline points="20 5 20 11 14 11"/>',
  flag: '<path d="M5 21V4"/><path d="M5 5h11l-2 3.5 2 3.5H5"/>',
  steps: '<path d="M4 20h5v-5h5v-5h5V5"/>',
} as const;

export type IconName = keyof typeof PATHS;

export const ICON_NAMES = Object.keys(PATHS) as IconName[];

export interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  style?: CSSProperties;
  className?: string;
  /** A label makes the icon meaningful to screen readers; without one it is decorative. */
  label?: string;
}

export function Icon({ name, size = 18, strokeWidth = 1.8, style, className, label }: IconProps) {
  return (
    <span
      className={className ? `icon ${className}` : 'icon'}
      style={style}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        dangerouslySetInnerHTML={{ __html: PATHS[name] }}
      />
    </span>
  );
}
