import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app.component';
import { BROWSER_STORAGE } from './storage';
import { testStorage } from './testing/test-helpers';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AppComponent], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: BROWSER_STORAGE, useValue: testStorage() }
    ] }).compileComponents();
  });

  it('creates the course app', () => {
    expect(TestBed.createComponent(AppComponent).componentInstance).toBeTruthy();
  });

  it('preserves the course title', () => {
    expect(TestBed.createComponent(AppComponent).componentInstance.title).toBe('Travlr Getaways Admin!');
  });

  it('renders the original navbar, container, and router outlet', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('app-navbar')).not.toBeNull();
    expect(element.querySelector('.container router-outlet')).not.toBeNull();
  });
});
