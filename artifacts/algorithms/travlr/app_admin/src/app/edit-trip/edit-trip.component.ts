import { Component, Inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { TripDataService } from '../services/trip-data.service';
import { Trip } from '../models/trip';
import { BROWSER_STORAGE } from '../storage';
import { apiErrorMessage } from '../utils/api-error';
import { createTripForm, dateForInput, TripForm, tripFromForm } from '../utils/trip-form';

@Component({
  selector: 'app-edit-trip',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './edit-trip.component.html',
  styleUrl: './edit-trip.component.css'
})
export class EditTripComponent implements OnInit {
  editForm!: TripForm;
  trip: Trip | null = null;
  submitted = false;
  loading = false;
  loaded = false;
  saving = false;
  formError = '';

  constructor(
    private formBuilder: FormBuilder,
    private router: Router,
    private tripDataService: TripDataService,
    @Inject(BROWSER_STORAGE) private storage: Storage
  ) {}

  ngOnInit(): void {
    this.editForm = createTripForm(this.formBuilder);
    // Keep the course's saved-trip-code workflow.
    const tripCode = this.storage.getItem('tripCode');
    if (!tripCode) {
      this.formError = 'No trip was selected. Go back to Trips and choose Edit Trip.';
      return;
    }
    this.editForm.controls.code.setValue(tripCode);
    this.loading = true;
    this.tripDataService.getTrip(tripCode)
      .pipe(finalize(() => { this.loading = false; }))
      .subscribe({
        next: (trips: Trip[]) => {
          const trip = Array.isArray(trips) ? trips[0] : undefined;
          if (!trip) {
            this.formError = 'The selected trip was not found. Go back to Trips and select another trip.';
            return;
          }
          this.trip = trip;
          this.editForm.patchValue({ ...trip, start: dateForInput(trip.start) });
          this.loaded = true;
          // The trip code identifies the PUT route; do not rename it while editing.
          this.editForm.controls.code.disable();
          if (!this.editForm.controls.start.value) {
            this.formError = 'The saved start date is invalid. Please choose a valid date before saving.';
          }
        },
        error: (error: unknown) => {
          this.formError = apiErrorMessage(error, 'The selected trip could not be loaded. Please try again.');
        }
      });
  }

  onSubmit(): void {
    if (!this.loaded || this.saving) return;
    this.submitted = true;
    this.formError = '';
    if (this.editForm.invalid) {
      this.formError = 'Please check the trip fields below.';
      return;
    }
    this.saving = true;
    this.tripDataService.updateTrip(tripFromForm(this.editForm))
      .pipe(finalize(() => { this.saving = false; }))
      .subscribe({
        next: () => { this.router.navigate(['']); },
        error: (error: unknown) => {
          this.formError = apiErrorMessage(error, 'The trip could not be updated. Please try again.');
        }
      });
  }

  get f() { return this.editForm.controls; }
}
