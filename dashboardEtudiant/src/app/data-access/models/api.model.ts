/** Réponse paginée du backend (`paginate()` côté API). */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Erreur normalisée : corps d'erreur du backend, ou erreur réseau/inconnue mappée par l'ApiClient. */
export interface ApiError {
  status: number;
  code: string;
  message: string;
  /** Erreurs de validation (HTTP 422), par champ. */
  details?: Record<string, string[]>;
}

export interface PaginationQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
}
