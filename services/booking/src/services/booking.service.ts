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
import bookingRepository from "../repositories/booking.repository";
import { calculateRefund } from "../config/cancellationPolicy";

export interface CreateBookingDTO {
  businessId: string;
  categoryId: string;
  checkIn: string;
  checkOut: string;
  notes?: string;
}

export interface BookingPreviewDTO {
  businessId: string;
  categoryId: string;
  checkIn: string;
  checkOut: string;
}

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

class BookingService {
  async previewBooking(data: BookingPreviewDTO) {
    const startTime = new Date(`${data.checkIn}T00:00:00Z`);
    const endTime = new Date(`${data.checkOut}T00:00:00Z`);

    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime()) ||
      startTime >= endTime
    ) {
      throw new InvalidBookingError("Check-out date must be after check-in date");
    }

    const business = await businessClient.validateBusiness(data.businessId);
    if (!business) {
      throw new NotFoundError("Business does not exist");
    }

    const category = await resourceClient.validateResourceCategory(
      data.categoryId,
    );
    if (category.businessId !== business.businessId) {
      throw new InvalidBookingError(
        "The selected category does not belong to this business",
      );
    }

    const resources = await resourceClient.getActiveResources(data.categoryId);
    if (!resources || resources.length === 0) {
      throw new NotFoundError("No active resources found for this category");
    }

    const unavailableResourceIds = await bookingRepository.findUnavailableResources(
      resources.map((resource) => resource.id),
      startTime,
      endTime,
    );
    const available = resources.some(
      (resource) => !unavailableResourceIds.includes(resource.id),
    );

    if (!available) {
      throw new BookingConflictError(
        `${category.name} is not available for the selected dates`,
      );
    }

    const nights = Math.ceil(
      (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60 * 24),
    );
    const pricePerNight = Number(category.price);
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

    return {
      business: {
        id: business.businessId,
        name: business.businessName,
        location,
        image: businessImage,
      },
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
        pricePerNight,
        totalPrice: pricePerNight * nights,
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
    const startTime = new Date(`${data.checkIn}T00:00:00Z`);
    const endTime = new Date(`${data.checkOut}T00:00:00Z`);

    // Validate dates
    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime()) ||
      startTime >= endTime
    ) {
      throw new InvalidBookingError("Start time must be before end time");
    }

    //chekc business existence
    const business = await businessClient.validateBusiness(data.businessId);
    if (!business) {
      throw new NotFoundError("Business does not exist");
    }
    // Fetch resource details
    const resource = await resourceClient.validateResourceCategory(
      data.categoryId,
    );
    if (resource.businessId !== business.businessId) {
      throw new InvalidBookingError(
        "The selected category does not belong to this business",
      );
    }
    const allResources = await resourceClient.getActiveResources(
      data.categoryId,
    );
    if (!allResources || allResources.length === 0) {
      throw new NotFoundError("No active resources found for this category");
    }
    console.log("Active resources fetched:", allResources);

    const bookingDate = new Date();
    const bookingReference = `BK-${randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;

    // Create booking with snapshot data
    const booking = await bookingRepository.createForAvailableResource(
      allResources.map((item) => item.id),
      data.categoryId,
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
