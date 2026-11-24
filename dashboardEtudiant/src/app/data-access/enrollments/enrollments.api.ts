import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Enrollment } from '../../core/models/enrollment.model';
import { Progress } from '../../core/models/enrollment.model';

@Injectable({ providedIn: 'root' })
export class EnrollmentsApi {
  private readonly http=inject(HttpClient); private readonly base=`${environment.apiBaseUrl}/enrollments`;
  list(query: PaginationQuery & { status?: string; type?: string; courseId?: string; studentId?: string }={}): Observable<Paginated<Enrollment>> { return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Enrollment>>(this.base,{params:this.params(query)}); }
  create(courseId:string,type?:string):Observable<Enrollment>{return environment.useMock?of(this.mock(courseId)):this.http.post<Enrollment>(this.base,{courseId,type});}
  createManual(body:{studentId:string;courseId:string;motif:string;notify:boolean}):Observable<Enrollment>{return environment.useMock?of(this.mock(body.courseId)):this.http.post<Enrollment>(`${this.base}/manual`,body);}
  validate(id:string,reason?:string):Observable<Enrollment>{return environment.useMock?of(this.mock('')):this.http.patch<Enrollment>(`${this.base}/${id}/validate`,{reason});}
  reject(id:string,reason:string):Observable<Enrollment>{return environment.useMock?of(this.mock('')):this.http.patch<Enrollment>(`${this.base}/${id}/reject`,{reason});}
  delete(id:string):Observable<void>{return environment.useMock?of(undefined):this.http.delete<void>(`${this.base}/${id}`);}
  myProgress():Observable<Progress[]>{return environment.useMock?of([]):this.http.get<Progress[]>(`${environment.apiBaseUrl}/progress/me`);}
  courseProgress(courseId:string):Observable<Progress>{return environment.useMock?of({id:'progress',studentId:'me',courseId,completedLessons:0,totalLessons:0,percentage:0,timeSpentMinutes:0}):this.http.get<Progress>(`${environment.apiBaseUrl}/courses/${courseId}/progress/me`);}
  private params(query:object):HttpParams{let p=new HttpParams();Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)p=p.set(k,String(v));});return p;}
  private mock(courseId:string):Enrollment{return{id:'new',studentId:'me',courseId,status:'pending',type:'online',amount:0,currency:'EUR',requestedAt:'2026-03-17T00:00:00Z'};}
}
