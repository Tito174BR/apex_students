export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export interface RegistrationInput {
  name: unknown;
  email: unknown;
  password: unknown;
  passwordConfirmation: unknown;
  birthDate: unknown;
  acceptedTerms: unknown;
  termsVersion: unknown;
}

export interface ValidRegistration {
  name: string;
  email: string;
  password: string;
  birthDate: string;
  termsVersion: string;
}

export interface AccountProfileUpdateInput {
  name?: unknown;
  username?: unknown;
  discriminator?: unknown;
}

export interface ValidAccountProfileUpdate {
  name?: string;
  username?: string;
  discriminator?: string;
}

export class AuthInputError extends Error {}

export function validateRegistration(
  input: RegistrationInput,
  currentTermsVersion: string,
  now = new Date(),
): ValidRegistration {
  const name = shortText(input.name, 'name', 120);
  const email = normalizeEmail(input.email);
  const password = validatePassword(input.password);
  if (input.passwordConfirmation !== password) {
    throw new AuthInputError('passwords do not match');
  }
  const birthDate = validatePastDate(input.birthDate, now);
  if (input.acceptedTerms !== true) {
    throw new AuthInputError('terms and privacy policy must be accepted');
  }
  if (input.termsVersion !== currentTermsVersion) {
    throw new AuthInputError('terms version is outdated');
  }
  return {
    name,
    email,
    password,
    birthDate,
    termsVersion: currentTermsVersion,
  };
}

export function validateLogin(input: { email?: unknown; password?: unknown }): {
  email: string;
  password: string;
} {
  return {
    email: normalizeEmail(input.email),
    password: validatePassword(input.password),
  };
}

export function validateAccountProfileUpdate(
  input: AccountProfileUpdateInput,
): ValidAccountProfileUpdate {
  const update: ValidAccountProfileUpdate = {};
  if (input.name !== undefined)
    update.name = shortText(input.name, 'name', 120);
  if (input.username !== undefined) {
    if (typeof input.username !== 'string') {
      throw new AuthInputError('invalid username');
    }
    const username = input.username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      throw new AuthInputError('invalid username');
    }
    update.username = username;
  }
  if (input.discriminator !== undefined) {
    if (
      typeof input.discriminator !== 'string' ||
      !/^\d{4}$/.test(input.discriminator)
    ) {
      throw new AuthInputError('invalid discriminator');
    }
    update.discriminator = input.discriminator;
  }
  if (Object.keys(update).length === 0) {
    throw new AuthInputError('profile update is required');
  }
  return update;
}

export function validatePassword(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length < PASSWORD_MIN_LENGTH ||
    value.length > PASSWORD_MAX_LENGTH
  ) {
    throw new AuthInputError(
      `password must have between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters`,
    );
  }
  return value;
}

export function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') throw new AuthInputError('email is required');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AuthInputError('invalid email');
  }
  return email;
}

export function usernameBase(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  const padded = slug.length >= 3 ? slug : `${slug || 'est'}_user`;
  return padded.slice(0, 20);
}

function validatePastDate(value: unknown, now: Date): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AuthInputError('invalid birth date');
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed >= now) {
    throw new AuthInputError('birth date must be in the past');
  }
  return value;
}

function shortText(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new AuthInputError(`${field} is required`);
  }
  return value.trim();
}
