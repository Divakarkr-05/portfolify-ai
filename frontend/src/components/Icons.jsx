const Svg = ({ children, size = 24, ...rest }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    width={size}
    height={size}
    aria-hidden="true"
    {...rest}
  >
    {children}
  </svg>
);

export const Icons = {
  grid: (p) => <Svg {...p}><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></Svg>,
  plus: (p) => <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>,
  minus: (p) => <Svg {...p}><path d="M5 12h14" /></Svg>,
  arrowRight: (p) => <Svg {...p}><path d="M4 12h15M13 6l6 6-6 6" /></Svg>,
  arrowUpRight: (p) => <Svg {...p}><path d="M7 17 17 7M8 7h9v9" /></Svg>,
  arrowLeft: (p) => <Svg {...p}><path d="M20 12H5M11 6l-6 6 6 6" /></Svg>,
  arrowDown: (p) => <Svg {...p}><path d="M12 4v15M6 13l6 6 6-6" /></Svg>,
  chevronRight: (p) => <Svg {...p}><path d="m9 5 7 7-7 7" /></Svg>,
  chevronDown: (p) => <Svg {...p}><path d="m5 9 7 7 7-7" /></Svg>,
  chevronLeft: (p) => <Svg {...p}><path d="m15 5-7 7 7 7" /></Svg>,
  check: (p) => <Svg {...p}><path d="m4 12.5 5 5L20 6.5" /></Svg>,
  x: (p) => <Svg {...p}><path d="M6 6l12 12M18 6 6 18" /></Svg>,
  upload: (p) => <Svg {...p}><path d="M12 15V4M7 9l5-5 5 5" /><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></Svg>,
  file: (p) => <Svg {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M8.5 13h7M8.5 17h4.5" /></Svg>,
  link: (p) => <Svg {...p}><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.1" /><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1" /></Svg>,
  globe: (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18" /></Svg>,
  spark: (p) => <Svg {...p}><path d="M12 3v3M12 18v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M3 12h3M18 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /><circle cx="12" cy="12" r="3.2" /></Svg>,
  wand: (p) => <Svg {...p}><path d="m5 19 9.5-9.5M14 5l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 12l.7 1.3L21 14l-1.3.7L19 16l-.7-1.3L17 14l1.3-.7z" /><path d="m13 7 4 4" /></Svg>,
  layers: (p) => <Svg {...p}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5M3 17.5l9 5 9-5" /></Svg>,
  layout: (p) => <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M9 9v11" /></Svg>,
  monitor: (p) => <Svg {...p}><rect x="2.5" y="4" width="19" height="12.5" rx="2" /><path d="M8 20.5h8M12 16.5v4" /></Svg>,
  mobile: (p) => <Svg {...p}><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></Svg>,
  eye: (p) => <Svg {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></Svg>,
  save: (p) => <Svg {...p}><path d="M4 4h12l4 4v12H4z" /><path d="M8 4v6h8V4M8 20v-6h8v6" /></Svg>,
  download: (p) => <Svg {...p}><path d="M12 3v12M7 10l5 5 5-5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></Svg>,
  share: (p) => <Svg {...p}><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="m8.3 10.8 7.4-3.6M8.3 13.2l7.4 3.6" /></Svg>,
  copy: (p) => <Svg {...p}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></Svg>,
  trash: (p) => <Svg {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></Svg>,
  edit: (p) => <Svg {...p}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" /></Svg>,
  settings: (p) => <Svg {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 8.9 19a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 5 8.9a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></Svg>,
  user: (p) => <Svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></Svg>,
  mail: (p) => <Svg {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6 8.5-6" /></Svg>,
  phone: (p) => <Svg {...p}><path d="M5 3h4l2 5-2.5 1.5a12 12 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2Z" /></Svg>,
  pin: (p) => <Svg {...p}><path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11Z" /><circle cx="12" cy="10" r="2.5" /></Svg>,
  briefcase: (p) => <Svg {...p}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 12h18" /></Svg>,
  cap: (p) => <Svg {...p}><path d="m2 8 10-4 10 4-10 4z" /><path d="M6 10v5c0 1.5 3 3 6 3s6-1.5 6-3v-5M22 8v6" /></Svg>,
  award: (p) => <Svg {...p}><circle cx="12" cy="9" r="5.5" /><path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7" /></Svg>,
  trophy: (p) => <Svg {...p}><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3M12 14v4M8.5 21h7M10 18h4" /></Svg>,
  chart: (p) => <Svg {...p}><path d="M3 20h18M6 20V11M11 20V5M16 20v-6M21 20V9" /></Svg>,
  book: (p) => <Svg {...p}><path d="M4 4h7a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H4z" /><path d="M20 4h-3a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H20z" /></Svg>,
  search: (p) => <Svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></Svg>,
  bell: (p) => <Svg {...p}><path d="M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7" /><path d="M10.5 20a2 2 0 0 0 3 0" /></Svg>,
  refresh: (p) => <Svg {...p}><path d="M20 11a8 8 0 0 0-14.5-4M4 5v5h5M4 13a8 8 0 0 0 14.5 4M20 19v-5h-5" /></Svg>,
  undo: (p) => <Svg {...p}><path d="M9 7 4 12l5 5" /><path d="M4 12h9a6 6 0 0 1 0 12h-1" /></Svg>,
  redo: (p) => <Svg {...p}><path d="m15 7 5 5-5 5" /><path d="M20 12h-9a6 6 0 0 0 0 12h1" /></Svg>,
  tablet: (p) => <Svg {...p}><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M10.5 18.5h3" /></Svg>,
  grip: (p) => <Svg {...p}><circle cx="9" cy="6" r="1.1" fill="currentColor" /><circle cx="15" cy="6" r="1.1" fill="currentColor" /><circle cx="9" cy="12" r="1.1" fill="currentColor" /><circle cx="15" cy="12" r="1.1" fill="currentColor" /><circle cx="9" cy="18" r="1.1" fill="currentColor" /><circle cx="15" cy="18" r="1.1" fill="currentColor" /></Svg>,
  clock: (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></Svg>,
  shield: (p) => <Svg {...p}><path d="M12 3 5 6v6c0 4.5 3 7.6 7 9 4-1.4 7-4.5 7-9V6z" /><path d="m9 12 2 2 4-4" /></Svg>,
  palette: (p) => <Svg {...p}><path d="M12 21a9 9 0 1 1 9-9c0 2-1.5 3-3 3h-1.5a2 2 0 0 0-1.5 3.3A2 2 0 0 1 12 21Z" /><circle cx="8" cy="10" r="1" fill="currentColor" /><circle cx="12" cy="7" r="1" fill="currentColor" /><circle cx="16" cy="9.5" r="1" fill="currentColor" /></Svg>,
  type: (p) => <Svg {...p}><path d="M4 6V4h16v2M12 4v16M9 20h6" /></Svg>,
  zap: (p) => <Svg {...p}><path d="M13 2 4 14h6l-1 8 9-12h-6z" /></Svg>,
  folder: (p) => <Svg {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></Svg>,
  rocket: (p) => <Svg {...p}><path d="M14 4c3-1 6 0 6 0s1 3 0 6c-1 3-5 7-5 7l-4-4s4-6 3-9Z" /><path d="M10 13 6 9M7 17c-1 1-3 4-3 4s3-2 4-3M9 15l-1 3 3-1" /></Svg>,
  moon: (p) => <Svg {...p}><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></Svg>,
  info: (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></Svg>,
  alert: (p) => <Svg {...p}><path d="M12 3 2.5 20h19z" /><path d="M12 9v5M12 17h.01" /></Svg>,
  more: (p) => <Svg {...p}><circle cx="5" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="19" cy="12" r="1.3" fill="currentColor" /></Svg>,
  external: (p) => <Svg {...p}><path d="M14 4h6v6M20 4l-8 8" /><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></Svg>,
  send: (p) => <Svg {...p}><path d="m4 12 16-8-6 16-3-6z" /></Svg>,
  menu: (p) => <Svg {...p}><path d="M4 7h16M4 12h16M4 17h16" /></Svg>,
  lock: (p) => <Svg {...p}><rect x="4.5" y="10" width="15" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></Svg>,
  activity: (p) => <Svg {...p}><path d="M3 12h4l3-8 4 16 3-8h4" /></Svg>,
  star: (p) => <Svg {...p}><path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z" /></Svg>,
};

export function Icon({ name, size, ...rest }) {
  const C = Icons[name] || Icons.info;
  return C({ size, ...rest });
}

export function BrandMark({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="brand-mark" aria-hidden="true">
      <rect width="32" height="32" rx="8.5" fill="#E9A93F" />
      <path d="M11 23.5V8.5h6.3a4.8 4.8 0 0 1 0 9.6H11" stroke="#1A1206" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M11 23.5h6.3" stroke="#1A1206" stroke-width="2.6" stroke-linecap="round" opacity="0.35" />
      <circle cx="22.5" cy="22.5" r="2" fill="#1A1206" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="brand">
      <BrandMark />
      <span>Portfolify <span className="ai">AI</span></span>
    </span>
  );
}
