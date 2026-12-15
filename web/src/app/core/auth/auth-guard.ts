import { inject } from '@angular/core';
import { type CanActivateFn, type CanMatchFn, Router } from '@angular/router';

import { Wallets } from '../wallet/wallets';
import { SessionStore } from './session';
import { SignInPath, safeReturn } from './sign-in-redirect';

/** Protected routes: signed-out visitors go to sign-in with the page as return target. */
export const authGuard: CanMatchFn = async () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  const target = router.currentNavigation()?.extractedUrl.toString() ?? '/';
  if (await session.load()) return true;
  return router.createUrlTree([`/${SignInPath}`], { queryParams: { return: safeReturn(target) } });
};

/** Sign-in and registration: a signed-in user goes on to the app. */
export const guestGuard: CanMatchFn = async () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  return (await session.load()) ? router.createUrlTree(['/home']) : true;
};

/** Administration: anyone who is not an administrator goes home. Runs after `authGuard`. */
export const adminGuard: CanMatchFn = async () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  await session.load();
  return session.isAdmin() ? true : router.createUrlTree(['/home']);
};

/** The shell needs a current wallet: the last used or the first, or the first-wallet screen. */
export const walletGuard: CanActivateFn = async () => {
  const wallets = inject(Wallets);
  const router = inject(Router);
  return (await wallets.ensureCurrent()) === 'ok' ? true : router.createUrlTree(['/welcome']);
};
