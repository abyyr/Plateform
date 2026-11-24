import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Report } from '../../core/models/backup-report.model';

@Injectable({ providedIn: 'root' })
export class ReportsApi {
  private readonly http=inject(HttpClient); private readonly base=`${environment.apiBaseUrl}/reports`;
  list(query:PaginationQuery & {type?:string;status?:string}={}):Observable<Paginated<Report>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Report>>(this.base,{params:this.params(query)});}
  generate(body:{type:Report['type'];period:string;format:'pdf'|'csv'|'both'}):Observable<Report>{return environment.useMock?of({id:'new',type:body.type,title:'Rapport',format:body.format,scheduled:false,recipientIds:[],createdAt:''}):this.http.post<Report>(`${this.base}/generate`,body);}
  download(id:string):Observable<Blob>{return environment.useMock?of(new Blob()) : this.http.get(`${this.base}/${id}/download`,{responseType:'blob'});}
  schedule(body:{type:Report['type'];format:'pdf'|'csv'|'both';cron:string;recipientIds:string[]}):Observable<Report>{return environment.useMock?of({id:'new',type:body.type,title:'Rapport programmé',format:body.format,scheduled:true,scheduleCron:body.cron,recipientIds:body.recipientIds,createdAt:''}):this.http.post<Report>(`${this.base}/schedule`,body);}
  updateSchedule(id:string,body:{enabled:boolean;cron:string;recipients:string[]}):Observable<Report>{return environment.useMock?of({id,type:'progress',title:'Rapport',format:'pdf',scheduled:body.enabled,scheduleCron:body.cron,recipientIds:body.recipients,createdAt:''}):this.http.patch<Report>(`${this.base}/${id}/schedule`,body);}
  private params(query:object):HttpParams{let p=new HttpParams();Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)p=p.set(k,String(v));});return p;}
}
