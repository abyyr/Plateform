import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { MENU_CONFIG } from './menu.config';

@Component({
  selector:'app-dashboard-layout',
  standalone:true,
  imports:[RouterOutlet,RouterLink,RouterLinkActive],
  changeDetection:ChangeDetectionStrategy.OnPush,
  template:`
    <div class="layout" [class.theme-admin]="isAdmin()" [class.theme-student]="isStudent()" [class.theme-trainer]="isTrainer()">
      <button class="hamburger" type="button" aria-label="Ouvrir le menu" (click)="sidebarOpen.set(!sidebarOpen())">
        <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
      </button>
      <aside class="sidebar" [class.open]="sidebarOpen()">
        <a class="sidebar-logo" [routerLink]="isAdmin()?'/admin':isTrainer()?'/trainer':'/student'">
          <span class="logo-icon">✦</span>
          <span class="logo-text">DesignLMS</span>
        </a>
        <span class="nav-section-label">Navigation</span>
        <nav>
          @for(item of menu(); track item.link) {
            <a class="nav-item" [routerLink]="item.link" routerLinkActive="active"
               [routerLinkActiveOptions]="item.link === '/student' || item.link === '/admin' || item.link === '/trainer' ? {exact:true} : {exact:false}">
              @switch(item.icon) {
                @case('grid') { <svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg> }
                @case('book') { <svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5z"/></svg> }
                @case('pulse') { <svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg> }
                @case('calendar') { <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg> }
                @case('chat') { <svg viewBox="0 0 24 24"><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/></svg> }
                @case('users') { <svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/></svg> }
                @case('plus') { <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg> }
                @case('revenue') { <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg> }
                @case('reports') { <svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg> }
                @case('backup') { <svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg> }
                @case('badge') { <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 22 12 19 17 22 15.79 13.88"/></svg> }
                @case('quiz') { <svg viewBox="0 0 24 24"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg> }
                @case('profile') { <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg> }
                @default { <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06-2.83 2.83-.06-.06A1.65 1.65 0 0 0 15 19.4a1.65 1.65 0 0 0-1 .6l-.09.09H9.9l-.09-.09a1.65 1.65 0 0 0-1-.6 1.65 1.65 0 0 0-1.82.33l-.06.06-2.83-2.83.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-.6-1l-.09-.09V9.9l.09-.09a1.65 1.65 0 0 0 .6-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06 2.83-2.83.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-.6l.09-.09h4.02l.09.09a1.65 1.65 0 0 0 1 .6 1.65 1.65 0 0 0 1.82-.33l.06-.06 2.83 2.83-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 .6 1l.09.09v4.02l-.09.09a1.65 1.65 0 0 0-.6.8z"/></svg> }
              }
              <span>{{item.label}}</span>
              @if(item.badge) { <span class="nav-badge">{{item.badge}}</span> }
            </a>
          }
        </nav>
        <div class="sidebar-xp">
          <div class="sidebar-xp-row"><span>Niveau 12</span><strong>68%</strong></div>
          <div class="sidebar-xp-bg"><div class="sidebar-xp-fill"></div></div>
        </div>
        <div class="sidebar-footer">
          <a class="user-card" [routerLink]="isAdmin()?'/admin/settings':isTrainer()?'/trainer/profile':'/student/profile'" (click)="sidebarOpen.set(false)">
            <span class="av-sm">{{isTrainer()?'KB':isAdmin()?'SA':'AM'}}</span>
            <span><span class="u-name">{{isTrainer()?'Karim Benzali':isAdmin()?'Super Admin':(currentUser()?.name || 'Amira Mansouri')}}</span><span class="u-role">{{isTrainer()?'Formateur UX/UI':isAdmin()?'Administrateur':'Étudiante'}}</span></span>
          </a>
        </div>
      </aside>
      <section class="main-wrapper">
        <router-outlet />
      </section>
    </div>
  `,
  styles:[`
    .layout{min-height:100dvh}
    .sidebar{width:var(--sw);min-height:100vh;background:#fff;border-right:1.5px solid var(--border);display:flex;flex-direction:column;padding:24px 14px;position:fixed;top:0;left:0;z-index:100;box-shadow:var(--sh);overflow-y:auto}
    .sidebar-logo{display:flex;align-items:center;gap:10px;padding:0 8px;margin-bottom:24px}
    .logo-icon{width:42px;height:42px;border-radius:13px;background:var(--vgrad);display:flex;align-items:center;justify-content:center;font-size:20px;color:#fff;box-shadow:0 4px 14px rgba(124,58,237,.35)}
    .logo-text{font-family:'Poppins';font-weight:900;font-size:17px;background:var(--vgrad);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
    .nav-section-label{font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);padding:0 12px;margin:8px 0 6px}
    nav{display:block}
    .nav-item{display:flex;align-items:center;gap:10px;padding:10px 13px;border-radius:var(--rs);color:var(--muted);font-size:14px;font-weight:500;cursor:pointer;transition:.2s;margin-bottom:2px}
    .nav-item svg{width:17px;height:17px;stroke:currentColor;fill:none;flex-shrink:0}
    .nav-item:hover{background:var(--vxl);color:var(--v)}
    .nav-item.active{background:var(--vgrad);color:#fff;box-shadow:0 4px 14px rgba(124,58,237,.28)}
    .nav-item.active svg{stroke:#fff}
    .nav-badge{margin-left:auto;background:#FEE2E2;color:#DC2626;font-size:10px;font-weight:700;border-radius:var(--rp);padding:1px 7px}
    .nav-item.active .nav-badge{background:rgba(255,255,255,.25);color:#fff}
    .sidebar-xp{margin:10px 0;padding:12px 14px;background:var(--vxl);border-radius:var(--rm)}
    .sidebar-xp-row{display:flex;justify-content:space-between;font-size:11px;font-weight:600;color:var(--v);margin-bottom:6px}
    .sidebar-xp-bg{height:6px;background:rgba(124,58,237,.15);border-radius:var(--rp);overflow:hidden}
    .sidebar-xp-fill{height:100%;width:68%;border-radius:var(--rp);background:var(--vgrad)}
    .sidebar-footer{margin-top:auto;padding-top:14px;border-top:1.5px solid var(--border)}
    .user-card{display:flex;align-items:center;gap:10px;padding:11px;background:var(--vxl);border-radius:var(--rm)}
    .av-sm{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--vgrad);font-family:'Poppins';font-weight:700;font-size:12px;color:#fff}
    .u-name,.u-role{display:block}.u-name{font-size:12px;font-weight:600}.u-role{font-size:10px;color:var(--muted)}
    .main-wrapper{margin-left:var(--sw);min-height:100vh}
    .hamburger{display:none}
    @media(max-width:900px){:root{--sw:0px}.sidebar{width:250px;transform:translateX(-100%);transition:.3s}.sidebar.open{transform:translateX(0)}.main-wrapper{margin-left:0}.hamburger{display:flex;position:fixed;top:13px;left:13px;z-index:200;width:38px;height:38px;background:var(--vgrad);border-radius:10px;border:none;align-items:center;justify-content:center}.hamburger svg{width:17px;height:17px;stroke:#fff}}
  `]
})
export class DashboardLayout {
  private auth=inject(AuthService);
  private router=inject(Router);
  readonly sidebarOpen=signal(false);
  readonly currentUser=this.auth.currentUser;
  readonly menu=computed(()=>this.currentUser()?.role ? MENU_CONFIG[this.currentUser()!.role] : MENU_CONFIG.student);
  readonly isAdmin=computed(()=>this.currentUser()?.role==='admin');
  readonly isStudent=computed(()=>this.currentUser()?.role==='student');
  readonly isTrainer=computed(()=>this.currentUser()?.role==='trainer');
  logout(){this.auth.logout();void this.router.navigate(['/login']);}
}
