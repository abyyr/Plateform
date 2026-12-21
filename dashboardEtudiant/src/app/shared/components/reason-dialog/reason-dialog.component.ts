import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

/** Modale demandant un motif obligatoire (rejet, dépublication). Affichée par le parent avec @if. */
@Component({
  selector: 'app-reason-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="overlay" (click)="cancelled.emit()">
      <div class="dialog" role="dialog" aria-modal="true" [attr.aria-label]="heading()" (click)="$event.stopPropagation()" (keydown.escape)="cancelled.emit()">
        <h2>{{ heading() }}</h2>
        <p class="sub">{{ subject() }}</p>
        <label>
          Motif (obligatoire)
          <textarea #box rows="4" maxlength="2000" [value]="reason()" (input)="reason.set(box.value)" autofocus></textarea>
        </label>
        @if (confirmationText()) {
          <label class="check"><input type="checkbox" [checked]="acknowledged()" (change)="acknowledged.set($any($event.target).checked)" /> {{ confirmationText() }}</label>
          @if (touched() && !acknowledged()) { <p class="err" role="alert">Confirmation requise.</p> }
        }
        @if (touched() && !reason().trim()) {
          <p class="err" role="alert">Le motif est obligatoire.</p>
        }
        @if (error()) {
          <p class="err" role="alert">{{ error() }}</p>
        }
        <div class="actions">
          <button type="button" (click)="cancelled.emit()" [disabled]="busy()">Annuler</button>
          <button type="button" class="danger" (click)="confirm()" [disabled]="busy()">{{ busy() ? 'En cours…' : confirmLabel() }}</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .overlay{position:fixed;inset:0;background:rgba(15,10,40,.5);display:grid;place-items:center;z-index:1000;padding:16px}
    .dialog{background:#fff;color:#1E1B4B;border-radius:18px;padding:24px;width:100%;max-width:440px;box-shadow:0 20px 50px rgba(0,0,0,.25)}
    h2{margin:0 0 4px;font-size:18px}.sub{margin:0 0 14px;color:#6B7280;font-size:13px}
    label{display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:600}
    textarea{border:1.5px solid rgba(124,58,237,.2);border-radius:12px;padding:10px;font:inherit;resize:vertical}
    .err{color:#DC2626;font-size:12px;margin:8px 0 0}
    .check{flex-direction:row;align-items:flex-start;gap:8px;margin-top:12px;font-weight:600}
    .actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px}
    button{border:1.5px solid rgba(124,58,237,.2);border-radius:999px;padding:9px 18px;background:#fff;cursor:pointer;font-weight:600}
    button.danger{background:#DC2626;border-color:#DC2626;color:#fff}
    button:disabled{opacity:.6;cursor:not-allowed}
  `],
})
export class ReasonDialogComponent {
  readonly heading = input.required<string>();
  readonly subject = input('');
  readonly confirmLabel = input('Confirmer');
  readonly busy = input(false);
  readonly error = input<string | null>(null);

  readonly confirmed = output<string>();
  readonly cancelled = output<void>();

  /** Si renseigné, une case à cocher explicite est exigée avant l'appel (ex. remboursement). */
  readonly confirmationText = input('');

  readonly reason = signal('');
  readonly touched = signal(false);
  readonly acknowledged = signal(false);

  confirm(): void {
    this.touched.set(true);
    const value = this.reason().trim();
    if (this.confirmationText() && !this.acknowledged()) return;
    if (value) this.confirmed.emit(value);
  }
}
