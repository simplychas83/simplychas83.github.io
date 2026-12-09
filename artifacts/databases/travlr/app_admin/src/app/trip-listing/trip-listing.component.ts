import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TripCardComponent } from '../trip-card/trip-card.component';
import { TripDataService } from '../services/trip-data.service';
import { Trip } from '../models/trip';
import { Router } from '@angular/router';
import { AuthenticationService } from '../services/authentication.service';
import { apiErrorMessage } from '../utils/api-error';

@Component({
  selector: 'app-trip-listing',
  standalone: true,
  imports: [CommonModule, TripCardComponent],
  templateUrl: './trip-listing.component.html',
  styleUrl: './trip-listing.component.css'
})
export class TripListingComponent implements OnInit {
  trips: Trip[] = [];
  message = '';
  formError = '';

  constructor(
    private tripDataService: TripDataService,
    private router: Router,
    private authenticationService: AuthenticationService
  ) {}

  addTrip(): void {
    this.router.navigate(['add-trip']);
  }

  isAdmin(): boolean {
    return this.authenticationService.isAdmin();
  }

  ngOnInit(): void {
    this.tripDataService.getTrips().subscribe({
      next: (trips: Trip[]) => {
        this.trips = trips;
        this.message = trips.length ? `There are ${trips.length} trips available.` : 'No trips are available yet.';
      },
      error: (error: unknown) => {
        this.formError = apiErrorMessage(error, 'Trips could not be loaded. Please try again.');
      }
    });
  }
}
