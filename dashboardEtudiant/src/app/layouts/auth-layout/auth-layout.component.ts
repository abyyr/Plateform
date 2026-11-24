import { ChangeDetectionStrategy, Component } from '@angular/core'; import { RouterOutlet } from '@angular/router';
@Component({ selector:'app-auth-layout', standalone:true, imports:[RouterOutlet], changeDetection:ChangeDetectionStrategy.OnPush, template:`<main><router-outlet /></main>`, styles:[`main{min-height:100dvh;display:grid;place-items:center;padding:1rem}`] })
export class AuthLayout {}
