import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

/** Confirmation d'un paiement hors ligne : preuve et/ou référence (au moins l'une des deux). */
@Component({
  selector: 'app-payment-confirm-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="overlay" (click)="cancelled.emit()">
      <div class="dialog" role="dialog" aria-modal="true" aria-label="Confirmer le paiement" (click)="$event.stopPropagation()" (keydown.escape)="cancelled.emit()">
        <h2>Confirmer le paiement hors ligne</h2>
        <p class="sub">{{ subject() }}</p>
        <label>Preuve (lien ou description)<input #proofBox maxlength="2048" [value]="proof()" (input)="proof.set(proofBox.value)" /></label>
        <label>Référence du paiement<input #refBox maxlength="255" [value]="reference()" (input)="reference.set(refBox.value)" /></label>
        @if (touched() && !proof().trim() && !reference().trim()) { <p class="err" role="alert">Saisissez une preuve ou une référence.</p> }
        @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
        <div class="actions">
          <button type="button" (click)="cancelled.emit()" [disabled]="busy()">Annuler</button>
          <button type="button" class="primary" (click)="confirm()" [disabled]="busy()">{{ busy() ? 'En cours…' : 'Confirmer le paiement' }}</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .overlay{position:fixed;inset:0;background:rgba(15,10,40,.5);display:grid;place-items:center;z-index:1000;padding:16px}
    .dialog{background:#fff;color:#1E1B4B;border-radius:18px;padding:24px;width:100%;max-width:440px;box-shadow:0 20px 50px rgba(0,0,0,.25)}
    h2{margin:0 0 4px;font-size:18px}.sub{margin:0 0 14px;color:#6B7280;font-size:13px}
    label{display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:600;margin-bottom:10px}
    input{border:1.5px solid rgba(124,58,237,.2);border-radius:12px;padding:10px;font:inherit}
    .err{color:#DC2626;font-size:12px;margin:8px 0 0}.actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px}
    button{border:1.5px solid rgba(124,58,237,.2);border-radius:999px;padding:9px 18px;background:#fff;cursor:pointer;font-weight:600}
    button.primary{background:#6D28D9;border-color:#6D28D9;color:#fff}button:disabled{opacity:.6;cursor:not-allowed}
  `],
})
export class PaymentConfirmDialogComponent {
  readonly subject = input('');
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly confirmed = output<{ proof?: string; reference?: string }>();
  readonly cancelled = output<void>();

  readonly proof = signal('');
  readonly reference = signal('');
  readonly touched = signal(false);

  confirm(): void {
    this.touched.set(true);
    const proof = this.proof().trim();
    const reference = this.reference().trim();
    if (!proof && !reference) return;
    this.confirmed.emit({ ...(proof ? { proof } : {}), ...(reference ? { reference } : {}) });
  }
}
