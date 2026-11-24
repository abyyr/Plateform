import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Conversation, DirectMessage, ForumChannel, ForumMessage, ForumThread } from '../../core/models/forum.model';

@Injectable({ providedIn: 'root' })
export class ForumApi {
  private readonly http=inject(HttpClient);
  channels(courseId?:string,type?:string):Observable<ForumChannel[]>{return environment.useMock?of([]):this.http.get<ForumChannel[]>(`${environment.apiBaseUrl}/forum/channels`,{params:this.params({courseId,type})});}
  messages(channelId:string,query:PaginationQuery={}):Observable<Paginated<ForumMessage>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<ForumMessage>>(`${environment.apiBaseUrl}/forum/channels/${channelId}/messages`,{params:this.params(query)});}
  sendMessage(channelId:string,content:string,threadId?:string,attachmentIds?:string[]):Observable<ForumMessage>{return environment.useMock?of({id:'new',channelId,threadId,authorId:'me',content,attachmentUrls:[],createdAt:'2026-03-17T00:00:00Z'}):this.http.post<ForumMessage>(`${environment.apiBaseUrl}/forum/channels/${channelId}/messages`,{content,threadId,attachmentIds});}
  threads(channelId:string,query:PaginationQuery={}):Observable<Paginated<ForumThread>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<ForumThread>>(`${environment.apiBaseUrl}/forum/threads`,{params:this.params({...query,channelId})});}
  createThread(body:Partial<ForumThread>):Observable<ForumThread>{return environment.useMock?of({id:'new',channelId:body.channelId ?? '',authorId:'me',title:body.title ?? '',content:body.content ?? '',pinned:false,createdAt:'2026-03-17T00:00:00Z'}):this.http.post<ForumThread>(`${environment.apiBaseUrl}/forum/threads`,body);}
  pinThread(id:string):Observable<ForumThread>{return environment.useMock?of({id,channelId:'',authorId:'me',title:'Fil',content:'',pinned:true,createdAt:''}):this.http.patch<ForumThread>(`${environment.apiBaseUrl}/forum/threads/${id}/pin`,{});}
  deleteMessage(id:string):Observable<void>{return environment.useMock?of(undefined):this.http.delete<void>(`${environment.apiBaseUrl}/forum/messages/${id}`);}
  conversations(query:PaginationQuery & {type?:string}={}):Observable<Paginated<Conversation>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Conversation>>(`${environment.apiBaseUrl}/conversations`,{params:this.params(query)});}
  createConversation(body:{participantIds:string[];courseId?:string;title?:string}):Observable<Conversation>{return environment.useMock?of({id:'new',participantIds:body.participantIds,type:'direct',courseId:body.courseId,title:body.title,createdAt:'2026-03-17T00:00:00Z'}):this.http.post<Conversation>(`${environment.apiBaseUrl}/conversations`,body);}
  directMessages(conversationId:string,query:PaginationQuery={}):Observable<Paginated<DirectMessage>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<DirectMessage>>(`${environment.apiBaseUrl}/conversations/${conversationId}/messages`,{params:this.params(query)});}
  sendDirectMessage(conversationId:string,content:string,attachmentIds?:string[]):Observable<DirectMessage>{return environment.useMock?of({id:'new',conversationId,senderId:'me',content,attachmentUrls:[],createdAt:''}):this.http.post<DirectMessage>(`${environment.apiBaseUrl}/conversations/${conversationId}/messages`,{content,attachmentIds});}
  private params(query:object):HttpParams{let p=new HttpParams();Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)p=p.set(k,String(v));});return p;}
}
