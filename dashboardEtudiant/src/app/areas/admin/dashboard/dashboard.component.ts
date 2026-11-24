import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports:[RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent {
  readonly period=signal('Mois');
  readonly selected=signal<any|null>(null);
  readonly kpis=[
    {icon:'👥',value:'3 208',label:'Utilisateurs total',meta:'↑ +124 ce mois',color:'#6D28D9',bg:'#EDE9FE'},
    {icon:'📚',value:'47',label:'Cours publiés',meta:'↑ +3 cette semaine',color:'#0D9488',bg:'#CCFBF1'},
    {icon:'💰',value:'18 420€',label:'Revenus du mois',meta:'↑ +22% vs N-1',color:'#D97706',bg:'#FEF3C7'},
    {icon:'⚠️',value:'20',label:'Éléments en attente',meta:'12 inscriptions · 8 avis',color:'#DC2626',bg:'#FEE2E2'},
  ];
  readonly revenue=[11840,13200,12760,15160,16330,17840,18420];
  readonly months=['Jan','Fév','Mar','Avr','Mai','Jun','Jul'];
  readonly topCourses=[
    {name:'UX/UI Design Avancé',trainer:'Karim Benzali',count:'1 240',revenue:'6 200€',score:'4.9',status:'Publié',icon:'💡'},
    {name:'Figma Masterclass',trainer:'Karim Benzali',count:'892',revenue:'4 460€',score:'4.8',status:'Publié',icon:'🖥️'},
    {name:'Motion Design CSS',trainer:'Leila Benhamed',count:'634',revenue:'3 170€',score:'4.7',status:'Publié',icon:'🎬'},
  ];
  setPeriod(v:string){this.period.set(v);}
  open(title:string,sub:string){this.selected.set({title,sub});}
  revenueLabel(v:number):string{return `${Math.round(v/1000)}k€`;}
}
