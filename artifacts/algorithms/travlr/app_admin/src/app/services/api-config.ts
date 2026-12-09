import { InjectionToken } from '@angular/core';

// Change this one address when running the course API at a different location.
export const API_BASE_URL = new InjectionToken<string>('Travlr API URL', {
  providedIn: 'root',
  factory: () => 'http://localhost:3000/api'
});
