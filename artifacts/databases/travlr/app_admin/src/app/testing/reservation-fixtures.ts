import { AvailabilityReport, AvailabilityReportRow, Reservation, ReservationPage } from '../models/reservation';

export const testAvailability: AvailabilityReportRow = {
  _id: '111111111111111111111111', code: 'GALE', name: 'Gale Reef', resort: 'Test resort',
  capacity: 5, reservedSeats: 2, bookedSeats: 2, remainingSeats: 3, configured: true, consistent: true,
  confirmedReservations: 1, cancelledReservations: 0
};
export const testReservation: Reservation = {
  _id: '222222222222222222222222', tripId: testAvailability._id, customerId: '333333333333333333333333',
  tripCode: 'GALE', tripName: 'Gale Reef', travelers: 2, bookedAt: '2027-01-01T12:00:00.000Z',
  status: 'confirmed', cancelledAt: null, requestId: 'd67e89ba-f58b-4d11-89dd-89ecbf04204e'
};
export const testReservationPage: ReservationPage = { reservations: [testReservation], page: 1, pageSize: 20, hasMore: false };
export const testReport: AvailabilityReport = {
  trips: [testAvailability], totals: { capacity: 5, bookedSeats: 2, remainingSeats: 3 }
};
