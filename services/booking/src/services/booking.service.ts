import {
  Booking,
  BookingStatus,
  BusinessType,
  Prisma,
} from "@prisma/client";
import { randomBytes } from "crypto";
import {
  NotFoundError,
  BookingConflictError,
  InvalidBookingError,
} from "../utils/errors";
import resourceClient from "../clients/resource.client";
import businessClient from "../clients/business.client";
import authClient from "../clients/auth.client";
import bookingRepository from "../repositories/booking.repository";
import { calculateRefund } from "../config/cancellationPolicy";
import logger from "../utils/logger";
import type {
  BookingPreviewInput,
  CreateBookingInput,
  CreateSalonAppointmentInput,
  SalonAvailabilityInput,
} from "../utils/validators";

export type CreateBookingDTO = CreateBookingInput;

export type BookingPreviewDTO = BookingPreviewInput;

export interface UpdateBookingDTO {
  bookingDate?: string;
  startTime?: string;
  endTime?: string;
  status?: BookingStatus;
  notes?: string;
}

export interface BookingQueryParams {
  page?: number;
  limit?: number;
  status?: BookingStatus;
  userId?: string;
  vendorId?: string;
  resourceId?: string;
  startDate?: string;
  endDate?: string;
}

export interface MyBookingQueryParams {
  page: number;
  limit: number;
  status?: BookingStatus;
  businessType?: BusinessType;
  from?: string;
  to?: string;
}

export interface CancellationResult {
  booking: Booking;
  refundPercentage: number;
  refundAmount: number;
  message: string;
}

function utcDateWithParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, 0, 0);
  return date.getTime();
}

function localAppointmentTimeToUtc(
  appointmentDate: string,
  appointmentTime: string,
  timeZone: string,
): Date {
  const [year, month, day] = appointmentDate.split("-").map(Number);
  const [hour, minute] = appointmentTime.split(":").map(Number);
  const wallClockTime = utcDateWithParts(year, month, day, hour, minute);
  let formatter: Intl.DateTimeFormat;

  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      calendar: "gregory",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  } catch (error) {
    if (error instanceof RangeError) {
      throw new InvalidBookingError(
        "The business has an invalid time zone configured",
      );
    }
    throw error;
  }

  const localPartsAt = (instant: number) => {
    const parts = formatter.formatToParts(new Date(instant));
    const values = Object.fromEntries(
      parts.map(({ type, value }) => [type, value]),
    );
    return {
      year: Number(values.year),
      month: Number(values.month),
      day: Number(values.day),
      hour: Number(values.hour),
      minute: Number(values.minute),
    };
  };

  let instant = wallClockTime;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const local = localPartsAt(instant);
    const localAsUtc = utcDateWithParts(
      local.year,
      local.month,
      local.day,
      local.hour,
      local.minute,
    );
    const corrected = wallClockTime - (localAsUtc - instant);
    if (corrected === instant) break;
    instant = corrected;
  }

  const resolved = localPartsAt(instant);
  if (
    resolved.year !== year ||
    resolved.month !== month ||
    resolved.day !== day ||
    resolved.hour !== hour ||
    resolved.minute !== minute
  ) {
    throw new InvalidBookingError(
      "The selected appointment time does not exist in the business time zone",
    );
  }

  return new Date(instant);
}

function getAppointmentSlotIntervalMinutes(
  business: Awaited<ReturnType<typeof businessClient.validateBusiness>>,
): number {
  const intervalMinutes = business.businessSettings?.slotIntervalMinutes;
  if (!intervalMinutes || intervalMinutes <= 0) {
    throw new InvalidBookingError(
      "The business does not have a valid appointment slot interval configured",
    );
  }
  return intervalMinutes;
}

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

