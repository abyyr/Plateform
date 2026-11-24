import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Paginated, PaginationQuery } from '../../core/models/api.model';
import { Payment, Refund } from '../../core/models/payment.model';
import { Subscription } from '../../core/models/subscription.model';

@Injectable({ providedIn: 'root' })
export class RevenueApi {
  private readonly http=inject(HttpClient);
  payments(query:PaginationQuery & {type?:string;status?:string;dateFrom?:string;dateTo?:string}={}):Observable<Paginated<Payment>>{return environment.useMock?of({items:[],total:0,page:1,pageSize:20,totalPages:0}):this.http.get<Paginated<Payment>>(`${environment.apiBaseUrl}/payments`,{params:this.params(query)});}
  confirm(id:string,proof?:string):Observable<Payment>{return environment.useMock?of({id,enrollmentId:'',studentId:'',courseId:'',amount:0,currency:'EUR',type:'offline',status:'succeeded',createdAt:''}):this.http.post<Payment>(`${environment.apiBaseUrl}/payments/${id}/confirm`,{proof});}
  refund(id:string,reason:string):Observable<Refund>{return environment.useMock?of({id:'refund',paymentId:id,amount:0,currency:'EUR',reason,status:'pending',requestedBy:'admin'}):this.http.post<Refund>(`${environment.apiBaseUrl}/payments/${id}/refund`,{reason});}
  export(format:'csv'|'xlsx',query:PaginationQuery={}):Observable<Blob>{return environment.useMock?of(new Blob()) : this.http.get(`${environment.apiBaseUrl}/exports/payments`,{params:this.params({...query,format}),responseType:'blob'});}
  createSubscription(body:{plan:'free'|'pro'|'premium';currency:string}):Observable<Subscription>{return environment.useMock?of({id:'subscription',userId:'me',plan:body.plan,status:'active',currency:body.currency,price:0,startedAt:''}):this.http.post<Subscription>(`${environment.apiBaseUrl}/subscriptions`,body);}
  mySubscription():Observable<Subscription>{return environment.useMock?of({id:'subscription',userId:'me',plan:'free',status:'active',currency:'EUR',price:0,startedAt:''}):this.http.get<Subscription>(`${environment.apiBaseUrl}/subscriptions/me`);}
  cancelSubscription(id:string):Observable<Subscription>{return environment.useMock?of({id,userId:'me',plan:'free',status:'cancelled',currency:'EUR',price:0,startedAt:''}):this.http.patch<Subscription>(`${environment.apiBaseUrl}/subscriptions/me/${id}/cancel`,{});}
  private params(query:object):HttpParams{let p=new HttpParams();Object.entries(query).forEach(([k,v])=>{if(v!==undefined&&v!==null)p=p.set(k,String(v));});return p;}
}
