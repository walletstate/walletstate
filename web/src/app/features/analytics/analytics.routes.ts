import type { Routes } from '@angular/router';

/** «Аналітика»: the tabs «Доходи й витрати» (the totals by category with a chart) and «Чиста вартість». */
export const analyticsRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./analytics-page').then((m) => m.AnalyticsPage),
  },
  {
    path: 'net-worth',
    loadComponent: () => import('./net-worth-page').then((m) => m.NetWorthPage),
  },
];
