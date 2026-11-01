import { Booking } from "@prisma/client";

export interface BookingResponse {
  id: string;
  bookingReference: string;
  userId: string;
  businessId: string;
  businessName: string;
  categoryId: string;
  resourceId: string;
  resourceName: string;
  resourceType: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  pricePerNight: number;
  totalAmount: number;
  currency: string;
  notes: string | null;
  businessImage: string | null;
  categoryImage: string | null;
  status: Booking["status"];
  createdAt: string;
}

export const toBookingResponse = (
  booking: Booking,
  images: {
    businessImage?: string | null;
    categoryImage?: string | null;
  } = {},
): BookingResponse => {
  const nights = Math.ceil(
    (booking.endTime.getTime() - booking.startTime.getTime()) /
      (1000 * 60 * 60 * 24),
  );
  const pricePerNight = Number(booking.priceAtBooking);

  return {
    id: booking.id,
    bookingReference: booking.bookingReference,
    userId: booking.userId,
    businessId: booking.businessId,
    businessName: booking.businessName,
    categoryId: booking.categoryId,
    resourceId: booking.resourceId,
    resourceName: booking.resourceName,
    resourceType: booking.resourceType,
    checkIn: booking.startTime.toISOString().slice(0, 10),
    checkOut: booking.endTime.toISOString().slice(0, 10),
    nights,
    pricePerNight,
    totalAmount: pricePerNight * nights,
    currency: booking.currency,
    notes: booking.notes,
    businessImage: images.businessImage ?? null,
    categoryImage: images.categoryImage ?? null,
    status: booking.status,
    createdAt: booking.createdAt.toISOString(),
  };
};
