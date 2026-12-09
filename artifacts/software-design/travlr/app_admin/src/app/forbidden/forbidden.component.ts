import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [RouterLink],
  template: `
    <h2>Administrator access required</h2>
    <p role="alert">Your account is not an administrator. You can view trips, but only administrators can add or edit them.</p>
    <a routerLink="/" class="btn btn-info">Back to trips</a>
  `
})
export class ForbiddenComponent {}
