import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PlatformSettings, UserPreferences } from '../../core/models/settings.model';

@Injectable({ providedIn: 'root' })
export class SettingsApi {
  private readonly http=inject(HttpClient);
  platform():Observable<PlatformSettings>{return environment.useMock?of({platformName:'EmoClass',platformUrl:'https://emoclass.com',adminEmail:'admin@emoclass.com',timezone:'UTC+1',defaultLanguage:'Français',currency:'EUR',smtpHost:'',smtpPort:587,senderEmail:'',senderName:'EmoClass',twoFactorRequired:true,jwtLifetimeMinutes:15,retentionDays:30,backupDestination:'local'}):this.http.get<PlatformSettings>(`${environment.apiBaseUrl}/settings`);}
  updatePlatform(body:Partial<PlatformSettings>):Observable<PlatformSettings>{return environment.useMock?of({platformName:'EmoClass',platformUrl:'',adminEmail:'',timezone:'UTC+1',defaultLanguage:'Français',currency:'EUR',smtpHost:'',smtpPort:587,senderEmail:'',senderName:'EmoClass',twoFactorRequired:true,jwtLifetimeMinutes:15,retentionDays:30,backupDestination:'local',...body}):this.http.patch<PlatformSettings>(`${environment.apiBaseUrl}/settings`,body);}
  testSmtp(recipient:string):Observable<void>{return environment.useMock?of(undefined):this.http.post<void>(`${environment.apiBaseUrl}/settings/smtp/test`,{recipient});}
  preferences():Observable<UserPreferences>{return environment.useMock?of({userId:'me',emailNotifications:true,courseReminders:true,forumNotifications:true,theme:'light',accentColor:'#0D9488',language:'Français'}):this.http.get<UserPreferences>(`${environment.apiBaseUrl}/settings/preferences/me`);}
  updatePreferences(body:Partial<UserPreferences>):Observable<UserPreferences>{return environment.useMock?of({userId:'me',emailNotifications:true,courseReminders:true,forumNotifications:true,theme:'light',accentColor:'#0D9488',language:'Français',...body}):this.http.patch<UserPreferences>(`${environment.apiBaseUrl}/settings/preferences/me`,body);}
}
