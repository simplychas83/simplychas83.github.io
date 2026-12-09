import { HttpErrorResponse } from '@angular/common/http';
import { FormControl } from '@angular/forms';
import { integerRange, integerValue, requestUuid, reservationErrorMessage } from './reservation-form';

describe('Reservation form safety', () => {
  it('accepts only bounded whole counts and integer JSON numbers', () => {
    expect(integerValue('1', 1, 100)).toBe(1);
    expect(integerValue(100, 1, 100)).toBe(100);
    expect(integerValue('0', 0, 100000)).toBe(0);
    expect(integerValue('100000', 0, 100000)).toBe(100000);
    for (const value of ['', ' ', ' 1 ', '-1', '1.0', '1.5', '1e1', '+1', '0x10', 0, 101, NaN, Infinity, 1.2, null, undefined, {}, []]) {
      expect(integerValue(value, 1, 100)).withContext(String(value)).toBeNull();
    }
  });
  it('applies range validation directly to controls', () => {
    const control = new FormControl('2', integerRange(1, 100));
    expect(control.valid).toBeTrue();
    control.setValue('2.5');
    expect(control.hasError('integerRange')).toBeTrue();
  });
  it('creates distinct valid version 4 request UUIDs', () => {
    const first = requestUuid();
    expect(first).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(requestUuid()).not.toBe(first);
  });
  it('describes unavailable transactions without recommending real database changes', () => {
    const message = reservationErrorMessage(new HttpErrorResponse({ status: 503 }), 'Failed');
    expect(message).toContain('transaction-capable database');
    expect(message).toContain('separate disposable demo');
    expect(message).toContain('normal trip browsing still works');
  });
  it('provides readable missing session, forbidden, conflict, and network messages', () => {
    expect(reservationErrorMessage(new HttpErrorResponse({ status: 401 }), '')).toContain('sign in again');
    expect(reservationErrorMessage(new HttpErrorResponse({ status: 403 }), '')).toContain('permission');
    expect(reservationErrorMessage(new HttpErrorResponse({ status: 409 }), '')).toContain('changed');
    expect(reservationErrorMessage(new HttpErrorResponse({ status: 0 }), '')).toContain('Cannot reach');
  });
});
