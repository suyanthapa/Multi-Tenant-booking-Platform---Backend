import { Router } from "express";
import { internalAuthMiddleware } from "../middlewares/internalAuthMiddleware";
import { validate } from "../middlewares/validator";
import authInternal from "../controllers/internal/auth.internal";
import { customerBookingConfirmationSchema } from "../dtos/bookingEmail.dto";

const internalRoutes = Router();

internalRoutes.get(
  "/:userId/validate",
  internalAuthMiddleware, // Only other microservices CAN call this
  authInternal.validateUser,
);

internalRoutes.patch(
  "/:userId/status",
  internalAuthMiddleware,
  authInternal.updateUserStatus,
);

internalRoutes.post(
  "/booking-confirmations",
  internalAuthMiddleware,
  validate(customerBookingConfirmationSchema),
  authInternal.sendCustomerBookingConfirmation,
);

export default internalRoutes;
