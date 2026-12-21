import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Paginated } from '../models/api.model';
import {
  Conversation,
  ConversationQuery,
  CreateConversationRequest,
  CreateMessageRequest,
  CursorPage,
  CursorQuery,
  DirectMessage,
} from '../models/forum.model';

@Injectable({ providedIn: 'root' })
export class MessagingApi {
  private readonly api = inject(ApiClient);

  conversations(query: ConversationQuery = {}): Observable<Paginated<Conversation>> {
    return this.api.list('/conversations', { ...query });
  }

  createConversation(body: CreateConversationRequest): Observable<Conversation> {
    return this.api.post('/conversations', body);
  }

  messages(conversationId: string, query: CursorQuery = {}): Observable<CursorPage<DirectMessage>> {
    return this.api.get(`/conversations/${conversationId}/messages`, { ...query });
  }

  sendMessage(conversationId: string, body: CreateMessageRequest): Observable<DirectMessage> {
    return this.api.post(`/conversations/${conversationId}/messages`, body);
  }

  markMessageRead(messageId: string): Observable<void> {
    return this.api.post(`/messages/${messageId}/read`);
  }
}
