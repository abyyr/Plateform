import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-overview',
  standalone: true,
  imports:[RouterLink],
  templateUrl: './overview.component.html',
  styleUrl: './overview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewComponent {
  readonly selectedDay=signal(16);
  readonly month=signal('Mars 2026');
  readonly search=signal('');
  readonly stats=[
    {icon:'📚',value:'4',label:'Cours en cours',tone:'mint'},
    {icon:'✅',value:'12',label:'Cours terminés',tone:'rose'},
    {icon:'⏱',value:'48h',label:'Temps d’étude',tone:'yel'},
    {icon:'⚡',value:'2 450',label:'XP gagnés',tone:'sky'},
  ];
  readonly courses=[
    {title:'UX/UI Design Fondamentaux',teacher:'Sarah Martin',progress:68,emoji:'🎨',color:'#7C3AED',lessons:'17/25 leçons'},
    {title:'Développement Web Moderne',teacher:'Karim Benali',progress:42,emoji:'💻',color:'#059669',lessons:'10/24 leçons'},
    {title:'Motion Design avec CSS',teacher:'Nadia Laurent',progress:85,emoji:'🎬',color:'#DB2777',lessons:'21/25 leçons'},
  ];
  readonly calendarDays=[22,23,24,25,26,27,28,29,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,1,2,3,4];
  selectDay(day:number){this.selectedDay.set(day);}
}
