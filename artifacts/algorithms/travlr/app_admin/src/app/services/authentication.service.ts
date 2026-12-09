import { Inject, Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { BROWSER_STORAGE } from '../storage';
import { LoginCredentials, RegistrationDetails, User } from '../models/user';
import { AuthResponse } from '../models/auth-response';
import { TripDataService } from './trip-data.service';

@Injectable({ providedIn: 'root' })
export class AuthenticationService {
  constructor(
    @Inject(BROWSER_STORAGE) private storage: Storage,
    private tripDataService: TripDataService
  ) {}

  getToken(): string {
    return this.storage.getItem('travlr-token') || '';
  }

  saveToken(token: string): void {
    this.storage.setItem('travlr-token', token);
  }

  logout(): void {
    this.storage.removeItem('travlr-token');
  }

  isLoggedIn(): boolean {
    return this.getCurrentUser() !== null;
  }

  isAdmin(): boolean {
    return this.getCurrentUser()?.role === 'admin';
  }

  getCurrentUser(): User | null {
    return this.userFromToken(this.getToken());
  }

  // Decoding is for navigation and display only. Only the server verifies JWTs
  // and enforces authorization; browser storage and claims can be modified.
  private userFromToken(token: string): User | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part) || part.length % 4 === 1)) {
        return null;
      }
      const decode = (part: string): unknown => {
        const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
        const bytes = Uint8Array.from(atob(padded), character => character.charCodeAt(0));
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      };
      const header = decode(parts[0]);
      if (typeof header !== 'object' || header === null || Array.isArray(header) ||
          !('alg' in header) || typeof header.alg !== 'string' || header.alg === 'none') {
        return null;
      }
      const payload = decode(parts[1]);
      if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
        return null;
      }
      const claims = payload as Record<string, unknown>;
      if (typeof claims['exp'] !== 'number' || !Number.isFinite(claims['exp']) ||
          claims['exp'] <= Date.now() / 1000 ||
          typeof claims['email'] !== 'string' || !claims['email'].trim() ||
          typeof claims['name'] !== 'string' ||
          typeof claims['_id'] !== 'string' || !claims['_id']) {
        return null;
      }
      const role = claims['role'] === 'admin' || claims['role'] === 'customer'
        ? claims['role'] : undefined;
      return { email: claims['email'], name: claims['name'], _id: claims['_id'], role };
    } catch {
      return null;
    }
  }

  login(user: LoginCredentials, password: string): Observable<AuthResponse> {
    return this.tripDataService.login(user, password).pipe(
      tap(response => this.acceptResponse(response))
    );
  }

  register(user: RegistrationDetails, password: string): Observable<AuthResponse> {
    return this.tripDataService.register(user, password).pipe(
      tap(response => this.acceptResponse(response))
    );
  }

  private acceptResponse(response: AuthResponse): void {
    if (!response || typeof response.token !== 'string' || !this.userFromToken(response.token)) {
      this.logout();
      throw new Error('The server returned an invalid sign-in response. Please try again.');
    }
    this.saveToken(response.token);
  }
}
