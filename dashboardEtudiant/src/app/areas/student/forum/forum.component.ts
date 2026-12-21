import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, concatMap, debounceTime, EMPTY, finalize, from, map, Observable, Subject, switchMap, tap, toArray } from 'rxjs';
import { AttachmentsApi } from '../../../data-access/attachments/attachments.api';
import { ForumApi } from '../../../data-access/forum/forum.api';
import { Conversation, CursorPage, CursorQuery, DirectMessage, ForumChannel, ForumMessage, ForumThread } from '../../../data-access/models/forum.model';
import { MessagingApi } from '../../../data-access/messaging/messaging.api';
import { AuthService } from '../../../core/auth/auth.service';
import { RealtimeService } from '../../../core/realtime/realtime.service';
import { RealtimeMessage } from '../../../data-access/models/realtime.model';

type ForumTab = 'forum' | 'messages';
type MessageSelection =
  | { kind: 'forum'; id: string; threadId?: string }
  | { kind: 'direct'; id: string };
type DeliveryStatus = 'sending' | 'failed' | 'sent';

interface ChatMessageView {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  attachmentUrls: string[];
  createdAt: string;
  own: boolean;
  deliveryStatus?: DeliveryStatus;
  files?: File[];
  attachmentIds?: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

@Component({
  selector: 'app-forum',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './forum.component.html',
  styleUrl: './forum.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForumComponent implements OnInit {
  protected readonly forumApi = inject(ForumApi);
  private readonly messagingApi = inject(MessagingApi);
  private readonly attachmentsApi = inject(AttachmentsApi);
  private readonly realtime = inject(RealtimeService);
  protected readonly auth = inject(AuthService);
  protected readonly destroyRef = inject(DestroyRef);
  readonly messageViewport = viewChild<ElementRef<HTMLDivElement>>('messageViewport');

  readonly tab = signal<ForumTab>('forum');
  readonly channels = signal<ForumChannel[]>([]);
  readonly conversations = signal<Conversation[]>([]);
  readonly threads = signal<ForumThread[]>([]);
  readonly selectedChannel = signal<ForumChannel | null>(null);
  readonly selectedConversation = signal<Conversation | null>(null);
  readonly selectedThread = signal<ForumThread | null>(null);
  readonly messages = signal<ChatMessageView[]>([]);
  readonly activeMessageSelection = signal<MessageSelection | null>(null);
  readonly hasMessageSelection = computed(() => this.activeMessageSelection() !== null);
  readonly messageText = signal('');
  readonly selectedFiles = signal<File[]>([]);
  readonly conversationSearch = signal('');
  readonly threadSearch = signal('');
  readonly candidateParticipantId = signal('');
  readonly threadTitle = signal('');
  readonly threadContent = signal('');
  readonly threadFieldErrors = signal<Partial<Record<'title' | 'content', string>>>({});
  readonly threadFormOpen = signal(false);
  readonly conversationFormOpen = signal(false);
  readonly deleteConfirmationId = signal<string | null>(null);
  readonly conversationCandidates = computed(() => {
    const userId = this.auth.currentUser()?.id;
    return [...new Set(this.channels().flatMap(channel => channel.participantIds))]
      .filter(id => id !== userId);
  });

  readonly channelsLoading = signal(true);
  readonly conversationsLoading = signal(false);
  readonly threadsLoading = signal(false);
  readonly loadingMessages = signal(false);
  readonly loadingOlder = signal(false);
  readonly loadingNewer = signal(false);
  readonly hasOlderMessages = signal(false);
  readonly hasNewerMessages = signal(false);
  readonly hasMoreThreads = signal(false);
  readonly hasMoreConversations = signal(false);
  readonly sending = signal(false);
  readonly actionBusy = signal(false);
  readonly channelsError = signal<string | null>(null);
  readonly conversationsError = signal<string | null>(null);
  readonly threadsError = signal<string | null>(null);
  readonly messagesError = signal<string | null>(null);
  readonly historyError = signal<string | null>(null);
  readonly composerError = signal<string | null>(null);
  readonly pageNotice = signal<string | null>(null);

  private readonly conversationSearch$ = new Subject<string>();
  private readonly threadSearch$ = new Subject<{ channelId: string; search: string }>();
  private readonly messageSelection$ = new Subject<MessageSelection>();
  private messageSelection: MessageSelection | null = null;
  private beforeCursor: string | null = null;
  private afterCursor: string | null = null;
  private conversationsPage = 1;
  private threadsPage = 1;
  private readonly pageSize = 20;

  ngOnInit(): void {
    this.loadChannels();
    this.realtime.messages$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(message => this.onRealtimeMessage(message));
    this.realtime.connectedEvents$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refreshNewerMessages());
    this.conversationSearch$
      .pipe(
        debounceTime(300),
        tap(() => {
          this.conversationsLoading.set(true);
          this.conversationsError.set(null);
          this.conversationsPage = 1;
        }),
        switchMap(search =>
          this.messagingApi.conversations({ page: 1, pageSize: this.pageSize, search }).pipe(
            catchError(error => {
              this.conversationsError.set(this.errorMessage(error, 'Impossible de charger les conversations.'));
              this.conversationsLoading.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(result => {
        this.conversations.set(result.items);
        this.conversationsPage = result.page;
        this.hasMoreConversations.set(result.page < result.totalPages);
        this.conversationsLoading.set(false);
        if (!this.sending() && (!this.selectedConversation() || !result.items.some(item => item.id === this.selectedConversation()?.id))) {
          const first = result.items[0] ?? null;
          this.selectedConversation.set(first);
          if (first && this.tab() === 'messages') this.selectConversation(first);
        }
      });

    this.threadSearch$
      .pipe(
        debounceTime(300),
        tap(() => {
          this.threadsLoading.set(true);
          this.threadsError.set(null);
        }),
        switchMap(({ channelId, search }) =>
          this.forumApi.threads({ channelId, page: 1, pageSize: this.pageSize, search }).pipe(
            map(result => ({ channelId, result })),
            catchError(error => {
              this.threadsError.set(this.errorMessage(error, 'Impossible de charger les fils.'));
              this.threadsLoading.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ channelId, result }) => {
        if (this.selectedChannel()?.id !== channelId) return;
        this.threads.set(result.items);
        this.threadsPage = result.page;
        this.hasMoreThreads.set(result.page < result.totalPages);
        this.threadsLoading.set(false);
      });

    this.messageSelection$
      .pipe(
        tap(selection => {
          this.messageSelection = selection;
          this.activeMessageSelection.set(selection);
          this.loadingMessages.set(true);
          this.loadingOlder.set(false);
          this.loadingNewer.set(false);
          this.hasOlderMessages.set(false);
          this.hasNewerMessages.set(false);
          this.beforeCursor = null;
          this.afterCursor = null;
          this.messagesError.set(null);
          this.historyError.set(null);
          this.messages.set([]);
        }),
        switchMap(selection =>
          this.fetchMessages(selection).pipe(
            map(result => ({ selection, result })),
            catchError(error => {
              this.messagesError.set(this.errorMessage(error, 'Impossible de charger les messages.'));
              this.loadingMessages.set(false);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ selection, result }) => {
        if (this.selectionKey(this.messageSelection) !== this.selectionKey(selection)) return;
        this.messages.set(result.items.map(message => this.toViewMessage(message)));
        this.beforeCursor = result.before;
        this.afterCursor = result.after;
        this.hasOlderMessages.set(result.hasMore);
        this.loadingMessages.set(false);
        this.scrollToBottom();
        this.markLastIncomingRead(result.items);
      });

    this.conversationSearch$.next('');
  }

  setTab(tab: ForumTab): void {
    if (this.sending()) return;
    this.tab.set(tab);
    if (tab === 'messages') {
      if (this.conversations().length === 0 && !this.conversationsLoading()) this.conversationSearch$.next(this.conversationSearch());
      const conversation = this.selectedConversation() ?? this.conversations()[0];
      if (conversation) this.selectConversation(conversation);
    } else {
      const channel = this.selectedChannel() ?? this.channels()[0];
      if (channel) this.selectChannel(channel);
    }
  }

  reloadChannels(): void {
    this.loadChannels();
  }

  selectChannel(channel: ForumChannel): void {
    if (this.sending()) return;
    this.selectedChannel.set(channel);
    this.selectedThread.set(null);
    this.threads.set([]);
    this.threadsError.set(null);
    this.threadSearch.set('');
    this.threadSearch$.next({ channelId: channel.id, search: '' });
    this.messageSelection$.next({ kind: 'forum', id: channel.id });
  }

  selectConversation(conversation: Conversation): void {
    if (this.sending()) return;
    this.selectedConversation.set(conversation);
    this.messageSelection$.next({ kind: 'direct', id: conversation.id });
  }

  selectThread(thread: ForumThread): void {
    if (this.sending()) return;
    this.selectedThread.set(thread);
    this.messageSelection$.next({ kind: 'forum', id: thread.channelId, threadId: thread.id });
  }

  showChannelMessages(): void {
    if (this.sending()) return;
    this.selectedThread.set(null);
    const channel = this.selectedChannel();
    if (channel) this.messageSelection$.next({ kind: 'forum', id: channel.id });
  }

  searchConversations(value: string): void {
    this.conversationSearch.set(value);
    this.conversationSearch$.next(value);
  }

  reloadConversations(): void {
    this.conversationSearch$.next(this.conversationSearch());
  }

  searchThreads(value: string): void {
    this.threadSearch.set(value);
    const channel = this.selectedChannel();
    if (channel) this.threadSearch$.next({ channelId: channel.id, search: value });
  }

  reloadThreads(): void {
    const channel = this.selectedChannel();
    if (!channel) return;
    this.threadSearch$.next({ channelId: channel.id, search: this.threadSearch() });
  }

  loadMoreConversations(): void {
    if (this.conversationsLoading() || !this.hasMoreConversations()) return;
    const page = this.conversationsPage + 1;
    const search = this.conversationSearch();
    this.conversationsLoading.set(true);
    this.messagingApi.conversations({
      page,
      pageSize: this.pageSize,
      search,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        if (this.conversationSearch() !== search) return;
        this.conversations.update(items => [...items, ...result.items]);
        this.conversationsPage = result.page;
        this.hasMoreConversations.set(result.page < result.totalPages);
        this.conversationsLoading.set(false);
      },
      error: error => {
        if (this.conversationSearch() !== search) return;
        this.conversationsError.set(this.errorMessage(error, 'Impossible de charger plus de conversations.'));
        this.conversationsLoading.set(false);
      },
    });
  }

  loadMoreThreads(): void {
    const channel = this.selectedChannel();
    if (!channel || this.threadsLoading() || !this.hasMoreThreads()) return;
    const page = this.threadsPage + 1;
    const search = this.threadSearch();
    this.threadsLoading.set(true);
    this.forumApi.threads({
      channelId: channel.id,
      page,
      pageSize: this.pageSize,
      search,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        if (this.selectedChannel()?.id !== channel.id || this.threadSearch() !== search) return;
        this.threads.update(items => [...items, ...result.items]);
        this.threadsPage = result.page;
        this.hasMoreThreads.set(result.page < result.totalPages);
        this.threadsLoading.set(false);
      },
      error: error => {
        if (this.selectedChannel()?.id !== channel.id || this.threadSearch() !== search) return;
        this.threadsError.set(this.errorMessage(error, 'Impossible de charger plus de fils.'));
        this.threadsLoading.set(false);
      },
    });
  }

  openThreadForm(): void {
    this.threadTitle.set('');
    this.threadContent.set('');
    this.threadFieldErrors.set({});
    this.threadsError.set(null);
    this.threadFormOpen.set(true);
  }

  createThread(): void {
    const channel = this.selectedChannel();
    const title = this.threadTitle().trim();
    const content = this.threadContent().trim();
    if (!channel || !title || !content || this.actionBusy() || this.sending()) return;
    this.threadFieldErrors.set({});
    this.actionBusy.set(true);
    this.pageNotice.set(null);
    this.forumApi.createThread({ channelId: channel.id, title, content })
      .pipe(finalize(() => this.actionBusy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: thread => {
          this.threadFormOpen.set(false);
          this.pageNotice.set('Fil créé.');
          this.threadSearch.set('');
          this.threadSearch$.next({ channelId: channel.id, search: '' });
          this.selectThread(thread);
        },
        error: error => {
          this.threadFieldErrors.set({
            title: this.fieldError(error, 'title') ?? undefined,
            content: this.fieldError(error, 'content') ?? undefined,
          });
          this.threadsError.set(this.errorMessage(error, 'Impossible de créer le fil.'));
        },
      });
  }

  openConversationForm(): void {
    const first = this.conversationCandidates()[0] ?? '';
    this.candidateParticipantId.set(first);
    this.conversationFormOpen.set(true);
  }

  createConversation(): void {
    const participantId = this.candidateParticipantId();
    if (!participantId || this.actionBusy() || this.sending()) return;
    this.actionBusy.set(true);
    this.conversationsError.set(null);
    this.messagingApi.createConversation({ participantIds: [participantId] })
      .pipe(finalize(() => this.actionBusy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: conversation => {
          this.conversationFormOpen.set(false);
          this.tab.set('messages');
          this.selectedConversation.set(conversation);
          this.conversationSearch.set('');
          this.conversationSearch$.next('');
          this.conversations.update(items => [conversation, ...items.filter(item => item.id !== conversation.id)]);
          this.selectConversation(conversation);
        },
        error: error => this.conversationsError.set(this.errorMessage(error, 'Impossible de créer la conversation.')),
      });
  }

  sendMessage(): void {
    const text = this.messageText().trim();
    const files = this.selectedFiles();
    if (this.sending() || (!text && files.length === 0) || !this.messageSelection) return;
    const invalidFile = files.find(file => !this.isAllowedFile(file));
    if (invalidFile) {
      this.composerError.set(this.fileError(invalidFile));
      return;
    }
    if (files.length > 10) {
      this.composerError.set('Vous pouvez joindre au maximum 10 fichiers.');
      return;
    }
    this.composerError.set(null);
    const currentUser = this.auth.currentUser();
    const id = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const pending: ChatMessageView = {
      id,
      authorId: currentUser?.id ?? '',
      authorName: currentUser?.name ?? 'Vous',
      content: text,
      attachmentUrls: [],
      createdAt: new Date().toISOString(),
      own: true,
      deliveryStatus: 'sending',
      files,
      attachmentIds: [],
    };
    this.messages.update(items => [...items, pending]);
    this.messageText.set('');
    this.selectedFiles.set([]);
    this.scrollToBottom();
    this.sendPendingMessage(id);
  }

  retryMessage(message: ChatMessageView): void {
    if (message.deliveryStatus === 'failed' && !this.sending()) this.sendPendingMessage(message.id);
  }

  onFilesSelected(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const files = Array.from(input.files ?? []);
    input.value = '';
    const invalidFile = files.find(file => !this.isAllowedFile(file));
    if (invalidFile) {
      this.composerError.set(this.fileError(invalidFile));
      return;
    }
    if (files.length + this.selectedFiles().length > 10) {
      this.composerError.set('Vous pouvez joindre au maximum 10 fichiers.');
      return;
    }
    this.composerError.set(null);
    this.selectedFiles.update(current => [...current, ...files]);
  }

  removeSelectedFile(index: number): void {
    this.selectedFiles.update(files => files.filter((_, fileIndex) => fileIndex !== index));
  }

  onMessageScroll(event: Event): void {
    const viewport = event.currentTarget;
    if (!(viewport instanceof HTMLDivElement) || viewport.scrollTop > 40) return;
    this.loadOlderMessages(viewport);
  }

  loadOlderHistory(): void {
    const viewport = this.messageViewport()?.nativeElement;
    if (viewport) this.loadOlderMessages(viewport);
  }

  refreshNewerMessages(): void {
    const selection = this.messageSelection;
    if (!selection || this.loadingNewer()) return;
    const cursor = this.afterCursor;
    if (!cursor) {
      this.retryMessages();
      return;
    }
    this.loadingNewer.set(true);
    this.pageNotice.set(null);
    this.fetchMessages(selection, { after: cursor }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        if (this.selectionKey(this.messageSelection) !== this.selectionKey(selection)) return;
        const newer = result.items.map(message => this.toViewMessage(message));
        const currentIds = new Set(this.messages().map(message => message.id));
        this.messages.update(items => [...items, ...newer.filter(message => !currentIds.has(message.id))]);
        this.afterCursor = result.after ?? cursor;
        this.hasNewerMessages.set(result.hasMore);
        this.loadingNewer.set(false);
        this.scrollToBottom();
        this.markLastIncomingRead(result.items);
      },
      error: error => {
        this.loadingNewer.set(false);
        this.pageNotice.set(this.errorMessage(error, 'Impossible d’actualiser les messages.'));
      },
    });
  }

  retryMessages(): void {
    if (this.messageSelection) this.messageSelection$.next(this.messageSelection);
  }

  deleteMessage(message: ChatMessageView): void {
    if (!this.canDelete(message) || this.actionBusy()) return;
    this.actionBusy.set(true);
    this.forumApi.deleteMessage(message.id)
      .pipe(finalize(() => this.actionBusy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.messages.update(items => items.filter(item => item.id !== message.id));
          this.deleteConfirmationId.set(null);
        },
        error: error => this.pageNotice.set(this.errorMessage(error, 'Impossible de supprimer le message.')),
      });
  }

  canDelete(message: ChatMessageView): boolean {
    return this.tab() === 'forum' && (
      message.own
      || (this.auth.currentUser()?.role === 'trainer'
        && (this.selectedChannel()?.ownerId === this.auth.currentUser()?.id
          || this.selectedChannel()?.course?.trainerId === this.auth.currentUser()?.id))
    );
  }

  conversationTitle(conversation: Conversation): string {
    if (conversation.title) return conversation.title;
    if (conversation.course?.title) return conversation.course.title;
    const other = conversation.participantIds.find(id => id !== this.auth.currentUser()?.id);
    // TODO(api): GET /conversations fournit les IDs des participants, mais pas leurs noms ni une recherche de destinataires.
    return other ? `Membre ${other.slice(0, 8)}` : 'Conversation privée';
  }

  downloadAttachment(url: string): void {
    this.attachmentsApi.download(url).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: file => {
        const objectUrl = URL.createObjectURL(file.blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = file.filename ?? 'piece-jointe';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      },
      error: error => this.pageNotice.set(this.errorMessage(error, 'Impossible de télécharger la pièce jointe.')),
    });
  }

  private loadChannels(): void {
    this.channelsLoading.set(true);
    this.channelsError.set(null);
    this.forumApi.channels().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: channels => {
        this.channels.set(channels);
        this.channelsLoading.set(false);
        const current = this.selectedChannel();
        const channel = (current && channels.find(item => item.id === current.id)) ?? channels[0] ?? null;
        if (channel) this.selectChannel(channel);
      },
      error: error => {
        this.channelsError.set(this.errorMessage(error, 'Impossible de charger les canaux autorisés.'));
        this.channelsLoading.set(false);
      },
    });
  }

  private fetchMessages(
    selection: MessageSelection,
    cursor: Pick<CursorQuery, 'before' | 'after'> = {},
  ): Observable<CursorPage<ForumMessage | DirectMessage>> {
    const query: CursorQuery = {
      pageSize: this.pageSize,
      ...cursor,
      ...(selection.kind === 'forum' && selection.threadId ? { threadId: selection.threadId } : {}),
    };
    return selection.kind === 'direct'
      ? this.messagingApi.messages(selection.id, query).pipe(map(page => this.widenPage(page)))
      : this.forumApi.messages(selection.id, query).pipe(map(page => this.widenPage(page)));
  }

  private widenPage<T extends ForumMessage | DirectMessage>(
    page: CursorPage<T>,
  ): CursorPage<ForumMessage | DirectMessage> {
    return { ...page, items: [...page.items] };
  }

  private loadOlderMessages(viewport: HTMLDivElement): void {
    const selection = this.messageSelection;
    const cursor = this.beforeCursor;
    if (!selection || !cursor || !this.hasOlderMessages() || this.loadingOlder()) return;
    const previousHeight = viewport.scrollHeight;
    const previousTop = viewport.scrollTop;
    this.loadingOlder.set(true);
    this.historyError.set(null);
    this.fetchMessages(selection, { before: cursor }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        if (this.selectionKey(this.messageSelection) !== this.selectionKey(selection)) return;
        const older = result.items.map(message => this.toViewMessage(message));
        const currentIds = new Set(this.messages().map(message => message.id));
        this.messages.update(items => [...older.filter(message => !currentIds.has(message.id)), ...items]);
        this.beforeCursor = result.before;
        this.hasOlderMessages.set(result.hasMore);
        this.loadingOlder.set(false);
        requestAnimationFrame(() => {
          viewport.scrollTop = previousTop + viewport.scrollHeight - previousHeight;
        });
        this.markLastIncomingRead(result.items);
      },
      error: error => {
        this.loadingOlder.set(false);
        if (this.selectionKey(this.messageSelection) === this.selectionKey(selection)) {
          this.historyError.set(this.errorMessage(error, 'Impossible de charger l’historique.'));
        }
      },
    });
  }

