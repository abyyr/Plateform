import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Quiz, QuizAnswer, QuizAttempt } from '../../core/models/quiz.model';

@Injectable({ providedIn: 'root' })
export class QuizzesApi {
  private readonly http=inject(HttpClient); private readonly base=`${environment.apiBaseUrl}/quizzes`;
  list(query:PaginationQuery & { type?:string; courseId?:string; status?:string }={}):Observable<Paginated<Quiz>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Quiz>>(this.base,{params:this.params(query)});}
  getById(id:string):Observable<Quiz>{return environment.useMock?of({id,courseId:'',title:'Quiz simulé',type:'quiz',durationMinutes:15,questionCount:10,status:'published'}):this.http.get<Quiz>(`${this.base}/${id}`);}
  create(body:Partial<Quiz>):Observable<Quiz>{return environment.useMock?of({id:'new',courseId:body.courseId ?? '',title:body.title ?? 'Quiz',type:body.type ?? 'quiz',durationMinutes:body.durationMinutes ?? 15,questionCount:body.questionCount ?? 10,status:'draft'}):this.http.post<Quiz>(this.base,body);}
  update(id:string,body:Partial<Quiz>):Observable<Quiz>{return this.getById(id);}
  delete(id:string):Observable<void>{return environment.useMock?of(undefined):this.http.delete<void>(`${this.base}/${id}`);}
  startAttempt(id:string):Observable<QuizAttempt>{return environment.useMock?of({id:'attempt',quizId:id,studentId:'me',answers:[],score:0,percentage:0,status:'in_progress',startedAt:'2026-03-17T00:00:00Z'}):this.http.post<QuizAttempt>(`${this.base}/${id}/attempts`,{});}
  answerAttempt(id:string,questionId:string,answer:string|number):Observable<QuizAttempt>{return environment.useMock?of({id,quizId:'',studentId:'me',answers:[{questionId,answer}],score:0,percentage:0,status:'in_progress',startedAt:'2026-03-17T00:00:00Z'}):this.http.patch<QuizAttempt>(`${environment.apiBaseUrl}/quiz-attempts/${id}/answer`,{questionId,answer});}
  submitAttempt(id:string,answers:QuizAnswer[]):Observable<QuizAttempt>{return environment.useMock?of({id,quizId:'',studentId:'me',answers,score:80,percentage:80,status:'submitted',startedAt:'2026-03-17T00:00:00Z',submittedAt:'2026-03-17T00:15:00Z'}):this.http.post<QuizAttempt>(`${environment.apiBaseUrl}/quiz-attempts/${id}/submit`,{answers});}
  attempts(query:PaginationQuery & {quizId?:string;studentId?:string;status?:string}={}):Observable<Paginated<QuizAttempt>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<QuizAttempt>>(`${environment.apiBaseUrl}/quiz-attempts`,{params:this.params(query)});}
  correctSubmission(id:string,score:number,feedback:string):Observable<unknown>{return environment.useMock?of(undefined):this.http.post<unknown>(`${environment.apiBaseUrl}/submissions/${id}/correct`,{score,feedback});}
  private params(query:object):HttpParams{let p=new HttpParams();Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)p=p.set(k,String(v));});return p;}
}
