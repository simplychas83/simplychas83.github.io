import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TripDataService } from './trip-data.service';
import { testTrip } from '../testing/test-helpers';

describe('TripDataService', () => {
  let service: TripDataService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(TripDataService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('creates the service', () => expect(service).toBeTruthy());

  it('sends login email and password without requiring a name', () => {
    service.login({ email: ' user@example.com ' }, 'password').subscribe();
    const request = http.expectOne(`${service.baseUrl}/login`);
    expect(request.request.body).toEqual({ email: 'user@example.com', password: 'password' });
    request.flush({ token: 'test-response' });
  });

  it('never submits an administrator role through public registration', () => {
    const user = { email: 'user@example.com', name: 'User', role: 'admin' };
    service.register(user, 'password').subscribe();
    const request = http.expectOne(`${service.baseUrl}/register`);
    expect(request.request.body).toEqual({ email: 'user@example.com', name: 'User', password: 'password' });
    request.flush({ token: 'test-response' });
  });

  it('keeps single-trip reads as arrays', () => {
    service.getTrip(testTrip.code).subscribe(trips => expect(trips).toEqual([testTrip]));
    const request = http.expectOne(`${service.url}/${testTrip.code}`);
    expect(request.request.method).toBe('GET');
    request.flush([testTrip]);
  });

  it('encodes the trip code in URLs', () => {
    service.getTrip('code/with slash').subscribe();
    const request = http.expectOne(`${service.url}/code%2Fwith%20slash`);
    expect(request.request.method).toBe('GET');
    request.flush([]);
  });
});
