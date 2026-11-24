import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-courses',
  standalone: true,
  templateUrl: './courses.component.html',
  styleUrl: './courses.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoursesComponent { readonly filter=signal('all');readonly courses=[{name:'UX/UI Design Avancé',status:'publie',trainer:'Karim Benzali',category:'IT & Software',enrollments:'1 240',revenue:'6 200€',score:'4.9',icon:'💡'},{name:'Figma Masterclass',status:'publie',trainer:'Karim Benzali',category:'Design',enrollments:'892',revenue:'4 460€',score:'4.8',icon:'🖥️'},{name:'Design System Pro',status:'validation',trainer:'Amine Nasri',category:'Design',enrollments:'—',revenue:'—',score:'—',icon:'✨'},{name:'Motion Design CSS',status:'publie',trainer:'Leila Benhamed',category:'Dev Web',enrollments:'634',revenue:'3 170€',score:'4.7',icon:'🎬'},{name:'Branding & Identité',status:'brouillon',trainer:'Leila Benhamed',category:'Design',enrollments:'—',revenue:'—',score:'—',icon:'🎨'}];visible(c:any){return this.filter()==='all'||c.status===this.filter();}}
