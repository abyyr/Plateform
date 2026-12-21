import { ChangeDetectionStrategy, Component, OnDestroy, output, signal } from '@angular/core';
import { validateAvatarFile } from '../../utils/avatar-validation';

/**
 * Sélection d'avatar : validation (type, taille) puis aperçu local avant enregistrement.
 * TODO(api) : l'API n'expose pas POST /uploads ; le fichier choisi est émis mais pas encore envoyé.
 */
@Component({
  selector: 'app-avatar-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="picker">
      @if (preview()) {
        <img [src]="preview()" alt="Aperçu de l'avatar" />
      }
      <label class="choose">
        Choisir une image
        <input type="file" accept="image/jpeg,image/png,image/webp" (change)="onFile($event)" hidden />
      </label>
      @if (preview()) {
        <button type="button" (click)="clear()">Retirer</button>
      }
    </div>
    @if (error()) {
      <p class="err" role="alert">{{ error() }}</p>
    }
    <p class="hint">JPEG, PNG ou WebP · 5 Mo maximum</p>
  `,
  styles: [`
    .picker{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
    img{width:64px;height:64px;border-radius:50%;object-fit:cover}
    .choose,button{border:1.5px solid var(--border);border-radius:999px;padding:8px 16px;background:#fff;cursor:pointer;font-size:12px;font-weight:600}
    .err{color:#DC2626;font-size:12px;margin:6px 0 0}
    .hint{color:var(--muted);font-size:11px;margin:6px 0 0}
  `],
})
export class AvatarPickerComponent implements OnDestroy {
  readonly fileChange = output<File | null>();
  readonly preview = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const problem = validateAvatarFile(file);
    if (problem) {
      this.error.set(problem);
      return;
    }
    this.error.set(null);
    this.revoke();
    this.preview.set(URL.createObjectURL(file));
    this.fileChange.emit(file);
  }

  clear(): void {
    this.revoke();
    this.preview.set(null);
    this.error.set(null);
    this.fileChange.emit(null);
  }

  ngOnDestroy(): void {
    this.revoke();
  }

  private revoke(): void {
    const url = this.preview();
    if (url) URL.revokeObjectURL(url);
  }
}
