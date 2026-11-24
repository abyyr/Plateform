import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-students',
  standalone: true,
  templateUrl: './students.component.html',
  styleUrl: './students.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StudentsComponent {readonly filter=signal('all');readonly search=signal('');readonly selected=signal<any>({name:'Amira Mansouri',initials:'AM',course:'UX/UI Design Avancé',progress:'92%',score:'94/100',last:'Aujourd’hui'});readonly students=[{name:'Amira Mansouri',initials:'AM',course:'UX/UI Design Avancé',progress:'92%',score:'94/100',last:'Auj.',status:'actif'},{name:'Nadia Drissi',initials:'ND',course:'Figma Masterclass',progress:'85%',score:'88/100',last:'1j',status:'actif'},{name:'Rim Benali',initials:'RB',course:'Fondamentaux UX',progress:'80%',score:'82/100',last:'2j',status:'actif'},{name:'Kacem Youssef',initials:'KY',course:'UX/UI Design',progress:'67%',score:'76/100',last:'5j',status:'difficulte'}];visible(s:any){const q=this.search().toLowerCase();return (this.filter()==='all'||s.status===this.filter())&&(!q||s.name.toLowerCase().includes(q)||s.course.toLowerCase().includes(q));}select(s:any){this.selected.set(s);}}
