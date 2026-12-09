import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { authInterceptProvider } from './jwt.interceptor';
import { BROWSER_STORAGE } from '../storage';
import { testStorage, testToken } from '../testing/test-helpers';
import { API_BASE_URL } from '../services/api-config';

describe('JwtInterceptor', () => {
  let http: HttpClient;
  let controller: HttpTestingController;
  let storage: Storage;
  beforeEach(() => {
    storage = testStorage();
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting(), authInterceptProvider,
      { provide: BROWSER_STORAGE, useValue: storage },
      { provide: API_BASE_URL, useValue: 'http://localhost:3000/api' }
    ] });
    http = TestBed.inject(HttpClient);
    controller = TestBed.inject(HttpTestingController);
  });
  afterEach(() => controller.verify());

  for (const method of ['POST', 'PUT']) {
    it(`attaches a bearer token to local administrator ${method} trip writes`, () => {
      const token = testToken();
      storage.setItem('travlr-token', token);
      const url = 'http://localhost:3000/api/trips/GALR210214';
      http.request(method, url, { body: {} }).subscribe();
      const request = controller.expectOne(url);
      expect(request.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
      request.flush({});
    });
  }

  const excluded = [
    'https://third-party.example/api/trips',
    'http://localhost:3000.evil.example/api/trips',
    'http://localhost:3001/api/trips',
    'https://localhost:3000/api/trips',
    'http://localhost:3000/api-other/trips',
    'http://localhost:3000/assets/images/reef1.jpg',
    'http://localhost:3000/api/login',
    'http://localhost:3000/api/login?returnUrl=trips',
    'http://localhost:3000/api/register/',
    'assets/images/reef1.jpg',
    '//third-party.example/api/trips'
  ];
  for (const url of excluded) {
    it(`never adds bearer headers to ${url}`, () => {
      storage.setItem('travlr-token', testToken());
      http.get(url).subscribe();
      const request = controller.expectOne(url);
      expect(request.request.headers.has('Authorization')).toBeFalse();
      request.flush({});
    });
  }

  it('does not attach malformed or expired tokens to the local API', () => {
    for (const token of ['broken', testToken({ exp: 0 })]) {
      storage.setItem('travlr-token', token);
      const url = 'http://localhost:3000/api/trips';
      http.get(url).subscribe();
      const request = controller.expectOne(url);
      expect(request.request.headers.has('Authorization')).toBeFalse();
      request.flush([]);
    }
  });
});
