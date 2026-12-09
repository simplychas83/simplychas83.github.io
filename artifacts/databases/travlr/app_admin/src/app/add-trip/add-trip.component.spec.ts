import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { AddTripComponent } from './add-trip.component';
import { TripDataService } from '../services/trip-data.service';
import { Trip } from '../models/trip';
import { testTrip } from '../testing/test-helpers';

describe('AddTripComponent', () => {
  let component: AddTripComponent;
  let fixture: ComponentFixture<AddTripComponent>;
  let service: TripDataService;
  let navigate: jasmine.Spy;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AddTripComponent], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting()
    ] }).compileComponents();
    fixture = TestBed.createComponent(AddTripComponent);
    component = fixture.componentInstance;
    service = TestBed.inject(TripDataService);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  function fillForm() {
    component.addForm.patchValue({ ...testTrip, _id: '', start: '2027-02-14' });
  }

  it('creates the course form', () => expect(component.addForm).toBeTruthy());

  it('does not send invalid or whitespace-only required fields', () => {
    const add = spyOn(service, 'addTrip');
    component.onSubmit();
    expect(add).not.toHaveBeenCalled();
    fillForm();
    component.addForm.controls.name.setValue('   ');
    component.onSubmit();
    expect(add).not.toHaveBeenCalled();
    expect(component.formError).toContain('check the trip fields');
  });

  it('requires a valid date, non-negative decimal price, and safe image filename', () => {
    fillForm();
    component.addForm.patchValue({ start: '2027-02-30', perPerson: '-1', image: '../reef1.jpg' });
    expect(component.addForm.controls.start.invalid).toBeTrue();
    expect(component.addForm.controls.perPerson.invalid).toBeTrue();
    expect(component.addForm.controls.image.invalid).toBeTrue();
  });

  it('submits ISO dates and string prices, then navigates on success', () => {
    fillForm();
    const add = spyOn(service, 'addTrip').and.returnValue(of(testTrip));
    component.onSubmit();
    expect(add).toHaveBeenCalledWith(jasmine.objectContaining({
      start: '2027-02-14T00:00:00.000Z', perPerson: '799.00'
    }));
    expect(add.calls.mostRecent().args[0]._id).toBeUndefined();
    expect(navigate).toHaveBeenCalledWith(['']);
  });

  it('shows server validation details and keeps the user input after failure', () => {
    fillForm();
    spyOn(service, 'addTrip').and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { message: 'Trip validation failed.', errors: { image: 'Image filename is invalid.' } }
    })));
    component.onSubmit();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Image filename is invalid.');
    expect(component.addForm.controls.name.value).toBe('Gale Reef');
    expect(component.saving).toBeFalse();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows authorization failures and prevents duplicate writes while saving', () => {
    fillForm();
    const result = new Subject<Trip>();
    const add = spyOn(service, 'addTrip').and.returnValue(result);
    component.onSubmit();
    component.onSubmit();
    expect(add).toHaveBeenCalledTimes(1);
    result.error(new HttpErrorResponse({ status: 403, error: { message: 'Administrator access required.' } }));
    expect(component.formError).toBe('Administrator access required.');
    expect(component.saving).toBeFalse();
  });
});
