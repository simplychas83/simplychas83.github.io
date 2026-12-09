import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { AuthenticationService } from './services/authentication.service';
import { routes } from './app.routes';
import { adminGuard } from './utils/admin.guard';
import { AvailabilityComponent } from './availability/availability.component';
import { ReservationsComponent } from './reservations/reservations.component';

describe('Reservation feature routes and admin guard', () => {
  let loggedIn: boolean;
  let admin: boolean;
  beforeEach(() => {
    loggedIn = false; admin = false;
    TestBed.configureTestingModule({ providers: [provideRouter([]), {
      provide: AuthenticationService, useValue: { isLoggedIn: () => loggedIn, isAdmin: () => admin }
    }] });
  });
  function check() {
    return TestBed.runInInjectionContext(() => adminGuard({} as ActivatedRouteSnapshot, { url: '/availability' } as RouterStateSnapshot));
  }
  it('has an unguarded public reservations shell before the wildcard', () => {
    const route = routes.find(route => route.path === 'reservations');
    expect(route?.component).toBe(ReservationsComponent); expect(route?.canActivate).toBeUndefined();
    expect(routes.indexOf(route!)).toBeLessThan(routes.findIndex(route => route.path === '**'));
  });
  it('installs the existing admin guard on the availability report', () => {
    const route = routes.find(route => route.path === 'availability');
    expect(route?.component).toBe(AvailabilityComponent); expect(route?.canActivate).toContain(adminGuard);
  });
  it('takes anonymous report visitors to existing login with a local return URL', () => {
    const result = check() as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toContain('/login?');
    expect(result.queryParams['returnUrl']).toBe('/availability');
  });
  it('denies customers and allows administrators for the report', () => {
    loggedIn = true;
    expect(TestBed.inject(Router).serializeUrl(check() as UrlTree)).toBe('/forbidden');
    admin = true; expect(check()).toBeTrue();
  });
});
