import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Session } from '../../core/models/session.model';

@Injectable({ providedIn: 'root' })
export class ScheduleApi {
  private readonly http=inject(HttpClient); private readonly base=`${environment.apiBaseUrl}/sessions`;
  list(query:PaginationQuery & {type?:string;status?:string;dateFrom?:string;dateTo?:string;courseId?:string}={}):Observable<Paginated<Session>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Session>>(this.base,{params:this.params(query)});}
  create(body:Partial<Session>):Observable<Session>{return environment.useMock?of({id:'new',courseId:body.courseId ?? '',trainerId:'me',title:body.title ?? 'Session',type:body.type ?? 'live',startsAt:body.startsAt ?? '',endsAt:body.endsAt ?? '',roomOrUrl:'',participantIds:[],status:'scheduled'}):this.http.post<Session>(this.base,body);}
  update(id:string,body:Partial<Session>):Observable<Session>{return environment.useMock?of({id,courseId:'',trainerId:'me',title:'Session',type:'live',startsAt:'',endsAt:'',roomOrUrl:'',participantIds:[],status:'scheduled'}):this.http.patch<Session>(`${this.base}/${id}`,body);}
  delete(id:string):Observable<void>{return environment.useMock?of(undefined):this.http.delete<void>(`${this.base}/${id}`);}
  start(id:string):Observable<Session>{return environment.useMock?of({id,courseId:'',trainerId:'me',title:'Live',type:'live',startsAt:'',endsAt:'',roomOrUrl:'',participantIds:[],status:'live'}):this.http.post<Session>(`${this.base}/${id}/start`,{});}
  remind(id:string,participantIds?:string[]):Observable<void>{return environment.useMock?of(undefined):this.http.post<void>(`${this.base}/${id}/remind`,{participantIds});}
  private params(query:object):HttpParams{let p=new HttpParams();Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)p=p.set(k,String(v));});return p;}
}
