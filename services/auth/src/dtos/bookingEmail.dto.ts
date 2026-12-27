import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/);

export const customerBookingConfirmationSchema = z.object({
  body: z
    .object({
      userId: z.string().uuid(),
      businessType: z.enum(["HOTEL", "SALON"]),
      bookingReference: z.string().min(1).max(100),
      businessName: z.string().min(1).max(200),
      resourceName: z.string().min(1).max(200),
      startTime: z.string().datetime({ offset: true }),
      endTime: z.string().datetime({ offset: true }),
      price: z.number().finite().nonnegative(),
      currency: z.string().length(3),
      businessLocation: z.string().max(1000).nullable(),
      businessPhone: z.string().max(100).nullable(),
      businessTimeZone: z.string().min(1).max(100),
      hotelCheckInTime: time.nullable(),
      hotelCheckOutTime: time.nullable(),
      cancellationPolicy: z.string().max(2000).nullable(),
    })
    .strict(),
});

export type CustomerBookingConfirmationInput = z.infer<
  typeof customerBookingConfirmationSchema
>["body"];
