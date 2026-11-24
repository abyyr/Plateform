import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-badges',
  standalone: true,
  templateUrl: './badges.component.html',
  styleUrl: './badges.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BadgesComponent {
  readonly selected=signal<any|null>(null);
  readonly badges=[
    {icon:'🏆',name:'Premier Pas',desc:'Premier cours terminé',xp:50,date:'12 mars 2026',tone:'yel'},
    {icon:'🔥',name:'Série 7 jours',desc:'Étudier 7 jours',xp:150,date:'10 mars 2026',tone:'peach'},
    {icon:'⚡',name:'Quiz Master',desc:'Obtenir 90% à un quiz',xp:200,date:'8 mars 2026',tone:'sky'},
    {icon:'🎨',name:'Designer',desc:'Terminer un cours design',xp:300,date:'5 mars 2026',tone:'vxl'},
  ];
  readonly locked=['📚','🧠','🚀','🌟'];
  open(b:any){this.selected.set(b);}
}
