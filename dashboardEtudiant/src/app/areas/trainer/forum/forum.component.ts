import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-forum',
  standalone: true,
  templateUrl: './forum.component.html',
  styleUrl: './forum.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForumComponent {readonly tab=signal('forum');readonly text=signal('');readonly messages=signal([{author:'Karim (Vous)',own:true,text:'Préparez votre fichier Figma pour la session live.',time:'09:45'},{author:'Amira Mansouri',own:false,text:'Merci Karim ! Est-ce qu’on doit préparer les personas ?',time:'09:32'},{author:'Nadia Drissi',own:false,text:'J’ai une question sur les affordances.',time:'09:55'}]);send(){const v=this.text().trim();if(!v)return;this.messages.update(x=>[...x,{author:'Karim (Vous)',own:true,text:v,time:'Maintenant'}]);this.text.set('');}}
