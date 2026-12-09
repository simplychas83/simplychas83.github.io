import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { ReservationsComponent } from './reservations.component';
import { AuthenticationService } from '../services/authentication.service';
import { ReservationDataService } from '../services/reservation-data.service';
import { AuthResponse } from '../models/auth-response';
import { ReservationResponse, ReservationPage } from '../models/reservation';
import { testAvailability, testReservation, testReservationPage } from '../testing/reservation-fixtures';

describe('ReservationsComponent', () => {
  let component: ReservationsComponent;
  let fixture: ComponentFixture<ReservationsComponent>;
  let data: jasmine.SpyObj<ReservationDataService>;
  let auth: jasmine.SpyObj<AuthenticationService>;
  let loggedIn: boolean;
  let role: 'admin' | 'customer' | undefined;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(async () => {
    loggedIn = true;
    role = 'customer';
    query = new BehaviorSubject(convertToParamMap({ tripId: testAvailability._id }));
    data = jasmine.createSpyObj('ReservationDataService', ['getAvailability', 'getReservations', 'book', 'cancel']);
    data.getAvailability.and.returnValue(of([testAvailability]));
    data.getReservations.and.returnValue(of(testReservationPage));
    data.book.and.returnValue(of({ reservation: testReservation }));
    data.cancel.and.returnValue(of({ reservation: { ...testReservation, status: 'cancelled', cancelledAt: '2027-01-02T00:00:00.000Z' } }));
    auth = jasmine.createSpyObj('AuthenticationService', ['isLoggedIn', 'isAdmin', 'getCurrentUser', 'login', 'register', 'logout']);
    auth.isLoggedIn.and.callFake(() => loggedIn);
    auth.isAdmin.and.callFake(() => loggedIn && role === 'admin');
    auth.getCurrentUser.and.callFake(() => loggedIn ? { name: 'Fixture', email: 'fixture@example.com', role } : null);
    auth.logout.and.callFake(() => { loggedIn = false; });
    auth.login.and.callFake(() => { loggedIn = true; return of({ token: 'fixture-token' }); });
    auth.register.and.callFake(() => { loggedIn = true; return of({ token: 'fixture-token' }); });
    await TestBed.configureTestingModule({ imports: [ReservationsComponent], providers: [
      { provide: ReservationDataService, useValue: data }, { provide: AuthenticationService, useValue: auth },
      { provide: ActivatedRoute, useValue: { queryParamMap: query } }
    ] }).compileComponents();
    fixture = TestBed.createComponent(ReservationsComponent);
    component = fixture.componentInstance;
  });
  function start(): void { fixture.detectChanges(); }

  it('preselects a valid public trip link and loads only own history', () => {
    start();
    expect(component.bookingForm.controls.tripId.value).toBe(testAvailability._id);
    expect(data.getReservations).toHaveBeenCalledOnceWith(1);
    expect(fixture.nativeElement.textContent).toContain('Gale Reef');
    expect(fixture.nativeElement.querySelector('[name="customerId"]')).toBeNull();
  });
  it('shows a public auth shell without loading protected history', () => {
    loggedIn = false; start();
    expect(data.getAvailability).toHaveBeenCalledTimes(1);
    expect(data.getReservations).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Sign in to reserve');
    expect(fixture.nativeElement.querySelector('#book-reservation').disabled).toBeTrue();
  });
  it('ignores invalid, duplicate, and missing trip link identifiers', () => {
    query.next(convertToParamMap({ tripId: ['bad', testAvailability._id] })); start();
    expect(component.bookingForm.controls.tripId.value).toBe('');
    expect(component.selectionNotice).toContain('invalid');
    query.next(convertToParamMap({ tripId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }));
    expect(component.selectionNotice).toContain('not available');
  });
  it('recognizes uppercase valid trip link identifiers', () => {
    const id = 'abcdefabcdefabcdefabcdef';
    data.getAvailability.and.returnValue(of([{ ...testAvailability, _id: id }]));
    query.next(convertToParamMap({ tripId: id.toUpperCase() })); start();
    expect(component.bookingForm.controls.tripId.value).toBe(id);
  });
  it('renders loading, availability errors, and an availability retry', () => {
    const result = new Subject<typeof testAvailability[]>();
    data.getAvailability.and.returnValue(result); start();
    expect(component.availabilityLoading).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Loading availability');
    result.error(new HttpErrorResponse({ status: 0 })); fixture.detectChanges();
    expect(component.availabilityLoading).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Cannot reach');
    data.getAvailability.and.returnValue(of([testAvailability]));
    component.loadAvailability();
    expect(component.availabilityError).toBe('');
  });
  it('renders an empty availability state and disables booking', () => {
    data.getAvailability.and.returnValue(of([])); start();
    expect(component.bookingDisabledReason).toContain('No trips');
    expect(fixture.nativeElement.querySelector('#book-reservation').disabled).toBeTrue();
  });
  it('clearly disables unconfigured legacy trips rather than silently enabling them', () => {
    data.getAvailability.and.returnValue(of([{ ...testAvailability, capacity: 0, reservedSeats: 0, bookedSeats: 0, remainingSeats: 0, configured: false }])); start();
    expect(fixture.nativeElement.textContent).toContain('deliberately configure capacity');
    expect(fixture.nativeElement.querySelector('option[value="' + testAvailability._id + '"]').disabled).toBeTrue();
    component.book();
    expect(data.book).not.toHaveBeenCalled();
  });
  it('blocks full and inconsistent rows', () => {
    data.getAvailability.and.returnValue(of([{ ...testAvailability, remainingSeats: 0 }, { ...testAvailability, _id: '444444444444444444444444', consistent: false }])); start();
    component.book();
    expect(data.book).not.toHaveBeenCalled();
    expect(component.isBookable({ ...testAvailability, consistent: false })).toBeFalse();
  });
  it('rejects fractional, exponential, negative, zero, oversized and blank counts before an API request', () => {
    start();
    for (const count of ['1.5', '1.0', '1e1', '-1', '0', '101', '', ' 2 ']) {
      component.bookingForm.controls.travelers.setValue(count);
      component.book();
      expect(component.bookingForm.invalid).withContext(count).toBeTrue();
    }
    expect(data.book).not.toHaveBeenCalled();
  });
  it('rejects a count above public remaining seats', () => {
    start(); component.bookingForm.controls.travelers.setValue('4'); component.book();
    expect(component.bookingError).toContain('exceeds');
    expect(data.book).not.toHaveBeenCalled();
  });
  it('sends integer travelers, a UUID, and never an impersonation field for an admin', () => {
    role = 'admin'; start(); component.bookingForm.controls.travelers.setValue('2'); component.book();
    const body = data.book.calls.mostRecent().args[0];
    expect(Object.keys(body).sort()).toEqual(['requestId', 'travelers', 'tripId']);
    expect(body.travelers).toBe(2);
    expect(body.requestId).toMatch(/^[a-f0-9-]{36}$/);
    expect(component.notice).toContain('confirmed');
  });
  it('blocks roleless authenticated users', () => {
    role = undefined; start(); component.book();
    expect(data.book).not.toHaveBeenCalled();
    expect(component.bookingDisabledReason).toContain('customer or administrator');
  });
  it('disables duplicate clicks and criteria controls while booking is in flight', () => {
    const result = new Subject<ReservationResponse>(); data.book.and.returnValue(result); start();
    component.book(); fixture.detectChanges(); component.book();
    expect(data.book).toHaveBeenCalledTimes(1);
    expect(component.bookingBusy).toBeTrue();
    expect(fixture.nativeElement.querySelector('#book-reservation').disabled).toBeTrue();
    expect(fixture.nativeElement.querySelector('#reservation-trip').closest('fieldset').disabled).toBeTrue();
    result.next({ reservation: testReservation }); result.complete();
    expect(component.bookingBusy).toBeFalse();
  });
  it('retains the same UUID for a network retry and clears it after success', () => {
    data.book.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 }))); start();
    component.book(); const first = data.book.calls.mostRecent().args[0];
    component.book(); expect(data.book.calls.mostRecent().args[0]).toEqual(first);
    data.book.and.returnValue(of({ reservation: testReservation })); component.book();
    expect(data.book.calls.mostRecent().args[0]).toEqual(first);
    component.book(); expect(data.book.calls.mostRecent().args[0].requestId).not.toBe(first.requestId);
  });
  it('keeps the UUID on a 503 retry and explains the separate demo setup', () => {
    data.book.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503 }))); start();
    component.book(); const id = data.book.calls.mostRecent().args[0].requestId;
    expect(component.bookingError).toContain('transaction-capable database');
    component.book(); expect(data.book.calls.mostRecent().args[0].requestId).toBe(id);
  });
  it('never reuses an altered-body request ID after count or trip edits', () => {
    const secondTrip = { ...testAvailability, _id: '444444444444444444444444' };
    data.getAvailability.and.returnValue(of([testAvailability, secondTrip]));
    data.book.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 }))); start();
    component.book(); const first = data.book.calls.mostRecent().args[0].requestId;
    component.bookingForm.controls.travelers.setValue('2'); component.book();
    const second = data.book.calls.mostRecent().args[0].requestId;
    expect(second).not.toBe(first);
    component.bookingForm.controls.tripId.setValue(secondTrip._id); component.book();
    expect(data.book.calls.mostRecent().args[0].requestId).not.toBe(second);
  });
  it('retains request ID after a 409 refresh for unchanged criteria', () => {
    data.book.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 }))); start();
    component.book(); const id = data.book.calls.mostRecent().args[0].requestId;
    expect(component.bookingError).toContain('changed');
    expect(data.getAvailability).toHaveBeenCalledTimes(2);
    component.book(); expect(data.book.calls.mostRecent().args[0].requestId).toBe(id);
  });
  it('renders forbidden feedback without replacing auth', () => {
    data.book.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 }))); start(); component.book();
    expect(component.bookingError).toContain('permission');
    expect(auth.logout).not.toHaveBeenCalled();
  });
  it('expires a 401 session and clears protected view data while showing sign-in', () => {
    data.book.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 }))); start(); component.book(); fixture.detectChanges();
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(component.reservations).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('sign in again');
    expect(fixture.nativeElement.textContent).toContain('Sign in to reserve');
  });
  it('validates sign-in and register inputs without calling authentication', () => {
    loggedIn = false; start(); component.signIn();
    expect(auth.login).not.toHaveBeenCalled();
    component.setAuthMode('register');
    component.authForm.setValue({ name: ' ', email: 'fixture@example.com', password: 'fixture' }); component.signIn();
    expect(auth.register).not.toHaveBeenCalled();
    component.authForm.controls.email.setValue('not-email'); component.signIn();
    expect(auth.register).not.toHaveBeenCalled();
  });
  it('registers through the existing auth service without a role or customer field', () => {
    loggedIn = false; start(); component.setAuthMode('register');
    component.authForm.setValue({ name: ' Fixture ', email: ' fixture@example.com ', password: 'fixture' });
    // The email validator validates the actual form text; use a valid address here.
    component.authForm.controls.email.setValue('fixture@example.com'); component.signIn();
    expect(auth.register).toHaveBeenCalledOnceWith({ name: 'Fixture', email: 'fixture@example.com' }, 'fixture');
    expect(component.authForm.controls.password.value).toBe('');
    expect(data.getReservations).toHaveBeenCalledWith(1);
  });
  it('waits for sign-in completion and prevents duplicate authentication', () => {
    const result = new Subject<AuthResponse>(); loggedIn = false; auth.login.and.returnValue(result); start();
    component.authForm.setValue({ name: '', email: 'fixture@example.com', password: 'fixture' }); component.signIn(); component.signIn();
    expect(auth.login).toHaveBeenCalledTimes(1); expect(component.authBusy).toBeTrue();
    loggedIn = true; result.next({ token: 'fixture' }); result.complete();
    expect(component.authBusy).toBeFalse(); expect(data.getReservations).toHaveBeenCalledWith(1);
  });
  it('shows authentication failure and resets busy state', () => {
    loggedIn = false; auth.login.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 }))); start();
    component.authForm.setValue({ name: '', email: 'fixture@example.com', password: 'wrong' }); component.signIn();
    expect(component.authError).toContain('sign in again'); expect(component.authBusy).toBeFalse();
  });
  it('uses the API page and hasMore for next/previous history navigation', () => {
    data.getReservations.and.returnValue(of({ ...testReservationPage, page: 2, hasMore: true })); start();
    expect(component.page).toBe(2); expect(component.hasMore).toBeTrue();
    component.loadHistory(component.page + 1); expect(data.getReservations).toHaveBeenCalledWith(3);
    component.loadHistory(component.page - 1); expect(data.getReservations).toHaveBeenCalledWith(1);
    const calls = data.getReservations.calls.count(); component.loadHistory(0); component.loadHistory(100001);
    expect(data.getReservations.calls.count()).toBe(calls);
  });
  it('blocks duplicate page loads and displays loading/empty/error history', () => {
    const result = new Subject<ReservationPage>(); data.getReservations.and.returnValue(result); start();
    component.loadHistory(2); expect(data.getReservations).toHaveBeenCalledTimes(1);
    expect(component.historyLoading).toBeTrue();
    result.next({ reservations: [], page: 1, pageSize: 20, hasMore: false }); result.complete(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('no reservations');
    data.getReservations.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 }))); component.loadHistory(1);
    expect(component.historyError).toContain('permission'); expect(component.historyLoading).toBeFalse();
  });
  it('cancels once while busy then updates only the returned reservation', () => {
    const result = new Subject<ReservationResponse>(); data.cancel.and.returnValue(result); start();
    component.cancel(testReservation); component.cancel(testReservation);
    expect(data.cancel).toHaveBeenCalledOnceWith(testReservation._id);
    result.next({ reservation: { ...testReservation, status: 'cancelled', cancelledAt: '2027-01-02T00:00:00.000Z' } }); result.complete(); fixture.detectChanges();
    expect(component.reservations[0].status).toBe('cancelled'); expect(component.cancellingId).toBe('');
    expect(fixture.nativeElement.textContent).not.toContain('Cancel reservation');
    expect(component.notice).toContain('released once');
  });
  it('does not send cancellation for cancelled or malformed reservation identifiers', () => {
    start(); component.cancel({ ...testReservation, status: 'cancelled' }); component.cancel({ ...testReservation, _id: 'bad' });
    expect(data.cancel).not.toHaveBeenCalled();
  });
  it('shows cancellation conflicts and leaves confirmed history unchanged', () => {
    data.cancel.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 }))); start(); component.cancel(testReservation);
    expect(component.cancelError).toContain('changed'); expect(component.reservations[0].status).toBe('confirmed');
    expect(component.cancellingId).toBe('');
  });
});
