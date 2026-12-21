import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, EMPTY, map, Subject, switchMap, tap } from 'rxjs';
import { BADGE_RULE_TYPES, isImageIcon, ruleLabel } from '../../../core/utils/badge-rules';
import { fallbackCertificateName, saveBlob } from '../../../core/utils/files';
import { toAmount } from '../../../core/utils/money';
import { BadgesApi } from '../../../data-access/badges/badges.api';
import { CertificatesApi } from '../../../data-access/certificates/certificates.api';
import { ApiError } from '../../../data-access/models/api.model';
import { Badge, BadgeRequest, BadgeRuleType, Certificate, CertificateConfig } from '../../../data-access/models/gamification.model';
import { UsersApi } from '../../../data-access/users/users.api';
import { PickerItem, SearchPickerComponent } from '../../../shared/components/search-picker/search-picker.component';

interface BadgeDraft {
  id: string | null;
  name: string;
  description: string;
  icon: string;
  xpReward: number;
  ruleType: BadgeRuleType;
  ruleValue: number;
  isLocked: boolean;
}
interface ConfigDraft { organism: string; subtitle: string; signatory: string; logoUrl: string; qrEnabled: boolean }

@Component({
  selector: 'app-badges',
  standalone: true,
  imports: [DecimalPipe, SearchPickerComponent],
  templateUrl: './badges.component.html',
  styleUrl: './badges.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BadgesComponent implements OnInit {
  private readonly badgesApi = inject(BadgesApi);
  private readonly certificatesApi = inject(CertificatesApi);
  private readonly usersApi = inject(UsersApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly ruleTypes = BADGE_RULE_TYPES;
  readonly ruleLabel = ruleLabel;
  readonly isImageIcon = isImageIcon;
  readonly toNumber = toAmount;

  readonly notice = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // ── Badges ──
  readonly badges = signal<Badge[]>([]);
  readonly badgesTotal = signal<number | null>(null);
  readonly badgesLoading = signal(true);
  readonly badgesError = signal<string | null>(null);
  readonly search = signal('');
  private readonly load$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  readonly draft = signal<BadgeDraft | null>(null);
  readonly draftBusy = signal(false);
  readonly draftErrors = signal<string[]>([]);
  readonly confirmDelete = signal(false);
  readonly awardStudent = signal<PickerItem | null>(null);
  readonly awardMessage = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly fetchStudents = (q: string) =>
    this.usersApi.list({ role: 'student', search: q, pageSize: 8 }).pipe(map(r => r.items.map(u => ({ id: u.id, label: u.name, sub: u.email }))));

  // ── Certificats ──
  readonly certificates = signal<Certificate[]>([]);
  readonly certTotal = signal<number | null>(null);
  readonly certPage = signal(1);
  readonly certPages = signal(0);
  readonly certLoading = signal(true);
  readonly certError = signal<string | null>(null);
  readonly downloadingId = signal<string | null>(null);
  readonly resendTarget = signal<Certificate | null>(null);
  readonly resendEmail = signal('');
  readonly resendBusy = signal(false);
  readonly resendError = signal<string | null>(null);

  // ── Configuration du certificat ──
  readonly config = signal<CertificateConfig | null>(null);
  readonly configError = signal<string | null>(null);
  readonly configDraft = signal<ConfigDraft | null>(null);
  readonly configBusy = signal(false);
  readonly configErrors = signal<string[]>([]);

  ngOnInit(): void {
    this.load$
      .pipe(
        tap(() => {
          this.badgesLoading.set(true);
          this.badgesError.set(null);
        }),
        switchMap(() =>
          this.badgesApi.list({ pageSize: 100, ...(this.search() ? { search: this.search() } : {}) }).pipe(
            catchError((err: ApiError) => {
              this.badgesError.set(err.message);
              this.badgesLoading.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(res => {
        this.badges.set(res.items);
        if (!this.search()) this.badgesTotal.set(res.total);
        this.badgesLoading.set(false);
      });
    this.search$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(v => {
        this.search.set(v);
        this.load$.next();
      });

    this.load$.next();
    this.loadCertificates();
    this.loadConfig();
  }

  onSearch(v: string): void {
    this.search$.next(v.trim());
  }
  reloadBadges(): void {
    this.load$.next();
  }

  // ── Configuration ──
  loadConfig(): void {
    this.configError.set(null);
    this.certificatesApi.getConfig().subscribe({ next: c => this.config.set(c), error: (e: ApiError) => this.configError.set(e.message) });
  }
  openConfig(): void {
    const c = this.config();
    if (!c) return;
    this.configErrors.set([]);
    this.configDraft.set({ organism: c.organism, subtitle: c.subtitle, signatory: c.signatory, logoUrl: c.logoUrl ?? '', qrEnabled: c.qrEnabled });
  }
  patchConfig(patch: Partial<ConfigDraft>): void {
    this.configDraft.update(d => (d ? { ...d, ...patch } : d));
  }
  saveConfig(): void {
    const d = this.configDraft();
    if (!d || this.configBusy()) return;
    const errors: string[] = [];
    if (!d.organism.trim()) errors.push('L’organisme est obligatoire.');
    if (!d.subtitle.trim()) errors.push('Le sous-titre est obligatoire.');
    if (!d.signatory.trim()) errors.push('Le signataire est obligatoire.');
    if (d.logoUrl.trim() && !/^https?:\/\/\S+$/.test(d.logoUrl.trim())) errors.push('L’URL du logo doit commencer par http:// ou https://.');
    this.configErrors.set(errors);
    if (errors.length) return;
    this.configBusy.set(true);
    this.certificatesApi
      .saveConfig({ organism: d.organism.trim(), subtitle: d.subtitle.trim(), signatory: d.signatory.trim(), logoUrl: d.logoUrl.trim() || null, qrEnabled: d.qrEnabled })
      .subscribe({
        next: c => {
          this.config.set(c);
          this.configBusy.set(false);
          this.configDraft.set(null);
          this.notice.set({ kind: 'ok', text: 'Configuration du certificat enregistrée.' });
        },
        error: (err: ApiError) => {
          this.configBusy.set(false);
          this.configErrors.set(err.status === 422 ? Object.entries(err.details ?? {}).flatMap(([f, m]) => m.map(x => `${f} : ${x}`)) : [err.message]);
        },
      });
  }

  // ── Badges : création / modification ──
  openCreate(): void {
    this.draftErrors.set([]);
    this.awardMessage.set(null);
    this.confirmDelete.set(false);
    this.draft.set({ id: null, name: '', description: '', icon: '🏆', xpReward: 0, ruleType: 'xp_gte', ruleValue: 100, isLocked: true });
  }
  openEdit(b: Badge): void {
    this.draftErrors.set([]);
    this.awardMessage.set(null);
    this.awardStudent.set(null);
    this.confirmDelete.set(false);
    this.draft.set({ id: b.id, name: b.name, description: b.description, icon: b.icon, xpReward: b.xpReward, ruleType: b.rule.type, ruleValue: b.rule.value, isLocked: b.isLocked });
  }
  patchDraft(patch: Partial<BadgeDraft>): void {
    this.draft.update(d => (d ? { ...d, ...patch } : d));
  }
  saveBadge(): void {
    const d = this.draft();
    if (!d || this.draftBusy()) return;
    const errors: string[] = [];
    if (!d.name.trim()) errors.push('Le nom est obligatoire.');
    if (!d.description.trim()) errors.push('La description est obligatoire.');
    if (!d.icon.trim()) errors.push('L’icône est obligatoire (emoji ou URL d’image).');
    if (!Number.isInteger(d.xpReward) || d.xpReward < 0 || d.xpReward > 100000) errors.push('La récompense XP doit être un entier entre 0 et 100 000.');
    if (!Number.isInteger(d.ruleValue) || d.ruleValue < 1) errors.push('La valeur de la règle doit être un entier ≥ 1.');
    this.draftErrors.set(errors);
    if (errors.length) return;
    const body: BadgeRequest = {
      name: d.name.trim(), description: d.description.trim(), icon: d.icon.trim(), xpReward: d.xpReward,
      rule: { type: d.ruleType, operator: 'gte', value: d.ruleValue }, isLocked: d.isLocked,
    };
    this.draftBusy.set(true);
    (d.id ? this.badgesApi.update(d.id, body) : this.badgesApi.create(body)).subscribe({
      next: () => {
        this.draftBusy.set(false);
        this.draft.set(null);
        this.notice.set({ kind: 'ok', text: d.id ? 'Badge modifié.' : 'Badge créé.' });
        this.load$.next();
      },
      error: (err: ApiError) => {
        this.draftBusy.set(false);
        this.draftErrors.set(
          err.status === 409 ? ['Un badge porte déjà ce nom.'] : err.status === 422 ? Object.entries(err.details ?? {}).flatMap(([f, m]) => m.map(x => `${f} : ${x}`)) : [err.message],
        );
      },
    });
  }
  deleteBadge(): void {
    const d = this.draft();
    if (!d?.id || this.draftBusy()) return;
    this.draftBusy.set(true);
    this.badgesApi.delete(d.id).subscribe({
      next: () => {
        this.draftBusy.set(false);
        this.draft.set(null);
        this.notice.set({ kind: 'ok', text: 'Badge supprimé.' });
        this.load$.next();
      },
      error: (err: ApiError) => {
        this.draftBusy.set(false);
        this.confirmDelete.set(false);
        this.draftErrors.set([err.status === 409 ? 'Suppression impossible : ce badge a déjà été attribué.' : err.message]);
      },
    });
  }
  /** L'API n'accepte l'attribution que si l'étudiant satisfait la règle du badge (sinon 409). */
  award(): void {
    const d = this.draft();
    const student = this.awardStudent();
    if (!d?.id || !student || this.draftBusy()) return;
    this.draftBusy.set(true);
    this.awardMessage.set(null);
    this.badgesApi.award(d.id, student.id).subscribe({
      next: () => {
        this.draftBusy.set(false);
        this.awardMessage.set({ kind: 'ok', text: `Badge attribué à ${student.label}.` });
      },
      error: (err: ApiError) => {
        this.draftBusy.set(false);
        this.awardMessage.set({ kind: 'err', text: err.status === 409 ? `${err.message}.` : err.message });
      },
    });
  }

  // ── Certificats ──
  loadCertificates(): void {
    this.certLoading.set(true);
    this.certError.set(null);
    this.certificatesApi.list({ page: this.certPage(), pageSize: 10 }).subscribe({
      next: res => {
        this.certificates.set(res.items);
        this.certTotal.set(res.total);
        this.certPages.set(res.totalPages);
        this.certLoading.set(false);
      },
      error: (err: ApiError) => {
        this.certError.set(err.message);
        this.certLoading.set(false);
      },
    });
  }
  goToCertPage(p: number): void {
    if (p < 1 || p > this.certPages()) return;
    this.certPage.set(p);
    this.loadCertificates();
  }
  download(c: Certificate): void {
    if (this.downloadingId()) return;
    this.downloadingId.set(c.id);
    this.certificatesApi.download(c.id).subscribe({
      next: ({ blob, filename }) => {
        saveBlob(blob, filename ?? fallbackCertificateName(c.course?.title));
        this.downloadingId.set(null);
        this.loadCertificates();
      },
      error: (err: ApiError) => {
        this.downloadingId.set(null);
        this.notice.set({ kind: 'err', text: err.status === 409 ? 'Ce certificat est révoqué.' : err.message });
      },
    });
  }
  openResend(c: Certificate): void {
    this.resendEmail.set('');
    this.resendError.set(null);
    this.resendTarget.set(c);
  }
  sendResend(): void {
    const c = this.resendTarget();
    if (!c || this.resendBusy()) return;
    const email = this.resendEmail().trim();
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      this.resendError.set('Adresse e-mail invalide.');
      return;
    }
    this.resendBusy.set(true);
    this.resendError.set(null);
    this.certificatesApi.resend(c.id, email || undefined).subscribe({
      next: () => {
        this.resendBusy.set(false);
        this.resendTarget.set(null);
        this.notice.set({ kind: 'ok', text: `Certificat renvoyé à ${email || c.student?.email || 'l’étudiant'}.` });
      },
      error: (err: ApiError) => {
        this.resendBusy.set(false);
        this.resendError.set(err.status === 422 ? 'Adresse e-mail invalide.' : err.message);
      },
    });
  }
}
