import { z } from 'zod';
import { PaginationQuery } from '../../common/pagination.js';
import { PasswordSchema } from '../../common/password.js';

export const UsersQuerySchema = PaginationQuery.extend({
  role: z.enum(['admin', 'trainer', 'student']).optional(),
  status: z.enum(['active', 'inactive', 'suspended', 'pending']).optional(),
  sortBy: z.enum(['name', 'email', 'role', 'status', 'createdAt']).optional(),
});

export const CreateUserSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    email: z.string().trim().email().toLowerCase(),
    role: z.enum(['admin', 'trainer', 'student']),
    status: z.enum(['active', 'inactive', 'suspended', 'pending']).optional(),
    temporaryPassword: PasswordSchema.optional(),
    password: PasswordSchema.optional(),
    emailWelcome: z.boolean().optional(),
  })
  .strict();

export const UpdateUserAdminSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().min(1).max(100).optional(),
    phone: z.string().trim().max(50).nullable().optional(),
    avatarUrl: z.string().trim().url().max(2048).nullable().optional(),
    bio: z.string().max(10000).nullable().optional(),
    location: z.string().trim().max(255).nullable().optional(),
    skills: z.array(z.string().trim().min(1)).optional(),
    role: z.enum(['admin', 'trainer', 'student']).optional(),
    status: z.enum(['active', 'inactive', 'suspended', 'pending']).optional(),
  })
  .strict();

export const UpdateUserOwnerSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().min(1).max(100).optional(),
    phone: z.string().trim().max(50).nullable().optional(),
    avatarUrl: z.string().trim().url().max(2048).nullable().optional(),
    bio: z.string().max(10000).nullable().optional(),
    location: z.string().trim().max(255).nullable().optional(),
    skills: z.array(z.string().trim().min(1)).optional(),
  })
  .strict();

export const StatusSchema = z
  .object({
    status: z.enum(['active', 'inactive', 'suspended', 'pending']),
  })
  .strict();

export const ChangePasswordSchema = z
  .object({
    oldPassword: z.string().min(1),
    newPassword: PasswordSchema,
  })
  .strict();
