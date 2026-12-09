import { HttpErrorResponse } from '@angular/common/http';
import { ValidatorFn } from '@angular/forms';
import { apiErrorMessage } from './api-error';

export const OBJECT_ID = /^[a-fA-F0-9]{24}$/;

// Text inputs avoid the number accessor silently accepting exponent/fraction syntax.
// Only decimal digits, or an actual safe integer supplied programmatically, are valid.
export function integerValue(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
}

export function integerRange(min: number, max: number): ValidatorFn {
  return control => integerValue(control.value, min, max) === null ? { integerRange: true } : null;
}

export function requestUuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function reservationErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse) {
    const guidance: Record<number, string> = {
      401: 'Your session is missing or expired. Please sign in again.',
      403: 'You do not have permission to perform this action.',
      409: 'Availability or reservation state changed. Review the latest seats before retrying.',
      503: 'Reservations need a transaction-capable database. See the setup guide for the separate disposable demo; normal trip browsing still works.'
    };
    const message = guidance[error.status];
    if (message) {
      const detail = apiErrorMessage(error, '');
      return detail ? `${message} ${detail}` : message;
    }
  }
  return apiErrorMessage(error, fallback);
}
