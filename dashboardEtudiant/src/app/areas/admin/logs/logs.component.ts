import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-logs',
  standalone: true,
  templateUrl: './logs.component.html',
  styleUrl: './logs.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogsComponent {readonly filter=signal('all');readonly logs=[{type:'error',level:'ERROR',source:'DB Connection',message:'Connection pool exhausted — retrying (3/5)'},{type:'error',level:'ERROR',source:'Upload Service',message:'File size limit exceeded — user ID 2847'},{type:'warn',level:'WARN',source:'Auth Service',message:'5 failed login attempts — potential brute force'},{type:'warn',level:'WARN',source:'Memory',message:'RAM usage reached 61%'},{type:'info',level:'INFO',source:'Backup',message:'Sauvegarde quotidienne — succès (2.4 GB)'},{type:'info',level:'INFO',source:'User Service',message:'Nouveau formateur créé — Amine Nasri'}];visible(l:any){return this.filter()==='all'||l.type===this.filter();}}
