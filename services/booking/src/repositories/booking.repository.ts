import { Booking, BookingStatus, Prisma } from "@prisma/client";
import Database from "../config/database";
import { BookingConflictError } from "../utils/errors";

export class BookingRepository {
  private prisma = Database.getInstance();

  /**
   * Create a new booking
   */
  async create(data: Prisma.BookingCreateInput): Promise<Booking> {
    return this.prisma.booking.create({
      data,
    });
  }

  async createForAvailableResource(
    resourceIds: string[],
    lockKey: string,
    startTime: Date,
    endTime: Date,
    data: Omit<Prisma.BookingCreateInput, "resourceId">,
  ): Promise<Booking> {
    const prisma = this.prisma;
    return prisma.$transaction(async (tx) => {
      const sortedResourceIds = [...resourceIds].sort();
      // All resources in a category share this lock. Locking once avoids
      // holding one lock per resource while concurrent requests are queued.
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${lockKey}))
      `;

      const conflictingBookings = await tx.booking.findMany({
        where: {
          resourceId: { in: sortedResourceIds },
          status: {
            in: [
              BookingStatus.PENDING,
              BookingStatus.CONFIRMED,
              BookingStatus.IN_PROGRESS,
            ],
          },
          startTime: { lt: endTime },
          endTime: { gt: startTime },
        },
        select: { resourceId: true },
      });
      const occupiedResourceIds = new Set(
        conflictingBookings.map((booking) => booking.resourceId),
      );
      const resourceId = sortedResourceIds.find(
        (id) => !occupiedResourceIds.has(id),
      );

      if (!resourceId) {
        throw new BookingConflictError(
          "No available resources for the selected time slot. Please choose another time.",
        );
      }

      return tx.booking.create({
        data: { ...data, resourceId },
      });
    }, {
      maxWait: 10_000,
      timeout: 10_000,
    });
  }

  /**
   * Find booking by ID
   */
  async findById(id: string): Promise<Booking | null> {
    return this.prisma.booking.findUnique({
      where: { id },
    });
  }

  /**
   * Find all bookings with filters
   */
  async findMany(params: {
    skip?: number;
    take?: number;
    where?: Prisma.BookingWhereInput;
    orderBy?: Prisma.BookingOrderByWithRelationInput;
  }): Promise<Booking[]> {
    return this.prisma.booking.findMany(params);
  }

  /**
   * Count bookings with filters
   */
  async count(where?: Prisma.BookingWhereInput): Promise<number> {
    return this.prisma.booking.count({ where });
  }

  /**
   * Update booking by ID
   */
  async update(id: string, data: Prisma.BookingUpdateInput): Promise<Booking> {
    return this.prisma.booking.update({
      where: { id },
      data,
    });
  }

  /**
   * Delete booking by ID
   */
  async delete(id: string): Promise<Booking> {
    return this.prisma.booking.delete({
      where: { id },
    });
  }

  /**
   * Find bookings by user ID
   */
  async findByUserId(
    userId: string,
    skip?: number,
    take?: number,
  ): Promise<Booking[]> {
    return this.prisma.booking.findMany({
      where: { userId },
      skip,
      take,
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Find bookings by vendor ID
   */
  async findByVendorId(
    vendorId: string,
    skip?: number,
    take?: number,
  ): Promise<Booking[]> {
    return this.prisma.booking.findMany({
      where: { vendorId },
      skip,
      take,
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Find bookings by resource ID
   */
  async findByResourceId(
    resourceId: string,
    skip?: number,
    take?: number,
  ): Promise<Booking[]> {
    return this.prisma.booking.findMany({
      where: { resourceId },
      skip,
      take,
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Find bookings by status
   */
  async findByStatus(
    status: BookingStatus,
    skip?: number,
    take?: number,
  ): Promise<Booking[]> {
    return this.prisma.booking.findMany({
      where: { status },
      skip,
      take,
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Check if time slot is available for a specific resource
   */
  async isTimeSlotAvailable(
    resourceId: string,
    startTime: Date,
    endTime: Date,
    excludeBookingId?: string,
  ): Promise<boolean> {
    const where: Prisma.BookingWhereInput = {
      resourceId,
      status: {
        in: [
          BookingStatus.PENDING,
          BookingStatus.CONFIRMED,
          BookingStatus.IN_PROGRESS,
        ],
      },
      OR: [
        {
          AND: [
            { startTime: { lte: startTime } },
            { endTime: { gt: startTime } },
          ],
        },
        {
          AND: [{ startTime: { lt: endTime } }, { endTime: { gte: endTime } }],
        },
        {
          AND: [
            { startTime: { gte: startTime } },
            { endTime: { lte: endTime } },
          ],
        },
      ],
    };

    if (excludeBookingId) {
      where.id = { not: excludeBookingId };
    }

    const conflictingBookings = await this.prisma.booking.count({ where });
    return conflictingBookings === 0;
  }

  /**
   * Update booking status
   */
  async updateStatus(id: string, status: BookingStatus): Promise<Booking> {
    return this.prisma.booking.update({
      where: { id },
      data: { status },
    });
  }

  /**
   * Cancel booking
   */
  async cancel(id: string, cancelReason: string): Promise<Booking> {
    return this.prisma.booking.update({
      where: { id },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason,
      },
    });
  }

  /**
   * Find conflicting bookings for given resources and time range
   */
  async findConflictingBookings(
    resourceIds: string[],
    businessId: string,
    startTime: Date,
    endTime: Date,
  ): Promise<string[]> {
    const bookings = await this.prisma.booking.findMany({
      where: {
        resourceId: { in: resourceIds },
        businessId,
        status: "CONFIRMED",
        AND: [
          {
            // The existing booking starts before the user's session is over
            startTime: { lt: endTime },
          },
          {
            // The existing booking ends after the user's session begins
            endTime: { gt: startTime },
          },
        ],
      },
      select: {
        resourceId: true,
      },
    });
    const conflictBookings = bookings.map((booking) => booking.resourceId);
    console.log("Conflict bookings found in repository:", conflictBookings);
    return conflictBookings;
  }

  async findUnavailableResources(
    resourceIds: string[],
    startDate: Date,
    endDate: Date,
  ): Promise<string[]> {
    const bookings = await this.prisma.booking.findMany({
      where: {
        resourceId: { in: resourceIds },
        status: { in: ["CONFIRMED", "IN_PROGRESS"] },
        startTime: { lt: endDate },
        endTime: { gt: startDate },
      },
      select: { resourceId: true },
    });

    // return unique list of booked resourceIds
    return [...new Set(bookings.map((b) => b.resourceId))];
  }

  async findOverlappingBookingsForResources(
    resourceIds: string[],
    businessId: string,
    startTime: Date,
    endTime: Date,
  ) {
    if (resourceIds.length === 0) {
      return [];
    }

    return this.prisma.booking.findMany({
      where: {
        businessId,
        resourceId: { in: resourceIds },
        status: {
          in: [
            BookingStatus.PENDING,
            BookingStatus.CONFIRMED,
            BookingStatus.IN_PROGRESS,
          ],
        },
        startTime: { lt: endTime },
        endTime: { gt: startTime },
      },
      select: {
        resourceId: true,
        startTime: true,
        endTime: true,
      },
    });
  }

  async findForDashboard(
    businessId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<Booking[]> {
    return this.prisma.booking.findMany({
      where: {
        businessId,
        status: { not: BookingStatus.CANCELLED },
        startTime: { lt: endDate },
        endTime: { gt: startDate },
      },
      orderBy: { startTime: "asc" },
    });
  }
}

export default new BookingRepository();
