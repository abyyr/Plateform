import { Injectable, signal } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { Observable, Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  RealtimeMessage,
  RealtimeNotification,
  RealtimeReviewModerated,
  RealtimeSession,
  RealtimeSubmissionCorrected,
} from '../../data-access/models/realtime.model';

type TokenRefreshHandler = () => Observable<string>;

interface ServerEvents {
  [event: string]: (...args: never[]) => void;
  'message:new': (message: unknown) => void;
  'notification:new': (notification: unknown) => void;
  'session:started': (session: unknown) => void;
  'review:moderated': (event: unknown) => void;
  'submission:corrected': (event: unknown) => void;
}

type RealtimeSocket = Socket<ServerEvents>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private socket: RealtimeSocket | null = null;
  private token: string | null = null;
  private refreshHandler: TokenRefreshHandler | null = null;
  private refreshingToken = false;
  private serverDisconnectRetry: ReturnType<typeof setTimeout> | null = null;

  private readonly messageSubject = new Subject<RealtimeMessage>();
  private readonly notificationSubject = new Subject<RealtimeNotification>();
  private readonly sessionStartedSubject = new Subject<RealtimeSession>();
  private readonly reviewModeratedSubject = new Subject<RealtimeReviewModerated>();
  private readonly submissionCorrectedSubject = new Subject<RealtimeSubmissionCorrected>();
  private readonly connectedSubject = new Subject<void>();

  readonly connected = signal(false);
  readonly messages$ = this.messageSubject.asObservable();
  readonly notifications$ = this.notificationSubject.asObservable();
  readonly sessionStarted$ = this.sessionStartedSubject.asObservable();
  readonly reviewModerated$ = this.reviewModeratedSubject.asObservable();
  readonly submissionCorrected$ = this.submissionCorrectedSubject.asObservable();
  readonly connectedEvents$ = this.connectedSubject.asObservable();

  setTokenRefreshHandler(handler: TokenRefreshHandler): void {
    this.refreshHandler = handler;
  }

  connect(token: string): void {
    if (this.token === token && this.socket) return;
    this.disposeSocket();
    this.token = token;
    this.refreshingToken = false;

    const socket = io(environment.wsUrl, {
      autoConnect: false,
      auth: { token },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      timeout: 10000,
    });
    this.socket = socket;

    socket.on('connect', () => {
      this.connected.set(true);
      this.connectedSubject.next();
    });
    socket.on('disconnect', reason => {
      this.connected.set(false);
      if (reason !== 'io server disconnect') return;
      this.serverDisconnectRetry = setTimeout(() => {
        this.serverDisconnectRetry = null;
        if (this.socket === socket && this.token) socket.connect();
      }, 1000);
    });
    socket.on('connect_error', error => {
      this.connected.set(false);
      if (!this.isAuthenticationError(error.message) || this.refreshingToken || !this.refreshHandler) return;
      this.refreshingToken = true;
      this.refreshHandler().subscribe({
        error: () => {
          this.refreshingToken = false;
        },
      });
    });
    socket.on('message:new', message => {
      if (this.isMessage(message)) this.messageSubject.next(message);
    });
    socket.on('notification:new', notification => {
      if (this.isNotification(notification)) this.notificationSubject.next(notification);
    });
    socket.on('session:started', session => {
      if (this.isSession(session)) this.sessionStartedSubject.next(session);
    });
    socket.on('review:moderated', event => {
      if (this.isReviewModerated(event)) this.reviewModeratedSubject.next(event);
    });
    socket.on('submission:corrected', event => {
      if (this.isSubmissionCorrected(event)) this.submissionCorrectedSubject.next(event);
    });
    socket.connect();
  }

  disconnect(): void {
    this.token = null;
    this.refreshingToken = false;
    this.disposeSocket();
  }

  private isAuthenticationError(message: string): boolean {
    return /token|autorise|expire|invalide/i.test(message);
  }

  private isMessage(value: unknown): value is RealtimeMessage {
    if (!isRecord(value) || typeof value['id'] !== 'string' || typeof value['content'] !== 'string'
      || typeof value['createdAt'] !== 'string' || !Array.isArray(value['attachmentUrls'])
      || !value['attachmentUrls'].every(url => typeof url === 'string')) return false;
    const author = 'author' in value && isRecord(value['author']) && typeof value['author']['name'] === 'string';
    const sender = 'sender' in value && isRecord(value['sender']) && typeof value['sender']['name'] === 'string';
    return ('channelId' in value && typeof value['channelId'] === 'string'
      && typeof value['authorId'] === 'string' && author)
      || ('conversationId' in value && typeof value['conversationId'] === 'string'
        && typeof value['senderId'] === 'string' && sender);
  }

  private isNotification(value: unknown): value is RealtimeNotification {
    return isRecord(value) && typeof value['id'] === 'string' && typeof value['userId'] === 'string'
      && typeof value['title'] === 'string' && typeof value['message'] === 'string'
      && typeof value['read'] === 'boolean' && typeof value['createdAt'] === 'string'
      && (value['readAt'] === null || typeof value['readAt'] === 'string')
      && (value['targetUrl'] === null || typeof value['targetUrl'] === 'string');
  }

  private isSession(value: unknown): value is RealtimeSession {
    return isRecord(value) && (
      (value['kind'] === 'live' && typeof value['liveSessionId'] === 'string')
      || (typeof value['id'] === 'string' && typeof value['status'] === 'string')
    );
  }

  private isReviewModerated(value: unknown): value is RealtimeReviewModerated {
    return isRecord(value) && typeof value['reviewId'] === 'string' && typeof value['studentId'] === 'string'
      && typeof value['courseId'] === 'string' && typeof value['status'] === 'string';
  }

  private isSubmissionCorrected(value: unknown): value is RealtimeSubmissionCorrected {
    return isRecord(value) && typeof value['studentId'] === 'string' && typeof value['submissionId'] === 'string'
      && typeof value['quizId'] === 'string' && typeof value['percentage'] === 'number';
  }

  private disposeSocket(): void {
    if (this.serverDisconnectRetry) clearTimeout(this.serverDisconnectRetry);
    this.serverDisconnectRetry = null;
    if (!this.socket) return;
    this.socket.removeAllListeners();
    this.socket.disconnect();
    this.socket = null;
    this.connected.set(false);
  }
}
