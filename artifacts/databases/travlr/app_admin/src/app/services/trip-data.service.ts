import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { LoginCredentials, RegistrationDetails } from '../models/user';
import { AuthResponse } from '../models/auth-response';
import { Trip } from '../models/trip';
import { API_BASE_URL } from './api-config';

@Injectable({ providedIn: 'root' })
export class TripDataService {
  readonly baseUrl: string;
  readonly url: string;

  constructor(private http: HttpClient, @Inject(API_BASE_URL) apiBaseUrl: string) {
    this.baseUrl = apiBaseUrl.replace(/\/+$/, '');
    this.url = `${this.baseUrl}/trips`;
  }

  login(user: LoginCredentials, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/login`, {
      email: user.email.trim(), password
    });
  }

  register(user: RegistrationDetails, password: string): Observable<AuthResponse> {
    // Public registration does not send a role; the server always assigns customer.
    return this.http.post<AuthResponse>(`${this.baseUrl}/register`, {
      name: user.name.trim(), email: user.email.trim(), password
    });
  }

  getTrips(): Observable<Trip[]> {
    return this.http.get<Trip[]>(this.url);
  }

  addTrip(trip: Trip): Observable<Trip> {
    return this.http.post<Trip>(this.url, trip);
  }

  getTrip(tripCode: string): Observable<Trip[]> {
    return this.http.get<Trip[]>(`${this.url}/${encodeURIComponent(tripCode)}`);
  }

  updateTrip(trip: Trip): Observable<Trip> {
    return this.http.put<Trip>(`${this.url}/${encodeURIComponent(trip.code)}`, trip);
  }
}
