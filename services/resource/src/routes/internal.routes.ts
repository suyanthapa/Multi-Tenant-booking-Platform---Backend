import { Router } from "express";
import { internalAuthMiddleware } from "../middlewares/internalAuthMiddleware";
import ResourceInternalController from "../controllers/internal/resource.internal";

const internalRoutes = Router();

internalRoutes.get(
  "/categories/:categoryId",
  internalAuthMiddleware,
  ResourceInternalController.getCategoryById,
);

// routes/internal.routes.ts
internalRoutes.post(
  "/categories/:categoryId/exists",
  internalAuthMiddleware, // Only other microservices CAN call this
  ResourceInternalController.checkExists,
);

internalRoutes.post(
  "/categories/:categoryId/active-resources",
  internalAuthMiddleware,
  ResourceInternalController.activeResourcesInCategory,
);

internalRoutes.post(
  "/batch-active-categories",
  internalAuthMiddleware,
  ResourceInternalController.getBatchBusinessCategories,
);

internalRoutes.post(
  "/batch-business-lowest-prices",
  internalAuthMiddleware,
  ResourceInternalController.getBatchBusinessLowestPrices,
);

internalRoutes.get(
  "/businesses/:businessId/categories",
  internalAuthMiddleware, // Only other microservices CAN call this
  ResourceInternalController.getCategoriesForBusiness,
);

internalRoutes.get(
  "/businesses/:businessId/active-staff",
  internalAuthMiddleware,
  ResourceInternalController.getActiveStaffForBusiness,
);

internalRoutes.get(
  "/businesses/:businessId/dashboard-resources",
  internalAuthMiddleware,
  ResourceInternalController.getDashboardResources,
);

export default internalRoutes;
