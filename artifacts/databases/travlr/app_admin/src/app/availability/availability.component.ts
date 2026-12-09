import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { AvailabilityReport, AvailabilityReportRow } from '../models/reservation';
import { ReservationDataService } from '../services/reservation-data.service';
import { AuthenticationService } from '../services/authentication.service';
import { integerRange, integerValue, OBJECT_ID, reservationErrorMessage } from '../utils/reservation-form';

@Component({
  selector: 'app-availability', standalone: true, imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './availability.component.html', styleUrl: './availability.component.css'
})
export class AvailabilityComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  report: AvailabilityReport | null = null;
  loading = false;
  savingId = '';
  error = '';
  capacityError = '';
  notice = '';
  capacityControls: Record<string, FormControl<string>> = {};

  constructor(private data: ReservationDataService, public authentication: AuthenticationService) {}
  ngOnInit(): void { this.loadReport(); }

  loadReport(): void {
    if (this.loading || this.savingId) return;
    this.error = '';
    if (!this.authentication.isAdmin()) {
      this.report = null;
      this.error = 'Administrator access is required to view this report.';
      return;
    }
    this.loading = true;
    this.data.getReport().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => { this.loading = false; })).subscribe({
      next: report => {
        this.report = report;
        this.capacityControls = {};
        for (const trip of report.trips) this.capacityControls[trip._id] = new FormControl(String(trip.capacity), {
          nonNullable: true, validators: [integerRange(0, 100000)]
        });
      },
      error: error => { this.error = reservationErrorMessage(error, 'Availability report could not be loaded. Please retry.'); }
    });
  }

  canSave(trip: AvailabilityReportRow): boolean {
    const control = this.capacityControls[trip._id];
    const value = control && integerValue(control.value, 0, 100000);
    return this.authentication.isAdmin() && !this.loading && !this.savingId && !this.error &&
      trip.consistent && OBJECT_ID.test(trip._id) && !!control && control.valid &&
      value !== null && value !== undefined && value >= trip.reservedSeats && value !== trip.capacity;
  }

  saveCapacity(trip: AvailabilityReportRow): void {
    if (this.loading || this.savingId) return;
    this.capacityError = '';
    this.notice = '';
    if (!this.canSave(trip)) {
      this.capacityError = 'Enter a whole capacity from 0 to 100000, not below reserved seats. Inconsistent trips cannot be changed here.';
      return;
    }
    const capacity = integerValue(this.capacityControls[trip._id].value, 0, 100000)!;
    this.savingId = trip._id;
    this.data.setCapacity(trip._id, capacity).pipe(takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.savingId = ''; })).subscribe({
      next: row => {
        this.notice = `Capacity for ${row.code} explicitly set to ${row.capacity}. No trip content or reservation counters were edited.`;
        // The aggregate report is refreshed after each deliberate single-trip change.
        this.savingId = '';
        this.loadReport();
      },
      error: error => { this.capacityError = reservationErrorMessage(error, 'Capacity update failed. Refresh the report before trying again.'); }
    });
  }
}
