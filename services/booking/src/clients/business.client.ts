import axios, { AxiosInstance } from "axios";
import {
  AuthenticationError,
  InternalServerError,
  NotFoundError,
} from "../utils/errors";

export interface BusinessAddress {
  city?: string;
  state?: string;
  country?: string;
  timezone?: string;
  [key: string]: unknown;
}

interface BusinessInfo {
  businessId: string;
  vendorId: string;
  businessName: string;
  description?: string | null;
  type: "HOTEL" | "CLINIC" | "SALON";
  status: string;
  address?: BusinessAddress | null;
  businessSettings?: {
    openingHours?: Partial<
      Record<
        | "monday"
        | "tuesday"
        | "wednesday"
        | "thursday"
        | "friday"
        | "saturday"
        | "sunday",
        { open: string; close: string } | null
      >
    > | null;
    slotIntervalMinutes: number | null;
    checkInTime?: string | null;
    checkOutTime?: string | null;
    cancellationPolicy?: string | null;
  } | null;
  phone?: string | null;
  email?: string | null;
  images?: Array<{
    url: string;
    isCover: boolean;
    order: number;
  }>;
}

class BusinessClient {
  private client: AxiosInstance;

  constructor() {
    const businessServiceUrl = process.env.BUSINESS_SERVICE_URL;
    const internalServiceSecret = process.env.INTERNAL_SERVICE_SECRET;

    if (!businessServiceUrl || !internalServiceSecret) {
      throw new Error(
        "Business client is missing BUSINESS_SERVICE_URL or INTERNAL_SERVICE_SECRET",
      );
    }

    this.client = axios.create({
      baseURL: `${businessServiceUrl}/api/internal/businesses`,
      timeout: 60000, // 60 seconds
      headers: { "x-internal-key": internalServiceSecret },
    });
  }

  async validateBusiness(businessId: string): Promise<BusinessInfo> {
    try {
      console.log("Validating business ID:", businessId);
      console.log(
        "Using BUSINESS_SERVICE_URL:",
        process.env.BUSINESS_SERVICE_URL,
      );
      const response = await this.client.get(`/${businessId}/validate`);
      return response.data.businessInfo;
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const downstreamMessage =
          error.response?.data?.message || error.response?.data?.error?.message;

        console.error("[BusinessClient Error]", {
          method: "GET",
          url: error.config?.url,
          status,
          message: downstreamMessage || error.message,
        });

        if (status === 401 || status === 403) {
          throw new AuthenticationError(
            "Booking service is not authorized to contact Business service.",
          );
        }

        if (status === 404) {
          throw new NotFoundError("Business does not exist");
        }
      } else {
        console.error("[BusinessClient Error]", error);
      }

      throw new InternalServerError(
        "Unable to verify business identity at this time.",
      );
    }
  }
}

export default new BusinessClient();
