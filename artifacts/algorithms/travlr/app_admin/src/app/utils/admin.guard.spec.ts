import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { AuthenticationService } from '../services/authentication.service';
import { TripDataService } from '../services/trip-data.service';
import { BROWSER_STORAGE } from '../storage';
import { testStorage, testToken } from '../testing/test-helpers';
import { adminGuard } from './admin.guard';
import { routes } from '../app.routes';

describe('adminGuard', () => {
  let storage: Storage;
  let router: Router;
  beforeEach(() => {
    storage = testStorage();
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), AuthenticationService,
      { provide: BROWSER_STORAGE, useValue: storage },
      { provide: TripDataService, useValue: {} }
    ] });
    router = TestBed.inject(Router);
  });

  function check(url = '/add-trip') {
    return TestBed.runInInjectionContext(() => adminGuard(
      {} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot
    ));
  }

  it('allows administrators', () => {
    storage.setItem('travlr-token', testToken());
    expect(check()).toBeTrue();
  });

  it('redirects customers to a forbidden page', () => {
    storage.setItem('travlr-token', testToken({ role: 'customer' }));
    expect(router.serializeUrl(check() as UrlTree)).toBe('/forbidden');
  });

  it('redirects anonymous visitors to login with the requested route', () => {
    const result = check('/edit-trip') as UrlTree;
    expect(result.queryParams['returnUrl']).toBe('/edit-trip');
    expect(router.serializeUrl(result)).toContain('/login?');
  });

  it('redirects expired administrators to login', () => {
    storage.setItem('travlr-token', testToken({ exp: 1 }));
    expect(router.serializeUrl(check() as UrlTree)).toContain('/login?');
  });

  it('blocks authenticated roleless tokens with a forbidden destination', () => {
    storage.setItem('travlr-token', testToken({ role: undefined }));
    expect(router.serializeUrl(check() as UrlTree)).toBe('/forbidden');
  });

  it('blocks malformed tokens without throwing', () => {
    storage.setItem('travlr-token', 'broken.token');
    expect(() => check()).not.toThrow();
    expect(router.serializeUrl(check() as UrlTree)).toContain('/login?');
  });

  it('is installed on both course write routes, not the public listing', () => {
    expect(routes.find(route => route.path === 'add-trip')?.canActivate).toContain(adminGuard);
    expect(routes.find(route => route.path === 'edit-trip')?.canActivate).toContain(adminGuard);
    expect(routes.find(route => route.path === '')?.canActivate).toBeUndefined();
  });
});
