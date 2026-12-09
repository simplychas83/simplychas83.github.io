import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { AuthenticationService } from './services/authentication.service';
import { TripDataService } from './services/trip-data.service';
import { AuthResponse } from './models/auth-response';
import { BROWSER_STORAGE } from './storage';
import { testStorage, testToken } from './testing/test-helpers';

describe('AuthenticationService', () => {
  let service: AuthenticationService;
  let storage: Storage;
  let data: jasmine.SpyObj<TripDataService>;

  beforeEach(() => {
    storage = testStorage();
    data = jasmine.createSpyObj('TripDataService', ['login', 'register']);
    TestBed.configureTestingModule({ providers: [
      { provide: BROWSER_STORAGE, useValue: storage },
      { provide: TripDataService, useValue: data }
    ] });
    service = TestBed.inject(AuthenticationService);
  });

  it('returns a nullable user when anonymous', () => {
    expect(service.getToken()).toBe('');
    expect(service.getCurrentUser()).toBeNull();
    expect(service.isLoggedIn()).toBeFalse();
    expect(service.isAdmin()).toBeFalse();
  });

  it('decodes unpadded base64url and Unicode claims', () => {
    service.saveToken(testToken({ name: 'Zoë 测试' }));
    expect(service.getCurrentUser()?.name).toBe('Zoë 测试');
    expect(service.isAdmin()).toBeTrue();
  });

  it('does not treat a customer as an administrator', () => {
    service.saveToken(testToken({ role: 'customer' }));
    expect(service.isLoggedIn()).toBeTrue();
    expect(service.isAdmin()).toBeFalse();
  });

  it('does not treat a missing or unknown role as an administrator', () => {
    for (const role of [undefined, 'owner', 1]) {
      service.saveToken(testToken({ role }));
      expect(service.isAdmin()).toBeFalse();
    }
  });

  it('rejects expired and invalid expiration claims', () => {
    for (const exp of [0, Math.floor(Date.now() / 1000) - 1, '9999999999', null]) {
      service.saveToken(testToken({ exp }));
      expect(service.getCurrentUser()).toBeNull();
      expect(service.isAdmin()).toBeFalse();
    }
  });

  it('never throws on malformed payloads or missing claims', () => {
    const invalid = ['', 'bad', 'a.!.c', 'a.a.c', 'a.bm90LWpzb24.c', 'a.bnVsbA.c',
      'a.W10.c', '.e30.c', testToken({ email: undefined }), testToken({ _id: undefined }),
      testToken().replace('eyJhbGciOiJIUzI1NiJ9', 'invalid-header'),
      testToken().replace('test-signature', '!!!')];
    for (const token of invalid) {
      service.saveToken(token);
      expect(() => service.getCurrentUser()).not.toThrow();
      expect(service.getCurrentUser()).toBeNull();
      expect(service.isAdmin()).toBeFalse();
    }
  });

  it('saves a successful login token before notifying its subscriber', () => {
    const response = new Subject<AuthResponse>();
    data.login.and.returnValue(response);
    const observer = jasmine.createSpy('observer');
    service.login({ email: 'tester@example.com' }, 'password').subscribe(value => {
      expect(service.isLoggedIn()).toBeTrue();
      observer(value);
    });
    expect(observer).not.toHaveBeenCalled();
    const token = testToken();
    response.next({ token });
    expect(observer).toHaveBeenCalledWith({ token });
    expect(service.getToken()).toBe(token);
    response.complete();
  });

  it('propagates actual login API failures to the subscriber', () => {
    const failure = new HttpErrorResponse({ status: 401, error: { message: 'Wrong password.' } });
    data.login.and.returnValue(throwError(() => failure));
    const error = jasmine.createSpy('error');
    service.login({ email: 'tester@example.com' }, 'wrong').subscribe({ error });
    expect(error).toHaveBeenCalledWith(failure);
    expect(service.getToken()).toBe('');
  });

  it('rejects an invalid successful response and clears stale tokens', () => {
    service.saveToken(testToken());
    data.login.and.returnValue(of({ token: 'malformed' }));
    const error = jasmine.createSpy('error');
    service.login({ email: 'tester@example.com' }, 'password').subscribe({ error });
    expect(error).toHaveBeenCalledWith(jasmine.any(Error));
    expect(service.getToken()).toBe('');
  });

  it('saves registration responses without promoting customers', () => {
    data.register.and.returnValue(of({ token: testToken({ role: 'customer' }) }));
    service.register({ email: 'new@example.com', name: 'New User' }, 'password').subscribe();
    expect(service.isLoggedIn()).toBeTrue();
    expect(service.isAdmin()).toBeFalse();
    service.logout();
    expect(service.getCurrentUser()).toBeNull();
  });
});
