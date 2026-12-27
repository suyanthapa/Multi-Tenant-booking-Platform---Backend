import axios, { AxiosInstance } from "axios";
import { InternalServerError } from "../utils/errors";

export interface CustomerBookingConfirmation {
  userId: string;
  businessType: "HOTEL" | "SALON";
  bookingReference: string;
  businessName: string;
  resourceName: string;
  startTime: string;
  endTime: string;
  price: number;
  currency: string;
  businessLocation: string | null;
  businessPhone: string | null;
  businessTimeZone: string;
  hotelCheckInTime: string | null;
  hotelCheckOutTime: string | null;
  cancellationPolicy: string | null;
}

class AuthClient {
  private client: AxiosInstance;

  constructor() {
    const internalServiceSecret = process.env.INTERNAL_SERVICE_SECRET;
    if (!internalServiceSecret) {
      throw new Error("Auth client is missing INTERNAL_SERVICE_SECRET");
    }

    this.client = axios.create({
      baseURL: `${process.env.AUTH_SERVICE_URL || "http://auth-service:3001"}/api/internal`,
      timeout: 10_000,
      headers: { "x-internal-key": internalServiceSecret },
    });
  }

  async sendCustomerBookingConfirmation(
    booking: CustomerBookingConfirmation,
  ): Promise<void> {
    try {
      await this.client.post("/booking-confirmations", booking);
    } catch (error: unknown) {
      const message = axios.isAxiosError(error)
        ? error.response?.data?.message || error.message
        : error instanceof Error
          ? error.message
          : "Unknown error";
      console.error("[AuthClient Error] Failed to send booking confirmation", {
        bookingReference: booking.bookingReference,
        message,
      });
      throw new InternalServerError(
        "Unable to send the booking confirmation email.",
      );
    }
  }
}

export default new AuthClient();
