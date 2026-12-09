export interface Trip {
  _id?: string; // MongoDB assigns the identifier when a trip is created.
  code: string;
  name: string;
  length: string;
  start: string; // The API serializes its Date field as an ISO date string.
  resort: string;
  perPerson: string;
  image: string;
  description: string;
}
