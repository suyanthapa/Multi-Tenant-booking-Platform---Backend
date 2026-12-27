import axios, { AxiosInstance } from "axios";
import { InternalServerError } from "../utils/errors";

interface ResourceInfo {
  exists: boolean;
  id: string;
  name: string;
  price: number;
  currency: string;
  businessId: string;
  description?: string | null;
  durationMinutes?: number | null;
  images?: Array<{
    url: string;
    isCover: boolean;
    order: number;
  }>;
}

interface ActiveResourceInfo {
  id: string;
  name: string;
  type: string;
}

class ResourceClient {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: `${process.env.RESOURCE_SERVICE_URL}/api/internal/resources`, // Internal route for business service
      timeout: 60000, // 60 seconds
      headers: { "x-internal-key": process.env.INTERNAL_SERVICE_SECRET }, // Secret header for service-to-service auth
    });
  }

  async validateResource(
    resourceId: string,
    ResourceName: string,
  ): Promise<ResourceInfo> {
    try {
      console.log("Validating resource ID:", resourceId);
      console.log(
        "Using RESOURCE_SERVICE_URL:",
        process.env.RESOURCE_SERVICE_URL,
      );
      const response = await this.client.post(`/${resourceId}/exists`, {
        name: ResourceName,
      });
      return response.data.resourceInfo;
    } catch (error: any) {
      //  logging can be added here
      console.log("Booking Service Rejected with:", error.response?.data);
      // If it's a timeout or 500, log it and throw an error so the user knows it's a system issue
      console.error(`[BookingClient Error]: ${error.message}`);
      throw new InternalServerError(
        "Unable to verify business identity at this time.",
      );
    }
  }

  async validateResourceCategory(
    categoryId: string,
  ): Promise<ResourceInfo> {
    try {
      const response = await this.client.get(`/categories/${categoryId}`);
      return response.data.category;
    } catch (error: any) {
      //  logging can be added here
      console.log("Booking Service Rejected with:", error.response?.data);
      // If it's a timeout or 500, log it and throw an error so the user knows it's a system issue
      console.error(`[BookingClient Error]: ${error.message}`);
      throw new InternalServerError(
        "Unable to verify business identity at this time.",
      );
    }
  }

  async getActiveResources(categoryId: string): Promise<ActiveResourceInfo[]> {
    try {
      const response = await this.client.post(
        `/categories/${categoryId}/active-resources`,
      );
      console.log("Active resources fetched:", response.data);
      return response.data.availableResourcesInfo;
    } catch (error: any) {
      //  logging can be added here
      console.log("Booking Service Rejected with:", error.response?.data);
      // If it's a timeout or 500, log it and throw an error so the user knows it's a system issue
      console.error(`[BookingClient Error]: ${error.message}`);
      throw new InternalServerError(
        "Unable to verify business identity at this time.",
      );
    }
  }

  async getActiveStaffForBusiness(
    businessId: string,
  ): Promise<ActiveResourceInfo[]> {
    try {
      const response = await this.client.get(
        `/businesses/${businessId}/active-staff`,
      );
      return response.data.data;
    } catch (error: any) {
      console.error(`[BookingClient Error]: ${error.message}`);
      throw new InternalServerError(
        "Unable to retrieve staff for this business at this time.",
      );
    }
  }
}

export default new ResourceClient();
