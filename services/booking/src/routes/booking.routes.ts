import { Router } from "express";
import bookingController from "../controllers/booking.controller";
import { authenticate, authorize } from "../middlewares/auth";
import { validate } from "../middlewares/validator";
import {
  createBookingSchema,
  createSalonAppointmentSchema,
  salonAvailabilitySchema,
  bookingPreviewSchema,
  updateBookingSchema,
  cancelBookingSchema,
  getBookingByIdSchema,
  getBookingsSchema,
  getMyBookingsSchema,
} from "../utils/validators";

const router = Router();

router.post(
  "/preview",
  authenticate,
  authorize("CUSTOMER"),
  validate(bookingPreviewSchema),
  bookingController.previewBooking,
);

router.post(
  "/availability",
  authenticate,
  authorize("CUSTOMER"),
  validate(salonAvailabilitySchema),
  bookingController.getSalonAvailability,
);

router.post(
  "/create",
  authenticate,
  authorize("CUSTOMER"),
  validate(createSalonAppointmentSchema),
  bookingController.createSalonAppointment,
);

/**
 * @route   POST /api/bookings
 * @desc    Create a new booking
 * @access  Private (Authenticated users)
 */
router.post(
  "/",
  authenticate,
  authorize("CUSTOMER"),
  validate(createBookingSchema),
  bookingController.createBooking,
);

/**
 * @route   GET /api/bookings/me
 * @desc    Get the authenticated customer's bookings
 * @access  Private (Customer)
 */
router.get(
  "/me",
  authenticate,
  authorize("CUSTOMER"),
  validate(getMyBookingsSchema),
  bookingController.getMyBookings,
);

/**
 * @route   GET /api/bookings
 * @desc    Get all bookings with filters
 * @access  Private (Authenticated users)
 */
router.get(
  "/",
  authenticate,
  validate(getBookingsSchema),
  bookingController.getBookings,
);

/**
 * @route   GET /api/bookings/:id
 * @desc    Get booking by ID
 * @access  Private (Authenticated users)
 */
router.get(
  "/:id",
  authenticate,
  validate(getBookingByIdSchema),
  bookingController.getBookingById,
);

/**
 * @route   PATCH /api/bookings/:id
 * @desc    Update booking
 * @access  Private (Authenticated users)
 */
router.patch(
  "/:id",
  authenticate,
  validate(updateBookingSchema),
  bookingController.updateBooking,
);

/**
 * @route   POST /api/bookings/:id/cancel
 * @desc    Cancel booking
 * @access  Private (Authenticated users)
 */
router.post(
  "/:id/cancel",
  authenticate,
  validate(cancelBookingSchema),
  bookingController.cancelBooking,
);

/**
 * @route   GET /api/bookings/vendor/:vendorId
 * @desc    Get vendor bookings
 * @access  Private (Vendor, Admin)
 */
router.get(
  "/vendor/:vendorId",
  authenticate,
  authorize("ADMIN", "VENDOR"),
  bookingController.getVendorBookings,
);

/**
 * @route   DELETE /api/bookings/:id
 * @desc    Delete booking
 * @access  Private (Admin)
 */
router.delete(
  "/:id",
  authenticate,
  authorize("ADMIN"),
  validate(getBookingByIdSchema),
  bookingController.deleteBooking,
);

export default router;
