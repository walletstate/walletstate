import type { Route, Routes } from '@angular/router';

import type { FolderKind } from '../../api/generated';
import { AccountsStore } from './account/accounts-store';
import { FOLDER_KIND, FoldersStore } from '../../core/folders/folders-store';

const tree = (path: string, kind: FolderKind): Route => ({
  path,
  providers: [{ provide: FOLDER_KIND, useValue: kind }, FoldersStore],
  loadComponent: () => import('./accounts-page').then((m) => m.AccountsPage),
});

const accounts = { label: $localize`:@@nav.accounts:Accounts`, link: '/accounts' };

/** «Рахунки»: the `Accounts` tree, and the page of any account (a category too; its back link leads to its tab). */
export const accountsRoutes: Routes = [
  {
    path: '',
    providers: [AccountsStore],
    children: [
      { ...tree('', 'Accounts'), pathMatch: 'full' },
      {
        path: ':accountId',
        title: $localize`:@@account.page:Account`,
        data: { back: accounts },
        loadComponent: () => import('./account-page/account-page').then((m) => m.AccountPage),
      },
    ],
  },
];

/** «Категорії»: tabs Доходи and Витрати, each with its folder tree and the categories in it. */
export const categoriesRoutes: Routes = [
  {
    path: '',
    providers: [AccountsStore],
    loadComponent: () => import('./categories-shell').then((m) => m.CategoriesShell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'income' },
      tree('income', 'Income'),
      tree('expenses', 'Expense'),
    ],
  },
];

/** «Об'єкти»: the tabs «Об'єкти» (the `Subjects` tree) and «Інструменти» (deposits and bonds), and the page of a subject. */
export const subjectsRoutes: Routes = [
  {
    path: '',
    loadComponent: () => import('./subject/subjects-shell').then((m) => m.SubjectsShell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./subject/subjects-page').then((m) => m.SubjectsPage),
      },
      {
        path: 'instruments',
        loadComponent: () => import('./subject/instruments-tab').then((m) => m.InstrumentsTab),
      },
      { path: 'deposits', pathMatch: 'full', redirectTo: 'instruments' },
    ],
  },
  {
    path: ':subjectId',
    title: $localize`:@@subject.page:Subject`,
    data: { back: { label: $localize`:@@subjects.tab:Subjects`, link: '/subjects' } },
    loadComponent: () => import('./subject/subject-page').then((m) => m.SubjectPage),
  },
];
