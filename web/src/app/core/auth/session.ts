import { Injectable, computed, inject, signal } from '@angular/core';

import {
  AuthApi,
  type AuthOptions,
  type Register,
  type RegisterError,
  type ChangePassword,
  type ChangePasswordError,
  type Session,
  type SignIn,
  type SignInError,
  type UpdateProfile,
  type UpdateProfileError,
  type User,
  UsersApi,
  type WalletId,
} from '../../api/generated';
import { type ApiResult, request } from '../http/api-result';

/** The signed-in user and the wallet the session carries; loaded once, then kept in sync. */
@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly api = inject(AuthApi);
  private readonly users = inject(UsersApi);
  private loading: Promise<Session | null> | null = null;

  readonly session = signal<Session | null>(null);
  readonly options = signal<AuthOptions | null>(null);
  readonly user = computed(() => this.session()?.user ?? null);
  /** Decides what is shown only; the server checks the role on every admin request. */
  readonly isAdmin = computed(() => this.user()?.role === 'Admin');

  /** The current session, asking the server once; null when signed out. */
  load(): Promise<Session | null> {
    this.loading ??= request(this.api.getSession()).then((r) => {
      const session = r.ok ? r.value : null;
      this.session.set(session);
      return session;
    });
    return this.loading;
  }

  async loadOptions(): Promise<AuthOptions | null> {
    if (this.options()) return this.options();
    const r = await request(this.api.getAuthOptions());
    if (r.ok) this.options.set(r.value);
    return r.ok ? r.value : null;
  }

  async signIn(body: SignIn): Promise<ApiResult<Session, SignInError>> {
    const r = await request(this.api.signIn(body));
    if (r.ok) this.accept(r.value);
    return r;
  }

  async register(body: Register): Promise<ApiResult<Session, RegisterError>> {
    const r = await request(this.api.register(body));
    if (r.ok) this.accept(r.value);
    return r;
  }

  async signOut(): Promise<void> {
    await request(this.api.signOut());
    this.ended();
  }

  /** The server entered a wallet for this session (create or enter). */
  enteredWallet(walletId: WalletId): void {
    this.session.update((s) => (s ? { ...s, walletId } : s));
  }

  /** Saves the own name and username; the menu shows them at once. */
  async updateProfile(body: UpdateProfile): Promise<ApiResult<User, UpdateProfileError>> {
    const r = await request(this.users.updateProfile(body));
    if (r.ok) this.updateUser(r.value);
    return r;
  }

  /** Changes the own password; the server keeps this device signed in with a new cookie. */
  changePassword(body: ChangePassword): Promise<ApiResult<void, ChangePasswordError>> {
    return request(this.users.changePassword(body));
  }

  /** The signed-in user changed their own profile: the menu shows the saved name at once. */
  updateUser(user: User): void {
    this.session.update((s) => (s ? { ...s, user } : s));
  }

  /** Reads the session from the server again, e.g. after the role changed. */
  async refresh(): Promise<Session | null> {
    const r = await request(this.api.getSession());
    if (r.ok) this.accept(r.value);
    return r.ok ? r.value : null;
  }

  /** The session is over (sign-out or an expired token). */
  ended(): void {
    this.session.set(null);
    this.loading = Promise.resolve(null);
  }

  private accept(session: Session): void {
    this.session.set(session);
    this.loading = Promise.resolve(session);
  }
}
