import { Injectable, computed, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type RouterStateSnapshot, TitleStrategy } from '@angular/router';

/** The way back shown in the top bar of a sub-page: «‹ Settings» on wide screens, an arrow on phones. */
export interface BackLink {
  readonly label: string;
  readonly link: string;
  /** Query parameters of the page it leads to (the date «Рахунки» was on). */
  readonly query?: Readonly<Record<string, string>>;
}

/** Route titles shown in the top bar and the browser tab; a page may replace its title or add a back link. */
@Injectable({ providedIn: 'root' })
export class PageTitle extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly routeTitle = signal('');
  private readonly own = signal<string | null>(null);

  readonly current = computed(() => this.own() ?? this.routeTitle());
  /** From the deepest route's `data: { back }`. */
  readonly back = signal<BackLink | null>(null);
  /** The destination a page belongs to when its URL says another (a category page lives under accounts). */
  readonly section = signal<string | null>(null);
  /** Counts finished navigations: a page that set its own title sets it again after one. */
  readonly navigations = signal(0);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.own.set(null);
    this.back.set(backOf(snapshot));
    this.section.set(null);
    this.routeTitle.set(this.buildTitle(snapshot) ?? '');
    this.apply();
    this.navigations.update((n) => n + 1);
  }

  /** A page whose title is known only after loading (an asset's name). */
  set(title: string): void {
    this.own.set(title);
    this.apply();
  }

  private apply(): void {
    const page = this.current();
    this.title.setTitle(page ? `${page} — WalletState` : 'WalletState');
  }
}

function backOf(snapshot: RouterStateSnapshot): BackLink | null {
  let route = snapshot.root;
  while (route.firstChild) route = route.firstChild;
  return (route.data['back'] as BackLink | undefined) ?? null;
}
