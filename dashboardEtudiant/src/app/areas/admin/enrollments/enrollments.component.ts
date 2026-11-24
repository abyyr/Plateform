import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-enrollments',
  standalone: true,
  templateUrl: './enrollments.component.html',
  styleUrl: './enrollments.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnrollmentsComponent {readonly filter=signal('all');readonly modal=signal(false);readonly rows=[{student:'Houda Trabelsi',course:'UX/UI Design Avancé',type:'Manuelle',amount:'Gratuit',status:'attente'},{student:'Bilel Saad',course:'Figma Masterclass',type:'Hors ligne',amount:'49€',status:'hors-ligne'},{student:'Amira Mansouri',course:'UX/UI Design Avancé',type:'En ligne',amount:'49€',status:'validee'},{student:'Nadia Drissi',course:'Figma Masterclass',type:'En ligne',amount:'39€',status:'validee'}];visible(r:any){return this.filter()==='all'||r.status===this.filter();}}
