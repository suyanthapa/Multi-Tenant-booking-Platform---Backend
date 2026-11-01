import {
  PrismaClient,
  Resource,
  ResourceType,
  Prisma,
  ResourceCategory,
} from "@prisma/client";
import Database from "../config/database";
import bookingClient from "../clients/business.client";
import { ForbiddenError, NotFoundError } from "../utils/errors";
import { ActiveResourceInfo, CreateResourceDTO } from "../types/interfaces";
import { dbHandler } from "../utils/repositoryHandler";

class ResourceRepository {
  private prisma: PrismaClient;

  constructor() {
    this.prisma = Database.getInstance();
  }

  create = dbHandler(async (data: CreateResourceDTO): Promise<Resource> => {
    const businessExists = await bookingClient.validateBusiness(
      data.businessId,
    );

    if (!businessExists) {
      throw new NotFoundError("Business does not exist");
    }
    console.log("Creating resource with data:", data);
    return await this.prisma.resource.create({ data });
  });

  createMany = dbHandler(
    async (data: Prisma.ResourceCreateManyInput[]): Promise<number> => {
      const result = await this.prisma.resource.createMany({ data });
      return result.count;
    },
  );

  //find all resources
  findAllResources = dbHandler(
    async (params: {
      skip?: number;
      take?: number;
      where?: Prisma.ResourceWhereInput;
      orderBy?: Prisma.ResourceOrderByWithRelationInput;
    }): Promise<Resource[]> => {
      const { skip, take, where, orderBy } = params;
      return this.prisma.resource.findMany({
        skip,
        take,
        where,
        orderBy,
      });
    },
  );

  findById = dbHandler(async (id: string): Promise<Resource | null> => {
    return this.prisma.resource.findUnique({
      where: { id },
    });
  });

  count = dbHandler(
    async (where?: Prisma.ResourceWhereInput): Promise<number> => {
      return this.prisma.resource.count({ where });
    },
  );

  countResources = dbHandler(async (businessId?: string): Promise<number> => {
    return this.prisma.resource.count({ where: { businessId } });
  });

  update = dbHandler(
    async (id: string, data: Prisma.ResourceUpdateInput): Promise<Resource> => {
      return this.prisma.resource.update({
        where: { id },
        data,
      });
    },
  );

  delete = dbHandler(async (id: string): Promise<Resource> => {
    return this.prisma.resource.delete({
      where: { id },
    });
  });

  findByBusiness = dbHandler(
    async (businessId: string): Promise<Resource[]> => {
      return this.prisma.resource.findMany({
        where: { businessId },
        orderBy: { createdAt: "desc" },
      });
    },
  );

  findByType = dbHandler(async (type: ResourceType): Promise<Resource[]> => {
    const result = await this.prisma.resource.findMany({
      where: { type },
      orderBy: { createdAt: "desc" },
    });

    if (result.length === 0) {
      throw new NotFoundError(`No resources found for type '${type}'`);
    }
    return result;
  });

  toggleStatus = dbHandler(
    async (id: string, userRole: string): Promise<Resource> => {
      const resource = await this.findById(id);
      if (!resource) {
        throw new NotFoundError("Resource not found");
      }

      const restrictedStatuses = ["MAINTENANCE", "DELETED"];

      if (
        restrictedStatuses.includes(resource.status) &&
        userRole !== "ADMIN"
      ) {
        throw new ForbiddenError(`You cannot modify a resource `);
      }

      // Toggle between ACTIVE and INACTIVE
      const newStatus = resource.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";

      return this.prisma.resource.update({
        where: { id },
        data: { status: newStatus },
      });
    },
  );

  getStatsByBusiness = dbHandler(async (businessId: string) => {
    const businessExists = await bookingClient.validateBusiness(businessId);
    if (!businessExists) {
      throw new NotFoundError("Business does not exist");
    }
    const [total, active, inactive, maintenance] = await Promise.all([
      this.count({ businessId }),
      this.count({ businessId, status: "ACTIVE" }),
      this.count({ businessId, status: "INACTIVE" }),
      this.count({ businessId, status: "MAINTENANCE" }),
    ]);

    return {
      total,
      active,
      inactive,
      maintenance,
    };
  });

  checkExists = dbHandler(
    async (id: string, name: string): Promise<ResourceCategory | null> => {
      return await this.prisma.resourceCategory.findFirst({
        where: { id, name },
      });
    },
  );

