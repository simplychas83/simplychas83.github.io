import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { NavbarComponent } from './navbar.component';
import { BROWSER_STORAGE } from '../storage';
import { testStorage, testToken } from '../testing/test-helpers';

describe('NavbarComponent', () => {
  let component: NavbarComponent;
  let fixture: ComponentFixture<NavbarComponent>;
  let storage: Storage;
  beforeEach(async () => {
    storage = testStorage();
    await TestBed.configureTestingModule({ imports: [NavbarComponent], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: BROWSER_STORAGE, useValue: storage }
    ] }).compileComponents();
    fixture = TestBed.createComponent(NavbarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders Log In for anonymous visitors', () => {
    expect(component).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Log In');
    expect(fixture.nativeElement.textContent).not.toContain('Log Out');
  });

  it('clears tokens and returns home on logout', () => {
    storage.setItem('travlr-token', testToken());
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Log Out');
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.returnValue(Promise.resolve(true));
    component.onLogout();
    fixture.detectChanges();
    expect(storage.getItem('travlr-token')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['']);
    expect(fixture.nativeElement.textContent).toContain('Log In');
  });
});
