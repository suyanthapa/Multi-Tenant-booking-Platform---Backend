import { Resource, ResourceCategory, ResourceType } from "@prisma/client";
import resourceRepository from "../repositories/resource.repository";
import { ForbiddenError, NotFoundError } from "../utils/errors";
import {
  UpdateResourceInput,
  BulkCreateResourceInput,
  BulkCreateStaffInput,
} from "../utils/validators";
import { CreateResourceDTO } from "../types/interfaces";

class ResourceService {
  async createResource(data: CreateResourceDTO): Promise<Resource> {
    return resourceRepository.create(data);
  }

  async bulkCreateResources(
    data: BulkCreateResourceInput,
  ): Promise<{ count: number }> {
    const { businessId, resources } = data;

    const resourcesWithBusinessId = resources.map((resource) => ({
      ...resource,
      businessId,
    }));

    const count = await resourceRepository.createMany(resourcesWithBusinessId);

    return { count };
  }

  async bulkCreateStaff(
    businessId: string,
    data: BulkCreateStaffInput,
  ): Promise<{ count: number }> {
    return this.bulkCreateResources({
      businessId,
      resources: data.resources.map(({ name }) => ({
        name,
        type: ResourceType.STAFF,
      })),
    });
  }

  async getResourceById(id: string): Promise<Resource> {
    const resource = await resourceRepository.findById(id);
    if (!resource) {
      throw new NotFoundError("Resource not found");
    }
    return resource;
  }

