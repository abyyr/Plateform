import { ChangeDetectionStrategy, Component, input } from '@angular/core';
@Component({ selector:'app-empty-state', standalone:true, changeDetection:ChangeDetectionStrategy.OnPush, template:`<section>{{message()}}</section>`, styles:[`section{padding:2rem;text-align:center;border:1px dashed #d1d5db;border-radius:.75rem;color:#6b7280}`] })
export class EmptyStateComponent { readonly message=input<string>('Aucune donnée disponible'); }
