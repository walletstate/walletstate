import type { Routes } from '@angular/router';

const entries = { label: $localize`:@@nav.entries:Entries`, link: '/entries' };

/** «Операції»: the wallet's entries newest first, and the page of one entry. */
export const entriesRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: entries.label,
    loadComponent: () => import('./entries-page').then((m) => m.EntriesPage),
  },
  {
    path: 'unsorted',
    title: $localize`:@@unsorted.title:Unsorted`,
    data: { back: entries },
    loadComponent: () => import('./unsorted/unsorted-page').then((m) => m.UnsortedPage),
  },
  {
    path: ':entryId',
    title: $localize`:@@entry.page:Entry`,
    data: { back: entries },
    loadComponent: () => import('./entry-page').then((m) => m.EntryPage),
  },
];
