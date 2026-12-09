import { Trip } from '../models/trip';

// Test fixtures are not real credentials and do not make signed JWTs.
export function testToken(overrides: Record<string, unknown> = {}): string {
  const payload = {
    email: 'tester@example.com', name: 'Test User', _id: 'test-user-id',
    role: 'admin', exp: Math.floor(Date.now() / 1000) + 3600, ...overrides
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `eyJhbGciOiJIUzI1NiJ9.${encoded}.test-signature`;
}

export function testStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    clear: () => items.clear(),
    getItem: key => items.get(key) ?? null,
    key: index => Array.from(items.keys())[index] ?? null,
    removeItem: key => { items.delete(key); },
    setItem: (key, value) => { items.set(key, value); }
  };
}

export const testTrip: Trip = {
  _id: 'trip-id', code: 'GALR210214', name: 'Gale Reef', length: '4 nights / 5 days',
  start: '2027-02-14T08:00:00.000Z', resort: 'Emerald Bay, 3 stars',
  perPerson: '799.00', image: 'reef1.jpg', description: 'A reef trip.'
};
