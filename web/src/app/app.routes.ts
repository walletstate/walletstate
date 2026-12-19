import { inject } from '@angular/core';
import type { Routes } from '@angular/router';

import { adminGuard, authGuard, guestGuard, walletGuard } from './core/auth/auth-guard';
import { SignInPath } from './core/auth/sign-in-redirect';
import { FOLDER_KIND, FoldersStore } from './core/folders/folders-store';
import { Wallets } from './core/wallet/wallets';
import { destinations } from './shell/destinations';
import { AdminShell } from './shell/admin-shell';
import { Shell } from './shell/shell';

// Feature routes replace the placeholders as features land (`loadChildren: () => import('./features/…')`).
const placeholder = () => import('./shell/placeholder-page').then((m) => m.PlaceholderPage);

/** Destinations with their own feature routes; the others show the placeholder. */
const built = [
  'home',
  'accounts',
  'categories',
  'subjects',
  'assets',
  'entries',
  'analytics',
  'imports',
  'settings',
];

export const routes: Routes = [
  {
    path: SignInPath,
    canMatch: [guestGuard],
    title: $localize`:@@signIn.heading:Sign in`,
    loadComponent: () => import('./features/auth/sign-in-page').then((m) => m.SignInPage),
  },
  {
    path: 'register',
    canMatch: [guestGuard],
    title: $localize`:@@register.heading:Registration`,
    loadComponent: () => import('./features/auth/register-page').then((m) => m.RegisterPage),
  },
  {
    path: 'welcome',
    canMatch: [authGuard],
    title: $localize`:@@welcome.heading:Create your first wallet`,
    loadComponent: () => import('./features/wallets/welcome-page').then((m) => m.WelcomePage),
  },
  {
    path: 'join',
    canMatch: [authGuard],
    title: $localize`:@@join.heading:Join a wallet`,
    loadComponent: () => import('./features/wallets/join-page').then((m) => m.JoinPage),
  },
  {
    path: 'admin',
    component: AdminShell,
    canMatch: [authGuard, adminGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'assets' },
      {
        path: 'assets',
        title: $localize`:@@admin.globalAssets:Global assets`,
        loadComponent: () =>
          import('./features/admin/global-assets-page').then((m) => m.GlobalAssetsPage),
      },
      {
        path: 'prices',
        title: $localize`:@@admin.marketPrices:Market prices`,
        loadComponent: () =>
          import('./features/admin/market-prices-page').then((m) => m.MarketPricesPage),
      },
      {
        path: 'users',
        title: $localize`:@@admin.users:Users`,
        loadComponent: () => import('./features/admin/users-page').then((m) => m.UsersPage),
      },
      {
        path: 'price-jobs',
        title: $localize`:@@admin.priceJobs:Price sources`,
        loadComponent: () =>
          import('./features/admin/price-jobs-page').then((m) => m.PriceJobsPage),
      },
      {
        path: 'price-jobs/:job',
        title: $localize`:@@admin.priceJob:Price job`,
        data: {
          back: { label: $localize`:@@admin.priceJobs:Price sources`, link: '/admin/price-jobs' },
        },
        loadComponent: () => import('./features/admin/price-job-page').then((m) => m.PriceJobPage),
      },
      {
        path: 'icons',
        title: $localize`:@@admin.icons:Icons`,
        loadComponent: () =>
          import('./features/admin/global-icons-page').then((m) => m.GlobalIconsPage),
      },
      {
        path: 'assets/:assetId',
        title: $localize`:@@admin.globalAsset:Global asset`,
        loadComponent: () =>
          import('./features/admin/global-asset-page').then((m) => m.GlobalAssetPage),
      },
    ],
  },
  {
    // The profile belongs to the user, not to a wallet: the shell without the wallet guard.
    path: 'profile',
    component: Shell,
    canMatch: [authGuard],
    canActivate: [
      async () => {
        await inject(Wallets).ensureCurrent();
        return true;
      },
    ],
    children: [
      {
        path: '',
        title: $localize`:@@profile.heading:Profile`,
        loadComponent: () => import('./features/profile/profile-page').then((m) => m.ProfilePage),
      },
    ],
  },
  {
    path: '',
    component: Shell,
    canMatch: [authGuard],
    canActivate: [walletGuard],
    runGuardsAndResolvers: 'always',
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'home' },
      {
        path: 'home',
        title: $localize`:@@nav.home:Home`,
        loadChildren: () => import('./features/home/home.routes').then((m) => m.homeRoutes),
      },
      {
        path: 'accounts',
        title: $localize`:@@nav.accounts:Accounts`,
        loadChildren: () =>
          import('./features/accounts/accounts.routes').then((m) => m.accountsRoutes),
      },
      {
        path: 'entries',
        loadChildren: () =>
          import('./features/entries/entries.routes').then((m) => m.entriesRoutes),
      },
      {
        path: 'categories',
        title: $localize`:@@nav.categories:Categories`,
        loadChildren: () =>
          import('./features/accounts/accounts.routes').then((m) => m.categoriesRoutes),
      },
      {
        path: 'subjects',
        title: $localize`:@@nav.subjects:Subjects`,
        loadChildren: () =>
          import('./features/accounts/accounts.routes').then((m) => m.subjectsRoutes),
      },
      {
        path: 'assets',
        loadChildren: () => import('./features/assets/assets.routes').then((m) => m.assetsRoutes),
      },
      {
        path: 'analytics',
        title: $localize`:@@nav.analytics:Analytics`,
        loadChildren: () =>
          import('./features/analytics/analytics.routes').then((m) => m.analyticsRoutes),
      },
      {
        path: 'imports',
        loadChildren: () =>
          import('./features/imports/imports.routes').then((m) => m.importsRoutes),
      },
      ...destinations
        .filter((d) => !built.includes(d.path))
        .map((d) => ({ path: d.path, title: d.label, loadComponent: placeholder })),
      {
        path: 'settings',
        title: $localize`:@@nav.settings:Settings`,
        providers: [{ provide: FOLDER_KIND, useValue: 'Assets' }, FoldersStore],
        loadComponent: () =>
          import('./features/settings/settings-page').then((m) => m.SettingsPage),
      },
      {
        path: '**',
        title: $localize`:@@notFound.heading:Page not found`,
        loadComponent: () => import('./shell/not-found-page').then((m) => m.NotFoundPage),
      },
    ],
  },
  {
    path: '**',
    redirectTo: SignInPath,
  },
];
