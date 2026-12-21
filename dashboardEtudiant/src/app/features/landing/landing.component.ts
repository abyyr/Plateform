import { AfterViewInit, ChangeDetectionStrategy, Component, HostListener, OnDestroy, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './landing.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingComponent implements AfterViewInit, OnDestroy {
  readonly toast = signal('');
  readonly mobileMenuOpen = signal(false);

  private revealObserver: IntersectionObserver | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  ngAfterViewInit(): void {
    const nav = document.querySelector<HTMLElement>('.landing-page .nav');
    nav?.classList.toggle('scrolled', window.scrollY > 60);

    const elements = document.querySelectorAll<HTMLElement>('.landing-page .reveal, .landing-page .reveal-left, .landing-page .reveal-right');
    if (typeof IntersectionObserver === 'undefined') {
      elements.forEach(element => element.classList.add('visible'));
      return;
    }

    this.revealObserver = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting && entry.target instanceof HTMLElement) {
            entry.target.classList.add('visible');
            entry.target.style.transitionDelay = `${entry.target.dataset['delay'] ?? 0}ms`;
          }
        });
      },
      { threshold: 0.12 },
    );

    elements.forEach((element, index) => {
      element.dataset['delay'] = String((index % 4) * 80);
      this.revealObserver?.observe(element);
    });
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    document.querySelector('.landing-page .nav')?.classList.toggle('scrolled', window.scrollY > 60);
  }

  scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(isOpen => !isOpen);
  }

  scrollToSection(id: string): void {
    this.mobileMenuOpen.set(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  showToast(message: string): void {
    this.toast.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2600);
  }

  toggleFaq(event: MouseEvent): void {
    if (!(event.currentTarget instanceof HTMLElement)) return;
    const answer = event.currentTarget.nextElementSibling;
    if (!answer) return;
    event.currentTarget.classList.toggle('open');
    answer.classList.toggle('open');
  }

  ngOnDestroy(): void {
    this.revealObserver?.disconnect();
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }
}
