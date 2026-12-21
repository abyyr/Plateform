import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { Category } from '../models/course.model';

/** GET /categories : public, renvoie le tableau des catégories actives (non paginé). */
@Injectable({ providedIn: 'root' })
export class CategoriesApi {
  private readonly api = inject(ApiClient);

  list(): Observable<Category[]> {
    return this.api.get('/categories');
  }
}
