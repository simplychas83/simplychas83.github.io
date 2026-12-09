import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { TripCardComponent } from './trip-card.component';
import { BROWSER_STORAGE } from '../storage';
import { testStorage, testToken, testTrip } from '../testing/test-helpers';

describe('TripCardComponent', () => {
  let component: TripCardComponent;
  let fixture: ComponentFixture<TripCardComponent>;
  let storage: Storage;

  beforeEach(async () => {
    storage = testStorage();
    await TestBed.configureTestingModule({ imports: [TripCardComponent], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: BROWSER_STORAGE, useValue: storage }
    ] }).compileComponents();
    fixture = TestBed.createComponent(TripCardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('trip', testTrip);
  });

  it('renders the supplied trip', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Gale Reef');
  });

  const roles: Array<[string, string, boolean]> = [
    ['administrator', testToken(), true], ['customer', testToken({ role: 'customer' }), false],
    ['anonymous', '', false], ['roleless', testToken({ role: undefined }), false],
    ['expired administrator', testToken({ exp: 0 }), false]
  ];
  for (const [label, token, visible] of roles) {
    it(`sets Edit Trip visibility correctly for ${label}`, () => {
      storage.setItem('travlr-token', token);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('button') !== null).toBe(visible);
    });
  }

  it('keeps the saved-trip-code editing workflow', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.returnValue(Promise.resolve(true));
    component.editTrip(testTrip);
    expect(storage.getItem('tripCode')).toBe(testTrip.code);
    expect(navigate).toHaveBeenCalledWith(['edit-trip']);
  });
});
