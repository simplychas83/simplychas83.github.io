import { HttpErrorResponse } from '@angular/common/http';

export interface ApiError {
  message: string;
  errors?: Record<string, string | { message?: string }> | string[];
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse) {
    const body: unknown = error.error;
    if (typeof body === 'object' && body !== null) {
      const data = body as Record<string, unknown>;
      const message = typeof data['message'] === 'string' ? data['message'] : fallback;
      const errors = data['errors'];
      if (typeof errors === 'object' && errors !== null) {
        const details = Object.values(errors).flatMap((value: unknown) => {
          if (typeof value === 'string') return [value];
          if (typeof value === 'object' && value !== null && 'message' in value &&
              typeof value.message === 'string') return [value.message];
          return [];
        });
        return [message, ...details].join(' ');
      }
      return message;
    }
    if (error.status === 0) return 'Cannot reach the server. Please try again.';
    return fallback;
  }
  return error instanceof Error ? error.message : fallback;
}
