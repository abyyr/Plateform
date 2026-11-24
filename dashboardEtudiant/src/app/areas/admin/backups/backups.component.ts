import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-backups',
  standalone: true,
  templateUrl: './backups.component.html',
  styleUrl: './backups.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackupsComponent {readonly running=signal(false);readonly rows=[{date:'17 mars 2026 · 03:00',type:'Auto quotidien',size:'2.4 GB',status:'Succès'},{date:'16 mars 2026 · 03:00',type:'Auto quotidien',size:'2.4 GB',status:'Succès'},{date:'15 mars 2026 · 14:22',type:'Manuel',size:'2.3 GB',status:'Succès'},{date:'10 mars 2026 · 03:00',type:'Auto quotidien',size:'—',status:'Échec'}];run(){this.running.set(true);}}
