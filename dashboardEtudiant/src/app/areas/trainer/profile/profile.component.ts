import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-profile',
  standalone: true,
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileComponent {readonly editing=signal(false);readonly skills=signal(['UX Design','Figma','Design System','UX Research','Mobile UX','Prototypage','Accessibilité','Copywriting UX']);removeSkill(s:string){this.skills.update(v=>v.filter(x=>x!==s));}}
