import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Quiz, QuizAttempt } from '../../core/models/quiz.model';

@Injectable({ providedIn: 'root' })
export class ExamsApi {
  private readonly http=inject(HttpClient);
  list(query:PaginationQuery & { type?: string }={}):Observable<Paginated<Quiz>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Quiz>>(`${environment.apiBaseUrl}/quizzes`,{params:{...query}});}
  create(body:Partial<Quiz>):Observable<Quiz>{return environment.useMock?of({id:'new',courseId:'',title:'Examen',type:'exam',durationMinutes:60,questionCount:30,status:'draft'}):this.http.post<Quiz>(`${environment.apiBaseUrl}/quizzes`,body);}
  attempts(query:PaginationQuery & { quizId?: string }={}):Observable<Paginated<QuizAttempt>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<QuizAttempt>>(`${environment.apiBaseUrl}/quiz-attempts`,{params:{...query}});}
  correctSubmission(id:string,score:number,feedback:string):Observable<unknown>{return environment.useMock?of(undefined):this.http.post<unknown>(`${environment.apiBaseUrl}/submissions/${id}/correct`,{score,feedback});}
}
