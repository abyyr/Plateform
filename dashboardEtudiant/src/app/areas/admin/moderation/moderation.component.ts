import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-moderation',
  standalone: true,
  templateUrl: './moderation.component.html',
  styleUrl: './moderation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModerationComponent {readonly filter=signal('all');readonly reviews=[{name:'Amira Mansouri',rating:'⭐⭐⭐⭐⭐',status:'attente',text:'Cours exceptionnel ! Karim explique avec une clarté remarquable.'},{name:'Nadia Drissi',rating:'⭐⭐⭐⭐',status:'attente',text:'Très bon cours pour débuter sur Figma.'},{name:'Mohamed Kacem',rating:'⭐⭐',status:'signale',text:'Contenu inapproprié signalé par 3 étudiants.'},{name:'Rim Benali',rating:'⭐⭐⭐⭐⭐',status:'approuve',text:'Cours fantastique sur les animations CSS.'}];visible(r:any){return this.filter()==='all'||r.status===this.filter();}}
