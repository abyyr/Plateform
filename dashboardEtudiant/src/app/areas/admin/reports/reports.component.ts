import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-reports',
  standalone: true,
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportsComponent {readonly generated=signal('');readonly reports=[{icon:'📈',name:'Rapport Progression',desc:'Complétion par cours, notes, temps passé et difficultés.'},{icon:'💰',name:'Rapport Ventes',desc:'CA, top cours, ventes payantes et remboursements.'},{icon:'👥',name:'Rapport Utilisateurs',desc:'Inscriptions, rétention et répartition par rôle.'}];generate(name:string){this.generated.set(name);}}
