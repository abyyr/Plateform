import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { isImageIcon, ruleLabel } from '../../../core/utils/badge-rules';
import { fallbackCertificateName, saveBlob, shareVerificationLink } from '../../../core/utils/files';
import { toAmount } from '../../../core/utils/money';
import { BadgesApi } from '../../../data-access/badges/badges.api';
import { CertificatesApi } from '../../../data-access/certificates/certificates.api';
import { DashboardApi } from '../../../data-access/dashboard/dashboard.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Badge, Certificate, StudentBadge, XpGoal } from '../../../data-access/models/gamification.model';

@Component({
  selector: 'app-badges',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  templateUrl: './badges.component.html',
  styleUrl: './badges.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BadgesComponent implements OnInit {
  private readonly badgesApi = inject(BadgesApi);
  private readonly certificatesApi = inject(CertificatesApi);
  private readonly dashboardApi = inject(DashboardApi);

  readonly ruleLabel = ruleLabel;
  readonly isImageIcon = isImageIcon;
  readonly toNumber = toAmount;
  readonly tones = ['yel', 'peach', 'sky', 'vxl'];

  readonly tab = signal<'badges' | 'certs'>('badges');

  // ── Badges : obtenus = StudentBadge (API) ; verrouillés = catalogue moins obtenus ──
  readonly catalogue = signal<Badge[]>([]);
  readonly mine = signal<StudentBadge[]>([]);
  readonly xpGoal = signal<XpGoal | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly locked = computed(() => {
    const obtained = new Set(this.mine().map(m => m.badgeId));
    return this.catalogue().filter(b => !obtained.has(b.id));
  });
  readonly selected = signal<{ badge: Badge; awardedAt: string | null } | null>(null);

  // ── Certificats ──
  readonly certificates = signal<Certificate[]>([]);
  readonly certPage = signal(1);
  readonly certPages = signal(0);
  readonly certLoading = signal(true);
  readonly certError = signal<string | null>(null);
  readonly downloadingId = signal<string | null>(null);
  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);

  ngOnInit(): void {
    this.loadBadges();
    this.loadCertificates();
  }

  loadBadges(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      catalogue: this.badgesApi.list({ pageSize: 100 }),
      mine: this.badgesApi.mine(),
    }).subscribe({
      next: ({ catalogue, mine }) => {
        this.catalogue.set(catalogue.items);
        this.mine.set(mine);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.error.set(err.message);
        this.loading.set(false);
      },
    });
    // Niveau et XP : valeurs de l'API, jamais recalculées dans Angular. Une erreur n'empêche pas d'afficher les badges.
    this.dashboardApi.studentXpGoal().subscribe({ next: g => this.xpGoal.set(g), error: () => this.xpGoal.set(null) });
  }

  loadCertificates(): void {
    this.certLoading.set(true);
    this.certError.set(null);
    this.certificatesApi.list({ page: this.certPage(), pageSize: 10 }).subscribe({
      next: res => {
        this.certificates.set(res.items);
        this.certPages.set(res.totalPages);
        this.certLoading.set(false);
      },
      error: (err: ApiError) => {
        this.certError.set(err.message);
        this.certLoading.set(false);
      },
    });
  }
  goToCertPage(page: number): void {
    if (page < 1 || page > this.certPages()) return;
    this.certPage.set(page);
    this.loadCertificates();
  }

  openObtained(sb: StudentBadge): void {
    this.selected.set({ badge: sb.badge, awardedAt: sb.awardedAt });
  }
  openLocked(badge: Badge): void {
    this.selected.set({ badge, awardedAt: null });
  }

  download(c: Certificate): void {
    if (this.downloadingId()) return;
    this.downloadingId.set(c.id);
    this.notice.set(null);
    this.certificatesApi.download(c.id).subscribe({
      next: ({ blob, filename }) => {
        saveBlob(blob, filename ?? fallbackCertificateName(c.course?.title));
        this.downloadingId.set(null);
        // Le compteur de téléchargements est incrémenté par l'API : on le relit depuis le serveur.
        this.loadCertificates();
      },
      error: (err: ApiError) => {
        this.downloadingId.set(null);
        this.notice.set({ kind: 'err', text: err.status === 409 ? 'Ce certificat a été révoqué : téléchargement impossible.' : err.message });
      },
    });
  }

  async share(c: Certificate): Promise<void> {
    const result = await shareVerificationLink(c.verificationCode, `Certificat — ${c.course?.title ?? ''}`);
    this.notice.set(
      result === 'copied'
        ? { kind: 'ok', text: 'Lien de vérification copié dans le presse-papiers.' }
        : result === 'failed'
          ? { kind: 'err', text: 'Impossible de partager le lien.' }
          : { kind: 'ok', text: 'Lien de vérification partagé.' },
    );
  }
}
