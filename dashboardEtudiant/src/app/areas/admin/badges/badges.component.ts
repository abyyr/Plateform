import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-badges',
  standalone: true,
  templateUrl: './badges.component.html',
  styleUrl: './badges.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BadgesComponent {readonly modal=signal(false);readonly badges=[{icon:'🥇',name:'Premier cours',count:'847 fois'},{icon:'🔥',name:'Assidu',count:'312 fois'},{icon:'🎯',name:'Expert',count:'98 fois'},{icon:'⚡',name:'Rapide',count:'234 fois'},{icon:'💬',name:'Communauté',count:'156 fois'}];readonly certificates=[{student:'Amira Mansouri',course:'UX/UI Design Avancé',score:94},{student:'Nadia Drissi',course:'Figma Masterclass',score:88},{student:'Rim Benali',course:'Motion Design CSS',score:91}];}
