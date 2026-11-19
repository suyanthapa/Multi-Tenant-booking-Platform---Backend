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

export interface MyBookingResponse {
  id: string;
  bookingReference: string;
  business: {
    id: string;
    name: string;
    type: Booking["businessType"];
    image: string | null;
    address: unknown;
    phone: string | null;
    email: string | null;
  };
  resource: {
    id: string;
    name: string;
    type: string;
    image: string | null;
  };
  schedule: {
    bookingDate: string;
    startTime: string;
    endTime: string;
  };
  price: {
    amount: number;
    currency: string;
  };
  status: Booking["status"];
  notes: string | null;
  createdAt: string;
}

export const toMyBookingResponse = (
  booking: Booking,
  businessImage: string | null = null,
  resourceImage: string | null = null,
  businessDetails: {
    address?: unknown;
    phone?: string | null;
    email?: string | null;
  } = {},
): MyBookingResponse => ({
  id: booking.id,
  bookingReference: booking.bookingReference,
  business: {
    id: booking.businessId,
    name: booking.businessName,
    type: booking.businessType,
    image: businessImage,
    address: businessDetails.address ?? null,
    phone: businessDetails.phone ?? null,
    email: businessDetails.email ?? null,
  },
  resource: {
    id: booking.resourceId,
    name: booking.resourceName,
    type: booking.resourceType,
    image: resourceImage,
  },
  schedule: {
    bookingDate: booking.bookingDate.toISOString().slice(0, 10),
    startTime: booking.startTime.toISOString(),
    endTime: booking.endTime.toISOString(),
  },
  price: {
    amount: Number(booking.priceAtBooking),
    currency: booking.currency,
  },
  status: booking.status,
  notes: booking.notes,
  createdAt: booking.createdAt.toISOString(),
});
