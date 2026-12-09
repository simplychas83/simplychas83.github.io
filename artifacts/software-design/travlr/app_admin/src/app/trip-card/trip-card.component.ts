import { Component, Inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Trip } from '../models/trip';
import { AuthenticationService } from '../services/authentication.service';
import { BROWSER_STORAGE } from '../storage';

@Component({
  selector: 'app-trip-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './trip-card.component.html',
  styleUrl: './trip-card.component.css'
})
export class TripCardComponent {
  @Input({ required: true }) trip!: Trip;

  constructor(
    private router: Router,
    private authenticationService: AuthenticationService,
    @Inject(BROWSER_STORAGE) private storage: Storage
  ) {}

  editTrip(trip: Trip): void {
    this.storage.setItem('tripCode', trip.code);
    this.router.navigate(['edit-trip']);
  }

  isAdmin(): boolean {
    return this.authenticationService.isAdmin();
  }
}
