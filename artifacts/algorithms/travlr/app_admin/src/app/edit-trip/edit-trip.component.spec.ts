import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { EditTripComponent } from './edit-trip.component';
import { TripDataService } from '../services/trip-data.service';
import { BROWSER_STORAGE } from '../storage';
import { testStorage, testTrip } from '../testing/test-helpers';

describe('EditTripComponent', () => {
  let component: EditTripComponent;
  let fixture: ComponentFixture<EditTripComponent>;
  let service: TripDataService;
  let storage: Storage;
  let getTrip: jasmine.Spy;
  let navigate: jasmine.Spy;

  beforeEach(async () => {
    storage = testStorage();
    storage.setItem('tripCode', testTrip.code);
    await TestBed.configureTestingModule({ imports: [EditTripComponent], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: BROWSER_STORAGE, useValue: storage }
    ] }).compileComponents();
    fixture = TestBed.createComponent(EditTripComponent);
    component = fixture.componentInstance;
    service = TestBed.inject(TripDataService);
    getTrip = spyOn(service, 'getTrip').and.returnValue(of([testTrip]));
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.returnValue(Promise.resolve(true));
  });

  it('loads the original array response and formats the ISO date safely', () => {
    fixture.detectChanges();
    expect(component.loaded).toBeTrue();
    expect(component.editForm.controls.start.value).toBe('2027-02-14');
    expect(component.trip).toEqual(testTrip);
    expect(component.editForm.controls.code.disabled).toBeTrue();
  });

  it('shows a helpful missing-code message without an alert or API request', () => {
    storage.removeItem('tripCode');
    fixture.detectChanges();
    expect(getTrip).not.toHaveBeenCalled();
    expect(component.formError).toContain('No trip was selected');
    expect(component.editForm).toBeTruthy();
    expect(() => component.onSubmit()).not.toThrow();
  });

  it('handles an empty array without exposing a blank editable trip', () => {
    getTrip.and.returnValue(of([]));
    fixture.detectChanges();
    expect(component.loaded).toBeFalse();
    expect(component.formError).toContain('not found');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
  });

  it('displays JSON 404 trip-read errors', () => {
    getTrip.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 404, error: { message: 'Trip not found.' }
    })));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Trip not found.');
    expect(component.loading).toBeFalse();
    expect(component.loaded).toBeFalse();
  });

  it('handles an invalid saved date without throwing or allowing a write', () => {
    getTrip.and.returnValue(of([{ ...testTrip, start: 'not-a-date' }]));
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(component.editForm.controls.start.value).toBe('');
    const update = spyOn(service, 'updateTrip');
    component.onSubmit();
    expect(update).not.toHaveBeenCalled();
  });

  it('submits the disabled trip code and ISO date on a successful update', () => {
    fixture.detectChanges();
    const update = spyOn(service, 'updateTrip').and.returnValue(of(testTrip));
    component.onSubmit();
    expect(update).toHaveBeenCalledWith(jasmine.objectContaining({
      code: testTrip.code, start: '2027-02-14T00:00:00.000Z', perPerson: '799.00'
    }));
    expect(navigate).toHaveBeenCalledWith(['']);
  });

  it('shows server errors after a failed update and preserves the form', () => {
    fixture.detectChanges();
    spyOn(service, 'updateTrip').and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { message: 'Trip validation failed.', errors: { resort: { message: 'Resort is required.' } } }
    })));
    component.onSubmit();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Resort is required.');
    expect(component.editForm.controls.name.value).toBe('Gale Reef');
    expect(component.saving).toBeFalse();
    expect(navigate).not.toHaveBeenCalled();
  });
});