function minutesSinceMidnight(time: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) {
    throw new InvalidBookingError(
      "The business has invalid opening hours configured",
    );
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatLocalTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(remainingMinutes).padStart(2, "0")}`;
}

function formatBusinessAddress(
  address: Awaited<ReturnType<typeof businessClient.validateBusiness>>["address"],
): string | null {
  if (!address) return null;

  const parts: string[] = [];
  for (const [key, value] of Object.entries(address)) {
    if (key !== "timezone" && typeof value === "string" && value.trim()) {
      parts.push(value.trim());
    }
  }
  return parts.length > 0 ? parts.join(", ") : null;
}

class BookingService {
  async getSalonAvailability(data: SalonAvailabilityInput) {
    const business = await businessClient.validateBusiness(data.businessId);
    if (business.type !== "SALON") {
      throw new InvalidBookingError(
        "Availability lookup is only supported for salon businesses",
      );
    }

    const category = await resourceClient.validateResourceCategory(
      data.categoryId,
    );
    if (category.businessId !== business.businessId) {
      throw new InvalidBookingError(
        "The selected category does not belong to this business",
      );
    }

    const slotIntervalMinutes = getAppointmentSlotIntervalMinutes(business);
    const timeZone = business.address?.timezone ?? "UTC";
    const weekday =
      WEEKDAYS[
        new Date(`${data.appointmentDate}T00:00:00Z`).getUTCDay()
      ];
    const openingHours = business.businessSettings?.openingHours;
    if (!openingHours || !(weekday in openingHours)) {
      throw new InvalidBookingError(
        "The business does not have opening hours configured for this date",
      );
    }

    const businessDayHours = openingHours[weekday];
    const responseBase = {
      businessId: business.businessId,
      categoryId: data.categoryId,
      appointmentDate: data.appointmentDate,
      timeZone,
      slotIntervalMinutes,
    };
    if (businessDayHours === null) {
      return { ...responseBase, isOpen: false, slots: [] };
    }
    if (!businessDayHours) {
      throw new InvalidBookingError(
        "The business has invalid opening hours configured",
      );
    }

    const openMinute = minutesSinceMidnight(businessDayHours.open);
    const closeMinute = minutesSinceMidnight(businessDayHours.close);
    if (openMinute >= closeMinute) {
      throw new InvalidBookingError(
        "The business closing time must be after its opening time",
      );
    }

    const staff = await resourceClient.getActiveStaffForBusiness(
      business.businessId,
    );
    const slots: Array<{
      appointmentTime: string;
      startTime: Date;
      endTime: Date;
    }> = [];

    for (
      let startMinute = openMinute;
      startMinute + slotIntervalMinutes <= closeMinute;
      startMinute += slotIntervalMinutes
    ) {
      const appointmentTime = formatLocalTime(startMinute);
      const startTime = localAppointmentTimeToUtc(
        data.appointmentDate,
        appointmentTime,
        timeZone,
      );
      slots.push({
        appointmentTime,
        startTime,
        endTime: new Date(startTime.getTime() + slotIntervalMinutes * 60_000),
      });
    }

    const overlappingBookings =
      slots.length > 0
        ? await bookingRepository.findOverlappingBookingsForResources(
            staff.map(({ id }) => id),
            business.businessId,
            slots[0].startTime,
            slots[slots.length - 1].endTime,
          )
        : [];
    const now = Date.now();

    return {
      ...responseBase,
      isOpen: true,
      slots: slots.map((slot) => {
        const busyResourceIds = new Set(
          overlappingBookings
            .filter(
              (booking) =>
                booking.startTime < slot.endTime &&
                booking.endTime > slot.startTime,
            )
            .map((booking) => booking.resourceId),
        );
        return {
          appointmentTime: slot.appointmentTime,
          isAvailable:
            slot.startTime.getTime() > now &&
            staff.some(({ id }) => !busyResourceIds.has(id)),
        };
      }),
    };
  }

  async previewBooking(data: BookingPreviewDTO) {
    const business = await businessClient.validateBusiness(data.businessId);
    if (!business) {
      throw new NotFoundError("Business does not exist");
    }
    if (business.type !== data.businessType) {
      throw new InvalidBookingError(
        "Business type does not match the selected business",
      );
    }

    const category = await resourceClient.validateResourceCategory(
      data.categoryId,
    );
    if (category.businessId !== business.businessId) {
      throw new InvalidBookingError(
        "The selected category does not belong to this business",
      );
    }

    let startTime: Date;
    let endTime: Date;
    if (data.businessType === "HOTEL") {
      startTime = new Date(`${data.checkIn}T00:00:00Z`);
      endTime = new Date(`${data.checkOut}T00:00:00Z`);
      if (
        Number.isNaN(startTime.getTime()) ||
        Number.isNaN(endTime.getTime()) ||
        startTime >= endTime
      ) {
        throw new InvalidBookingError(
          "Check-out date must be after check-in date",
        );
      }
    } else if (data.businessType === "SALON") {
      startTime = localAppointmentTimeToUtc(
        data.appointmentDate,
        data.appointmentTime,
        business.address?.timezone ?? "UTC",
      );
      endTime = new Date(
        startTime.getTime() +
          getAppointmentSlotIntervalMinutes(business) * 60 * 1000,
      );
    } else {
      startTime = new Date(data.startTime);
      if (Number.isNaN(startTime.getTime())) {
        throw new InvalidBookingError("Invalid appointment start time");
      }
      endTime = new Date(
        startTime.getTime() +
          getAppointmentSlotIntervalMinutes(business) * 60 * 1000,
      );
    }

    const resources =
      data.businessType === "SALON"
        ? await resourceClient.getActiveStaffForBusiness(business.businessId)
        : await resourceClient.getActiveResources(data.categoryId);
    if (!resources || resources.length === 0) {
      throw new NotFoundError(
        data.businessType === "SALON"
          ? "No active staff found for this business"
          : "No active resources found for this category",
      );
    }

    const overlappingBookings =
      await bookingRepository.findOverlappingBookingsForResources(
        resources.map((resource) => resource.id),
        business.businessId,
        startTime,
        endTime,
      );
    const available = resources.some(
      (resource) =>
        !overlappingBookings.some(
          (booking) =>
            booking.resourceId === resource.id &&
            booking.startTime < endTime &&
            booking.endTime > startTime,
        ),
    );

    if (!available) {
      throw new BookingConflictError(
        `${category.name} is not available for the selected dates`,
      );
    }

    const price = Number(category.price);
    const businessImage =
      business.images?.find((image) => image.isCover)?.url ??
      business.images?.[0]?.url ??
      null;
    const roomImage =
      category.images?.find((image) => image.isCover)?.url ??
      category.images?.[0]?.url ??
      null;
    const address = business.address;
    const location = [address?.city, address?.state, address?.country]
      .filter(Boolean)
      .join(", ");

    const businessSummary = {
      id: business.businessId,
      name: business.businessName,
      location,
      businessLocation: address ?? null,
      image: businessImage,
      description: business.description ?? null,
      phone: business.phone ?? null,
      email: business.email ?? null,
    };

    if (data.businessType === "HOTEL") {
      const nights = Math.ceil(
        (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60 * 24),
      );
      return {
        business: businessSummary,
        room: {
          categoryId: data.categoryId,
          type: category.name,
          image: roomImage,
        },
        stay: {
          checkIn: data.checkIn,
          checkOut: data.checkOut,
          nights,
        },
        pricing: {
          pricePerNight: price,
          totalPrice: price * nights,
          currency: category.currency,
        },
        available: true,
      };
    }

    if (data.businessType === "SALON") {
      return {
        businessId: business.businessId,
        businessName: business.businessName,
        businessDescription: business.description ?? null,
        businessLocation: business.address ?? null,
        businessImage,
        phone: business.phone ?? null,
        email: business.email ?? null,
        categoryId: data.categoryId,
        categoryName: category.name,
        categoryDescription: category.description ?? null,
        categoryImage: roomImage,
        appointmentDate: data.appointmentDate,
        appointmentTime: data.appointmentTime,
        price,
        currency: category.currency,
        available: true,
      };
    }

    return {
      business: businessSummary,
      service: {
        categoryId: data.categoryId,
        name: category.name,
        image: roomImage,
        durationMinutes: getAppointmentSlotIntervalMinutes(business),
      },
      appointment: {
        startTime: startTime.toISOString(),
        endTime: endTime.toISOString(),
      },
      pricing: {
        price,
        totalPrice: price,
        currency: category.currency,
      },
      available: true,
    };
  }

  /**
   * Create a new booking
   */
  async createBooking(
    userId: string,
    data: CreateBookingDTO,
  ): Promise<{
    booking: Booking;
    businessImage: string | null;
    categoryImage: string | null;
  }> {
    const business = await businessClient.validateBusiness(data.businessId);
    if (!business) {
      throw new NotFoundError("Business does not exist");
    }
    return this.createBookingForBusiness(userId, data, business);
  }

  async createSalonAppointment(
    userId: string,
    data: CreateSalonAppointmentInput,
  ): Promise<{
    booking: Booking;
    businessImage: string | null;
    categoryImage: string | null;
  }> {
    const business = await businessClient.validateBusiness(data.businessId);
    if (business.type !== "SALON") {
      throw new InvalidBookingError(
        "This appointment endpoint is only available for salon businesses",
      );
    }

    const startTime = localAppointmentTimeToUtc(
      data.appointmentDate,
      data.appointmentTime,
      business.address?.timezone ?? "UTC",
    );

    return this.createBookingForBusiness(
      userId,
      {
        businessId: data.businessId,
        categoryId: data.categoryId,
        businessType: "SALON",
        startTime: startTime.toISOString(),
        notes: data.notes,
      },
      business,
    );
  }

  private async createBookingForBusiness(
    userId: string,
    data: CreateBookingDTO,
    business: Awaited<ReturnType<typeof businessClient.validateBusiness>>,
  ): Promise<{
    booking: Booking;
    businessImage: string | null;
    categoryImage: string | null;
  }> {
    if (business.type !== data.businessType) {
      throw new InvalidBookingError(
        "Business type does not match the selected business",
      );
    }

    let startTime: Date;
    let endTime: Date;
    if (data.businessType === "HOTEL") {
      startTime = new Date(`${data.checkIn}T00:00:00Z`);
      endTime = new Date(`${data.checkOut}T00:00:00Z`);

      if (
        Number.isNaN(startTime.getTime()) ||
        Number.isNaN(endTime.getTime()) ||
        startTime >= endTime
      ) {
        throw new InvalidBookingError(
          "Check-out date must be after check-in date",
        );
      }
    } else {
      startTime = new Date(data.startTime);
      if (Number.isNaN(startTime.getTime())) {
        throw new InvalidBookingError("Invalid appointment start time");
      }
      endTime = startTime;
    }

    const resource = await resourceClient.validateResourceCategory(
      data.categoryId,
    );
    if (resource.businessId !== business.businessId) {
      throw new InvalidBookingError(
        "The selected category does not belong to this business",
      );
    }

    if (data.businessType !== "HOTEL") {
      endTime = new Date(
        startTime.getTime() +
          getAppointmentSlotIntervalMinutes(business) * 60 * 1000,
      );
    }
    const allResources =
      data.businessType === "SALON"
        ? await resourceClient.getActiveStaffForBusiness(business.businessId)
        : await resourceClient.getActiveResources(data.categoryId);
    if (!allResources || allResources.length === 0) {
      throw new NotFoundError(
        data.businessType === "SALON"
          ? "No active staff found for this business"
          : "No active resources found for this category",
      );
    }
    console.log("Active resources fetched:", allResources);

    const bookingDate = new Date();
    const bookingReference = `BK-${randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;

    // Create booking with snapshot data
    const booking = await bookingRepository.createForAvailableResource(
      allResources.map((item) => item.id),
      data.businessType === "SALON" ? business.businessId : data.categoryId,
      startTime,
      endTime,
      {
        userId: userId,
        bookingReference,
        vendorId: business.vendorId,
        businessId: business.businessId,
        bookingDate: bookingDate,
        startTime: startTime,
        endTime: endTime,
        businessName: business.businessName,
        businessType: business.type,
        resourceName: resource.name,
        resourceType: allResources[0].type,
        categoryId: data.categoryId,
        priceAtBooking: resource.price,
        currency: resource.currency,
        status: BookingStatus.CONFIRMED,
        notes: data.notes,
      },
    );

    if (business.type === "HOTEL" || business.type === "SALON") {
      try {
        await authClient.sendCustomerBookingConfirmation({
          userId,
          businessType: business.type,
          bookingReference: booking.bookingReference,
          businessName: business.businessName,
          resourceName: resource.name,
          startTime: booking.startTime.toISOString(),
          endTime: booking.endTime.toISOString(),
          price: Number(booking.priceAtBooking),
          currency: booking.currency,
          businessLocation: formatBusinessAddress(business.address),
          businessPhone: business.phone ?? null,
          businessTimeZone: business.address?.timezone ?? "UTC",
          hotelCheckInTime: business.businessSettings?.checkInTime ?? null,
          hotelCheckOutTime: business.businessSettings?.checkOutTime ?? null,
          cancellationPolicy:
            business.businessSettings?.cancellationPolicy ?? null,
        });
      } catch (error) {
        logger.error("Booking created but customer confirmation email failed", {
          bookingReference: booking.bookingReference,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return {
      booking,
      businessImage:
        business.images?.find((image) => image.isCover)?.url ??
        business.images?.[0]?.url ??
        null,
      categoryImage:
        resource.images?.find((image) => image.isCover)?.url ??
        resource.images?.[0]?.url ??
        null,
    };
  }

  /**
   * Get booking by ID
   */
  async getBookingById(id: string): Promise<Booking> {
    const booking = await bookingRepository.findById(id);

    if (!booking) {
      throw new NotFoundError("Booking not found");
    }

    return booking;
  }

  /**
   * Get all bookings with filters and pagination
   */
  async getBookings(params: BookingQueryParams): Promise<{
    bookings: Booking[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = params.page || 1;
    const limit = params.limit || 10;
    const skip = (page - 1) * limit;

    const where: any = {};

    if (params.status) {
      where.status = params.status;
    }

    if (params.userId) {
      where.userId = params.userId;
    }

    if (params.vendorId) {
      where.vendorId = params.vendorId;
    }

    if (params.resourceId) {
      where.resourceId = params.resourceId;
    }

    if (params.startDate || params.endDate) {
      where.bookingDate = {};
      if (params.startDate) {
        where.bookingDate.gte = new Date(params.startDate);
      }
      if (params.endDate) {
        where.bookingDate.lte = new Date(params.endDate);
      }
    }

    const [bookings, total] = await Promise.all([
      bookingRepository.findMany({
        skip,
        take: limit,
        where,
        orderBy: { createdAt: "desc" },
      }),
      bookingRepository.count(where),
    ]);

    return {
      bookings,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getDashboardBookings(
    businessId: string,
    startDate: string,
    endDate: string,
  ): Promise<Booking[]> {
    return bookingRepository.findForDashboard(
      businessId,
      new Date(startDate),
      new Date(endDate),
    );
  }

  /**
   * Update booking
   */
  async updateBooking(id: string, data: UpdateBookingDTO): Promise<Booking> {
    const existingBooking = await this.getBookingById(id);

    // Check if booking can be updated
    if (
      existingBooking.status === BookingStatus.CANCELLED ||
      existingBooking.status === BookingStatus.COMPLETED
    ) {
      throw new InvalidBookingError(
        "Cannot update a cancelled or completed booking",
      );
    }

    const updateData: any = {};

    if (data.bookingDate) {
      updateData.bookingDate = new Date(data.bookingDate);
    }

    if (data.startTime && data.endTime) {
      const startTime = new Date(data.startTime);
      const endTime = new Date(data.endTime);

      if (startTime >= endTime) {
        throw new InvalidBookingError("Start time must be before end time");
      }

      // Check if new time slot is available
      const isAvailable = await bookingRepository.isTimeSlotAvailable(
        existingBooking.resourceId,
        startTime,
        endTime,
        id,
      );

      if (!isAvailable) {
        throw new BookingConflictError(
          "This time slot is not available. Please choose another time.",
        );
      }

      updateData.startTime = startTime;
      updateData.endTime = endTime;
    }

    if (data.status) {
      updateData.status = data.status;
    }

    if (data.notes !== undefined) {
      updateData.notes = data.notes;
    }

    return bookingRepository.update(id, updateData);
  }

  /**
   * Cancel booking with refund policy
   */
  async cancelBooking(
    id: string,
    cancelReason: string,
    userId: string,
  ): Promise<CancellationResult> {
    const booking = await this.getBookingById(id);

    // Validation: Check if already cancelled
    if (booking.status === BookingStatus.CANCELLED) {
      throw new InvalidBookingError("Booking is already cancelled");
    }

    // Validation: Cannot cancel completed bookings
    if (booking.status === BookingStatus.COMPLETED) {
      throw new InvalidBookingError("Cannot cancel a completed booking");
    }

    // Validation: Cannot cancel in-progress bookings
    if (booking.status === BookingStatus.IN_PROGRESS) {
      throw new InvalidBookingError(
        "Cannot cancel a booking that is currently in progress",
      );
    }

    // Authorization: Only the user who created the booking can cancel it
    // (Vendors should use updateBookingStatus for their side)
    if (booking.userId !== userId) {
      throw new InvalidBookingError("You can only cancel your own bookings");
    }

    // Calculate refund based on cancellation policy
    const { refundPercentage, message } = calculateRefund(booking.startTime);

    const refundAmount =
      (Number(booking.priceAtBooking) * refundPercentage) / 100;

    // Cancel the booking
    const cancelledBooking = await bookingRepository.cancel(id, cancelReason);

    return {
      booking: cancelledBooking,
      refundPercentage,
      refundAmount,
      message,
    };
  }

  /**
   * Update booking status
   */
  async updateBookingStatus(
    id: string,
    status: BookingStatus,
  ): Promise<Booking> {
    await this.getBookingById(id);
    return bookingRepository.updateStatus(id, status);
  }

  /**
   * Get user bookings
   */
  async getUserBookings(
    userId: string,
    page: number = 1,
    limit: number = 10,
  ): Promise<{
    bookings: Booking[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;

    const [bookings, total] = await Promise.all([
      bookingRepository.findByUserId(userId, skip, limit),
      bookingRepository.count({ userId }),
    ]);

    return {
      bookings,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getMyBookings(
    userId: string,
    params: MyBookingQueryParams,
  ): Promise<{
    bookings: Booking[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const skip = (params.page - 1) * params.limit;
    const where: Prisma.BookingWhereInput = { userId };

    if (params.status) {
      where.status = params.status;
    }

    if (params.businessType) {
      where.businessType = params.businessType;
    }

    if (params.from || params.to) {
      where.startTime = {};

      if (params.from) {
        where.startTime.gte = new Date(params.from);
      }

      if (params.to) {
        where.startTime.lte = new Date(params.to);
      }
    }

    const [bookings, total] = await Promise.all([
      bookingRepository.findMany({
        skip,
        take: params.limit,
        where,
        orderBy: { startTime: "desc" },
      }),
      bookingRepository.count(where),
    ]);

    return {
      bookings,
      total,
      page: params.page,
      limit: params.limit,
      totalPages: Math.ceil(total / params.limit),
    };
  }

  /**
   * Get vendor bookings
   */
  async getVendorBookings(
    vendorId: string,
    page: number = 1,
    limit: number = 10,
  ): Promise<{
    bookings: Booking[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;

    const [bookings, total] = await Promise.all([
      bookingRepository.findByVendorId(vendorId, skip, limit),
      bookingRepository.count({ vendorId }),
    ]);

    return {
      bookings,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Delete booking (soft delete by setting status to cancelled)
   */
  async deleteBooking(id: string): Promise<Booking> {
    const booking = await this.getBookingById(id);

    if (
      booking.status !== BookingStatus.PENDING &&
      booking.status !== BookingStatus.CANCELLED
    ) {
      throw new InvalidBookingError(
        "Only pending or cancelled bookings can be deleted",
      );
    }

    return bookingRepository.delete(id);
  }

  async getUnavailableResources(
    resourceIds: string[],
    startDate: string,
    endDate: string,
  ): Promise<string[]> {
    if (!resourceIds || resourceIds.length === 0) {
      return [];
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BookingConflictError(
        "Invalid date format. Use ISO 8601 e.g. 2026-08-15T00:00:00.000Z",
      );
    }

    if (start >= end) {
      throw new BookingConflictError("startDate must be before endDate");
    }

    return bookingRepository.findUnavailableResources(resourceIds, start, end);
  }
}

export default new BookingService();
