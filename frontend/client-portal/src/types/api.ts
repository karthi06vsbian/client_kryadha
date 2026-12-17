export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface HealthStatusData {
  status: string;
  service: string;
  environment: string;
  apiPrefix: string;
  uptimeSeconds: number;
  timestamp: string;
}
