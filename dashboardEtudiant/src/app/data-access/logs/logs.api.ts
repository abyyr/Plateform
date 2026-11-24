import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { SystemLog } from '../../core/models/system.model';

@Injectable({ providedIn: 'root' })
export class LogsApi {
  private readonly http=inject(HttpClient);
  private readonly base=`${environment.apiBaseUrl}/logs`;
  list(query:PaginationQuery & {level?:string;source?:string;dateFrom?:string;dateTo?:string}={}):Observable<Paginated<SystemLog>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<SystemLog>>(this.base,{params:this.params(query)});}
  analyze(id:string):Observable<unknown>{return environment.useMock?of({id,status:'analyzed'}):this.http.post<unknown>(`${this.base}/${id}/analyze`,{});}
  blockIp(ip:string,reason:string,duration:number):Observable<void>{return environment.useMock?of(undefined):this.http.post<void>(`${environment.apiBaseUrl}/logs/block-ip`,{ip,reason,duration});}
  export(format:'csv'|'xlsx',query:PaginationQuery={}):Observable<Blob>{return environment.useMock?of(new Blob()) : this.http.get(`${environment.apiBaseUrl}/exports/logs`,{params:this.params({...query,format}),responseType:'blob'});}
  private params(query:object):HttpParams{let p=new HttpParams();Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)p=p.set(k,String(v));});return p;}
}
