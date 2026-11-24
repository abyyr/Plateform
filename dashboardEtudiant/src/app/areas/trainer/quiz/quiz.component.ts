import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-quiz',
  standalone: true,
  templateUrl: './quiz.component.html',
  styleUrl: './quiz.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuizComponent {readonly filter=signal('all');readonly correction=signal<any|null>(null);readonly createModal=signal(false);readonly score=signal(90);readonly quizzes=[{name:'Examen Final UX/UI Design',type:'examen',attempts:41,average:'82%'},{name:'Quiz Principes UX',type:'quiz',attempts:38,average:'87%'},{name:'Quiz Wireframing Avancé',type:'quiz',attempts:35,average:'74%'},{name:'Devoir Maquette Figma',type:'devoir',attempts:28,average:'86%'}];visible(q:any){return this.filter()==='all'||q.type===this.filter();}open(name:string,assignment:string){this.correction.set({name,assignment});}}
