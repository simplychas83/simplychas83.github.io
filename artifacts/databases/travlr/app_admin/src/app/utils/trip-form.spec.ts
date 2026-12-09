import { FormBuilder, FormControl } from '@angular/forms';
import { createTripForm, dateForInput, validDate } from './trip-form';

describe('Trip form helpers', () => {
  it('handles absent and malformed saved dates safely', () => {
    for (const value of [undefined, null, '', 'not-a-date', '2027-02-30T00:00:00Z']) {
      expect(dateForInput(value)).toBe('');
    }
    expect(dateForInput('2027-02-14T08:00:00.000Z')).toBe('2027-02-14');
  });

  it('checks real calendar dates including leap years', () => {
    expect(validDate(new FormControl('2028-02-29'))).toBeNull();
    expect(validDate(new FormControl('2027-02-29'))).toEqual({ date: true });
    expect(validDate(new FormControl('invalid'))).toEqual({ date: true });
  });

  it('accepts original image filenames and decimal string prices', () => {
    const form = createTripForm(new FormBuilder());
    for (const price of ['0.01', '799.00', '1.5']) {
      form.controls.perPerson.setValue(price);
      expect(form.controls.perPerson.valid).toBeTrue();
    }
    for (const price of ['0', '-1', '1.234', '10000000', 'Infinity', 'abc']) {
      form.controls.perPerson.setValue(price);
      expect(form.controls.perPerson.invalid).toBeTrue();
    }
    form.controls.image.setValue('reef1.jpg');
    expect(form.controls.image.valid).toBeTrue();
    for (const image of ['../reef1.jpg', 'https://example.com/image.png', 'file.svg']) {
      form.controls.image.setValue(image);
      expect(form.controls.image.invalid).toBeTrue();
    }
  });
});
