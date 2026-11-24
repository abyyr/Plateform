import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  login(role: 'admin' | 'trainer' | 'student'): void {
    const emails = { admin: 'admin@test.com', trainer: 'trainer@test.com', student: 'student@test.com' };
    this.auth.login(emails[role], 'test');
    void this.router.navigate([`/${role}`]);
  }
}
