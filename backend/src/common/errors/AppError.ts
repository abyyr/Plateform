export interface ApiError {
  status: number;
  code: string;
  message: string;
  details?: Record<string, string[]>;
}

export class AppError extends Error implements ApiError {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, string[]>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export class BadRequest extends AppError {
  constructor(message = 'Requete invalide', details?: Record<string, string[]>) {
    super(400, 'BAD_REQUEST', message, details);
  }
}

export class Unauthorized extends AppError {
  constructor(message = 'Authentification requise', details?: Record<string, string[]>) {
    super(401, 'UNAUTHORIZED', message, details);
  }
}

export class Forbidden extends AppError {
  constructor(message = 'Acces interdit', details?: Record<string, string[]>) {
    super(403, 'FORBIDDEN', message, details);
  }
}

export class NotFound extends AppError {
  constructor(message = 'Ressource introuvable', details?: Record<string, string[]>) {
    super(404, 'NOT_FOUND', message, details);
  }
}

export class Conflict extends AppError {
  constructor(message = 'Conflit avec la ressource', details?: Record<string, string[]>) {
    super(409, 'CONFLICT', message, details);
  }
}

export class UnprocessableEntity extends AppError {
  constructor(message = 'Entite non traitable', details?: Record<string, string[]>) {
    super(422, 'UNPROCESSABLE_ENTITY', message, details);
  }
}