  private sendPendingMessage(id: string): void {
    const pending = this.messages().find(message => message.id === id);
    const selection = this.messageSelection;
    if (!pending || !selection) return;
    const attachmentIds = [...(pending.attachmentIds ?? [])];
    this.sending.set(true);
    this.composerError.set(null);
    this.updateMessage(id, { deliveryStatus: 'sending' });
    from((pending.files ?? []).slice(attachmentIds.length))
      .pipe(
        concatMap(file =>
          this.attachmentsApi.upload(file).pipe(
            tap(attachment => {
              attachmentIds.push(attachment.id);
              this.updateMessage(id, { attachmentIds: [...attachmentIds] });
            }),
          ),
        ),
        toArray(),
        switchMap(() => {
          const body = {
            content: pending.content,
            attachmentIds,
            ...(selection.kind === 'forum' && selection.threadId ? { threadId: selection.threadId } : {}),
          };
          return selection.kind === 'direct'
            ? this.messagingApi.sendMessage(selection.id, body)
            : this.forumApi.sendMessage(selection.id, body);
        }),
        finalize(() => this.sending.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: message => {
          const sent = this.toViewMessage(message);
          this.mergeIncomingMessage({ ...sent, deliveryStatus: 'sent' }, id);
          this.scrollToBottom();
        },
        error: error => {
          if (!this.messages().some(message => message.id === id)) return;
          this.updateMessage(id, { deliveryStatus: 'failed', attachmentIds });
          this.composerError.set(
            this.fieldError(error, 'content')
              ?? this.fieldError(error, 'attachmentIds')
              ?? this.errorMessage(error, 'Échec de l’envoi. Réessayez.'),
          );
        },
      });
  }

