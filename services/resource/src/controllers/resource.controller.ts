import { Request, Response } from "express";
import resourceService from "../services/resource.service";
import { asyncHandler } from "../utils/asyncHandler";
import {
  UpdateResourceInput,
  BulkCreateResourceInput,
  BulkCreateStaffInput,
} from "../utils/validators";
import { ResourceType } from "@prisma/client";
import { ForbiddenError } from "../utils/errors";

class ResourceController {
  // Create resource
  createResource = asyncHandler(async (req: Request, res: Response) => {
    const data = req.body;
    console.log("Request body for creating resource:", data);
    const businessId = req.user?.businessId as string;
    data.businessId = businessId;

    const resource = await resourceService.createResource(data);

    res.status(201).json({
      success: true,
      data: resource,
    });
  });

  // Bulk create resources
  bulkCreateResources = asyncHandler(async (req: Request, res: Response) => {
    const data: BulkCreateResourceInput = req.body;

    const result = await resourceService.bulkCreateResources(data);

    res.status(201).json({
      success: true,
      data: result,
      message: `${result.count} resources created successfully`,
    });
  });

  // Bulk create staff resources
  bulkCreateStaff = asyncHandler(async (req: Request, res: Response) => {
    const data: BulkCreateStaffInput = req.body;
    const businessId = req.user?.businessId;

    if (!businessId) {
      throw new ForbiddenError("Vendor business not found");
    }

    const result = await resourceService.bulkCreateStaff(businessId, data);

    res.status(201).json({
      success: true,
      data: result,
      message: `${result.count} resources created successfully`,
    });
  });

  // Get all staff resources for the authenticated vendor
  getAllStaffs = asyncHandler(async (req: Request, res: Response) => {
    const businessId = req.user?.businessId;

    if (!businessId) {
      throw new ForbiddenError("Vendor business not found");
    }

    const staff = await resourceService.getAllStaffs(businessId);

    res.status(200).json({
      success: true,
      data: staff,
    });
  });

  // Get all  categories
  getAllResources = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as any;
    const page = parseInt(query.page) || 1;
    const limit = parseInt(query.limit) || 10;
    const businessId = query.businessId;
    const type = query.type as ResourceType | undefined;
    const status = query.status as string | undefined;
    const search = query.search;
    const minPrice = query.minPrice ? parseFloat(query.minPrice) : undefined;
    const maxPrice = query.maxPrice ? parseFloat(query.maxPrice) : undefined;

    const result = await resourceService.getAllResources({
      page,
      limit,
      businessId,
      type,
      status,
      search,
      minPrice,
      maxPrice,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  });

  // Get resource by ID
  getResourceById = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;

    const resource = await resourceService.getResourceById(id);

    res.status(200).json({
      success: true,
      data: resource,
    });
  });

  // Get resources by business
  getResourcesByBusiness = asyncHandler(async (req: Request, res: Response) => {
    const { businessId } = req.params;

    const resources = await resourceService.getResourcesByBusiness(businessId);

    res.status(200).json({
      success: true,
      data: resources,
    });
  });

  // Get resources by type
  getResourcesByType = asyncHandler(async (req: Request, res: Response) => {
    const { type } = req.params;
    console.log("Requested resource type:", type);

    const resources = await resourceService.getResourcesByType(
      type as ResourceType,
    );

    res.status(200).json({
      success: true,
      data: resources,
    });
  });

  // Update resource
  updateResource = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const data: UpdateResourceInput = req.body;

    const resource = await resourceService.updateResource(id, data);

    res.status(200).json({
      success: true,
      data: resource,
    });
  });

  // Delete resource
  deleteResource = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const businessId = req.user?.businessId as string;
    await resourceService.deleteResource(id, businessId);

    res.status(200).json({
      success: true,
      message: "Resource deleted successfully",
      data: null,
    });
  });

  // Toggle resource status
  toggleResourceStatus = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const userRole = req.user!.role;
    const resource = await resourceService.toggleResourceStatus(id, userRole);

    res.status(200).json({
      success: true,
      data: resource,
    });
  });

  // Get resource stats
  getResourceStats = asyncHandler(async (req: Request, res: Response) => {
    const { businessId } = req.params;

    const stats = await resourceService.getResourceStats(businessId);

    res.status(200).json({
      success: true,
      data: stats,
    });
  });

  // Create Resource Category
  createResourceCategory = asyncHandler(async (req: Request, res: Response) => {
    const data = req.body;
    const businessId = req.user?.businessId as string;

    const category = await resourceService.createCategory({
      ...data,
      businessId,
    });

    res.status(201).json({
      success: true,
      data: category,
    });
  });

  // Get all resources categories
  getAllResourceCategories = asyncHandler(
    async (req: Request, res: Response) => {
      const query = req.query as any;
      const page = parseInt(query.page) || 1;
      const limit = parseInt(query.limit) || 10;
      const businessId = query.businessId;
      const search = query.search;

      const result = await resourceService.getAllResourceCategories({
        page,
        limit,
        businessId,
        search,
      });

      res.status(200).json({
        success: true,
        data: result,
      });
    },
  );
}

export default new ResourceController();
