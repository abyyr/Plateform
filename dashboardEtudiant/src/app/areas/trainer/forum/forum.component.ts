import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { CoursesApi } from '../../../data-access/courses/courses.api';
import { Course } from '../../../data-access/models/course.model';
import { CreateChannelRequest, ForumThread } from '../../../data-access/models/forum.model';
import { ForumComponent } from '../../student/forum/forum.component';

@Component({
  selector: 'app-trainer-forum',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './forum.component.html',
  styleUrl: './forum.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainerForumComponent extends ForumComponent implements OnInit {
  private readonly coursesApi = inject(CoursesApi);
  readonly courses = signal<Course[]>([]);
  readonly coursesLoading = signal(true);
  readonly coursesError = signal<string | null>(null);
  readonly channelFormOpen = signal(false);
  readonly channelName = signal('');
  readonly channelCourseId = signal('');
  readonly channelFieldErrors = signal<Partial<Record<'name' | 'courseId', string>>>({});

  override ngOnInit(): void {
    super.ngOnInit();
    this.reloadCourses();
  }

  reloadCourses(): void {
    this.coursesLoading.set(true);
    this.coursesError.set(null);
    this.coursesApi.list({ page: 1, pageSize: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        const ownCourses = result.items.filter(course => course.trainerId === this.auth.currentUser()?.id);
        this.courses.set(ownCourses);
        this.coursesLoading.set(false);
        if (!this.channelCourseId() && ownCourses[0]) this.channelCourseId.set(ownCourses[0].id);
      },
      error: error => {
        this.coursesError.set(this.errorMessage(error, 'Impossible de charger vos cours.'));
        this.coursesLoading.set(false);
      },
    });
  }

  openChannelForm(): void {
    if (this.sending()) return;
    const availableCourses = this.availableCourses();
    const firstCourse = availableCourses[0];
    if (!firstCourse) return;
    this.channelName.set('');
    this.channelFieldErrors.set({});
    this.channelsError.set(null);
    this.channelCourseId.set(availableCourses.some(course => course.id === this.channelCourseId())
      ? this.channelCourseId()
      : firstCourse.id);
    this.channelFormOpen.set(true);
  }

  createChannel(): void {
    const name = this.channelName().trim();
    const courseId = this.channelCourseId();
    if (!name || !courseId || this.channelAlreadyExists(courseId) || this.actionBusy() || this.sending()) return;
    const request: CreateChannelRequest = { name, type: 'course', courseId };
    this.channelFieldErrors.set({});
    this.actionBusy.set(true);
    this.channelsError.set(null);
    this.forumApi.createChannel(request)
      .pipe(finalize(() => this.actionBusy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: channel => {
          this.channels.update(items => [channel, ...items.filter(item => item.id !== channel.id)]);
          this.channelFormOpen.set(false);
          this.selectChannel(channel);
          this.pageNotice.set('Canal créé.');
        },
        error: error => {
          this.channelFieldErrors.set({
            name: this.fieldError(error, 'name') ?? undefined,
            courseId: this.fieldError(error, 'courseId') ?? undefined,
          });
          this.channelsError.set(this.errorMessage(error, 'Impossible de créer le canal.'));
        },
      });
  }

  canPinThread(thread: ForumThread): boolean {
    const channel = this.channels().find(item => item.id === thread.channelId);
    const userId = this.auth.currentUser()?.id;
    return !!userId && !thread.pinned && this.auth.currentUser()?.role === 'trainer'
      && (channel?.ownerId === userId || channel?.course?.trainerId === userId);
  }

  pinThread(thread: ForumThread): void {
    if (!this.canPinThread(thread) || this.actionBusy() || this.sending()) return;
    this.actionBusy.set(true);
    this.threadsError.set(null);
    this.forumApi.pinThread(thread.id)
      .pipe(finalize(() => this.actionBusy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: updated => {
          this.threads.update(items => items.map(item => item.id === updated.id ? updated : item));
          if (this.selectedThread()?.id === updated.id) this.selectedThread.set(updated);
          this.reloadThreads();
        },
        error: error => this.threadsError.set(this.errorMessage(error, 'Impossible d’épingler le fil.')),
      });
  }

  channelAlreadyExists(courseId: string): boolean {
    return this.channels().some(channel => channel.type === 'course' && channel.courseId === courseId);
  }

  availableCourses(): Course[] {
    return this.courses().filter(course => !this.channelAlreadyExists(course.id));
  }
}
