import { DatePipe, PercentPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, OnDestroy, OnInit, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { LocalTrackPublication, Participant, Room, Track } from 'livekit-client';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../../environments/environment';
import { AuthService, homeUrl } from '../../core/auth/auth.service';
import { countdownLabel, liveErrorMessage } from '../../core/utils/live';
import { ApiError } from '../../data-access/models/api.model';
import { LiveJoinResponse, LiveSession } from '../../data-access/models/live-session.model';
import { LiveSessionService } from '../../data-access/live-sessions/live-session.service';
import { EmotionAnalysisService } from '../../data-access/emotion-analysis/emotion-analysis.service';
import {
  EMOTION_CONTROL_TOPIC,
  EMOTION_STATS_TOPIC,
  EmotionAgentMessage,
  EmotionReportItem,
  EmotionStatsMessage,
  RecommendationMessage,
  SuggestionDecision,
  SuggestionDecisionCommand,
  SuggestionHistoryItem,
} from '../../data-access/models/emotion.model';

/**
 * Salle de visioconférence (/live/:id). Le fournisseur (LiveKit) n'est chargé qu'à l'entrée dans la salle ;
 * le jeton reçu de POST /join n'est conservé qu'en mémoire le temps de la connexion (jamais stocké ni loggé).
 */
@Component({
  selector: 'app-live-room',
  standalone: true,
  imports: [DatePipe, PercentPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './live-room.component.html',
  styleUrl: './live-room.component.scss',
})
export class LiveRoomComponent implements OnInit, OnDestroy {
  private readonly service = inject(LiveSessionService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  readonly state = this.service.roomState;
  readonly session = signal<LiveSession | null>(null);
  readonly message = signal<string | null>(null);
  readonly now = signal(Date.now());
  readonly busy = signal(false);
  readonly confirmEnd = signal(false);
  readonly participantCount = signal(1);
  readonly micOn = signal(false);
  readonly camOn = signal(false);
  readonly screenOn = signal(false);
  readonly mediaWarning = signal<string | null>(null);

  // ── Analyse des expressions : étudiant ──
  private readonly emotionApi = inject(EmotionAnalysisService);
  /** Seuls les étudiants peuvent être analysés : formateur et admin ne voient jamais la fenêtre de consentement. */
  readonly isStudent = computed(() => this.auth.currentUser()?.role === 'student');
  /** Fenêtre de consentement affichée avant l'entrée dans la salle. */
  readonly consentPending = signal(false);
  /** Choix de l'étudiant. Refus par défaut, jamais mémorisé d'une séance à l'autre. */
  readonly consent = signal(false);
  readonly consentBusy = signal(false);
  /** Une analyse tourne-t-elle sur cette session ? (visible par tous les participants) */
  readonly analysisActive = signal(false);

  // ── Analyse des expressions : formateur ──
  readonly stats = signal<EmotionStatsMessage | null>(null);
  readonly reportReady = signal(false);
  readonly analysisBusy = signal(false);
  readonly analysisEnding = signal(false);
  readonly analysisError = signal<string | null>(null);
  readonly reports = signal<EmotionReportItem[]>([]);

  // ── Suggestions en direct (formateur) ──
  /** Suggestion en attente de décision. Une seule à la fois : l'agent n'en envoie pas de nouvelle tant qu'il attend. */
  readonly currentSuggestion = signal<RecommendationMessage | null>(null);
  readonly suggestionHistory = signal<SuggestionHistoryItem[]>([]);
  readonly suggestionBusy = signal(false);
  readonly suggestionError = signal<string | null>(null);
    /** Panneau d'analyse (tiroir latéral) du formateur. */
  readonly panelOpen = signal(false);
  togglePanel(): void { this.panelOpen.update(v => !v); }

  readonly isHost = computed(() => {
    const s = this.session();
    const user = this.auth.currentUser();
    return !!s && !!user && s.trainerId === user.id;
  });
  readonly countdown = computed(() => {
    const s = this.session();
    return s ? countdownLabel(s.scheduledAt, this.now()) : '';
  });
  readonly canStartNow = computed(() => this.isHost() && this.session()?.status === 'scheduled');

  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly audioBox = viewChild<ElementRef<HTMLElement>>('audioBox');

  private room: Room | null = null;
  private socket: Socket | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private analysisPoll: ReturnType<typeof setInterval> | null = null;
  private reportTimer: ReturnType<typeof setTimeout> | null = null;
  private loggedFirstMessage = false;
  private readonly decoder = new TextDecoder();
  private readonly encoder = new TextEncoder();
  private leaving = false;
  private joined = false;
  private reconnectAttempts = 0;
  private readonly tiles = new Map<string, HTMLElement>();
  private readonly onBeforeUnload = (): void => this.leaveWithKeepalive();

  ngOnInit(): void {
    this.clock = setInterval(() => this.now.set(Date.now()), 1000);
    window.addEventListener('beforeunload', this.onBeforeUnload);
    this.state.set('joining');
    this.service.get(this.id).subscribe({
      next: session => {
        this.session.set(session);
        if (session.status === 'ended' || session.status === 'cancelled') {
          this.loadReports(); // le formateur retrouve ses rapports même après la séance
          return this.finish(liveErrorMessage({ code: 'SESSION_ENDED' }));
        }
        if (this.isStudent()) {
          this.consentPending.set(true); // l'entrée se fera après le choix (chooseConsent)
          return;
        }
        this.attemptJoin();
      },
      error: (err: ApiError) => this.fail(liveErrorMessage(err)),
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    this.stopTimers();
    this.clearReportTimer();
    this.socket?.disconnect();
    if (this.joined && !this.leaving) {
      this.leaving = true;
      this.service.leave(this.id).subscribe({ error: () => undefined });
    }
    void this.room?.disconnect();
    this.room = null;
    this.service.roomState.set('idle');
  }

  /** Choix fait dans la fenêtre de consentement : on l'enregistre, puis on entre normalement. */
  chooseConsent(accept: boolean): void {
    this.consent.set(accept);
    this.consentPending.set(false);
    this.attemptJoin();
  }

  // ── Entrée dans la salle ──
  private attemptJoin(): void {
    this.state.set('joining');
    this.service.join(this.id).subscribe({
      next: res => void this.connect(res),
      error: (err: ApiError) => {
        if (err.code === 'SESSION_NOT_STARTED') return this.enterWaiting();
        if (err.code === 'SESSION_ENDED') return this.finish(liveErrorMessage(err));
        this.fail(liveErrorMessage(err));
      },
    });
  }

  /** Salle d'attente : repli par polling de GET /live-sessions/{id} toutes les 5 s + événement temps réel pour une entrée immédiate. */
  private enterWaiting(): void {
    this.state.set('waiting');
    this.message.set(null);
    if (!this.poll) {
      this.poll = setInterval(() => this.checkStarted(), 5000);
    }
    this.openSocket();
  }

  private checkStarted(): void {
    if (this.state() !== 'waiting') return;
    this.service.get(this.id).subscribe({
      next: s => {
        this.session.set(s);
        if (s.status === 'live') {
          this.stopPoll();
          this.attemptJoin();
        } else if (s.status === 'ended' || s.status === 'cancelled') {
          this.stopPoll();
          this.finish(liveErrorMessage({ code: 'SESSION_ENDED' }));
        }
      },
      error: () => undefined, // erreur réseau passagère : on réessaiera au prochain tick
    });
  }

  private openSocket(): void {
    if (this.socket) return;
    const token = this.auth.getToken();
    if (!token) return;
    this.socket = io(environment.wsUrl, { auth: { token }, transports: ['websocket'], reconnectionAttempts: 5 });
    this.socket.on('session:started', (event: { kind?: string; liveSessionId?: string }) => {
      if (event?.kind === 'live' && event.liveSessionId === this.id && this.state() === 'waiting') this.checkStarted();
    });
  }

  /** Le formateur lance la session depuis la salle d'attente (confirmation, bouton désactivé pendant l'appel). */
  startNow(): void {
    if (this.busy() || !this.canStartNow()) return;
    this.busy.set(true);
    this.service.start(this.id).subscribe({
      next: res => {
        this.busy.set(false);
        this.session.set(res.session);
        this.stopPoll();
        void this.connect(res);
      },
      error: (err: ApiError) => {
        this.busy.set(false);
        this.message.set(liveErrorMessage(err));
      },
    });
  }

  private async connect(res: LiveJoinResponse): Promise<void> {
    this.state.set('connecting');
    this.message.set(null);
    try {
      const { Room, RoomEvent } = await import('livekit-client');
      const room = new Room({ adaptiveStream: true, dynacast: true });
      this.room = room;
      this.bindRoomEvents(room, RoomEvent);
      await room.connect(res.serverUrl, res.token);
      await this.applyConsent(); // le jeton remet toujours emotion_consent à 'false' : on réapplique le choix
      this.joined = true;
      this.reconnectAttempts = 0;
      this.state.set('connected');
      this.stopPoll();
      this.participantCount.set(room.remoteParticipants.size + 1);
      room.remoteParticipants.forEach(p => p.trackPublications.forEach(pub => pub.track && this.attach(pub.track as Track, p)));
      await this.enableMedia();
      this.startAnalysisPoll();
      this.loadReports();
    } catch (error) {
      this.room = null;
      this.fail(`Connexion à la visioconférence impossible${error instanceof Error ? ` : ${error.message}` : '.'}`);
    }
  }

  private bindRoomEvents(room: Room, RoomEvent: typeof import('livekit-client').RoomEvent): void {
    room
      .on(RoomEvent.TrackSubscribed, (track, _pub, participant) => this.attach(track as Track, participant))
      .on(RoomEvent.TrackUnsubscribed, track => this.detach(track as Track))
      .on(RoomEvent.LocalTrackPublished, (pub: LocalTrackPublication) => {
        if (pub.track) this.attach(pub.track as Track, room.localParticipant);
        this.syncControls();
      })
      .on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
        if (pub.track) this.detach(pub.track as Track);
        this.syncControls();
      })
      .on(RoomEvent.TrackMuted, () => this.syncControls())
      .on(RoomEvent.TrackUnmuted, () => this.syncControls())
      .on(RoomEvent.ParticipantConnected, () => this.participantCount.set(room.remoteParticipants.size + 1))
      .on(RoomEvent.ParticipantDisconnected, () => this.participantCount.set(room.remoteParticipants.size + 1))
      .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => this.onEmotionData(payload, participant, topic))
      .on(RoomEvent.Reconnecting, () => this.state.set('reconnecting'))
      .on(RoomEvent.Reconnected, () => this.state.set('connected'))
      .on(RoomEvent.Disconnected, () => this.onDisconnected());
  }

  /** Déconnexion non voulue : on vérifie le statut puis on retente l'entrée (nouveau jeton) quelques fois avant d'abandonner. */
  private onDisconnected(): void {
    if (this.leaving) return;
    this.clearTiles();
    this.service.get(this.id).subscribe({
      next: s => {
        this.session.set(s);
        if (s.status !== 'live') return this.finish(liveErrorMessage({ code: 'SESSION_ENDED' }));
        this.retryJoin();
      },
      error: () => this.retryJoin(),
    });
  }

  private retryJoin(): void {
    if (this.reconnectAttempts >= 3) return this.fail('Connexion perdue. Vérifiez votre réseau puis rejoignez à nouveau la session.');
    this.reconnectAttempts += 1;
    this.state.set('reconnecting');
    setTimeout(() => !this.leaving && this.attemptJoin(), 2000 * this.reconnectAttempts);
  }

  // ── Analyse des expressions : étudiant ──
  /** Après chaque connexion (y compris les reconnexions) : republie l'accord de l'étudiant s'il a accepté. */
  private async applyConsent(): Promise<void> {
    if (!this.room || !this.isStudent() || !this.consent()) return;
    try {
      await this.room.localParticipant.setAttributes({ emotion_consent: 'true' });
    } catch {
      this.consent.set(false);
      this.mediaWarning.set("Votre accord pour l'analyse n'a pas pu être enregistré : vous n'êtes pas analysé.");
    }
  }

  /** Interrupteur dans la salle : l'étudiant donne ou retire son accord à tout moment. */
  async toggleConsent(): Promise<void> {
    if (!this.room || this.consentBusy()) return;
    const next = !this.consent();
    this.consentBusy.set(true);
    try {
      await this.room.localParticipant.setAttributes({ emotion_consent: next ? 'true' : 'false' });
      this.consent.set(next);
    } catch {
      this.mediaWarning.set(
        next
          ? "Votre accord n'a pas pu être enregistré. Réessayez."
          : "Le retrait de votre accord a échoué. Réessayez, ou quittez la session pour arrêter l'analyse.",
      );
    } finally {
      this.consentBusy.set(false);
    }
  }

  /** Vérifie toutes les 15 s si une analyse tourne, pour afficher le badge à tous. */
  private startAnalysisPoll(): void {
    if (this.analysisPoll) return;
    const check = (): void => {
      this.emotionApi.status(this.id).subscribe({
        next: s => {
          const wasActive = this.analysisActive();
          this.analysisActive.set(s.active);
          // L'agent s'est arrêté seul (salle vide, durée max) : son rapport est peut-être arrivé.
          if (wasActive && !s.active) {
            this.analysisEnding.set(false);
            this.currentSuggestion.set(null);
            this.loadReports();
          }
        },
        error: () => undefined,
      });
    };
    check();
    this.analysisPoll = setInterval(check, 15000);
  }

  // ── Analyse des expressions : formateur ──
  /** Messages de l'agent. Seul le formateur les traite, et seulement s'ils viennent de l'agent. */
  private onEmotionData(payload: Uint8Array, participant: Participant | undefined, topic: string | undefined): void {
    if (topic !== EMOTION_STATS_TOPIC || !this.isHost()) return;
    // L'agent rejoint la salle en mode caché : il n'est pas dans la liste des participants visibles.
    // Un message venant d'un participant visible (un étudiant depuis sa console) est donc un faux : on l'ignore.
    if (participant && this.room?.remoteParticipants.has(participant.identity)) {
      return;
    }
    let msg: EmotionAgentMessage;
    try {
      msg = JSON.parse(this.decoder.decode(payload)) as EmotionAgentMessage;
    } catch {
      return;
    }
    if (!this.loggedFirstMessage) {
      this.loggedFirstMessage = true;
    }
    if (msg.type === 'emotion_stats') {
      this.stats.set(msg);
      this.analysisActive.set(true);
    } else if (msg.type === 'recommendation') {
      this.onRecommendation(msg);
    } else if (msg.type === 'report_ready') {
      this.onReportReady();
    }
  }

  // ── Suggestions en direct ──
  private onRecommendation(rec: RecommendationMessage): void {
    const current = this.currentSuggestion();
    // Une nouvelle suggestion (autre identifiant) signifie que la précédente a expiré côté agent.
    if (current && current.id !== rec.id) this.setHistoryDecision(current.id, 'expired');
    this.suggestionHistory.update(list =>
      list.some(i => i.suggestion.id === rec.id)
        ? list.map(i => (i.suggestion.id === rec.id ? { suggestion: rec, decision: null } : i)) // relance après « Plus tard »
        : [{ suggestion: rec, decision: null }, ...list],
    );
    this.currentSuggestion.set(rec);
    this.suggestionError.set(null);
  }

  /** Réponse du formateur : envoyée à l'agent sur le même canal que la commande de fin. */
  async decideSuggestion(decision: SuggestionDecision): Promise<void> {
    const rec = this.currentSuggestion();
    if (!rec || !this.room || !this.isHost() || this.suggestionBusy()) return;
    this.suggestionBusy.set(true);
    this.suggestionError.set(null);
    const command: SuggestionDecisionCommand = { action: 'decision', id: rec.id, decision };
    try {
      await this.room.localParticipant.publishData(this.encoder.encode(JSON.stringify(command)), {
        reliable: true,
        topic: EMOTION_CONTROL_TOPIC,
      });
      this.setHistoryDecision(rec.id, decision);
      this.currentSuggestion.set(null);
    } catch {
      this.suggestionError.set("La décision n'a pas pu être envoyée à l'agent. Réessayez.");
    } finally {
      this.suggestionBusy.set(false);
    }
  }

  private setHistoryDecision(id: string, decision: SuggestionDecision | 'expired'): void {
    this.suggestionHistory.update(list => list.map(i => (i.suggestion.id === id ? { ...i, decision } : i)));
  }

  decisionLabel(decision: SuggestionDecision | 'expired' | null): string {
    switch (decision) {
      case 'accepted': return 'Acceptée';
      case 'later': return 'Plus tard';
      case 'ignored': return 'Ignorée';
      case 'expired': return 'Sans réponse';
      default: return 'En attente';
    }
  }

  /** Secondes depuis le début de l'analyse → « m:ss ». */
  formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  startAnalysis(): void {
    if (!this.isHost() || this.analysisBusy()) return;
    this.analysisBusy.set(true);
    this.analysisError.set(null);
    this.reportReady.set(false);
    this.stats.set(null);
    this.suggestionHistory.set([]);
    this.currentSuggestion.set(null);
    this.emotionApi.start(this.id).subscribe({
      next: () => {
        this.analysisBusy.set(false);
        this.analysisActive.set(true);
      },
      error: (err: ApiError) => {
        this.analysisBusy.set(false);
        this.analysisError.set(this.emotionErrorMessage(err));
        if (err.status === 409 && err.code !== 'SESSION_NOT_LIVE') this.analysisActive.set(true); // déjà en cours
      },
    });
  }

  /** Fin normale : on demande à l'agent de se terminer, ce qui lui fait écrire et envoyer son rapport. */
  async endAnalysis(): Promise<void> {
    if (!this.room || !this.isHost() || this.analysisEnding()) return;
    this.analysisEnding.set(true);
    this.analysisError.set(null);
    try {
      await this.room.localParticipant.publishData(this.encoder.encode(JSON.stringify({ action: 'end' })), {
        reliable: true,
        topic: EMOTION_CONTROL_TOPIC,
      });
    } catch {
      this.analysisEnding.set(false);
      this.analysisError.set("Impossible d'envoyer la demande de fin à l'agent. Réessayez.");
      return;
    }
    // Secours : sans réponse de l'agent après 45 s, on l'arrête de force (pas de rapport dans ce cas).
    this.clearReportTimer();
    this.reportTimer = setTimeout(() => this.forceStopAnalysis(), 45000);
  }

  private forceStopAnalysis(): void {
    this.reportTimer = null;
    if (this.reportReady()) return;
    this.emotionApi.stop(this.id).subscribe({ error: () => undefined });
    this.analysisEnding.set(false);
    this.analysisActive.set(false);
    this.currentSuggestion.set(null);
    this.analysisError.set("L'agent n'a pas répondu : l'analyse a été arrêtée sans rapport.");
  }

  private onReportReady(): void {
    this.clearReportTimer();
    this.reportReady.set(true);
    this.analysisEnding.set(false);
    this.analysisActive.set(false);
    this.stats.set(null);
    this.currentSuggestion.set(null);
    // Le rapport arrive au backend par le webhook juste après ce message : on recharge la liste un peu plus tard.
    setTimeout(() => this.loadReports(), 3000);
  }

  /** Avant de terminer la session : laisse à l'agent le temps d'écrire son rapport (20 s maximum). */
  private async endAnalysisAndWait(timeoutMs = 20000): Promise<void> {
    await this.endAnalysis();
    const startedAt = Date.now();
    while (!this.reportReady() && Date.now() - startedAt < timeoutMs) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  loadReports(): void {
    if (!this.isHost()) return;
    this.emotionApi.reports(this.id).subscribe({ next: r => this.reports.set(r), error: () => undefined });
  }

  downloadReport(report: EmotionReportItem): void {
    this.emotionApi.downloadReport(report.id).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rapport-emotions-${report.createdAt.slice(0, 10)}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: () => this.analysisError.set('Téléchargement du rapport impossible.'),
    });
  }

  private emotionErrorMessage(err: ApiError): string {
    if (err.code === 'EMOTION_AGENT_NOT_CONFIGURED') return "L'agent d'analyse n'est pas configuré sur le serveur.";
    if (err.code === 'SESSION_NOT_LIVE') return "La session doit être en cours pour lancer l'analyse.";
    if (err.status === 409) return 'Une analyse est déjà en cours.';
    if (err.status === 403) return "Vous n'avez pas le droit de lancer l'analyse de cette session.";
    return "Impossible de lancer l'analyse. Réessayez.";
  }

  private clearReportTimer(): void {
    if (this.reportTimer) clearTimeout(this.reportTimer);
    this.reportTimer = null;
  }

  // ── Médias ──
  private async enableMedia(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.mediaWarning.set('Votre navigateur ne permet pas l’accès au micro et à la caméra (connexion HTTPS requise). Vous pouvez suivre la session en spectateur.');
      return;
    }
    const lp = this.room?.localParticipant;
    if (!lp) return;
    try {
      await lp.setMicrophoneEnabled(true);
    } catch {
      this.mediaWarning.set('Accès au micro refusé : autorisez le micro dans les paramètres du navigateur pour parler.');
    }
    try {
      await lp.setCameraEnabled(true);
    } catch {
      this.mediaWarning.set(
        (this.mediaWarning() ? `${this.mediaWarning()} ` : '') + 'Accès à la caméra refusé : autorisez la caméra dans les paramètres du navigateur.',
      );
    }
    this.syncControls();
  }

  private syncControls(): void {
    const lp = this.room?.localParticipant;
    this.micOn.set(!!lp?.isMicrophoneEnabled);
    this.camOn.set(!!lp?.isCameraEnabled);
    this.screenOn.set(!!lp?.isScreenShareEnabled);
  }

  async toggleMic(): Promise<void> {
    await this.toggle(() => this.room!.localParticipant.setMicrophoneEnabled(!this.micOn()), 'le micro');
  }
  async toggleCam(): Promise<void> {
    await this.toggle(() => this.room!.localParticipant.setCameraEnabled(!this.camOn()), 'la caméra');
  }
  async toggleScreen(): Promise<void> {
    await this.toggle(() => this.room!.localParticipant.setScreenShareEnabled(!this.screenOn()), 'le partage d’écran');
  }
  private async toggle(action: () => Promise<unknown>, label: string): Promise<void> {
    if (!this.room) return;
    try {
      await action();
      this.mediaWarning.set(null);
    } catch {
      this.mediaWarning.set(`Impossible d’activer ${label} : vérifiez les autorisations du navigateur.`);
    }
    this.syncControls();
  }

  // ── Rendu des flux ──
  private attach(track: Track, participant: Participant): void {
    const key = track.sid ?? `${participant.identity}-${track.kind}`;
    if (this.tiles.has(key)) return;
    if (track.kind === 'audio') {
      if (participant.isLocal) return; // jamais de retour de son local
      const el = track.attach();
      this.audioBox()?.nativeElement.appendChild(el);
      this.tiles.set(key, el);
      return;
    }
    if (track.kind !== 'video') return;
    const tile = document.createElement('div');
    tile.className = 'tile';
    const video = track.attach() as HTMLVideoElement;
    video.autoplay = true;
    video.playsInline = true;
    if (participant.isLocal) video.muted = true;
    const label = document.createElement('span');
    label.className = 'tile-label';
    label.textContent = (participant.name || 'Participant') + (participant.isLocal ? ' (vous)' : '');
    tile.append(video, label);
    this.grid()?.nativeElement.appendChild(tile);
    this.tiles.set(key, tile);
  }

  private detach(track: Track): void {
    const key = track.sid ?? '';
    track.detach().forEach(el => el.remove());
    this.tiles.get(key)?.remove();
    this.tiles.delete(key);
  }

  private clearTiles(): void {
    this.tiles.forEach(el => el.remove());
    this.tiles.clear();
  }

  // ── Sortie ──
  leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    void this.room?.disconnect();
    this.service.leave(this.id).subscribe({ complete: () => this.goBack(), error: () => this.goBack() });
  }

  /** Le formateur termine la session pour tous (confirmation en deux temps). */
  async endForAll(): Promise<void> {
    if (this.busy() || !this.isHost()) return;
    if (!this.confirmEnd()) {
      this.confirmEnd.set(true);
      return;
    }
    this.busy.set(true);
    // Une analyse en cours doit d'abord produire son rapport, sinon la salle est fermée avant.
    if (this.analysisActive() && !this.reportReady()) await this.endAnalysisAndWait();
    this.service.end(this.id).subscribe({
      next: s => {
        this.busy.set(false);
        this.confirmEnd.set(false);
        this.session.set(s);
        this.leaving = true;
        void this.room?.disconnect();
        this.clearTiles();
        this.finish('La session est terminée pour tous les participants.');
        setTimeout(() => this.loadReports(), 3000);
      },
      error: (err: ApiError) => {
        this.busy.set(false);
        this.confirmEnd.set(false);
        this.message.set(liveErrorMessage(err));
        // 409 : la session a déjà été terminée ailleurs.
        if (err.status === 409) this.finish(liveErrorMessage({ code: 'SESSION_ENDED' }));
      },
    });
  }

  /** Fermeture de l'onglet : fetch keepalive (sendBeacon ne peut pas envoyer l'en-tête Authorization). */
  private leaveWithKeepalive(): void {
    const token = this.auth.getToken();
    if (!this.joined || this.leaving || !token) return;
    this.leaving = true;
    void fetch(`${environment.apiUrl}/live-sessions/${this.id}/leave`, {
      method: 'POST',
      keepalive: true,
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  goBack(): void {
    const role = this.auth.currentUser()?.role;
    void this.router.navigateByUrl(role === 'trainer' ? '/trainer/live' : role === 'admin' ? '/admin/live' : role ? '/student/live' : homeUrl('student'));
  }

  private finish(text: string): void {
    this.stopTimers();
    this.message.set(text);
    this.state.set('ended');
  }
  private fail(text: string): void {
    this.stopPoll();
    this.message.set(text);
    this.state.set('error');
  }
  private stopPoll(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }
  private stopTimers(): void {
    this.stopPoll();
    if (this.clock) clearInterval(this.clock);
    this.clock = null;
    if (this.analysisPoll) clearInterval(this.analysisPoll);
    this.analysisPoll = null;
  }
}