import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthenticationService } from '../services/authentication.service';
import { apiErrorMessage } from '../utils/api-error';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent {
  formError = '';
  submitting = false;
  credentials = { email: '', password: '' };

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    private authenticationService: AuthenticationService
  ) {}

  onLoginSubmit(): void {
    if (this.submitting) return;
    this.formError = '';
    const email = this.credentials.email.trim();
    if (!email || !this.credentials.password) {
      this.formError = 'Email and password are required.';
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.formError = 'Please enter a valid email address.';
      return;
    }
    this.submitting = true;
    this.authenticationService.login({ email }, this.credentials.password)
      .pipe(finalize(() => { this.submitting = false; }))
      .subscribe({
        next: () => {
          const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
          // Only return to the course's known protected pages, never an external URL.
          const destination = returnUrl && /^\/(add-trip|edit-trip|availability|reservations)(?:\?|$)/.test(returnUrl)
            ? returnUrl : '/';
          this.router.navigateByUrl(destination);
        },
        error: (error: unknown) => {
          this.formError = apiErrorMessage(error, 'Sign-in failed. Please try again.');
        }
      });
  }
}
