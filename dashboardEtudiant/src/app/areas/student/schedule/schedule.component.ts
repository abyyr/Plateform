import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-schedule',
  standalone: true,
  templateUrl: './schedule.component.html',
  styleUrl: './schedule.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleComponent {
  readonly view=signal('Mois');
  readonly selected=signal<any|null>(null);
  readonly days=Array.from({length:31},(_,i)=>i+1);
  readonly events:Record<number,{title:string;color:string}>={
    16:{title:'UX/UI Live',color:'purple'},
    17:{title:'Motion CSS',color:'mint'},
    18:{title:'Examen Motion',color:'peach'},
    20:{title:'Dev Web',color:'rose'},
    25:{title:'Séminaire Figma',color:'purple'},
    28:{title:'Exam Final UX',color:'peach'},
  };
  open(day:number){if(this.events[day])this.selected.set({day,...this.events[day]});}
  setView(v:string){this.view.set(v);}
}
