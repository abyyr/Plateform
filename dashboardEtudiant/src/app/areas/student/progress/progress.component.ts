import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-progress',
  standalone: true,
  templateUrl: './progress.component.html',
  styleUrl: './progress.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressComponent {
  readonly period=signal('Mois');
  readonly stats=[
    {icon:'🔥',value:'12',label:'Jours consécutifs'},
    {icon:'📚',value:'48',label:'Leçons terminées'},
    {icon:'🎯',value:'82%',label:'Taux de réussite'},
    {icon:'⏱',value:'48h',label:'Temps d’étude'},
    {icon:'🏆',value:'12',label:'Badges obtenus'},
  ];
  readonly bars=[45,62,38,78,92,55,70];
  readonly streak=['✓','✓','✓','✓','·','✓','✓','✓','✗','✓','✓','✓','✓','✓','✓','✓','✓','✓','✓','✓','🔥'];
  setPeriod(v:string){this.period.set(v);}
}
