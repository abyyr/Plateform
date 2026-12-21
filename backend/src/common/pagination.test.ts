import { describe, expect, it } from 'vitest';
import { paginate, PaginationQuery } from './pagination.js';

describe('paginate', () => {
  it('calcule les metadonnees de pagination', () => {
    expect(paginate(['a', 'b'], 42, 3, 20)).toEqual({
      items: ['a', 'b'],
      total: 42,
      page: 3,
      pageSize: 20,
      totalPages: 3,
    });
  });

  it('retourne zero page pour une liste vide', () => {
    expect(paginate([], 0, 1, 20).totalPages).toBe(0);
  });
});

describe('PaginationQuery', () => {
  it('applique les valeurs par defaut', () => {
    expect(PaginationQuery.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('convertit les nombres de la query et accepte les tris autorises', () => {
    expect(
      PaginationQuery.parse({
        page: '2',
        pageSize: '50',
        search: 'cours',
        sortBy: 'title',
        sortDirection: 'desc',
      }),
    ).toEqual({
      page: 2,
      pageSize: 50,
      search: 'cours',
      sortBy: 'title',
      sortDirection: 'desc',
    });
  });

  it('rejette pageSize superieur a 100', () => {
    expect(PaginationQuery.safeParse({ pageSize: 101 }).success).toBe(false);
  });
});
