import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-schedule',
  standalone: true,
  templateUrl: './schedule.component.html',
  styleUrl: './schedule.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleComponent {readonly modal=signal<any|null>(null);readonly createModal=signal(false);readonly days=Array.from({length:31},(_,i)=>i+1);readonly live=[17,20,24,27];readonly exams=[18,25];readonly office=[17,19,22,26];open(d:number){this.modal.set({day:d,title:d===18?'Examen UX/UI':d===17?'UX/UI Live':'Session planifiée'});} }
