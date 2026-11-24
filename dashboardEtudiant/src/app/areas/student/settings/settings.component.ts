import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-settings',
  standalone: true,
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  readonly section=signal('notifications');
  readonly saved=signal(false);
  selectSection(section:string){this.section.set(section);}
  save(){this.saved.set(true);}
}