  createCategory = dbHandler(
    async (data: Prisma.ResourceCategoryCreateInput) => {
      return this.prisma.resourceCategory.create({ data });
    },
  );

  // for admin
  findAllCategories = dbHandler(
    async (params: {
      skip?: number;
      take?: number;
      where?: Prisma.ResourceCategoryWhereInput;
      orderBy?: Prisma.ResourceCategoryOrderByWithRelationInput;
    }): Promise<ResourceCategory[]> => {
      const { skip, take, where, orderBy } = params;
      return this.prisma.resourceCategory.findMany({
        skip,
        take,
        where,
        orderBy,
      });
    },
  );

  // for business
  findMyCategories = dbHandler(
    async (businessId: string): Promise<ResourceCategory[]> => {
      const categories = await this.prisma.resourceCategory.findMany({
        where: { businessId },
        orderBy: { createdAt: "desc" },
        include: {
          resources: {
            where: {
              status: { not: "DELETED" }, // Filter out soft-deleted resources
            },
            orderBy: { name: "asc" },
          },
        },
      });

      return categories;
    },
  );

  findCategoryById = dbHandler(
    async (id: string) => {
      return await this.prisma.resourceCategory.findUnique({
        where: { id },
        include: {
          images: {
            orderBy: { order: "asc" },
          },
        },
      });
    },
  );

  updateCategory = dbHandler(
    async (
      id: string,
      data: Prisma.ResourceCategoryUpdateInput,
    ): Promise<ResourceCategory> => {
      return await this.prisma.resourceCategory.update({
        where: { id },
        data,
      });
    },
  );

  deleteCategory = dbHandler(async (id: string): Promise<ResourceCategory> => {
    return await this.prisma.resourceCategory.delete({
      where: { id },
    });
  });

  //check activbe resources in category
  activeResourcesInCategory = dbHandler(
    async (categoryId: string): Promise<ActiveResourceInfo[]> => {
      const resources = await this.prisma.resource.findMany({
        where: {
          categoryId,
          status: "ACTIVE",
        },
        select: {
          id: true,
          name: true,
          type: true,
        },
      });

      return resources.map((resource) => ({
        id: resource.id,
        name: resource.name,
        type: resource.type,
      }));
    },
  );

  getBatchBusinessCategories = dbHandler(
    async (businessIds: string[]): Promise<any> => {
      const categories = await this.prisma.resourceCategory.findMany({
        where: {
          businessId: { in: businessIds },
        },
        select: {
          id: true,
          name: true,
          businessId: true,
        },
      });
      console.log(
        "Fetched Categories for Businesses:",
        categories.length,
        "Categories:",
        categories,
      );

      return categories;
    },
  );

  getBatchBusinessLowestPrices = dbHandler(
    async (businessIds: string[]): Promise<Record<string, number | null>> => {
      const categories = await this.prisma.resourceCategory.findMany({
        where: {
          businessId: { in: businessIds },
          resources: { some: { status: "ACTIVE" } },
        },
        select: {
          businessId: true,
          price: true,
        },
      });

      const lowestPrices: Record<string, number | null> = {};

      for (const businessId of businessIds) {
        lowestPrices[businessId] = null;
      }

      for (const category of categories) {
        const price = category.price.toNumber();
        const currentLowest = lowestPrices[category.businessId];

        if (currentLowest === null || price < currentLowest) {
          lowestPrices[category.businessId] = price;
        }
      }

      return lowestPrices;
    },
  );

  async findByBusinessWithDetails(businessId: string) {
    return this.prisma.resourceCategory.findMany({
      where: { businessId },
      include: {
        images: {
          select: {
            id: true,
            url: true,
            isCover: true,
            order: true,
          },
          orderBy: { order: "asc" },
        },
        resources: {
          where: { status: "ACTIVE" },
          select: {
            id: true,
            name: true,
            type: true,
            floor: true,
            status: true,
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "asc" },
    });
  }

  async findByBusinessForDashboard(businessId: string) {
    return this.prisma.resourceCategory.findMany({
      where: { businessId },
      select: {
        id: true,
        name: true,
        description: true,
        price: true,
        currency: true,
        maxGuests: true,
        amenities: true,
        durationMinutes: true,
        specialization: true,
        resources: {
          where: { status: { not: "DELETED" } },
          select: {
            id: true,
            name: true,
            type: true,
            floor: true,
            status: true,
          },
        },
      },
    });
  }
}
export default new ResourceRepository();
