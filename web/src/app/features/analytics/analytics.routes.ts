import type { Routes } from '@angular/router';

/** «Аналітика»: the totals by category over a period, with a comparison. */
export const analyticsRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./analytics-page').then((m) => m.AnalyticsPage),
  },
];
