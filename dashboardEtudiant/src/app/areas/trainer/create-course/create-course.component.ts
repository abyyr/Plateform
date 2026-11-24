import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';

@Component({
  selector: 'app-create-course',
  standalone: true,
  imports:[ReactiveFormsModule],
  templateUrl: './create-course.component.html',
  styleUrl: './create-course.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateCourseComponent {private fb=inject(FormBuilder);readonly step=signal(1);readonly level=signal('Avancé');readonly contentType=signal('Vidéo');readonly form=this.fb.nonNullable.group({title:['Design System Pro',Validators.required],category:['Design'],language:['Français'],description:['Dans ce cours, vous apprendrez à créer et maintenir un Design System complet de A à Z.'],price:[69,[Validators.required,Validators.min(0)]]});readonly chapters=signal(['Introduction aux Design Systems','Fondations : Couleurs & Typographie','Composants UI']);setStep(v:number){this.step.set(v);}addChapter(){this.chapters.update(v=>[...v,`Nouveau chapitre ${v.length+1}`]);}}
