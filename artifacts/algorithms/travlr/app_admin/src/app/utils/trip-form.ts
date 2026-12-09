import { AbstractControl, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { Trip } from '../models/trip';

export function trimmedRequired(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && control.value.trim() ? null : { required: true };
}

function plainText(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && /[\u0000-\u001f\u007f<>]/.test(control.value)
    ? { plainText: true } : null;
}

function positivePrice(control: AbstractControl): ValidationErrors | null {
  if (!control.value) return null;
  return typeof control.value === 'string' && /^\d{1,7}(?:\.\d{1,2})?$/.test(control.value.trim()) &&
    Number(control.value) > 0 ? null : { price: true };
}

export function validDate(control: AbstractControl): ValidationErrors | null {
  const value: unknown = control.value;
  if (!value) return null; // required reports empty values.
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { date: true };
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? null : { date: true };
}

export function dateForInput(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return '';
  const datePart = value.slice(0, 10);
  return validDate({ value: datePart } as AbstractControl) === null ? datePart : '';
}

export function createTripForm(builder: FormBuilder) {
  // Match the API's required/length/code/date/price/image rules for user feedback.
  // The server still validates each write and sanitizes description HTML.
  return builder.nonNullable.group({
    _id: [''],
    code: ['', [trimmedRequired, Validators.maxLength(32), Validators.pattern(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/)]],
    name: ['', [trimmedRequired, Validators.maxLength(120), plainText]],
    length: ['', [trimmedRequired, Validators.maxLength(80), plainText]],
    start: ['', [trimmedRequired, validDate]],
    resort: ['', [trimmedRequired, Validators.maxLength(160), plainText]],
    perPerson: ['', [trimmedRequired, positivePrice]],
    image: ['', [trimmedRequired, Validators.maxLength(120), Validators.pattern(/^[A-Za-z0-9][A-Za-z0-9_-]*\.(?:jpg|jpeg|png|gif|webp)$/i)]],
    description: ['', [trimmedRequired, Validators.maxLength(10000)]]
  });
}

export type TripForm = ReturnType<typeof createTripForm>;

export function tripFromForm(form: TripForm): Trip {
  const value = form.getRawValue();
  const trip: Trip = {
    code: value.code.trim(), name: value.name.trim(), length: value.length.trim(),
    start: new Date(`${value.start}T00:00:00.000Z`).toISOString(),
    resort: value.resort.trim(), perPerson: value.perPerson.trim(),
    image: value.image.trim(), description: value.description.trim()
  };
  if (value._id) trip._id = value._id;
  return trip;
}
