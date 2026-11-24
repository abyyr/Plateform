import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Badge, Certificate, StudentBadge } from '../../core/models/badge-certificate.model';

@Injectable({ providedIn: 'root' })
export class BadgesApi {
  private readonly http=inject(HttpClient); private readonly base=`${environment.apiBaseUrl}/badges`;
  list(query:PaginationQuery={}):Observable<Paginated<Badge>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Badge>>(this.base,{params:this.params(query)});}
  create(body:Partial<Badge>):Observable<Badge>{return environment.useMock?of({id:'new',name:body.name ?? '',description:'',icon:'🏅',xpReward:body.xpReward ?? 0,rule:'',isLocked:false}):this.http.post<Badge>(this.base,body);}
  update(id:string,body:Partial<Badge>):Observable<Badge>{return environment.useMock?of({id,name:'Badge',description:'',icon:'🏅',xpReward:0,rule:'',isLocked:false}):this.http.patch<Badge>(`${this.base}/${id}`,body);}
  delete(id:string):Observable<void>{return environment.useMock?of(undefined):this.http.delete<void>(`${this.base}/${id}`);}
  award(id:string,studentId:string):Observable<StudentBadge>{return environment.useMock?of({id:'new',studentId,badgeId:id,awardedAt:'2026-03-17T00:00:00Z'}):this.http.post<StudentBadge>(`${this.base}/${id}/award`,{studentId});}
  mine():Observable<StudentBadge[]>{return environment.useMock?of([]):this.http.get<StudentBadge[]>(`${environment.apiBaseUrl}/students/me/badges`);}
  certificates(query:PaginationQuery & {studentId?:string;courseId?:string}={}):Observable<Paginated<Certificate>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Certificate>>(`${environment.apiBaseUrl}/certificates`,{params:this.params(query)});}
  downloadCertificate(id:string):Observable<Blob>{return environment.useMock?of(new Blob(['PDF'])):this.http.get(`${environment.apiBaseUrl}/certificates/${id}/download`,{responseType:'blob'});}
  resendCertificate(id:string,email?:string):Observable<void>{return environment.useMock?of(undefined):this.http.post<void>(`${environment.apiBaseUrl}/certificates/${id}/resend`,{email});}
  verifyCertificate(code:string):Observable<Certificate>{return environment.useMock?of({id:'cert',studentId:'',courseId:'',score:100,issuedAt:'',downloadCount:0,verificationCode:code}):this.http.get<Certificate>(`${environment.apiBaseUrl}/certificates/verify/${code}`);}
  certificateConfig():Observable<unknown>{return environment.useMock?of({}):this.http.get<unknown>(`${environment.apiBaseUrl}/certificate-config`);}
  updateCertificateConfig(body:unknown):Observable<unknown>{return environment.useMock?of(body):this.http.put<unknown>(`${environment.apiBaseUrl}/certificate-config`,body);}
  private params(query:object):HttpParams{let p=new HttpParams();Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)p=p.set(k,String(v));});return p;}
}
