import type { Routes } from '@angular/router';

import { HomePage } from './home-page';

/** `/home` opens the main dashboard, `/home/:dashboardId` another; leaving an edit with unsaved changes asks first. */
export const homeRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    component: HomePage,
    canDeactivate: [(page: HomePage) => page.confirmLeave()],
  },
  {
    path: ':dashboardId',
    component: HomePage,
    canDeactivate: [(page: HomePage) => page.confirmLeave()],
  },
];
