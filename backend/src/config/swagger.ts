import swaggerJsdoc from 'swagger-jsdoc';

const apiFiles = import.meta.url.endsWith('.js')
  ? ['./dist/app.js', './dist/modules/**/*.routes.js']
  : ['./src/app.ts', './src/modules/**/*.routes.ts'];

type ApiMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

const apiRoutes: Record<string, Record<string, ApiMethod[]>> = {
  Auth: {
    '/auth/register': ['post'],
    '/auth/login': ['post'],
    '/auth/refresh': ['post'],
    '/auth/forgot-password': ['post'],
    '/auth/reset-password': ['post'],
    '/auth/logout': ['post'],
    '/auth/me': ['get'],
  },
  Users: {
    '/users/me/password': ['patch'],
    '/users': ['get', 'post'],
    '/users/:id': ['get', 'patch'],
    '/users/:id/status': ['patch'],
    '/users/:id/activate': ['post'],
    '/users/:id/deactivate': ['post'],
    '/users/:id/reminder': ['post'],
  },
  Categories: {
    '/categories': ['get', 'post'],
    '/categories/:id': ['patch', 'delete'],
  },
  Courses: {
    '/courses': ['get', 'post'],
    '/courses/:id': ['get', 'patch', 'delete'],
    '/courses/:id/submit': ['post'],
    '/courses/:id/publish': ['post'],
    '/courses/:id/reject': ['post'],
    '/courses/:id/unpublish': ['post'],
    '/courses/:id/chapters': ['get', 'post'],
    '/courses/:id/chapters/reorder': ['patch'],
    '/chapters/:id': ['patch', 'delete'],
  },
  Enrollments: {
    '/enrollments': ['get', 'post'],
    '/enrollments/manual': ['post'],
    '/enrollments/:id/validate': ['patch'],
    '/enrollments/:id/reject': ['patch'],
    '/enrollments/:id': ['delete'],
  },
  Payments: {
    '/payments': ['get'],
    '/payments/offline': ['post'],
    '/payments/:id': ['get'],
    '/payments/:id/confirm': ['post'],
    '/payments/:id/refund': ['post'],
  },
  Subscriptions: {
    '/subscriptions': ['post'],
    '/subscriptions/me': ['get'],
    '/subscriptions/me/:id/cancel': ['patch'],
  },
  Progress: {
    '/lessons/:id/complete': ['post'],
    '/progress/me': ['get'],
    '/courses/:courseId/progress/me': ['get'],
    '/courses/:courseId/students': ['get'],
    '/trainer/students/:id': ['get'],
    '/users/contact-all': ['post'],
  },
  Quizzes: {
    '/quizzes': ['get', 'post'],
    '/quizzes/:id': ['get', 'patch', 'delete'],
    '/quizzes/:id/stats': ['get'],
    '/quizzes/:id/attempts': ['post'],
    '/quiz-attempts/:id/answer': ['patch'],
    '/quiz-attempts/:id/submit': ['post'],
    '/quiz-attempts': ['get'],
    '/quiz-attempts/:id': ['get'],
    '/submissions/:id/correct': ['post'],
  },
  Gamification: {
    '/certificates/verify/:verificationCode': ['get'],
    '/badges': ['get', 'post'],
    '/badges/:id': ['patch', 'delete'],
    '/students/me/badges': ['get'],
    '/badges/:id/award': ['post'],
    '/certificates': ['get'],
    '/certificates/:id/download': ['get'],
    '/certificates/:id/resend': ['post'],
    '/certificate-config': ['get', 'put'],
  },
  Reviews: {
    '/reviews': ['get', 'post'],
    '/reviews/:id/report': ['post'],
    '/reviews/:id/approve': ['patch'],
    '/reviews/:id/reject': ['patch'],
    '/reviews/:id/ignore-report': ['patch'],
    '/reviews/:id/reply': ['post'],
    '/reviews/:id': ['delete'],
  },
  Messaging: {
    '/conversations': ['get', 'post'],
    '/conversations/:id/messages': ['get', 'post'],
    '/conversations/:id': ['get'],
    '/messages/:id/read': ['post'],
  },
  Forum: {
    '/forum/channels': ['get', 'post'],
    '/forum/threads': ['get', 'post'],
    '/forum/threads/:id/pin': ['patch'],
    '/forum/channels/:channelId/messages': ['get', 'post'],
    '/forum/messages/:id': ['delete'],
    '/forum/messages/:id/attachments': ['post'],
  },
  Attachments: {
    '/attachments': ['post'],
    '/attachments/:id': ['get'],
  },
  Notifications: {
    '/notifications': ['get'],
    '/notifications/read-all': ['post'],
    '/notifications/:id/read': ['patch'],
  },
  Sessions: {
    '/sessions': ['get', 'post'],
    '/sessions/:id': ['patch', 'delete'],
    '/sessions/:id/start': ['post'],
    '/sessions/:id/remind': ['post'],
  },
  Dashboard: {
    '/dashboard/student': ['get'],
    '/dashboard/trainer': ['get'],
    '/dashboard/admin': ['get'],
  },
  Analytics: {
    '/analytics/trainer/revenue': ['get'],
    '/analytics/trainer/students': ['get'],
    '/analytics/trainer/emotion-reports': ['get'],
    '/analytics/admin/revenue': ['get'],
    '/analytics/admin/users': ['get'],
  },
};

