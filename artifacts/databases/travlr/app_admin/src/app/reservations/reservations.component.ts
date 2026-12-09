import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { finalize } from 'rxjs';
import { AvailabilityRow, Reservation } from '../models/reservation';
import { AuthenticationService } from '../services/authentication.service';
import { ReservationDataService } from '../services/reservation-data.service';
import { integerRange, integerValue, OBJECT_ID, requestUuid, reservationErrorMessage } from '../utils/reservation-form';

@Component({
  selector: 'app-reservations', standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './reservations.component.html', styleUrl: './reservations.component.css'
})
export class ReservationsComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private pendingAttempt: { tripId: string; travelers: number; requestId: string } | null = null;
  private preselectedTripId = '';
  availability: AvailabilityRow[] = [];
  reservations: Reservation[] = [];
  availabilityLoading = false;
  historyLoading = false;
  authBusy = false;
  bookingBusy = false;
  cancellingId = '';
  availabilityError = '';
  historyError = '';
  authError = '';
  bookingError = '';
  cancelError = '';
  notice = '';
  selectionNotice = '';
  page = 1;
  hasMore = false;
  authMode: 'login' | 'register' = 'login';
  readonly authForm = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] })
  });
  readonly bookingForm = new FormGroup({
    tripId: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(OBJECT_ID)] }),
    travelers: new FormControl('1', { nonNullable: true, validators: [integerRange(1, 100)] })
  });

  constructor(public authentication: AuthenticationService, private data: ReservationDataService,
    private route: ActivatedRoute) {}

  ngOnInit(): void {
    this.bookingForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // Never reuse a UUID after any criteria edit, even if the user later edits back.
      this.pendingAttempt = null;
      this.bookingError = '';
      this.notice = '';
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const ids = params.getAll('tripId');
      this.preselectedTripId = ids.length === 1 && OBJECT_ID.test(ids[0]) ? ids[0].toLowerCase() : '';
      this.selectionNotice = ids.length && !this.preselectedTripId ? 'The trip link is invalid. Please choose a trip below.' : '';
      this.applyPreselection();
    });
    this.loadAvailability();
    if (this.authentication.isLoggedIn()) this.loadHistory(1);
  }

  get mutationBusy(): boolean { return this.bookingBusy || !!this.cancellingId; }
  get canBookOwn(): boolean {
    const role = this.authentication.getCurrentUser()?.role;
    return this.authentication.isLoggedIn() && (role === 'customer' || role === 'admin');
  }
  get selectedTrip(): AvailabilityRow | undefined {
    return this.availability.find(row => row._id.toLowerCase() === this.bookingForm.controls.tripId.value.toLowerCase());
  }
  availabilityLabel(row: AvailabilityRow): string {
    if (!row.consistent) return 'Unavailable: inconsistent seat data';
    if (!row.configured) return 'Reservations not configured';
    if (row.remainingSeats <= 0) return 'Full';
    return `${row.remainingSeats} seats remaining`;
  }
  isBookable(row: AvailabilityRow): boolean {
    return row.consistent && row.configured && OBJECT_ID.test(row._id) &&
      integerValue(row.capacity, 1, 100000) !== null && integerValue(row.remainingSeats, 1, 100000) !== null;
  }
  get bookingDisabledReason(): string {
    if (this.availabilityLoading) return 'Loading public availability…';
    if (this.availabilityError) return 'Booking is disabled until availability can be loaded.';
    if (!this.availability.length) return 'No trips are available for reservations.';
    if (!this.availability.some(row => this.isBookable(row))) {
      return 'Booking is disabled: trips are full, unconfigured, or have inconsistent seat data. An administrator must deliberately configure capacity for legacy trips.';
    }
    const row = this.selectedTrip;
    if (!row) return 'Choose a trip to book.';
    if (!this.isBookable(row)) return `${this.availabilityLabel(row)}. Booking is disabled for this trip.`;
    const travelers = integerValue(this.bookingForm.controls.travelers.value, 1, 100);
    if (travelers === null) return 'Travelers must be a whole number from 1 to 100.';
    if (travelers > row.remainingSeats) return 'The traveler count exceeds the remaining seats.';
    if (!this.canBookOwn) return 'Sign in with a customer or administrator account to book your own reservation.';
    return '';
  }

  private applyPreselection(): void {
    if (!this.preselectedTripId || !this.availability.length) return;
    const row = this.availability.find(trip => trip._id.toLowerCase() === this.preselectedTripId);
    if (row) {
      this.bookingForm.controls.tripId.setValue(row._id);
      this.preselectedTripId = '';
    } else {
      this.selectionNotice = 'The linked trip is not available. Please choose a trip below.';
    }
  }

  loadAvailability(): void {
    if (this.availabilityLoading) return;
    this.availabilityLoading = true;
    this.availabilityError = '';
    this.data.getAvailability().pipe(takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.availabilityLoading = false; })).subscribe({
      next: rows => { this.availability = rows; this.applyPreselection(); },
      error: error => { this.availabilityError = reservationErrorMessage(error, 'Availability could not be loaded. Please retry.'); }
    });
  }

  setAuthMode(mode: 'login' | 'register'): void {
    if (this.authBusy) return;
    this.authMode = mode;
    this.authError = '';
    this.authForm.controls.password.reset();
  }

  signIn(): void {
    if (this.authBusy) return;
    this.authError = '';
    this.authForm.markAllAsTouched();
    const { name, email, password } = this.authForm.getRawValue();
    if (this.authForm.invalid || !email.trim() || (this.authMode === 'register' && !name.trim())) {
      this.authError = this.authMode === 'register' ? 'Name, a valid email, and password are required.' : 'A valid email and password are required.';
      return;
    }
    this.authBusy = true;
    const response = this.authMode === 'register'
      ? this.authentication.register({ name: name.trim(), email: email.trim() }, password)
      : this.authentication.login({ email: email.trim() }, password);
    response.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => { this.authBusy = false; })).subscribe({
      next: () => {
        this.authForm.controls.password.reset();
        this.pendingAttempt = null;
        this.bookingError = '';
        this.cancelError = '';
        this.notice = 'Signed in. Reservations are for your own account only.';
        this.loadHistory(1);
      },
      error: error => { this.authError = reservationErrorMessage(error, 'Sign-in or registration failed. Please try again.'); }
    });
  }

  loadHistory(page: number): void {
    if (this.historyLoading || !this.authentication.isLoggedIn() || !Number.isSafeInteger(page) || page < 1 || page > 100000) return;
    this.historyLoading = true;
    this.historyError = '';
    this.data.getReservations(page).pipe(takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.historyLoading = false; })).subscribe({
      next: result => { this.reservations = result.reservations; this.page = result.page; this.hasMore = result.hasMore; },
      error: error => { this.historyError = reservationErrorMessage(error, 'Your reservations could not be loaded. Please retry.'); this.expireSession(error); }
    });
  }

  book(): void {
    if (this.mutationBusy) return;
    this.bookingForm.markAllAsTouched();
    this.bookingError = '';
    this.notice = '';
    const reason = this.bookingDisabledReason;
    if (this.bookingForm.invalid || reason) {
      this.bookingError = reason || 'Choose a valid trip and a whole traveler count from 1 to 100.';
      return;
    }
    const tripId = this.bookingForm.controls.tripId.value;
    const travelers = integerValue(this.bookingForm.controls.travelers.value, 1, 100)!;
    if (!this.pendingAttempt || this.pendingAttempt.tripId !== tripId || this.pendingAttempt.travelers !== travelers) {
      this.pendingAttempt = { tripId, travelers, requestId: requestUuid() };
    }
    this.bookingBusy = true;
    this.data.book({ ...this.pendingAttempt }).pipe(takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.bookingBusy = false; })).subscribe({
      next: response => {
        this.pendingAttempt = null;
        this.notice = response.reservation.status === 'cancelled'
          ? 'This booking attempt already exists and was cancelled. Submit again only if you want a new booking.'
          : 'Reservation confirmed for your account.';
        this.loadHistory(1);
        this.loadAvailability();
      },
      error: error => {
        this.bookingError = reservationErrorMessage(error, 'Booking failed. Retry without changing the trip or travelers to safely reuse this attempt.');
        this.expireSession(error);
        if (error instanceof HttpErrorResponse && error.status === 409) this.loadAvailability();
      }
    });
  }

  cancel(reservation: Reservation): void {
    if (this.mutationBusy || !this.canBookOwn || reservation.status !== 'confirmed' || !OBJECT_ID.test(reservation._id)) return;
    this.cancelError = '';
    this.notice = '';
    this.cancellingId = reservation._id;
    this.data.cancel(reservation._id).pipe(takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.cancellingId = ''; })).subscribe({
      next: response => {
        this.reservations = this.reservations.map(row => row._id === response.reservation._id ? response.reservation : row);
        this.notice = 'Reservation cancelled. Its seats have been released once.';
        this.loadAvailability();
      },
      error: error => { this.cancelError = reservationErrorMessage(error, 'Cancellation failed. Please try again.'); this.expireSession(error); }
    });
  }

  private expireSession(error: unknown): void {
    if (error instanceof HttpErrorResponse && error.status === 401) {
      this.authentication.logout();
      this.reservations = [];
      this.hasMore = false;
      this.pendingAttempt = null;
    }
  }
}
