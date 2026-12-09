import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { LoginComponent } from './login.component';
import { AuthenticationService } from '../services/authentication.service';

describe('Existing login reservation-route return', () => {
  let returnUrl: string;
  let navigate: jasmine.Spy;
  let component: LoginComponent;
  beforeEach(async () => {
    returnUrl = '/availability';
    await TestBed.configureTestingModule({ imports: [LoginComponent], providers: [provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { get queryParamMap() { return convertToParamMap({ returnUrl }); } } } },
      { provide: AuthenticationService, useValue: { login: () => of({ token: 'fixture' }) } }
    ] }).compileComponents();
    component = TestBed.createComponent(LoginComponent).componentInstance;
    component.credentials = { email: 'fixture@example.com', password: 'fixture' };
    navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.returnValue(Promise.resolve(true));
  });
  it('returns an admin report login to /availability', () => {
    component.onLoginSubmit(); expect(navigate).toHaveBeenCalledWith('/availability');
  });
  it('returns a valid reservations query destination to the public shell', () => {
    returnUrl = '/reservations?tripId=111111111111111111111111'; component.onLoginSubmit();
    expect(navigate).toHaveBeenCalledWith(returnUrl);
  });
  it('does not accept paths that merely start with a local route name', () => {
    returnUrl = '/availability-malicious'; component.onLoginSubmit(); expect(navigate).toHaveBeenCalledWith('/');
  });
});
