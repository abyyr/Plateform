import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-users',
  standalone: true,
  templateUrl: './users.component.html',
  styleUrl: './users.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersComponent { readonly role=signal('all');readonly search=signal('');readonly modal=signal(false);readonly users=[{name:'Amira Mansouri',email:'amira.mansouri@email.com',role:'etudiant',roleLabel:'Étudiant',courses:4,status:'Actif',initials:'AM'},{name:'Nadia Drissi',email:'nadia.drissi@email.com',role:'etudiant',roleLabel:'Étudiant',courses:2,status:'Actif',initials:'ND'},{name:'Karim Benzali',email:'karim.benzali@email.com',role:'formateur',roleLabel:'Formateur',courses:4,status:'Actif',initials:'KB'},{name:'Mohamed Kacem',email:'m.kacem@email.com',role:'etudiant',roleLabel:'Étudiant',courses:1,status:'Inactif',initials:'MK'},{name:'Leila Benhamed',email:'leila.benhamed@email.com',role:'formateur',roleLabel:'Formateur',courses:2,status:'Actif',initials:'LB'}];visible(u:any){const roleOk=this.role()==='all'||u.role===this.role();const q=this.search().toLowerCase();return roleOk&&(!q||u.name.toLowerCase().includes(q)||u.email.toLowerCase().includes(q));}}
