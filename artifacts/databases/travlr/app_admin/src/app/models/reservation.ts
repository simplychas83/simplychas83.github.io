export interface AvailabilityRow {
  _id: string;
  code: string;
  name: string;
  resort: string;
  capacity: number;
  reservedSeats: number;
  bookedSeats: number;
  remainingSeats: number;
  configured: boolean;
  consistent: boolean;
}

export interface AvailabilityReportRow extends AvailabilityRow {
  confirmedReservations: number;
  cancelledReservations: number;
}

export interface AvailabilityReport {
  trips: AvailabilityReportRow[];
  totals: { capacity: number; bookedSeats: number; remainingSeats: number };
}

export interface Reservation {
  _id: string;
  tripId: string;
  customerId: string;
  tripCode: string;
  tripName: string;
  travelers: number;
  bookedAt: string;
  status: 'confirmed' | 'cancelled';
  cancelledAt: string | null;
  requestId: string;
}

export interface ReservationPage {
  reservations: Reservation[];
  page: number;
  pageSize: 20;
  hasMore: boolean;
}

export interface CreateReservation {
  tripId: string;
  travelers: number;
  requestId: string;
}

export interface ReservationResponse {
  reservation: Reservation;
}
