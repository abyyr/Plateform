import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Backup } from '../../core/models/backup-report.model';

@Injectable({ providedIn: 'root' })
export class BackupsApi {
  private readonly http=inject(HttpClient);
  private readonly base=`${environment.apiBaseUrl}/backups`;
  list(query:PaginationQuery & {status?:string;type?:string;dateFrom?:string;dateTo?:string}={}):Observable<Paginated<Backup>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Backup>>(this.base,{params:this.params(query)});}
  create(body:{type:'automatic'|'manual';destination:'local'|'s3'|'gcp'}):Observable<Backup>{return environment.useMock?of({id:'new',startedAt:'',type:body.type,status:'in_progress',destination:body.destination}):this.http.post<Backup>(this.base,body);}
  download(id:string):Observable<Blob>{return environment.useMock?of(new Blob()) : this.http.get(`${this.base}/${id}/download`,{responseType:'blob'});}
  restore(id:string,confirmation:boolean):Observable<void>{return environment.useMock?of(undefined):this.http.post<void>(`${this.base}/${id}/restore`,{confirmation});}
  private params(query:object):HttpParams{let p=new HttpParams();Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)p=p.set(k,String(v));});return p;}
}
