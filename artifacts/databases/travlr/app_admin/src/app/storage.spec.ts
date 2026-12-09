import { TestBed } from '@angular/core/testing';
import { BROWSER_STORAGE } from './storage';

describe('Browser storage', () => {
  it('provides the browser localStorage through the injection token', () => {
    TestBed.configureTestingModule({});
    expect(TestBed.inject(BROWSER_STORAGE)).toBe(localStorage);
  });
});
