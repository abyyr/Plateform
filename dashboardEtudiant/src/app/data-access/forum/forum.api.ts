import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated, PaginationQuery } from '../models/api.model';
import {
  CreateChannelRequest,
  CreateMessageRequest,
  CreateThreadRequest,
  CursorPage,
  CursorQuery,
  ForumChannel,
  ForumMessage,
  ForumThread,
  ThreadQuery,
} from '../models/forum.model';

@Injectable({ providedIn: 'root' })
export class ForumApi {
  private readonly api = inject(ApiClient);

  channels(query: { courseId?: string; type?: 'course' | 'private' } = {}): Observable<ForumChannel[]> {
    // TODO(api): ChannelQuerySchema n'accepte pas `search`; la recherche de canaux reste indisponible.
    return this.api.get('/forum/channels', query);
  }

  createChannel(body: CreateChannelRequest): Observable<ForumChannel> {
    return this.api.post('/forum/channels', body);
  }

  threads(query: ThreadQuery): Observable<Paginated<ForumThread>> {
    return this.api.list('/forum/threads', { ...query });
  }

  createThread(body: CreateThreadRequest): Observable<ForumThread> {
    return this.api.post('/forum/threads', body);
  }

  pinThread(id: string): Observable<ForumThread> {
    return this.api.patch(`/forum/threads/${id}/pin`);
  }

  messages(channelId: string, query: CursorQuery = {}): Observable<CursorPage<ForumMessage>> {
    return this.api.get(`/forum/channels/${channelId}/messages`, { ...query });
  }

  sendMessage(channelId: string, body: CreateMessageRequest): Observable<ForumMessage> {
    return this.api.post(`/forum/channels/${channelId}/messages`, body);
  }

  deleteMessage(id: string): Observable<void> {
    return this.api.delete(`/forum/messages/${id}`);
  }
}
