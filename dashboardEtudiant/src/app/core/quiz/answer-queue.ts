import { signal } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { ApiError } from '../../data-access/models/api.model';
import { AnswerValue } from '../../data-access/models/quiz.model';

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * File d'envoi des réponses (PATCH /quiz-attempts/{id}/answer) : la dernière valeur de chaque question l'emporte,
 * les erreurs réseau/5xx sont réessayées avec un délai croissant, sans jamais bloquer l'interface.
 * Une erreur « définitive » (409 temps expiré / tentative soumise, 403, 404) est remontée dans `fatalError`.
 */
export class AnswerQueue {
  readonly pendingCount = signal(0);
  readonly offline = signal(false);
  readonly fatalError = signal<string | null>(null);

  private readonly pending = new Map<string, AnswerValue>();
  private running = false;
  private stopped = false;

  constructor(private readonly send: (questionId: string, answer: AnswerValue) => Observable<unknown>) {}

  enqueue(questionId: string, answer: AnswerValue): void {
    this.pending.set(questionId, answer);
    this.pendingCount.set(this.pending.size);
    void this.run();
  }

  /** Attend que tout soit envoyé (ou abandonne après `timeoutMs`). Renvoie true si la file est vide. */
  async flush(timeoutMs = 20000): Promise<boolean> {
    void this.run();
    const deadline = Date.now() + timeoutMs;
    while (this.pending.size > 0 && Date.now() < deadline) await sleep(100);
    return this.pending.size === 0;
  }

  destroy(): void {
    this.stopped = true;
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    let delay = 1000;
    while (this.pending.size > 0 && !this.stopped) {
      const [questionId, value] = this.pending.entries().next().value as [string, AnswerValue];
      try {
        await firstValueFrom(this.send(questionId, value));
        if (this.pending.get(questionId) === value) this.pending.delete(questionId);
        this.offline.set(false);
        delay = 1000;
      } catch (error) {
        const err = error as Partial<ApiError>;
        const retryable = err.status === 0 || err.status === 429 || (err.status ?? 0) >= 500;
        if (retryable) {
          this.offline.set(true);
          await sleep(delay);
          delay = Math.min(delay * 2, 15000);
        } else {
          this.fatalError.set(err.message ?? 'Réponse refusée par le serveur.');
          if (this.pending.get(questionId) === value) this.pending.delete(questionId);
        }
      }
      this.pendingCount.set(this.pending.size);
    }
    this.pendingCount.set(this.pending.size);
    this.running = false;
  }
}
