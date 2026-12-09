import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { TripDataService } from '../services/trip-data.service';
import { apiErrorMessage } from '../utils/api-error';
import { createTripForm, TripForm, tripFromForm } from '../utils/trip-form';

@Component({
  selector: 'app-add-trip',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './add-trip.component.html',
  styleUrl: './add-trip.component.css'
})
export class AddTripComponent implements OnInit {
  addForm!: TripForm;
  submitted = false;
  saving = false;
  formError = '';

  constructor(
    private formBuilder: FormBuilder,
    private router: Router,
    private tripService: TripDataService
  ) {}

  ngOnInit(): void {
    this.addForm = createTripForm(this.formBuilder);
  }

  onSubmit(): void {
    if (this.saving) return;
    this.submitted = true;
    this.formError = '';
    if (this.addForm.invalid) {
      this.formError = 'Please check the trip fields below.';
      return;
    }
    this.saving = true;
    this.tripService.addTrip(tripFromForm(this.addForm))
      .pipe(finalize(() => { this.saving = false; }))
      .subscribe({
        next: () => { this.router.navigate(['']); },
        error: (error: unknown) => {
          this.formError = apiErrorMessage(error, 'The trip could not be saved. Please try again.');
        }
      });
  }

  get f() { return this.addForm.controls; }
}
