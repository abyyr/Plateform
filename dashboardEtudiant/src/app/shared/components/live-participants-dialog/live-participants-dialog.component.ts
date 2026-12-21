import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, OnInit, output, signal } from '@angular/core';
import { liveErrorMessage } from '../../../core/utils/live';
import { saveBlob } from '../../../core/utils/files';
import { ApiError } from '../../../data-access/models/api.model';
import { LiveSession, LiveSessionParticipant } from '../../../data-access/models/live-session.model';
import { LiveSessionService } from '../../../data-access/live-sessions/live-session.service';

/** Présence d'une session live (formateur propriétaire et admin) + export CSV. */
@Component({
  selector: 'app-live-participants-dialog',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="overlay" (click)="closed.emit()">
      <div class="dialog" role="dialog" aria-modal="true" aria-label="Présence" (click)="$event.stopPropagation()" (keydown.escape)="closed.emit()">
        <h2>Présence — {{ session().title }}</h2>
        <p class="muted">{{ total() }} entrée(s) de connexion (une même personne peut apparaître plusieurs fois en cas de reconnexion).</p>
        @if (loading()) { <p aria-busy="true">Chargement…</p> }
        @else if (error()) { <p class="err" role="alert">{{ error() }}</p> }
        @else if (items().length === 0) { <p class="muted">Aucun participant pour l'instant.</p> }
        @else {
          <div class="wrap"><table><thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Arrivée</th><th>Départ</th><th>Durée</th></tr></thead><tbody>
            @for (p of items(); track p.id) {<tr><td>{{ p.user.name }}</td><td>{{ p.user.email }}</td><td>{{ p.role === 'host' ? 'Formateur' : 'Participant' }}</td><td>{{ p.joinedAt | date:'dd/MM HH:mm' }}</td><td>{{ p.leftAt ? (p.leftAt | date:'dd/MM HH:mm') : 'en ligne' }}</td><td>{{ p.durationMinutes !== null ? p.durationMinutes + ' min' : '—' }}</td></tr>}
          </tbody></table></div>
          <div class="pager"><button type="button" [disabled]="page()<=1" (click)="go(page()-1)">←</button><span>Page {{ page() }} / {{ pages() || 1 }}</span><button type="button" [disabled]="page()>=pages()" (click)="go(page()+1)">→</button></div>
        }
        @if (notice()) { <p class="err" role="alert">{{ notice() }}</p> }
        <div class="actions"><button type="button" [disabled]="exporting()" (click)="exportCsv()">{{ exporting() ? 'Export…' : '⬇ Exporter la présence (CSV)' }}</button><button type="button" (click)="closed.emit()">Fermer</button></div>
      </div>
    </div>
  `,
  styles: [`
    .overlay{position:fixed;inset:0;background:rgba(15,10,40,.5);display:grid;place-items:center;z-index:1000;padding:16px}
    .dialog{background:#fff;color:#1E1B4B;border-radius:18px;padding:24px;width:100%;max-width:760px;max-height:88vh;overflow:auto;box-shadow:0 20px 50px rgba(0,0,0,.25)}
    h2{margin:0 0 4px;font-size:18px}.muted{color:#6B7280;font-size:13px}.err{background:#FEE2E2;color:#B91C1C;border-radius:12px;padding:10px 14px;font-size:13px}
    .wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid rgba(124,58,237,.12)}
    .pager{display:flex;justify-content:center;align-items:center;gap:14px;padding:10px;font-size:13px}.pager button,.actions button{border:1.5px solid rgba(124,58,237,.2);border-radius:999px;padding:7px 16px;background:#fff;cursor:pointer;font-weight:600}
    .actions{display:flex;justify-content:flex-end;gap:10px;margin-top:12px}button:disabled{opacity:.5;cursor:not-allowed}
  `],
})
export class LiveParticipantsDialogComponent implements OnInit {
  private readonly service = inject(LiveSessionService);

  readonly session = input.required<LiveSession>();
  readonly closed = output<void>();

  readonly items = signal<LiveSessionParticipant[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pages = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly exporting = signal(false);
  readonly notice = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  go(page: number): void {
    if (page < 1 || page > this.pages()) return;
    this.page.set(page);
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service.participants(this.session().id, this.page(), 20).subscribe({
      next: res => {
        this.items.set(res.items);
        this.total.set(res.total);
        this.pages.set(res.totalPages);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.error.set(liveErrorMessage(err));
        this.loading.set(false);
      },
    });
  }

  exportCsv(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.notice.set(null);
    this.service.exportAttendance(this.session().id).subscribe({
      next: ({ blob, filename }) => {
        saveBlob(blob, filename ?? `presence-${this.session().id}.csv`);
        this.exporting.set(false);
      },
      error: (err: ApiError) => {
        this.notice.set(liveErrorMessage(err));
        this.exporting.set(false);
      },
    });
  }
}
