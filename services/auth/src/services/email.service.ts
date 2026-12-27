import { Resend } from "resend";
import config from "../config";
import logger from "../utils/logger";
import { InternalServerError } from "../utils/errors";
import type { CustomerBookingConfirmationInput } from "../dtos/bookingEmail.dto";

const resend = new Resend(config.resend.RESEND_API_KEY);

const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );

function formatDate(
  date: Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone,
  }).format(date);
}

function dateOnly(isoDate: string): Date {
  return new Date(`${isoDate.slice(0, 10)}T12:00:00.000Z`);
}

function formatConfiguredTime(time: string | null): string | null {
  if (!time) return null;
  const [hours, minutes] = time.split(":").map(Number);
  return formatDate(
    new Date(Date.UTC(2000, 0, 1, hours, minutes)),
    "UTC",
    { hour: "numeric", minute: "2-digit" },
  );
}

function formatTime(date: Date, timeZone: string): string {
  return formatDate(date, timeZone, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function detailRow(label: string, content: string): string {
  return `<tr>
    <td style="padding:12px 0;color:#707070;border-bottom:1px solid #e8e8e8;vertical-align:top;width:110px">${escapeHtml(label)}</td>
    <td style="padding:12px 0;color:#222;border-bottom:1px solid #e8e8e8">${content}</td>
  </tr>`;
}

function cleanSubject(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

class EmailService {
  constructor() {}

  /**
   * Send email verification OTP
   */
  async sendVerificationEmail(email: string, otp: string): Promise<void> {
    try {
      await resend.emails.send({
        from: config.email.from,
        to: email,
        subject: "Verify Your Email Address",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2>Email Verification</h2>
            <p>Thank you for registering! Please use the following code to verify your email address:</p>
            <div style="background-color: #f4f4f4; padding: 20px; text-align: center; font-size: 32px; font-weight: bold; letter-spacing: 5px; margin: 20px 0;">
              ${otp}
            </div>
            <p>This code will expire in ${config.otp.expiryMinutes} minutes.</p>
            <p>If you didn't request this, please ignore this email.</p>
          </div>
        `,
      });
      logger.info(`Verification email sent to ${email}`);
    } catch (error) {
      logger.error("Failed to send verification email:", error);
      throw new InternalServerError("Failed to send verification email");
    }
  }

  /**
   * Send password reset OTP
   */
  async sendPasswordResetEmail(email: string, otp: string): Promise<void> {
    try {
      await resend.emails.send({
        from: config.email.from,
        to: email,
        subject: "Password Reset Request",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2>Password Reset</h2>
            <p>We received a request to reset your password. Use the following code:</p>
            <div style="background-color: #f4f4f4; padding: 20px; text-align: center; font-size: 32px; font-weight: bold; letter-spacing: 5px; margin: 20px 0;">
              ${otp}
            </div>
            <p>This code will expire in ${config.otp.expiryMinutes} minutes.</p>
            <p>If you didn't request this, please ignore this email and your password will remain unchanged.</p>
          </div>
        `,
      });
      logger.info(`Password reset email sent to ${email}`);
    } catch (error) {
      logger.error("Failed to send password reset email:", error);
      throw new Error("Failed to send password reset email");
    }
  }

  /**
   * Send welcome email
   */
  async sendWelcomeEmail(email: string, username: string): Promise<void> {
    try {
      await resend.emails.send({
        from: config.email.from,
        to: email,
        subject: "Welcome to Our Platform!",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2>Welcome, ${username}!</h2>
            <p>Your email has been successfully verified. You can now enjoy all the features of our platform.</p>
            <p>If you have any questions, feel free to contact our support team.</p>
          </div>
        `,
      });
      logger.info(`Welcome email sent to ${email}`);
    } catch (error) {
      logger.error("Failed to send welcome email:", error);
      // Don't throw error for welcome email failure
    }
  }

  async sendCustomerBookingConfirmation(
    email: string,
    customerName: string,
    booking: CustomerBookingConfirmationInput,
  ): Promise<void> {
    const businessName = escapeHtml(booking.businessName);
    const resourceName = escapeHtml(booking.resourceName);
    const location = booking.businessLocation
      ? escapeHtml(booking.businessLocation)
      : null;
    const phone = booking.businessPhone
      ? escapeHtml(booking.businessPhone)
      : null;
    const currency = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: booking.currency,
    });
    const startTime = new Date(booking.startTime);
    const endTime = new Date(booking.endTime);

    let subject: string;
    let bookingDetails: string;
    let confirmationText: string;

    if (booking.businessType === "HOTEL") {
      const checkInDate = dateOnly(booking.startTime);
      const checkOutDate = dateOnly(booking.endTime);
      const nights = Math.ceil(
        (endTime.getTime() - startTime.getTime()) / (24 * 60 * 60 * 1000),
      );
      const checkInTime = formatConfiguredTime(booking.hotelCheckInTime);
      const checkOutTime = formatConfiguredTime(booking.hotelCheckOutTime);
      const checkOutDetails = `${checkOutTime ? `Until ${escapeHtml(checkOutTime)} · ` : ""}${nights} ${nights === 1 ? "night" : "nights"}`;
      const cancellationRow = booking.cancellationPolicy?.trim()
        ? detailRow(
            "Cancellation",
            escapeHtml(booking.cancellationPolicy.trim()),
          )
        : "";

      subject = `Booking confirmed: ${booking.resourceName} at ${booking.businessName}, ${formatDate(checkInDate, "UTC", { day: "numeric", month: "short" })} – ${formatDate(checkOutDate, "UTC", { day: "numeric", month: "short" })}`;
      confirmationText = `your stay at ${businessName} is confirmed. Here are the details.`;
      bookingDetails = [
        detailRow("Reference", escapeHtml(booking.bookingReference)),
        detailRow("Room", resourceName),
        detailRow(
          "Check-in",
          `${escapeHtml(formatDate(checkInDate, "UTC", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}${
            checkInTime
              ? `<div style="margin-top:4px;color:#707070;font-size:14px">From ${escapeHtml(checkInTime)}</div>`
              : ""
          }`,
        ),
        detailRow(
          "Check-out",
          `${escapeHtml(formatDate(checkOutDate, "UTC", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}<div style="margin-top:4px;color:#707070;font-size:14px">${checkOutDetails}</div>`,
        ),
        detailRow(
          "Where",
          `${businessName}${
            location
              ? `<div style="margin-top:4px;color:#707070;font-size:14px">${location}</div>`
              : ""
          }${
            phone
              ? `<div style="margin-top:4px;color:#707070;font-size:14px">${phone}</div>`
              : ""
          }`,
        ),
        detailRow(
          "Price",
          `${currency.format(booking.price)} × ${nights} ${nights === 1 ? "night" : "nights"}<div style="margin-top:4px;font-size:18px;font-weight:600">Total ${currency.format(booking.price * nights)}</div>`,
        ),
        cancellationRow,
      ].join("");
    } else {
      const timeZone = booking.businessTimeZone;
      const appointmentDate = formatDate(startTime, timeZone, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
      const timeZoneName =
        new Intl.DateTimeFormat("en-US", {
          timeZone,
          timeZoneName: "long",
        })
          .formatToParts(startTime)
          .find((part) => part.type === "timeZoneName")?.value ?? timeZone;
      const cancellationRow = booking.cancellationPolicy?.trim()
        ? detailRow(
            "Cancellation",
            escapeHtml(booking.cancellationPolicy.trim()),
          )
        : "";

      subject = `Booking confirmed: ${booking.resourceName} at ${booking.businessName}, ${formatDate(startTime, timeZone, { day: "numeric", month: "short" })}, ${formatTime(startTime, timeZone)}`;
      confirmationText = `your appointment at ${businessName} is confirmed. Here are the details.`;
      bookingDetails = [
        detailRow("Reference", escapeHtml(booking.bookingReference)),
        detailRow("Service", resourceName),
        detailRow(
          "When",
          `${escapeHtml(appointmentDate)}<div style="margin-top:4px;color:#707070;font-size:14px">${escapeHtml(formatTime(startTime, timeZone))} – ${escapeHtml(formatTime(endTime, timeZone))}, ${escapeHtml(timeZoneName)}</div>`,
        ),
        detailRow(
          "Where",
          `${businessName}${
            location
              ? `<div style="margin-top:4px;color:#707070;font-size:14px">${location}</div>`
              : ""
          }${
            phone
              ? `<div style="margin-top:4px;color:#707070;font-size:14px">${phone}</div>`
              : ""
          }`,
        ),
        detailRow(
          "Price",
          `<span style="font-size:18px;font-weight:600">Total ${currency.format(booking.price)}</span>`,
        ),
        cancellationRow,
      ].join("");
    }

    const html = `
      <div style="background:#f4f4f4;padding:24px;font-family:Arial,sans-serif;color:#222">
        <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:10px;overflow:hidden">
          <div style="background:#08632b;padding:20px 30px;color:#fff;font-size:22px;font-weight:600">Slotex</div>
          <div style="padding:30px">
            <h1 style="margin:0 0 12px;font-size:24px;font-weight:500">Booking confirmed</h1>
            <p style="margin:0 0 22px;line-height:1.6">Hi ${escapeHtml(customerName)}, ${confirmationText}</p>
            <table style="width:100%;border-collapse:collapse;font-size:15px">${bookingDetails}</table>
            <hr style="border:0;border-top:1px solid #e8e8e8;margin:28px 0 16px">
            <p style="margin:0;color:#707070;font-size:13px;line-height:1.6">If you did not make this booking, please contact support.<br>Slotex</p>
          </div>
        </div>
      </div>`;

    const { error } = await resend.emails.send({
      from: config.email.from,
      to: email,
      subject: cleanSubject(subject),
      html,
    });
    if (error) {
      logger.error("Failed to send booking confirmation email", error);
      throw new InternalServerError(
        "Failed to send booking confirmation email",
      );
    }

    logger.info(`Booking confirmation email sent to ${email}`);
  }
}

export default new EmailService();
