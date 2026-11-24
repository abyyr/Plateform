import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-my-courses',
  standalone: true,
  imports:[RouterLink],
  templateUrl: './my-courses.component.html',
  styleUrl: './my-courses.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyCoursesComponent {readonly filter=signal('all');readonly search=signal('');readonly courses=[{name:'UX/UI Design Avancé',category:'IT & Software',status:'publie',students:41,rating:'4.9',revenue:'1 230€',completion:78,icon:'💡'},{name:'Fondamentaux UX Design',category:'UX',status:'publie',students:28,rating:'4.7',revenue:'840€',completion:62,icon:'🎨'},{name:'Figma Masterclass',category:'Design',status:'publie',students:35,rating:'4.8',revenue:'770€',completion:55,icon:'🖥️'},{name:'Design System Pro',category:'Design',status:'brouillon',students:0,rating:'—',revenue:'—',completion:25,icon:'✨'}];visible(c:any){const q=this.search().toLowerCase();return (this.filter()==='all'||c.status===this.filter())&&(!q||c.name.toLowerCase().includes(q));}}
