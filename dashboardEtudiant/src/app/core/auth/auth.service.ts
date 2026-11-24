import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { User } from '../models/user.model';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly storageKey = 'dashboard-current-user';
  private readonly tokenKey = 'dashboard-token';
  private readonly users: readonly User[] = [
    { id:'1', name:'Administrateur', firstName:'Admin', lastName:'Principal', email:'admin@test.com', role:'admin', status:'active', createdAt:'2024-01-01T00:00:00Z' },
    { id:'2', name:'Formateur', firstName:'Karim', lastName:'Benzali', email:'trainer@test.com', role:'trainer', status:'active', createdAt:'2024-01-01T00:00:00Z' },
    { id:'3', name:'Étudiant', firstName:'Amira', lastName:'Mansouri', email:'student@test.com', role:'student', status:'active', createdAt:'2026-01-12T00:00:00Z' },
  ];
  readonly currentUser = signal<User | null>(this.readStoredUser());
  readonly isAuthenticated = computed(() => this.currentUser() !== null);

  login(email: string, password: string): boolean {
    void password;
    const user = this.users.find(item => item.email.toLowerCase() === email.trim().toLowerCase());
    if (!user) return false;
    this.currentUser.set(user);
    localStorage.setItem(this.storageKey, JSON.stringify(user));
    localStorage.setItem(this.tokenKey, `simulated-token-${user.role}`);
    return true;
  }
  logout(): void {
    this.currentUser.set(null);
    localStorage.removeItem(this.storageKey);
    localStorage.removeItem(this.tokenKey);
  }
  getToken(): string | null { return localStorage.getItem(this.tokenKey); }
  register(body:{firstName:string;lastName:string;email:string;password:string;role?:User['role']}):Observable<User>{
    if(environment.useMock){const role=body.role ?? 'student';return of({id:'new',name:`${body.firstName} ${body.lastName}`,firstName:body.firstName,lastName:body.lastName,email:body.email,role,status:'pending',createdAt:new Date().toISOString()});}
    return this.http.post<User>(`${environment.apiBaseUrl}/auth/register`,body);
  }
  forgotPassword(email:string):Observable<void>{
    return environment.useMock?of(undefined):this.http.post<void>(`${environment.apiBaseUrl}/auth/forgot-password`,{email});
  }
  resetPassword(token:string,newPassword:string):Observable<void>{
    return environment.useMock?of(undefined):this.http.post<void>(`${environment.apiBaseUrl}/auth/reset-password`,{token,newPassword});
  }
  refresh(refreshToken:string):Observable<{accessToken:string;refreshToken:string}>{
    return environment.useMock?of({accessToken:'mock-access',refreshToken:'mock-refresh'}):this.http.post<{accessToken:string;refreshToken:string}>(`${environment.apiBaseUrl}/auth/refresh`,{refreshToken});
  }
  private readStoredUser(): User | null {
    try { const value = localStorage.getItem(this.storageKey); return value ? JSON.parse(value) as User : null; }
    catch { return null; }
  }
}
