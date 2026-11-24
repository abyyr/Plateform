import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-quiz',
  standalone: true,
  templateUrl: './quiz.component.html',
  styleUrl: './quiz.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuizComponent {
  readonly playerOpen=signal(false);
  readonly finished=signal(false);
  readonly current=signal(0);
  readonly selected=signal<number|null>(null);
  readonly score=signal(80);
  readonly questions=[
    {q:'Quel est le ratio de contraste minimum WCAG AA pour le texte normal ?',options:['3:1','4.5:1','7:1','2:1'],correct:1,explanation:'WCAG AA exige 4.5:1 pour le texte normal.'},
    {q:'Quelle méthode UX teste la navigation avec de vrais utilisateurs ?',options:['A/B Testing','Tree Testing','Heuristic Evaluation','Card Sorting'],correct:3,explanation:'Le Card Sorting aide à tester la structure de navigation.'},
  ];
  start(){this.playerOpen.set(true);this.finished.set(false);this.current.set(0);this.selected.set(null);}
  close(){this.playerOpen.set(false);}
  answer(i:number){if(this.selected()==null)this.selected.set(i);}
  next(){if(this.current()<this.questions.length-1){this.current.update(v=>v+1);this.selected.set(null);}else{this.finished.set(true);this.score.set(80);}}
}
