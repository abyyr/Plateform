import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-overview',
  standalone: true,
  imports:[RouterLink],
  templateUrl: './overview.component.html',
  styleUrl: './overview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewComponent {readonly courses=[{name:'UX/UI Design Avancé',tone:'teal',rating:'4.9',students:41,completion:78,progress:78},{name:'Fondamentaux UX',tone:'mint',rating:'4.7',students:28,completion:62,progress:62},{name:'Figma Masterclass',tone:'sky',rating:'4.8',students:35,completion:55,progress:55},{name:'UX Research',tone:'violet',rating:'4.6',students:24,completion:44,progress:44}];}
