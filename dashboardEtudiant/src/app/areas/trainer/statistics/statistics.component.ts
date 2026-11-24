import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-statistics',
  standalone: true,
  templateUrl: './statistics.component.html',
  styleUrl: './statistics.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatisticsComponent {readonly period=signal('Mois');readonly revenues=[1840,2020,1760,2160,2330,2840];readonly months=['Jan','Fév','Mar','Avr','Mai','Jun'];readonly heat=Array.from({length:84},(_,i)=>(i*7+11)%5);}
