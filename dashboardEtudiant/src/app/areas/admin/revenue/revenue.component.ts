import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-revenue',
  standalone: true,
  templateUrl: './revenue.component.html',
  styleUrl: './revenue.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RevenueComponent {readonly period=signal('Mois');readonly revenue=[11840,13200,12760,15160,16330,17840,18420];readonly months=['Jan','Fév','Mar','Avr','Mai','Jun','Jul'];readonly tx=[{id:'#4821',student:'Amira Mansouri',course:'UX/UI Design Avancé',amount:'+49€',type:'En ligne',status:'Réussi'},{id:'#4820',student:'Nadia Drissi',course:'Figma Masterclass',amount:'+39€',type:'En ligne',status:'Réussi'},{id:'#4819',student:'Bilel Saad',course:'Figma Masterclass',amount:'49€',type:'Hors ligne',status:'En attente'}];}
