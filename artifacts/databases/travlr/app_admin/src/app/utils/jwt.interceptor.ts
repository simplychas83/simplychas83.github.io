import { Inject, Injectable, Provider } from '@angular/core';
import {
  HttpRequest, HttpHandler, HttpEvent, HttpInterceptor, HTTP_INTERCEPTORS
} from '@angular/common/http';
import { Observable } from 'rxjs';
import { AuthenticationService } from '../services/authentication.service';
import { API_BASE_URL } from '../services/api-config';

@Injectable()
export class JwtInterceptor implements HttpInterceptor {
  constructor(
    private authenticationService: AuthenticationService,
    @Inject(API_BASE_URL) private apiBaseUrl: string
  ) {}

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    if (this.isLocalApiRequest(request.url) && this.authenticationService.isLoggedIn()) {
      return next.handle(request.clone({
        setHeaders: { Authorization: `Bearer ${this.authenticationService.getToken()}` }
      }));
    }
    return next.handle(request);
  }

  private isLocalApiRequest(requestUrl: string): boolean {
    try {
      const api = new URL(this.apiBaseUrl, document.baseURI);
      const target = new URL(requestUrl, document.baseURI);
      const apiPath = api.pathname.replace(/\/+$/, '');
      if (target.origin !== api.origin || !target.pathname.startsWith(`${apiPath}/`)) {
        return false;
      }
      const endpoint = target.pathname.slice(apiPath.length).replace(/\/+$/, '');
      return endpoint !== '/login' && endpoint !== '/register';
    } catch {
      return false;
    }
  }
}

export const authInterceptProvider: Provider = {
  provide: HTTP_INTERCEPTORS, useClass: JwtInterceptor, multi: true
};
