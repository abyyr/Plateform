import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, filter, Observable, of, Subject, switchMap, tap } from 'rxjs';

export interface PickerItem {
  id: string;
  label: string;
  sub?: string;
}

/** Sélection d'une entité via une recherche serveur (debounce 300 ms, requête précédente annulée). */
@Component({
  selector: 'app-search-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (selected(); as s) {
      <div class="chosen"><span><strong>{{ s.label }}</strong>@if (s.sub) {<small>{{ s.sub }}</small>}</span><button type="button" (click)="clear()">Changer</button></div>
    } @else {
      <input class="field" type="search" [placeholder]="placeholder()" [value]="query()" (input)="onInput($any($event.target).value)" autocomplete="off" />
      @if (loading()) { <small class="muted">Recherche…</small> }
      @else if (failed()) { <small class="err">Recherche indisponible.</small> }
      @else if (query().trim().length >= 2 && results().length === 0) { <small class="muted">Aucun résultat.</small> }
      @if (results().length > 0) {
        <ul role="listbox">@for (r of results(); track r.id) {<li role="option"><button type="button" (click)="pick(r)"><strong>{{ r.label }}</strong>@if (r.sub) {<small>{{ r.sub }}</small>}</button></li>}</ul>
      }
    }
  `,
  styles: [`
    :host{display:block}
    .field{width:100%;border:1.5px solid rgba(109,40,217,.2);border-radius:12px;padding:10px;font:inherit;box-sizing:border-box}
    ul{list-style:none;margin:6px 0 0;padding:0;border:1.5px solid rgba(109,40,217,.15);border-radius:12px;max-height:180px;overflow:auto;background:#fff}
    li button{display:flex;flex-direction:column;align-items:flex-start;width:100%;border:0;background:transparent;padding:8px 12px;cursor:pointer;text-align:left}
    li button:hover{background:rgba(109,40,217,.08)}
    small{color:#6B7280;font-size:11px}.err{color:#DC2626}.muted{display:block;margin-top:4px}
    .chosen{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1.5px solid rgba(109,40,217,.2);border-radius:12px;padding:8px 12px}
    .chosen span{display:flex;flex-direction:column}.chosen button{border:0;background:none;color:#6D28D9;cursor:pointer;font-weight:600}
  `],
})
export class SearchPickerComponent implements OnInit {
  readonly placeholder = input('Rechercher…');
  readonly fetch = input.required<(query: string) => Observable<PickerItem[]>>();
  readonly picked = output<PickerItem | null>();

  readonly query = signal('');
  readonly results = signal<PickerItem[]>([]);
  readonly selected = signal<PickerItem | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);

  private readonly query$ = new Subject<string>();
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.query$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        tap(q => {
          this.failed.set(false);
          if (q.length < 2) this.results.set([]);
        }),
        filter(q => q.length >= 2),
        tap(() => this.loading.set(true)),
        switchMap(q =>
          this.fetch()(q).pipe(
            catchError(() => {
              this.failed.set(true);
              return of([] as PickerItem[]);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(items => {
        this.results.set(items);
        this.loading.set(false);
      });
  }

  onInput(value: string): void {
    this.query.set(value);
    this.query$.next(value.trim());
  }

  pick(item: PickerItem): void {
    this.selected.set(item);
    this.results.set([]);
    this.picked.emit(item);
  }

  clear(): void {
    this.selected.set(null);
    this.query.set('');
    this.picked.emit(null);
  }
}
