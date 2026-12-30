import { API_BASE_URL } from "@/lib/config";

export type DataSource = "yolo" | "simulated" | "manual" | "insufficient_data";
export type CongestionLevel = "Low" | "Medium" | "Heavy" | "Critical";
export type IntersectionStatus = "active" | "congested" | "maintenance";
export type UserRole = "Admin" | "Traffic Operator" | "Viewer";

export interface HealthCheckResponse {
  status: "healthy" | "degraded";
  project: string;
  environment: string;
  database: "connected" | "disconnected";
  simulation_mode: boolean;
  ai_detection_enabled: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  username: string;
  role: UserRole;
}

export interface CurrentUser {
  username: string;
  role: UserRole;
}

export interface IntersectionSummary {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  status: IntersectionStatus;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface TrafficLog {
  id: number;
  intersection_id: number;
  vehicle_count: number;
  density: number;
  density_percentage: number | null;
  queue_length_pixels: number | null;
  congestion_level: CongestionLevel;
  data_source: DataSource;
  is_simulated: boolean;
  timestamp: string;
}

export interface LaneData {
  lane_name: string;
  density: number;
  vehicle_count: number;
  waiting_time: number;
  historical_traffic: number;
  priority_score: number;
}

export interface SignalStateResponse {
  intersection_id: number;
  intersection_name: string;
  current_green_lane: string;
  green_time_seconds: number;
  lanes: LaneData[];
  override_active: boolean;
  override_vehicle_type: string | null;
  data_source: DataSource;
  is_simulated: boolean;
  recommendation_note: string;
}

export interface PreemptionStatus {
  intersection_id: number;
  vehicle_type: string;
  lane: string;
  timestamp: string;
  expires_at: string | null;
  triggered_by: string | null;
  is_simulated: boolean;
}

export interface GridNodeTelemetry {
  intersection_id: number;
  name: string;
  density_percentage: number;
  vehicle_count: number;
  congestion_level: CongestionLevel;
  status: IntersectionStatus;
  predicted_incoming_vehicles: number;
  has_recent_telemetry: boolean;
  data_source: DataSource;
  is_simulated: boolean;
}

export interface GridTelemetryResponse {
  nodes: GridNodeTelemetry[];
  network_congestion_index: number;
  active_preemption: PreemptionStatus | null;
  green_corridor_path: number[] | null;
  is_simulated: boolean;
}

export interface GreenCorridorRequest {
  start_intersection_id: number;
  end_intersection_id: number;
  vehicle_type: string;
}

export interface PreClearanceScheduleItem {
  intersection_id: number;
  estimated_arrival_seconds: number;
  pre_clearance_trigger_delay_seconds: number;
}

export interface GreenCorridorResponse {
  path: number[];
  total_travel_time_seconds: number;
  scheduled_pre_clearances: PreClearanceScheduleItem[];
  expires_at: string | null;
  is_simulated: boolean;
  note: string;
}

export interface AnalyticsDataPoint {
  time: string;
  label?: string;
  vehicle_count: number;
  density: number;
  type: "history" | "forecast";
}

export interface ForecastAnalyticsResponse {
  intersection_id: number;
  historical: AnalyticsDataPoint[];
  forecast: AnalyticsDataPoint[];
  combined: AnalyticsDataPoint[];
  methodology: string;
  data_source: DataSource;
  is_simulated: boolean;
  note: string | null;
}

export class ApiError extends Error {
  status: number;
  retryAfter?: number;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export async function parseApiError(response: Response): Promise<ApiError> {
  const retryHeader = response.headers.get("Retry-After");
  const retryAfter = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
  let message = `Request failed with status ${response.status}.`;

  try {
    const rawText = await response.text();
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText);
        if (typeof parsed?.detail === "string") {
          message = parsed.detail;
        } else if (Array.isArray(parsed?.detail) && parsed.detail[0]?.msg) {
          message = String(parsed.detail[0].msg);
        } else {
          message = rawText;
        }
      } catch {
        message = rawText;
      }
    }
  } catch {
    // keep status fallback message
  }

  return new ApiError(
    message,
    response.status,
    Number.isFinite(retryAfter) ? retryAfter : undefined
  );
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    throw await parseApiError(response);
  }

  return (await response.json()) as T;
}

export function getDataSourceLabel(source: DataSource, isSimulated: boolean): string {
  if (source === "insufficient_data") return "No Data";
  if (source === "yolo" && !isSimulated) return "YOLO";
  if (source === "manual") return "Manual";
  return "Simulated";
}

export const api = {
  health: () => apiFetch<HealthCheckResponse>("/api/v1/health"),
  login: (username: string, password: string) =>
    apiFetch<TokenResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  me: (token: string) => apiFetch<CurrentUser>("/api/v1/auth/me", {}, token),
  listIntersections: () => apiFetch<IntersectionSummary[]>("/api/v1/intersections"),
  intersectionLogs: (intersectionId: number, limit: number = 25) =>
    apiFetch<TrafficLog[]>(`/api/v1/intersections/${intersectionId}/logs?limit=${limit}`),
  gridTelemetry: () => apiFetch<GridTelemetryResponse>("/api/v1/network/grid-telemetry"),
  signalState: (intersectionId: number) =>
    apiFetch<SignalStateResponse>(`/api/v1/intersections/${intersectionId}/signal-state`),
  activateGreenCorridor: (payload: GreenCorridorRequest, token: string | null) =>
    apiFetch<GreenCorridorResponse>(
      "/api/v1/network/green-corridor",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      token
    ),
  forecast: (intersectionId: number) =>
    apiFetch<ForecastAnalyticsResponse>(`/api/v1/analytics/forecast/${intersectionId}`),
  uploadVideo: (intersectionId: number, formData: FormData, token: string | null) =>
    apiFetch<TrafficLog>(
      `/api/v1/intersections/${intersectionId}/process`,
      {
        method: "POST",
        body: formData,
      },
      token
    ),
};