  private toViewMessage(message: ForumMessage | DirectMessage): ChatMessageView {
    const isForumMessage = 'authorId' in message;
    const authorId = isForumMessage ? message.authorId : message.senderId;
    const authorName = isForumMessage ? message.author.name : message.sender.name;
    return {
      id: message.id,
      authorId,
      authorName,
      content: message.content,
      attachmentUrls: message.attachmentUrls,
      createdAt: message.createdAt,
      own: authorId === this.auth.currentUser()?.id,
      deliveryStatus: 'sent',
    };
  }

  private onRealtimeMessage(message: RealtimeMessage): void {
    const selection = this.messageSelection;
    if (!selection) return;
    if (selection.kind === 'direct') {
      if (!('conversationId' in message) || message.conversationId !== selection.id) return;
    } else {
      if (!('channelId' in message) || message.channelId !== selection.id) return;
      if (selection.threadId && message.threadId !== selection.threadId) return;
    }

    this.mergeIncomingMessage(this.toViewMessage(message));
    this.afterCursor = message.id;
    this.scrollToBottom();
    this.markLastIncomingRead([message]);
  }

  private mergeIncomingMessage(message: ChatMessageView, pendingId?: string): void {
    this.messages.update(items => {
      const existingIndex = items.findIndex(item => item.id === message.id);
      if (existingIndex >= 0) {
        return items.map((item, index) => index === existingIndex ? { ...item, ...message } : item);
      }

      const optimisticIndex = pendingId
        ? items.findIndex(item => item.id === pendingId)
        : items.findIndex(item => (item.deliveryStatus === 'sending' || item.deliveryStatus === 'failed') && item.own
          && item.authorId === message.authorId && item.content === message.content);
      if (optimisticIndex >= 0) {
        return items.map((item, index) => index === optimisticIndex ? { ...message, deliveryStatus: 'sent' } : item);
      }
      return [...items, message];
    });
  }

