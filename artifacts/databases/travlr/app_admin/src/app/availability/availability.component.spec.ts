import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { AvailabilityComponent } from './availability.component';
import { AuthenticationService } from '../services/authentication.service';
import { ReservationDataService } from '../services/reservation-data.service';
import { AvailabilityReport, AvailabilityRow } from '../models/reservation';
import { testAvailability, testReport } from '../testing/reservation-fixtures';

describe('AvailabilityComponent', () => {
  let component: AvailabilityComponent;
  let fixture: ComponentFixture<AvailabilityComponent>;
  let data: jasmine.SpyObj<ReservationDataService>;
  let admin: boolean;
  beforeEach(async () => {
    admin = true;
    data = jasmine.createSpyObj('ReservationDataService', ['getReport', 'setCapacity']);
    data.getReport.and.returnValue(of(testReport));
    data.setCapacity.and.returnValue(of({ ...testAvailability, capacity: 10 }));
    await TestBed.configureTestingModule({ imports: [AvailabilityComponent], providers: [
      { provide: ReservationDataService, useValue: data },
      { provide: AuthenticationService, useValue: { isAdmin: () => admin } }
    ] }).compileComponents();
    fixture = TestBed.createComponent(AvailabilityComponent);
    component = fixture.componentInstance;
  });
  function start(): void { fixture.detectChanges(); }

  it('renders aggregate seat totals and reservation counts without customer data', () => {
    start();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Capacity: 5'); expect(text).toContain('Booked: 2'); expect(text).toContain('Remaining: 3');
    expect(text).toContain('1 confirmed'); expect(text).toContain('0 cancelled');
    expect(fixture.nativeElement.querySelector('[name="customerId"]')).toBeNull();
    expect(data.setCapacity).not.toHaveBeenCalled();
  });
  it('refuses direct report loading by a non-admin even before API enforcement', () => {
    admin = false; start();
    expect(data.getReport).not.toHaveBeenCalled(); expect(component.error).toContain('Administrator');
  });
  it('shows loading and blocks duplicated report requests', () => {
    const result = new Subject<AvailabilityReport>(); data.getReport.and.returnValue(result); start();
    expect(component.loading).toBeTrue(); expect(fixture.nativeElement.textContent).toContain('Loading availability report');
    component.loadReport(); expect(data.getReport).toHaveBeenCalledTimes(1);
    result.next(testReport); result.complete(); expect(component.loading).toBeFalse();
  });
  it('renders empty reports without any capacity change', () => {
    data.getReport.and.returnValue(of({ trips: [], totals: { capacity: 0, bookedSeats: 0, remainingSeats: 0 } })); start();
    expect(fixture.nativeElement.textContent).toContain('No trips'); expect(data.setCapacity).not.toHaveBeenCalled();
  });
  it('describes legacy unconfigured trips and only configures them on explicit save', () => {
    const trip = { ...testAvailability, capacity: 0, reservedSeats: 0, bookedSeats: 0, remainingSeats: 0, configured: false };
    data.getReport.and.returnValue(of({ ...testReport, trips: [trip] })); start();
    expect(fixture.nativeElement.textContent).toContain('Not configured');
    expect(data.setCapacity).not.toHaveBeenCalled();
    component.capacityControls[trip._id].setValue('5'); component.saveCapacity(trip);
    expect(data.setCapacity).toHaveBeenCalledOnceWith(trip._id, 5);
  });
  it('rejects fractions, exponent notation, negative, out-of-range, and blank capacities', () => {
    start();
    for (const value of ['1.2', '1.0', '1e3', '-1', '100001', '', ' 10 ']) {
      component.capacityControls[testAvailability._id].setValue(value); component.saveCapacity(testAvailability);
      expect(component.capacityControls[testAvailability._id].invalid).withContext(value).toBeTrue();
    }
    expect(data.setCapacity).not.toHaveBeenCalled();
  });
  it('blocks capacity below reserved seats and does not allow unchanged saves', () => {
    start(); expect(component.canSave(testAvailability)).toBeFalse();
    component.capacityControls[testAvailability._id].setValue('1'); component.saveCapacity(testAvailability);
    expect(component.capacityError).toContain('not below reserved'); expect(data.setCapacity).not.toHaveBeenCalled();
  });
  it('allows the bounded maximum and equal-to-reserved seats', () => {
    start(); component.capacityControls[testAvailability._id].setValue('100000'); expect(component.canSave(testAvailability)).toBeTrue();
    component.capacityControls[testAvailability._id].setValue('2'); expect(component.canSave(testAvailability)).toBeTrue();
  });
  it('blocks changes for inconsistent counters rather than attempting repairs', () => {
    const trip = { ...testAvailability, consistent: false };
    data.getReport.and.returnValue(of({ ...testReport, trips: [trip] })); start();
    component.capacityControls[trip._id].setValue('10'); component.saveCapacity(trip);
    expect(data.setCapacity).not.toHaveBeenCalled(); expect(fixture.nativeElement.textContent).toContain('Inconsistent');
  });
  it('sends one explicit integer capacity and refreshes the aggregate after success', () => {
    start(); component.capacityControls[testAvailability._id].setValue('10'); component.saveCapacity(testAvailability);
    expect(data.setCapacity).toHaveBeenCalledOnceWith(testAvailability._id, 10);
    expect(data.getReport).toHaveBeenCalledTimes(2); expect(component.notice).toContain('explicitly set to 10');
  });
  it('handles a native form submit without reloading and sends the entered capacity', () => {
    start();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('.capacity-input');
    input.value = '10'; input.dispatchEvent(new Event('input', { bubbles: true })); fixture.detectChanges();
    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    expect(form.dispatchEvent(submit)).toBeFalse();
    expect(submit.defaultPrevented).toBeTrue();
    expect(data.setCapacity).toHaveBeenCalledOnceWith(testAvailability._id, 10);
    expect(component.notice).toContain('explicitly set to 10');
  });
  it('activates the real capacity submit button for a legacy trip and blocks duplicate clicks', () => {
    const trip = { ...testAvailability, capacity: 0, reservedSeats: 0, bookedSeats: 0, remainingSeats: 0, configured: false };
    const result = new Subject<AvailabilityRow>();
    data.getReport.and.returnValue(of({ ...testReport, trips: [trip] }));
    data.setCapacity.and.returnValue(result); start();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('.capacity-input');
    input.value = '2'; input.dispatchEvent(new Event('input', { bubbles: true })); fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button[type="submit"]');
    expect(button.disabled).toBeFalse(); button.click(); fixture.detectChanges(); button.click();
    expect(data.setCapacity).toHaveBeenCalledOnceWith(trip._id, 2);
    expect(button.disabled).toBeTrue(); result.next({ ...trip, capacity: 2 }); result.complete();
  });
  it('blocks repeated save and refresh clicks while capacity is in flight', () => {
    const result = new Subject<AvailabilityRow>(); data.setCapacity.and.returnValue(result); start();
    component.capacityControls[testAvailability._id].setValue('10'); component.saveCapacity(testAvailability); fixture.detectChanges();
    component.saveCapacity(testAvailability); component.loadReport();
    expect(data.setCapacity).toHaveBeenCalledTimes(1); expect(data.getReport).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBeTrue();
    result.next({ ...testAvailability, capacity: 10 }); result.complete(); expect(component.savingId).toBe('');
  });
  it('does not permit writes after losing admin visibility', () => {
    start(); admin = false; component.capacityControls[testAvailability._id].setValue('10'); component.saveCapacity(testAvailability);
    expect(data.setCapacity).not.toHaveBeenCalled();
  });
  for (const [status, word] of [[401, 'sign in again'], [403, 'permission'], [409, 'changed'], [503, 'transaction-capable database']] as const) {
    it(`shows readable HTTP ${status} report feedback`, () => {
      data.getReport.and.returnValue(throwError(() => new HttpErrorResponse({ status }))); start();
      expect(component.error).toContain(word); expect(component.loading).toBeFalse();
    });
  }
  it('leaves capacity untouched after an atomic-update conflict and supports refreshing', () => {
    data.setCapacity.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 }))); start();
    component.capacityControls[testAvailability._id].setValue('10'); component.saveCapacity(testAvailability);
    expect(component.capacityError).toContain('changed'); expect(component.report?.trips[0].capacity).toBe(5);
    expect(component.savingId).toBe(''); component.loadReport(); expect(data.getReport).toHaveBeenCalledTimes(2);
  });
});