  async getAllResources(params: {
    page?: number;
    limit?: number;
    businessId?: string;
    type?: ResourceType;
    status?: string;
    search?: string;
    minPrice?: number;
    maxPrice?: number;
  }): Promise<{
    resources: Resource[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = params.page || 1;
    const limit = params.limit || 10;
    const skip = (page - 1) * limit;

    const where: any = {};

    if (params.businessId) {
      where.businessId = params.businessId;
    }

    if (params.type) {
      where.type = params.type;
    }

    if (params.status) {
      where.status = params.status.toUpperCase();
    }

    if (params.search) {
      where.OR = [
        { name: { contains: params.search, mode: "insensitive" } },
        {
          category: {
            description: { contains: params.search, mode: "insensitive" },
          },
        },
      ];
    }

    if (params.minPrice !== undefined || params.maxPrice !== undefined) {
      where.category = { price: {} };
      if (params.minPrice !== undefined) {
        where.category.price.gte = params.minPrice;
      }
      if (params.maxPrice !== undefined) {
        where.category.price.lte = params.maxPrice;
      }
    }

    const [resources, total] = await Promise.all([
      resourceRepository.findAllResources({
        skip,
        take: limit,
        where,
        orderBy: { createdAt: "desc" },
      }),
      resourceRepository.count(where),
    ]);

    return {
      resources,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getResourcesByBusiness(businessId: string): Promise<Resource[]> {
    return resourceRepository.findByBusiness(businessId);
  }

  async getAllStaffs(businessId: string): Promise<Resource[]> {
    return resourceRepository.findAllResources({
      where: { businessId, type: ResourceType.STAFF },
      orderBy: { createdAt: "desc" },
    });
  }

  async getActiveStaffForBusiness(
    businessId: string,
  ): Promise<Pick<Resource, "id" | "name" | "type">[]> {
    const resources = await resourceRepository.findAllResources({
      where: {
        businessId,
        type: ResourceType.STAFF,
        status: "ACTIVE",
      },
      orderBy: { createdAt: "asc" },
    });

    return resources.map(({ id, name, type }) => ({ id, name, type }));
  }

  async getResourcesByType(type: ResourceType): Promise<Resource[]> {
    return resourceRepository.findByType(type);
  }

  async updateResource(
    id: string,
    data: UpdateResourceInput,
  ): Promise<Resource> {
    // First verify resource exists
    await this.getResourceById(id);

    return resourceRepository.update(id, data);
  }

  async deleteResource(id: string, businessId: string): Promise<void> {
    // First verify resource exists
    const resource = await this.getResourceById(id);
    if (!resource) {
      throw new NotFoundError("Resource not found");
    }
    if (resource.businessId !== businessId) {
      throw new ForbiddenError(
        "You are not authorized to delete this resource",
      );
    }

    await resourceRepository.delete(id);
  }

  async toggleResourceStatus(id: string, userRole: string): Promise<Resource> {
    // First verify resource exists
    await this.getResourceById(id);

    return resourceRepository.toggleStatus(id, userRole);
  }

  async getResourceStats(businessId: string) {
    return resourceRepository.getStatsByBusiness(businessId);
  }

  //create resource category
  async createCategory(
    data: import("@prisma/client").Prisma.ResourceCategoryCreateInput,
  ) {
    return resourceRepository.createCategory(data);
  }

  //get all business categories-- admin side -needed pagination
  async getAllResourceCategories(params: {
    page?: number;
    limit?: number;
    businessId?: string;
    search?: string;
  }): Promise<{
    resources: ResourceCategory[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = params.page || 1;
    const limit = params.limit || 10;
    const skip = (page - 1) * limit;

    const where: any = {};

    if (params.businessId) {
      where.businessId = params.businessId;
    }
    console.log("Search BusinessId:", params.businessId);

    if (params.search) {
      where.OR = [
        { name: { contains: params.search, mode: "insensitive" } },
        { description: { contains: params.search, mode: "insensitive" } },
      ];
    }

    const [resources, total] = await Promise.all([
      resourceRepository.findAllCategories({
        skip,
        take: limit,
        where,
        orderBy: { createdAt: "desc" },
      }),
      resourceRepository.count(where),
    ]);

    return {
      resources,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  //get all my categories-- vendor side
  async getMyCategories(businessId: string): Promise<any> {
    const categories = await resourceRepository.findMyCategories(businessId);

    return categories;
  }

  //get category by ID
  async getCategoryById(id: string): Promise<ResourceCategory> {
    const category = await resourceRepository.findCategoryById(id);
    if (!category) {
      throw new NotFoundError("Category not found");
    }
    return category;
  }

  //update category
  async updateCategory(
    id: string,
    data: import("@prisma/client").Prisma.ResourceCategoryUpdateInput,
  ): Promise<ResourceCategory> {
    // First verify category exists
    await this.getCategoryById(id);

    return resourceRepository.updateCategory(id, data);
  }

  //delete category
  async deleteCategory(id: string, businessId: string): Promise<void> {
    // First verify category exists
    const category = await this.getCategoryById(id);
    if (!category) {
      throw new NotFoundError("Category not found");
    }
    if (category.businessId !== businessId) {
      throw new ForbiddenError(
        "You are not authorized to delete this category",
      );
    }

    await resourceRepository.deleteCategory(id);
  }

  // details of all categories with their resources for a given business, including availability info

  async getCategoriesForBusiness(businessId: string) {
    const categories =
      await resourceRepository.findByBusinessWithDetails(businessId);

    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      description: category.description,
      price: category.price,
      currency: category.currency,
      maxGuests: category.maxGuests,
      amenities: category.amenities,
      durationMinutes: category.durationMinutes,
      specialization: category.specialization,
      images: category.images,
      resources: category.resources.map((resource) => ({
        id: resource.id,
        name: resource.name,
        type: resource.type,
        floor: resource.floor,
        status: resource.status,
      })),
    }));
  }

  async getDashboardResources(businessId: string) {
    const categories =
      await resourceRepository.findByBusinessForDashboard(businessId);
    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      description: category.description,
      price: category.price,
      currency: category.currency,
      maxGuests: category.maxGuests,
      amenities: category.amenities,
      durationMinutes: category.durationMinutes,
      specialization: category.specialization,
      images: [],
      resources: category.resources,
    }));
  }
}

export default new ResourceService();
