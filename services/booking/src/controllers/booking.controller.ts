import { Request, Response } from "express";
import { BookingStatus } from "@prisma/client";
import { asyncHandler } from "../utils/asyncHandler";
import {
  CreateBookingInput,
  CreateSalonAppointmentInput,
  SalonAvailabilityInput,
  BookingPreviewInput,
  UpdateBookingInput,
  CancelBookingInput,
} from "../utils/validators";
import bookingService from "../services/booking.service";
import businessClient from "../clients/business.client";
import resourceClient from "../clients/resource.client";
import { successResponse } from "../utils/response";
import {
  toBookingResponse,
  toMyBookingResponse,
} from "../utils/bookingResponse";

class BookingController {
  /**
   * Create a new booking
   * POST /api/bookings
   */
  createBooking = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user?.id as string;

    const input: CreateBookingInput = req.body;
    const result = await bookingService.createBooking(userId, input);

    return successResponse(
      res,
      {
        booking: toBookingResponse(result.booking, {
          businessImage: result.businessImage,
          categoryImage: result.categoryImage,
        }),
      },
      "Booking created successfully",
      201,
    );
  });

  createSalonAppointment = asyncHandler(
    async (req: Request, res: Response) => {
      const userId = req.user!.id;
      const input: CreateSalonAppointmentInput = req.body;
      const result = await bookingService.createSalonAppointment(
        userId,
        input,
      );

      return successResponse(
        res,
        {
          booking: toBookingResponse(result.booking, {
            businessImage: result.businessImage,
            categoryImage: result.categoryImage,
          }),
        },
        "Booking created successfully",
        201,
      );
    },
  );

  getSalonAvailability = asyncHandler(async (req: Request, res: Response) => {
    const input: SalonAvailabilityInput = req.body;
    const availability = await bookingService.getSalonAvailability(input);

    return successResponse(
      res,
      availability,
      "Appointment availability fetched successfully",
    );
  });

  previewBooking = asyncHandler(async (req: Request, res: Response) => {
    const input: BookingPreviewInput = req.body;
    const summary = await bookingService.previewBooking(input);

    return successResponse(
      res,
      { summary },
      "Booking summary generated successfully",
    );
  });

  /**
   * Get all bookings with filters
   * GET /api/bookings
   */
  getBookings = asyncHandler(async (req: Request, res: Response) => {
    const result = await bookingService.getBookings(req.query as any);

    res.status(200).json({
      success: true,
      data: result,
    });
  });

  getMyBookings = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const result = await bookingService.getMyBookings(userId, {
      page: Number(req.query.page ?? 1),
      limit: Number(req.query.limit ?? 10),
      status: req.query.status as BookingStatus | undefined,
      businessType: req.query.businessType as
        | "HOTEL"
        | "CLINIC"
        | "SALON"
        | undefined,
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
    });

    const businessImageById = new Map<string, string | null>();
    const businessDetailsById = new Map<
      string,
      { address: unknown; phone: string | null; email: string | null }
    >();
    await Promise.all(
      [...new Set(result.bookings.map((booking) => booking.businessId))].map(
        async (businessId) => {
          try {
            const business = await businessClient.validateBusiness(businessId);
            const image =
              business.images?.find((item) => item.isCover)?.url ??
              business.images?.[0]?.url ??
              null;
            businessImageById.set(businessId, image);
            businessDetailsById.set(businessId, {
              address: business.address ?? null,
              phone: business.phone ?? null,
              email: business.email ?? null,
            });
          } catch (error) {
            console.error(
              `[getMyBookings] Unable to load business image for ${businessId}`,
              error,
            );
            businessImageById.set(businessId, null);
            businessDetailsById.set(businessId, {
              address: null,
              phone: null,
              email: null,
            });
          }
        },
      ),
    );

    const resourceImageById = new Map<string, string | null>();
    await Promise.all(
      [...new Set(result.bookings.map((booking) => booking.categoryId))].map(
        async (categoryId) => {
          try {
            const category =
              await resourceClient.validateResourceCategory(categoryId);
            const image =
              category.images?.find((item) => item.isCover)?.url ??
              category.images?.[0]?.url ??
              null;
            resourceImageById.set(categoryId, image);
          } catch (error) {
            console.error(
              `[getMyBookings] Unable to load resource image for ${categoryId}`,
              error,
            );
            resourceImageById.set(categoryId, null);
          }
        },
      ),
    );

    successResponse(res, {
      bookings: result.bookings.map((booking) =>
        toMyBookingResponse(
          booking,
          businessImageById.get(booking.businessId) ?? null,
          resourceImageById.get(booking.categoryId) ?? null,
          businessDetailsById.get(booking.businessId),
        ),
      ),
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      },
    });
  });

  /**
   * Get booking by ID
   * GET /api/bookings/:id
   */
  getBookingById = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const booking = await bookingService.getBookingById(id);

    res.status(200).json({
      success: true,
      data: { booking: toBookingResponse(booking) },
    });
  });

  /**
   * Update booking
   * PATCH /api/bookings/:id
   */
  updateBooking = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const input: UpdateBookingInput = req.body;
    const booking = await bookingService.updateBooking(id, input);

    res.status(200).json({
      success: true,
      data: booking,
    });
  });

  /**
   * Cancel booking
   * POST /api/bookings/:id/cancel
   */
  cancelBooking = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const { cancelReason }: CancelBookingInput = req.body;
    const userId = req.user?.id as string;

    const result = await bookingService.cancelBooking(id, cancelReason, userId);

    res.status(200).json({
      success: true,
      data: {
        booking: result.booking,
        refund: {
          percentage: result.refundPercentage,
          amount: result.refundAmount,
          currency: result.booking.currency,
        },
      },
      message: result.message,
    });
  });

  /**
   * Update booking status
   * PATCH /api/bookings/:id/status
   */
  updateBookingStatus = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const { status } = req.body;
    const booking = await bookingService.updateBookingStatus(
      id,
      status as BookingStatus,
    );

    res.status(200).json({
      success: true,
      data: booking,
    });
  });

  /**
   * Get user bookings
   * GET /api/bookings/user/:userId
   */
  getUserBookings = asyncHandler(async (req: Request, res: Response) => {
    const { userId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    const result = await bookingService.getUserBookings(
      userId,
      Number(page),
      Number(limit),
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  });

  /**
   * Get vendor bookings
   * GET /api/bookings/vendor/:vendorId
   */
  getVendorBookings = asyncHandler(async (req: Request, res: Response) => {
    const { vendorId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    const result = await bookingService.getVendorBookings(
      vendorId,
      Number(page),
      Number(limit),
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  });

  /**
   * Delete booking
   * DELETE /api/bookings/:id
   */
  deleteBooking = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    await bookingService.deleteBooking(id);

    res.status(200).json({
      success: true,
      data: { message: "Booking deleted successfully" },
    });
  });
}

export default new BookingController();
