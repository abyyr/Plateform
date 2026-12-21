import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { countdownLabel, LIVE_STATUS_LABELS } from '../../../core/utils/live';
import { LiveSessionStatus } from '../../../data-access/models/live-session.model';
import { LiveSessionService } from '../../../data-access/live-sessions/live-session.service';

@Component({
  selector: 'app-student-live',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './student-live.component.html',
  styleUrl: './student-live.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StudentLiveComponent implements OnInit, OnDestroy {
  readonly service = inject(LiveSessionService);

  readonly labels = LIVE_STATUS_LABELS;
  readonly tabs: readonly { id: 'active' | LiveSessionStatus; label: string }[] = [
    { id: 'active', label: 'En cours & à venir' },
    { id: 'ended', label: 'Terminées' },
  ];
  readonly tab = signal<'active' | LiveSessionStatus>('active');
  readonly page = signal(1);
  readonly now = signal(Date.now());
  private clock: ReturnType<typeof setInterval> | null = null;
  private refresher: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.reload();
    this.clock = setInterval(() => this.now.set(Date.now()), 1000);
    // Rafraîchit la liste toutes les 15 s pour faire apparaître « Rejoindre » dès qu'une session démarre.
    this.refresher = setInterval(() => {
      if (this.tab() === 'active' && !this.service.loading()) this.reload();
    }, 15000);
  }
  ngOnDestroy(): void {
    if (this.clock) clearInterval(this.clock);
    if (this.refresher) clearInterval(this.refresher);
  }

  reload(): void {
    if (this.tab() === 'active') {
      this.service.loadActive();
      return;
    }
    this.service.load({ page: this.page(), pageSize: 10, status: 'ended', sortBy: 'scheduledAt', sortDirection: 'desc' });
  }
  setTab(tab: 'active' | LiveSessionStatus): void {
    this.tab.set(tab);
    this.page.set(1);
    this.reload();
  }
  goToPage(page: number): void {
    if (page < 1 || page > this.service.totalPages()) return;
    this.page.set(page);
    this.reload();
  }
  countdown(iso: string): string {
    return countdownLabel(iso, this.now());
  }
  isDue(iso: string): boolean {
    return new Date(iso).getTime() <= this.now();
  }
}