  private markLastIncomingRead(messages: Array<ForumMessage | DirectMessage>): void {
    const userId = this.auth.currentUser()?.id;
    const lastIncoming = [...messages].reverse().find(message =>
      'senderId' in message && message.senderId !== userId,
    );
    if (!lastIncoming) return;
    this.messagingApi.markMessageRead(lastIncoming.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: error => this.pageNotice.set(this.errorMessage(error, 'Impossible de marquer le message comme lu.')),
    });
  }

  private updateMessage(id: string, changes: Partial<ChatMessageView>): void {
    this.messages.update(items => items.map(message => message.id === id ? { ...message, ...changes } : message));
  }

  private scrollToBottom(): void {
    requestAnimationFrame(() => {
      const viewport = this.messageViewport()?.nativeElement;
      if (viewport) viewport.scrollTop = viewport.scrollHeight;
    });
  }

  private selectionKey(selection: MessageSelection | null): string {
    return selection ? `${selection.kind}:${selection.id}:${selection.kind === 'forum' ? selection.threadId ?? '' : ''}` : '';
  }

  private isAllowedFile(file: File): boolean {
    const limit = file.type.startsWith('image/') ? 5 * 1024 * 1024 : 20 * 1024 * 1024;
    return ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type) && file.size <= limit;
  }

  private fileError(file: File): string {
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) {
      return `${file.name} : seuls JPEG, PNG, WebP et PDF sont acceptés.`;
    }
    return `${file.name} dépasse la taille maximale autorisée.`;
  }

  protected errorMessage(error: unknown, fallback: string): string {
    if (isRecord(error)) {
      const status = typeof error['status'] === 'number' ? error['status'] : -1;
      const message = typeof error['message'] === 'string' ? error['message'] : '';
      if (status === 403) return 'Accès refusé : vous ne pouvez pas accéder à cette ressource.';
      return message || fallback;
    }
    return fallback;
  }

  protected fieldError(error: unknown, field: string): string | null {
    if (!isRecord(error) || !isRecord(error['details'])) return null;
    const messages = error['details'][field];
    return Array.isArray(messages) && typeof messages[0] === 'string' ? messages[0] : null;
  }
}
