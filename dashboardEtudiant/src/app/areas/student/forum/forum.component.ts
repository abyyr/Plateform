import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

@Component({
  selector: 'app-forum',
  standalone: true,
  templateUrl: './forum.component.html',
  styleUrl: './forum.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForumComponent {
  readonly tab=signal('forum');
  readonly message=signal('');
  readonly messages=signal([
    {author:'Sarah Martin',text:'Bienvenue dans le canal UX/UI ! N’hésitez pas à partager vos questions.',own:false,time:'09:42'},
    {author:'Amira Mansouri',text:'Merci Sarah ! J’ai une question sur les wireframes basse fidélité.',own:true,time:'09:45'},
  ]);
  setTab(v:string){this.tab.set(v);}
  send(){const text=this.message().trim();if(!text)return;this.messages.update(items=>[...items,{author:'Amira Mansouri',text,own:true,time:'Maintenant'}]);this.message.set('');}
}
