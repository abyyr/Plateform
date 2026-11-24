import { ChangeDetectionStrategy, Component, input } from '@angular/core';
@Component({ selector:'app-page-header', standalone:true, changeDetection:ChangeDetectionStrategy.OnPush, template:`<header><h1>{{title()}}</h1><p>{{description()}}</p></header>`, styles:[`header{margin-bottom:1.5rem}h1{margin:0 0 .35rem}p{margin:0;color:#6b7280}`] })
export class PageHeaderComponent { readonly title=input.required<string>(); readonly description=input<string>(''); }
