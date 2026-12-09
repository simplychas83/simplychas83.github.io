import { Routes } from '@angular/router';
import { AddTripComponent } from './add-trip/add-trip.component';
import { TripListingComponent } from './trip-listing/trip-listing.component';
import { EditTripComponent } from './edit-trip/edit-trip.component';
import { LoginComponent } from './login/login.component';
import { ForbiddenComponent } from './forbidden/forbidden.component';
import { adminGuard } from './utils/admin.guard';

export const routes: Routes = [
  { path: 'add-trip', component: AddTripComponent, canActivate: [adminGuard] },
  { path: 'edit-trip', component: EditTripComponent, canActivate: [adminGuard] },
  { path: 'login', component: LoginComponent },
  { path: 'forbidden', component: ForbiddenComponent },
  { path: '', component: TripListingComponent, pathMatch: 'full' },
  { path: '**', redirectTo: '' }
];
