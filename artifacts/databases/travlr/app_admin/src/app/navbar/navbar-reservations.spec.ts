import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NavbarComponent } from './navbar.component';
import { AuthenticationService } from '../services/authentication.service';

describe('Navbar reservation links', () => {
  let fixture: ComponentFixture<NavbarComponent>;
  let loggedIn: boolean;
  let admin: boolean;
  beforeEach(async () => {
    loggedIn = false; admin = false;
    await TestBed.configureTestingModule({ imports: [NavbarComponent], providers: [
      provideRouter([]), { provide: AuthenticationService, useValue: {
        isLoggedIn: () => loggedIn, isAdmin: () => loggedIn && admin, logout: () => { loggedIn = false; }
      } }
    ] }).compileComponents();
    fixture = TestBed.createComponent(NavbarComponent); fixture.detectChanges();
  });
  it('shows the public Reservations link to anonymous visitors', () => {
    expect(fixture.nativeElement.querySelector('a[href="/reservations"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/availability"]')).toBeNull();
  });
  it('shows Reservations but not Availability to customers', () => {
    loggedIn = true; fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Reservations');
    expect(fixture.nativeElement.textContent).not.toContain('Availability');
  });
  it('shows both links to admins and removes Availability on logout', () => {
    loggedIn = true; admin = true; fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/availability"]')).not.toBeNull();
    fixture.componentInstance.onLogout(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/availability"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/reservations"]')).not.toBeNull();
  });
});