const publicOperations = new Set([
  'post /auth/register',
  'post /auth/login',
  'post /auth/refresh',
  'post /auth/forgot-password',
  'post /auth/reset-password',
  'get /categories',
  'get /certificates/verify/{verificationCode}',
]);

const requestBodies: Record<string, swaggerJsdoc.RequestBody> = {
  'post /auth/register': {
    description: 'Informations nécessaires pour créer un compte.',
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required: ['firstName', 'lastName', 'email', 'password'],
          properties: {
            firstName: { type: 'string', minLength: 1, maxLength: 100 },
            lastName: { type: 'string', minLength: 1, maxLength: 100 },
            email: { type: 'string', format: 'email' },
            password: {
              type: 'string',
              minLength: 10,
              description:
                'Au moins 10 caractères, avec minuscule, majuscule, chiffre et caractère spécial.',
            },
            role: { type: 'string', enum: ['student', 'trainer'], default: 'student' },
          },
        },
        example: {
          firstName: 'Demo',
          lastName: 'Swagger',
          email: 'demo.swagger@example.com',
          password: 'DemoSwagger123!',
          role: 'student',
        },
      },
    },
  },
  'post /auth/login': {
    description: 'Identifiants du compte à connecter.',
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string', minLength: 1 },
          },
        },
        example: {
          email: 'demo.swagger@example.com',
          password: 'DemoSwagger123!',
        },
      },
    },
  },
};

const queryParameters: Partial<Record<string, NonNullable<swaggerJsdoc.Operation['parameters']>>> = {
  'get /analytics/trainer/emotion-reports': [
    { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
    { name: 'pageSize', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
    { name: 'courseId', in: 'query', schema: { type: 'string' } },
    { name: 'dateFrom', in: 'query', schema: { type: 'string', format: 'date-time' } },
    { name: 'dateTo', in: 'query', schema: { type: 'string', format: 'date-time' } },
  ],
};

const apiPaths: swaggerJsdoc.Paths = {};

for (const [tag, routes] of Object.entries(apiRoutes)) {
  for (const [route, methods] of Object.entries(routes)) {
    const path = route.replace(/:([^/]+)/g, '{$1}');
    const parameters = (route.match(/:[^/]+/g) ?? []).map((parameter) => ({
      name: parameter.slice(1),
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }));
    const pathItem = (apiPaths[path] ??= {});

    for (const method of methods) {
      const operationKey = `${method} ${path}`;
      const requestBody = requestBodies[operationKey];
      const query = queryParameters[operationKey] ?? [];
      const operation: swaggerJsdoc.Operation = {
        tags: [tag],
        summary: `${method.toUpperCase()} ${path}`,
        ...(parameters.length + query.length > 0 ? { parameters: [...parameters, ...query] } : {}),
        ...(requestBody ? { requestBody } : {}),
        responses: {
          default: { description: 'Réponse de l’API' },
        },
        security: publicOperations.has(`${method} ${path}`) ? [] : [{ bearerAuth: [] }],
      };

      pathItem[method] = operation;
    }
  }
}

const swaggerOptions: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'API',
      version: '1.0.0',
      description: 'Documentation de l’API ',
    },
    paths: apiPaths,
    servers: [
      {
        url: '/api/v1',
        description: 'API principale',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  },
  apis: apiFiles,
};

export const swaggerSpec = swaggerJsdoc(swaggerOptions);
