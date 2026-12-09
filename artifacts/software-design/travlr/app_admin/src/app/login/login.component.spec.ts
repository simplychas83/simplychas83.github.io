import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { Subject, throwError } from 'rxjs';
import { LoginComponent } from './login.component';
import { AuthenticationService } from '../services/authentication.service';
import { AuthResponse } from '../models/auth-response';
import { BROWSER_STORAGE } from '../storage';
import { testStorage } from '../testing/test-helpers';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;
  let authentication: AuthenticationService;
  let navigate: jasmine.Spy;
  let returnUrl: string;

  beforeEach(async () => {
    returnUrl = '/edit-trip';
    await TestBed.configureTestingModule({ imports: [LoginComponent], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: BROWSER_STORAGE, useValue: testStorage() },
      { provide: ActivatedRoute, useValue: { snapshot: {
        get queryParamMap() { return convertToParamMap({ returnUrl }); }
      } } }
    ] }).compileComponents();
    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    authentication = TestBed.inject(AuthenticationService);
    navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  it('creates the component with only email and password inputs', () => {
    expect(component).toBeTruthy();
    expect(fixture.nativeElement.querySelector('input[name="name"]')).toBeNull();
  });

  it('shows required-fields errors without attempting login', () => {
    const login = spyOn(authentication, 'login');
    component.onLoginSubmit();
    expect(login).not.toHaveBeenCalled();
    expect(component.formError).toContain('Email and password');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('rejects an invalid email before sending a request', () => {
    const login = spyOn(authentication, 'login');
    component.credentials = { email: 'not-email', password: 'password' };
    component.onLoginSubmit();
    expect(login).not.toHaveBeenCalled();
    expect(component.formError).toContain('valid email');
  });

  it('waits for the login result and navigates without a timeout race', () => {
    const result = new Subject<AuthResponse>();
    const login = spyOn(authentication, 'login').and.returnValue(result);
    component.credentials = { email: ' tester@example.com ', password: 'password' };
    component.onLoginSubmit();
    expect(login).toHaveBeenCalledWith({ email: 'tester@example.com' }, 'password');
    expect(component.submitting).toBeTrue();
    expect(navigate).not.toHaveBeenCalled();
    component.onLoginSubmit();
    expect(login).toHaveBeenCalledTimes(1);
    result.next({ token: 'test-result' });
    expect(navigate).toHaveBeenCalledWith('/edit-trip');
    result.complete();
    expect(component.submitting).toBeFalse();
  });

  it('shows the server JSON error and does not navigate on failure', () => {
    spyOn(authentication, 'login').and.returnValue(throwError(() => new HttpErrorResponse({
      status: 401, error: { message: 'Email or password is incorrect.' }
    })));
    component.credentials = { email: 'tester@example.com', password: 'wrong' };
    component.onLoginSubmit();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Email or password is incorrect.');
    expect(component.submitting).toBeFalse();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('ignores an external return URL', () => {
    returnUrl = '//third-party.example';
    const result = new Subject<AuthResponse>();
    spyOn(authentication, 'login').and.returnValue(result);
    component.credentials = { email: 'tester@example.com', password: 'password' };
    component.onLoginSubmit();
    result.next({ token: 'test-result' });
    result.complete();
    expect(navigate).toHaveBeenCalledWith('/');
  });
});
