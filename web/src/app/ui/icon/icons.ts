type Shape =
  | { readonly path: string }
  | { readonly circle: readonly [cx: number, cy: number, r: number] }
  | { readonly rect: readonly [x: number, y: number, width: number, height: number, rx: number] };

/** Line icons of the design system: 24×24, stroke 1.8, `currentColor`. */
export const Icons = {
  home: [{ path: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z' }],
  accounts: [{ rect: [3, 6, 18, 12, 2] }, { path: 'M3 10h18' }],
  entries: [{ path: 'M6 3h12v18l-3-2-3 2-3-2-3 2z' }, { path: 'M9 8h6M9 12h6M9 16h3' }],
  analytics: [{ path: 'M5 20V10M12 20V4M19 20v-7' }],
  trend: [{ path: 'M4 16l5-5 4 3 7-8' }, { path: 'M15 6h5v5' }],
  flow: [{ path: 'M3 5h4c5 0 5 6 10 6h4M3 11h4c5 0 5 7 10 7h4M3 5v6M21 11v7' }],
  meter: [{ path: 'M4 17a8 8 0 1 1 16 0' }, { path: 'm12 17 4-5' }],
  table: [{ rect: [4, 5, 16, 14, 2] }, { path: 'M4 10h16M4 14.5h16M10 10v9' }],
  imports: [{ path: 'M4 13h4l2 3h4l2-3h4M4 13l2-8h12l2 8v6H4z' }],
  settings: [
    { circle: [12, 12, 3] },
    {
      path: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4',
    },
  ],
  wallet: [
    { path: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z' },
    { path: 'M4 7l11-3v3M16 13h1' },
  ],
  pie: [{ path: 'M12 3a9 9 0 1 0 9 9h-9z' }, { path: 'M16 3.9A9 9 0 0 1 20.1 8H16z' }],
  plus: [{ path: 'M12 5v14M5 12h14' }],
  tag: [{ path: 'M3 12V4h8l9 9-8 8z' }, { circle: [7.5, 8, 1.2] }],
  search: [{ circle: [11, 11, 7] }, { path: 'm20 20-3.5-3.5' }],
  grip: [{ path: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01' }],
  more: [{ circle: [5, 12, 1] }, { circle: [12, 12, 1] }, { circle: [19, 12, 1] }],
  check: [{ path: 'm5 12 5 5 9-10' }],
  x: [{ path: 'M6 6l12 12M18 6 6 18' }],
  alert: [{ path: 'M12 8v5M12 16.5v.5' }, { circle: [12, 12, 9] }],
  info: [{ circle: [12, 12, 9] }, { path: 'M12 11v6M12 7.5v.5' }],
  caret: [{ path: 'm6 9 6 6 6-6' }],
  back: [{ path: 'm15 6-6 6 6 6' }],
  user: [{ circle: [12, 8, 4] }, { path: 'M5 20c1-3.5 3.8-5.5 7-5.5s6 2 7 5.5' }],
  users: [
    { circle: [9, 8, 3.5] },
    { path: 'M3 19c.8-3 3.2-5 6-5s5.2 2 6 5M16 5a3.5 3.5 0 0 1 0 7M18 14c1.7.6 2.8 2.2 3 5' },
  ],
  lock: [{ rect: [5, 11, 14, 9, 2] }, { path: 'M8 11V8a4 4 0 0 1 8 0v3' }],
  shield: [{ path: 'M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z' }],
  assets: [{ circle: [9, 9, 5] }, { path: 'M14.5 6.5a5 5 0 1 1-4 9' }],
  folder: [{ path: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
  card: [{ rect: [3, 6, 18, 12, 2] }, { path: 'M3 10h18' }],
  cash: [{ rect: [3, 7, 18, 10, 2] }, { circle: [12, 12, 2.5] }],
  cart: [{ path: 'M4 5h2l2 10h10l2-7H7' }, { circle: [9, 19, 1] }, { circle: [17, 19, 1] }],
  car: [
    { path: 'M5 16V11l2-5h10l2 5v5M5 16h14M7 16v2M17 16v2' },
    { circle: [8, 13, 0.8] },
    { circle: [16, 13, 0.8] },
  ],
  gift: [
    { rect: [4, 9, 16, 11, 1] },
    { path: 'M12 9v11M4 13h16M12 9c-2-4-6-3-5 0M12 9c2-4 6-3 5 0' },
  ],
  plane: [{ path: 'm3 13 18-7-7 18-2-8z' }],
  coin: [
    { circle: [12, 12, 8] },
    { path: 'M12 7v10M9.5 9.5h3.5a1.5 1.5 0 0 1 0 3h-2a1.5 1.5 0 0 0 0 3H14' },
  ],
  picture: [
    { rect: [4, 4, 16, 16, 4] },
    { circle: [9.5, 9.5, 1.5] },
    { path: 'm20 16-4.5-4.5L7 20' },
  ],
  none: [{ circle: [12, 12, 8] }, { path: 'M6.5 17.5l11-11' }],
  upload: [{ path: 'M12 16V4M7 9l5-5 5 5M5 20h14' }],
  edit: [{ path: 'M4 20h4l10-10-4-4L4 16z' }],
  trash: [{ path: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13' }],
  signOut: [{ path: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10' }],
  swap: [{ path: 'M4 8h13l-3-3M20 16H7l3 3' }],
  flag: [{ path: 'M5 21V4M5 4h11l-2 4 2 4H5' }],
  forward: [{ path: 'M5 12h14M13 6l6 6-6 6' }],
  prices: [{ path: 'M4 19h16M6 15l4-5 3 3 5-7' }],
  lines: [{ path: 'M4 6h16M4 12h16M4 18h10' }],
  filters: [{ path: 'M4 6h16M7 12h10M10 18h4' }],
  target: [{ circle: [12, 12, 8] }, { circle: [12, 12, 3] }],
  categories: [
    { rect: [4, 4, 7, 7, 1.5] },
    { rect: [13, 4, 7, 7, 1.5] },
    { rect: [4, 13, 7, 7, 1.5] },
    { rect: [13, 13, 7, 7, 1.5] },
  ],
  inbox: [{ path: 'M4 13h4l2 3h4l2-3h4M4 13l2-8h12l2 8v6H4z' }],
  stack: [{ rect: [3, 8, 14, 10, 2] }, { path: 'M7 5h12a2 2 0 0 1 2 2v7' }],
  unassigned: [
    {
      path: 'M19.97 12.70A8 8 0 0 1 18.13 17.14M15.38 19.25A8 8 0 0 1 10.61 19.88M7.41 18.55A8 8 0 0 1 4.48 14.74M4.03 11.30A8 8 0 0 1 5.87 6.86M8.62 4.75A8 8 0 0 1 13.39 4.12M16.59 5.45A8 8 0 0 1 19.52 9.26',
    },
  ],
  clock: [{ circle: [12, 12, 9] }, { path: 'M12 7v5l3 2' }],
  calendar: [{ rect: [4, 5, 16, 15, 2] }, { path: 'M4 10h16M8 3v4M16 3v4' }],
  copy: [{ rect: [9, 9, 11, 11, 2] }, { path: 'M5 15V5a1 1 0 0 1 1-1h10' }],
  link: [
    { path: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1' },
    { path: 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1' },
  ],
  people: [
    { circle: [9, 8, 3.5] },
    { path: 'M3 20a6 6 0 0 1 12 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4a6 6 0 0 1 3 5.6' },
  ],
  join: [{ circle: [8, 15, 4] }, { path: 'm11 12 8-8M16 7l3 3' }],
  key: [{ circle: [8, 15, 4] }, { path: 'm11 12 9-9M17 6l3 3M15 8l2 2' }],
  sync: [
    { path: 'M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4' },
  ],
  play: [{ path: 'M8 5v14l11-7z' }],
  'caret-right': [{ path: 'm9 6 6 6-6 6' }],
  refresh: [
    { path: 'M4 12a8 8 0 0 1 14-5.3L20 9' },
    { path: 'M20 4v5h-5' },
    { path: 'M20 12a8 8 0 0 1-14 5.3L4 15' },
    { path: 'M4 20v-5h5' },
  ],
  webhook: [
    { path: 'M7 17a4 4 0 1 1 3.5-6' },
    { path: 'M12 7a4 4 0 1 1 5 5.5' },
    { path: 'M17 17h-7l3.5-6' },
  ],
  down: [{ path: 'M12 5v14M6 13l6 6 6-6' }],
  up: [{ path: 'M12 19V5M6 11l6-6 6 6' }],
  unmerge: [{ path: 'M12 20v-7M12 13 6 5M12 13l6-8M6 9V5h4M18 9V5h-4' }],
} as const satisfies Record<string, readonly Shape[]>;

export type IconName = keyof typeof Icons;
