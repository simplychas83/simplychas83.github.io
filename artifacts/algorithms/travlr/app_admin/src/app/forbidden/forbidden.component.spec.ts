import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ForbiddenComponent } from './forbidden.component';

describe('ForbiddenComponent', () => {
  it('explains non-administrator access in plain language and links to public trips', async () => {
    await TestBed.configureTestingModule({ imports: [ForbiddenComponent], providers: [provideRouter([])] }).compileComponents();
    const fixture = TestBed.createComponent(ForbiddenComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('not an administrator');
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/');
  });
});
