import type { IconName } from '../ui/icon/icons';

export interface Destination {
  readonly path: string;
  readonly label: string;
  readonly icon: IconName;
  /** Shown in the phone's bottom bar; the rest live in the user menu. */
  readonly onPhone: boolean;
}

export const destinations: readonly Destination[] = [
  { path: 'home', label: $localize`:@@nav.home:Home`, icon: 'home', onPhone: true },
  { path: 'entries', label: $localize`:@@nav.entries:Entries`, icon: 'entries', onPhone: true },
  { path: 'accounts', label: $localize`:@@nav.accounts:Accounts`, icon: 'accounts', onPhone: true },
  {
    path: 'categories',
    label: $localize`:@@nav.categories:Categories`,
    icon: 'categories',
    onPhone: false,
  },
  { path: 'subjects', label: $localize`:@@nav.subjects:Subjects`, icon: 'target', onPhone: false },
  { path: 'assets', label: $localize`:@@nav.assets:Assets`, icon: 'assets', onPhone: false },
  {
    path: 'analytics',
    label: $localize`:@@nav.analytics:Analytics`,
    icon: 'analytics',
    onPhone: true,
  },
  { path: 'imports', label: $localize`:@@nav.imports:Import`, icon: 'imports', onPhone: false },
  {
    path: 'settings',
    label: $localize`:@@nav.settings:Settings`,
    icon: 'settings',
    onPhone: false,
  },
];
