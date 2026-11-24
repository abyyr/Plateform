import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-my-courses',
  standalone: true,
  templateUrl: './my-courses.component.html',
  styleUrl: './my-courses.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyCoursesComponent {
  readonly tab=signal('tous');
  readonly view=signal<'grid'|'list'>('grid');
  readonly search=signal('');
  readonly chaptersOpen=signal(false);
  readonly courses=[
    {title:'UX/UI Design Fondamentaux',category:'Design',teacher:'Sarah Martin',progress:68,status:'en-cours',emoji:'🎨',color:'#7C3AED',lessons:'17/25'},
    {title:'Développement Web Moderne',category:'Développement',teacher:'Karim Benali',progress:42,status:'en-cours',emoji:'💻',color:'#059669',lessons:'10/24'},
    {title:'Motion Design avec CSS',category:'Design',teacher:'Nadia Laurent',progress:85,status:'en-cours',emoji:'🎬',color:'#DB2777',lessons:'21/25'},
    {title:'Data Science & Machine Learning',category:'Data',teacher:'Marc Dubois',progress:100,status:'terminé',emoji:'📊',color:'#0284C7',lessons:'30/30'},
  ];
  setTab(tab:string){this.tab.set(tab);}
  visible(course:any){const tabOk=this.tab()==='tous'||course.status===this.tab();const q=this.search().toLowerCase();return tabOk&&(!q||course.title.toLowerCase().includes(q));}
}
