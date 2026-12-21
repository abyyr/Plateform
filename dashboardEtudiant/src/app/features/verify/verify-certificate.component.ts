import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CertificatesApi } from '../../data-access/certificates/certificates.api';
import { ApiError } from '../../data-access/models/api.model';
import { CertificateVerification } from '../../data-access/models/gamification.model';

/** Page PUBLIQUE de vérification d'un certificat (aucune authentification requise). */
@Component({
  selector: 'app-verify-certificate',
  standalone: true,
  imports: [DatePipe, DecimalPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card">
      <h1>Vérification de certificat</h1>
      @if (loading()) { <p aria-busy="true">Vérification en cours…</p> }
      @else if (certificate(); as c) {
        <p class="ok" role="status">✅ Certificat authentique</p>
        <dl>
          <dt>Titulaire</dt><dd>{{ c.studentName }}</dd>
          <dt>Formation</dt><dd>{{ c.courseTitle }}</dd>
          <dt>Score</dt><dd>{{ c.score | number:'1.0-1' }}%</dd>
          <dt>Délivré le</dt><dd>{{ c.issuedAt | date:'dd/MM/yyyy' }}</dd>
          <dt>Code</dt><dd class="code">{{ c.verificationCode }}</dd>
        </dl>
      } @else {
        <p class="ko" role="alert">{{ error() }}</p>
      }
      <a routerLink="/login">Aller à la connexion</a>
    </div>
  `,
  styles: [`
    :host{display:block;width:100%;max-width:460px}
    .card{background:#fff;border:1.5px solid var(--border);border-radius:var(--rm,16px);padding:32px 28px;box-shadow:var(--sh)}
    h1{font-family:'Poppins';font-size:20px;margin:0 0 14px}
    .ok{background:#DCFCE7;color:#166534;border-radius:12px;padding:10px 14px}.ko{background:#FEE2E2;color:#B91C1C;border-radius:12px;padding:10px 14px}
    dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:14px}dt{color:var(--muted)}dd{margin:0;font-weight:600}.code{font-family:monospace;word-break:break-all}
    a{color:var(--v);font-size:13px}
  `],
})
export class VerifyCertificateComponent implements OnInit {
  private readonly api = inject(CertificatesApi);
  private readonly code = inject(ActivatedRoute).snapshot.paramMap.get('code') ?? '';

  readonly loading = signal(true);
  readonly certificate = signal<CertificateVerification | null>(null);
  readonly error = signal<string>('');

  ngOnInit(): void {
    this.api.verify(this.code).subscribe({
      next: c => {
        this.certificate.set(c);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.error.set(err.status === 404 ? 'Certificat introuvable ou révoqué : ce code n’est pas valide.' : err.message);
        this.loading.set(false);
      },
    });
  }
}
