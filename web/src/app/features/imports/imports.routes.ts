import type { Routes } from '@angular/router';

import { FOLDER_KIND, FoldersStore } from '../../core/folders/folders-store';
import { ImportsStore } from './imports-store';

const sources = { label: $localize`:@@imports.backSources:Import · Sources`, link: '/imports' };
const mappers = {
  label: $localize`:@@imports.backMappers:Import · Mappers`,
  link: '/imports/mappers',
};
const lookups = {
  label: $localize`:@@imports.backLookups:Import · Lookups`,
  link: '/imports/lookups',
};

/** «Імпорт»: the lists of sources, mappers and lookups (tabs) and the editor of each. The wallet assets pickers read the `Assets` folders. */
export const importsRoutes: Routes = [
  {
    path: '',
    providers: [{ provide: FOLDER_KIND, useValue: 'Assets' }, FoldersStore, ImportsStore],
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: $localize`:@@nav.imports:Import`,
        data: { tab: 'sources' },
        loadComponent: () => import('./imports-page').then((m) => m.ImportsPage),
      },
      {
        path: 'mappers',
        pathMatch: 'full',
        title: $localize`:@@nav.imports:Import`,
        data: { tab: 'mappers' },
        loadComponent: () => import('./imports-page').then((m) => m.ImportsPage),
      },
      {
        path: 'lookups',
        pathMatch: 'full',
        title: $localize`:@@nav.imports:Import`,
        data: { tab: 'lookups' },
        loadComponent: () => import('./imports-page').then((m) => m.ImportsPage),
      },
      {
        path: 'lookups/new',
        title: $localize`:@@lookup.newHeading:New lookup`,
        data: { back: lookups },
        loadComponent: () => import('./lookup-page').then((m) => m.LookupPage),
      },
      {
        path: 'lookups/:lookupId',
        title: $localize`:@@lookup.heading:Lookup`,
        data: { back: lookups },
        loadComponent: () => import('./lookup-page').then((m) => m.LookupPage),
      },
      {
        path: 'sources/new',
        title: $localize`:@@source.newHeading:New source`,
        data: { back: sources },
        loadComponent: () => import('./source-page').then((m) => m.SourcePage),
      },
      {
        path: 'sources/:sourceId',
        title: $localize`:@@source.heading:Source`,
        data: { back: sources },
        loadComponent: () => import('./source-page').then((m) => m.SourcePage),
      },
      {
        path: 'mappers/new',
        title: $localize`:@@mapper.newHeading:New mapper`,
        data: { back: mappers },
        loadComponent: () => import('./mapper-page').then((m) => m.MapperPage),
      },
      {
        path: 'mappers/:mapperId',
        title: $localize`:@@mapper.heading:Mapper`,
        data: { back: mappers },
        loadComponent: () => import('./mapper-page').then((m) => m.MapperPage),
      },
    ],
  },
];
