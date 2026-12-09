import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ReservationDataService } from './reservation-data.service';
import { API_BASE_URL } from './api-config';
import { AuthenticationService } from './authentication.service';
import { authInterceptProvider } from '../utils/jwt.interceptor';
import { testAvailability, testReport, testReservation, testReservationPage } from '../testing/reservation-fixtures';

describe('ReservationDataService', () => {
  let service: ReservationDataService;
  let http: HttpTestingController;
  let loggedIn: boolean;
  beforeEach(() => {
    loggedIn = true;
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting(), authInterceptProvider,
      { provide: API_BASE_URL, useValue: 'http://localhost:3000/api/' },
      { provide: AuthenticationService, useValue: { isLoggedIn: () => loggedIn, getToken: () => 'fixture-token' } }
    ] });
    service = TestBed.inject(ReservationDataService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('normalizes the injected API base URL', () => expect(service.baseUrl).toBe('http://localhost:3000/api'));
  it('reads public availability anonymously without an authorization header', () => {
    loggedIn = false;
    service.getAvailability().subscribe(rows => expect(rows).toEqual([testAvailability]));
    const request = http.expectOne(`${service.baseUrl}/availability`);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush([testAvailability]);
  });
  it('reads the aggregate report through the existing token interceptor', () => {
    service.getReport().subscribe(report => expect(report).toEqual(testReport));
    const request = http.expectOne(`${service.baseUrl}/reports/availability`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer fixture-token');
    request.flush(testReport);
  });
  it('sends only the capacity number to the capacity endpoint', () => {
    service.setCapacity(testAvailability._id, 10).subscribe(row => expect(row.capacity).toBe(10));
    const request = http.expectOne(`${service.baseUrl}/trips/${testAvailability._id}/capacity`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ capacity: 10 });
    request.flush({ ...testAvailability, capacity: 10 });
  });
  it('defaults own history to page one with no customer query', () => {
    service.getReservations().subscribe(page => expect(page).toEqual(testReservationPage));
    const request = http.expectOne(`${service.baseUrl}/reservations?page=1`);
    expect(request.request.params.keys()).toEqual(['page']);
    request.flush(testReservationPage);
  });
  it('passes a requested scalar page for fixed paging', () => {
    service.getReservations(3).subscribe();
    const request = http.expectOne(`${service.baseUrl}/reservations?page=3`);
    expect(request.request.method).toBe('GET');
    request.flush({ ...testReservationPage, page: 3 });
  });
  it('creates only own bookings and strips any extra impersonation fields', () => {
    const criteria = { tripId: testAvailability._id, travelers: 2, requestId: testReservation.requestId, customerId: 'other', status: 'confirmed' };
    service.book(criteria).subscribe(result => expect(result.reservation).toEqual(testReservation));
    const request = http.expectOne(`${service.baseUrl}/reservations`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer fixture-token');
    expect(request.request.body).toEqual({ tripId: testAvailability._id, travelers: 2, requestId: testReservation.requestId });
    request.flush({ reservation: testReservation }, { status: 201, statusText: 'Created' });
  });
  it('cancels through a PATCH with exactly the allowed status', () => {
    service.cancel(testReservation._id).subscribe();
    const request = http.expectOne(`${service.baseUrl}/reservations/${testReservation._id}`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ status: 'cancelled' });
    request.flush({ reservation: { ...testReservation, status: 'cancelled' } });
  });
  it('encodes identifiers rather than changing endpoint paths', () => {
    service.cancel('bad/id').subscribe();
    http.expectOne(`${service.baseUrl}/reservations/bad%2Fid`).flush({ reservation: testReservation });
  });
  for (const status of [401, 403, 409, 503]) {
    it(`preserves HTTP ${status} errors for component feedback`, () => {
      service.book({ tripId: testAvailability._id, travelers: 2, requestId: testReservation.requestId }).subscribe({
        next: () => fail('Expected an error'),
        error: (error: HttpErrorResponse) => { expect(error.status).toBe(status); }
      });
      http.expectOne(`${service.baseUrl}/reservations`).flush({ message: 'Fixture error' }, { status, statusText: 'Error' });
    });
  }
});
