export type UserRole = 'admin' | 'customer';

export class User {
  email = '';
  name = '';
  _id?: string;
  role?: UserRole;
}

export interface LoginCredentials {
  email: string;
}

export interface RegistrationDetails extends LoginCredentials {
  name: string;
}
