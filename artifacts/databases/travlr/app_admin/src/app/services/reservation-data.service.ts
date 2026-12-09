import { Inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL } from './api-config';
import {
  AvailabilityReport, AvailabilityRow, CreateReservation, ReservationPage, ReservationResponse
} from '../models/reservation';

@Injectable({ providedIn: 'root' })
export class ReservationDataService {
  readonly baseUrl: string;

  constructor(private http: HttpClient, @Inject(API_BASE_URL) apiBaseUrl: string) {
    this.baseUrl = apiBaseUrl.replace(/\/+$/, '');
  }

  getAvailability(): Observable<AvailabilityRow[]> {
    return this.http.get<AvailabilityRow[]>(`${this.baseUrl}/availability`);
  }

  getReport(): Observable<AvailabilityReport> {
    return this.http.get<AvailabilityReport>(`${this.baseUrl}/reports/availability`);
  }

  setCapacity(tripId: string, capacity: number): Observable<AvailabilityRow> {
    return this.http.put<AvailabilityRow>(`${this.baseUrl}/trips/${encodeURIComponent(tripId)}/capacity`, { capacity });
  }

  getReservations(page = 1): Observable<ReservationPage> {
    return this.http.get<ReservationPage>(`${this.baseUrl}/reservations`, {
      params: new HttpParams().set('page', String(page))
    });
  }

  book(criteria: CreateReservation): Observable<ReservationResponse> {
    // Construct the exact allowlisted body; identity always comes from the verified JWT.
    return this.http.post<ReservationResponse>(`${this.baseUrl}/reservations`, {
      tripId: criteria.tripId, travelers: criteria.travelers, requestId: criteria.requestId
    });
  }

  cancel(reservationId: string): Observable<ReservationResponse> {
    return this.http.patch<ReservationResponse>(`${this.baseUrl}/reservations/${encodeURIComponent(reservationId)}`, {
      status: 'cancelled'
    });
  }
}
