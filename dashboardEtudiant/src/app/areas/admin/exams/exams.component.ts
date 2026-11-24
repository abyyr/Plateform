import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-exams',
  standalone: true,
  templateUrl: './exams.component.html',
  styleUrl: './exams.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExamsComponent {readonly filter=signal('all');readonly rows=[{name:'Quiz Wireframing Avancé',course:'UX/UI Design Avancé',type:'qcm',attempts:234,score:82,success:'91%'},{name:'Examen Final — UX Design',course:'UX/UI Design Avancé',type:'examen',attempts:87,score:74,success:'78%'},{name:'Devoir — Maquette Figma',course:'Figma Masterclass',type:'devoir',attempts:156,score:86,success:'94%'},{name:'Quiz Animations CSS',course:'Motion Design CSS',type:'qcm',attempts:198,score:68,success:'62%'}];visible(r:any){return this.filter()==='all'||r.type===this.filter();}}
