import argon2 from 'argon2';
import { z } from 'zod';

export const PasswordSchema = z
  .string()
  .min(10, 'Le mot de passe doit contenir au moins 10 caracteres')
  .regex(/[a-z]/, 'Le mot de passe doit contenir une lettre minuscule')
  .regex(/[A-Z]/, 'Le mot de passe doit contenir une lettre majuscule')
  .regex(/[0-9]/, 'Le mot de passe doit contenir un chiffre')
  .regex(/[^A-Za-z0-9]/, 'Le mot de passe doit contenir un caractere special');

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password);
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return argon2.verify(passwordHash, password);
}
