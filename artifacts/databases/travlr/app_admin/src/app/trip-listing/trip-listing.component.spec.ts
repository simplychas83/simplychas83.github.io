import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { TripListingComponent } from './trip-listing.component';
import { TripDataService } from '../services/trip-data.service';
import { BROWSER_STORAGE } from '../storage';
import { testStorage, testToken, testTrip } from '../testing/test-helpers';

describe('TripListingComponent', () => {
  let component: TripListingComponent;
  let fixture: ComponentFixture<TripListingComponent>;
  let storage: Storage;
  let getTrips: jasmine.Spy;

  beforeEach(async () => {
    storage = testStorage();
    await TestBed.configureTestingModule({ imports: [TripListingComponent], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: BROWSER_STORAGE, useValue: storage }
    ] }).compileComponents();
    getTrips = spyOn(TestBed.inject(TripDataService), 'getTrips').and.returnValue(of([testTrip]));
    fixture = TestBed.createComponent(TripListingComponent);
    component = fixture.componentInstance;
  });

  it('loads public trips without logging in', () => {
    fixture.detectChanges();
    expect(component.trips).toEqual([testTrip]);
    expect(fixture.nativeElement.querySelector('app-trip-card')).not.toBeNull();
  });

  const roles: Array<[string, string, boolean]> = [
    ['administrator', testToken(), true], ['customer', testToken({ role: 'customer' }), false],
    ['anonymous', '', false], ['roleless', testToken({ role: undefined }), false],
    ['expired administrator', testToken({ exp: 0 }), false]
  ];
  for (const [label, token, visible] of roles) {
    it(`shows Add Trip only when administrator, not ${label} otherwise`, () => {
      storage.setItem('travlr-token', token);
      fixture.detectChanges();
      const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
      expect(buttons.some(button => button.textContent?.includes('Add Trip'))).toBe(visible);
    });
  }

  it('shows JSON read errors to the visitor', () => {
    getTrips.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 500, error: { message: 'Trips are temporarily unavailable.' }
    })));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Trips are temporarily unavailable.');
  });

  it('shows a clear message for an empty trip array', () => {
    getTrips.and.returnValue(of([]));
    fixture.detectChanges();
    expect(component.message).toBe('No trips are available yet.');
  });
});
