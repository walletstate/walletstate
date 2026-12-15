import type { Routes } from '@angular/router';

import { FOLDER_KIND, FoldersStore } from '../../core/folders/folders-store';

const assets = { label: $localize`:@@nav.assets:Assets`, link: '/assets' };

/** «Активи»: the wallet's assets in their folders, and the detail page of an asset; both read the `Assets` folders. */
export const assetsRoutes: Routes = [
  {
    path: '',
    providers: [{ provide: FOLDER_KIND, useValue: 'Assets' }, FoldersStore],
    children: [
      {
        path: '',
        title: assets.label,
        loadComponent: () => import('./assets-page').then((m) => m.AssetsPage),
      },
      {
        path: ':assetId',
        title: $localize`:@@asset.heading:Asset`,
        data: { back: assets },
        loadComponent: () => import('./asset-detail-page').then((m) => m.AssetDetailPage),
      },
    ],
  },
];
