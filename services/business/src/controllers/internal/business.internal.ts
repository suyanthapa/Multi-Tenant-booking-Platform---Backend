import { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import businessRepository from "../../repositories/business.repository";
import { BusinessType } from "@prisma/client";
import businessService from "../../services/business.service";
import { successResponse } from "../../utils/response";

interface BusinessAddress {
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}
interface createBusinessData {
  ownerId: string;
  name: string;
  description: string;
  type: BusinessType;
  address: BusinessAddress;
  phone: string;
  email: string;
}
class BusinessInternalController {
  checkExists = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;

    const exists = await businessRepository.checkExists(id);

    // We return a simple flat object
    res.status(200).json({
      success: true,
      exists: exists,
    });
  });

  validateBusiness = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const business = await businessRepository.findByIdPublic(id);

    if (!business) {
      return res.status(404).json({
        success: false,
        message: "Business not found",
      });
    }
    res.status(200).json({
      success: true,
      businessInfo: {
        businessId: business.id,
        vendorId: business.ownerId,
        businessName: business.name,
        description: business.description,
        type: business.type,
        status: business.status,
        address: business.address,
        businessSettings: {
          openingHours: business.businessSettings?.openingHours ?? null,
          slotIntervalMinutes:
            business.businessSettings?.slotIntervalMinutes ?? null,
          checkInTime: business.businessSettings?.checkInTime ?? null,
          checkOutTime: business.businessSettings?.checkOutTime ?? null,
          cancellationPolicy:
            business.businessSettings?.cancellationPolicy ?? null,
        },
        phone: business.phone,
        email: business.email,
        images: business.businessImages,
      },
    });
  });

  validateBusinessByOwner = asyncHandler(
    async (req: Request, res: Response) => {
      const { userId } = req.params;

      const business = await businessRepository.findByOwner(userId);

      if (!business) {
        return res.status(404).json({
          success: false,
          message: "Business not found",
        });
      }
      res.status(200).json({
        success: true,
        businessInfo: {
          businessId: business.id,
          vendorId: business.ownerId,
          businessName: business.name,
          status: business.status,
        },
      });
    },
  );

  createBusiness = asyncHandler(async (req: Request, res: Response) => {
    const data: createBusinessData = req.body;
    console.log("Received create business request with data:", data);
    const business = await businessService.createBusiness(data);

    res.status(201).json({
      success: true,
      data: business,
    });
  });

  markEmailVerified = asyncHandler(async (req: Request, res: Response) => {
    const { userId, email } = req.body;
    console.log("Received request to mark email as verified for email:", email);
    await businessService.markEmailVerified(userId, email);
    res.status(200).json({
      success: true,
    });
  });

  // Public business details

  getPublicDetails = asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const data = await businessService.getPublicDetails(id);
    successResponse(res, data, "Business details fetched");
  });
}
export default new BusinessInternalController();
