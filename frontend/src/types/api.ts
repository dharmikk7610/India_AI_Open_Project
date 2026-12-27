/** Data exactly as the Spring Boot API sends it. Field names follow the wire format. */

export type Role = 'CUSTOMER' | 'RESTAURANT' | 'RIDER' | 'ADMIN'
export type OrderStatus = 'PLACED' | 'ACCEPTED' | 'READY' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED'
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUND_PENDING'
export type DispatchStatus = 'NONE' | 'SEARCHING' | 'ASSIGNED' | 'FAILED'
export type AvailabilityStatus = 'ONLINE' | 'OFFLINE' | 'ON_BREAK'
export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED'

export interface ApiErrorBody {
  timestamp: string
  status: number
  error: string
  message: string
  path: string
  details: string[]
}

// ---- auth

export interface TokenResponse {
  id: string | null
  role: Role
  token: string
  expires_in_seconds: number
}

export interface RegisterRequest {
  email: string
  password: string
  role: Exclude<Role, 'ADMIN'>
  name: string
  lat?: number
  lng?: number
}

export interface Profile {
  id: string | null
  role: Role
  name: string
  email: string
}

// ---- restaurants

export interface Restaurant {
  id: string
  name: string
  lat: number
  lng: number
  avg_prep_minutes: number
  description: string
  cuisine: string
  address: string
  image_url: string | null
  open: boolean
  rating: number | null
  rating_count: number
  menu_item_count: number
  distance_meters: number | null
  delivery_minutes: number | null
}

export interface RestaurantUpdate {
  name: string
  description: string
  cuisine: string
  address: string
  image_url: string | null
  lat: number
  lng: number
  avg_prep_minutes: number
  open: boolean
}

export interface MenuItem {
  id: string
  restaurant_id: string
  category: string
  name: string
  description: string
  price: number
  vegetarian: boolean
  image_url: string | null
  available: boolean
}

export type MenuItemInput = Omit<MenuItem, 'id' | 'restaurant_id'>

export interface PopularDish {
  item: MenuItem
  restaurant_name: string
  ordered: number
}

export interface RestaurantStats {
  pending: number
  preparing: number
  ready: number
  out_for_delivery: number
  orders: number
  completed: number
  cancelled: number
  revenue: number
}

// ---- orders

export interface CreateOrderRequest {
  restaurant_id: string
  items: { menu_item_id: string; quantity: number }[]
  delivery_lat: number
  delivery_lng: number
  delivery_address: string
}

export interface OrderListItem {
  id: string
  status: OrderStatus
  total: number
  payment_status: PaymentStatus | null
  dispatch_status: DispatchStatus
  customer_id: string
  customer_name: string
  restaurant_id: string
  restaurant_name: string
  restaurant_lat: number
  restaurant_lng: number
  rider_id: string | null
  rider_name: string | null
  delivery_lat: number
  delivery_lng: number
  delivery_address: string | null
  items: string | null
  created_at: string
  ready_at: string | null
  updated_at: string
}

export interface OrderPage {
  orders: OrderListItem[]
  total: number
  page: number
  size: number
}

export interface OrderHistoryEntry {
  from: OrderStatus | null
  to: OrderStatus
  actor_role: string
  reason: string | null
  at: string
}

export interface Order {
  id: string
  status: OrderStatus
  total: number
  customer_id: string
  restaurant_id: string
  rider_id: string | null
  payment_status: PaymentStatus | null
  dispatch_status: DispatchStatus
  delivery_lat: number
  delivery_lng: number
  items: { name: string; quantity: number; unit_price: number }[]
  history: OrderHistoryEntry[]
  created_at: string
  updated_at: string
  restaurant_name: string
  restaurant_lat: number
  restaurant_lng: number
  customer_name: string
  rider_name: string | null
  delivery_address: string | null
  rating: number | null
}

// ---- riders

export interface Rider {
  id: string
  name: string
  capacity: number
  active_load: number
  availability_status: AvailabilityStatus
  lat: number | null
  lng: number | null
  last_ping_at: string | null
  delivered_since: number
  delivered: number
  offers: number
  accepted: number
}

export interface OfferDetails {
  offer_id: string
  order_id: string
  expires_in_ms: number
  distance_meters: number | null
  restaurant_name: string
  restaurant_address: string
  restaurant_lat: number
  restaurant_lng: number
  delivery_lat: number
  delivery_lng: number
  delivery_address: string | null
  items: string | null
}

export interface AcceptedOffer {
  offer_id: string
  order_id: string
  assignment_id: string
  status: 'ACCEPTED'
}

export interface LocationPing {
  lat: number
  lng: number
  heading?: number
  speed?: number
}

// ---- tracking (this payload is camelCase on the wire)

export interface TrackingView {
  orderId: string
  riderId: string | null
  lat: number | null
  lng: number | null
  etaMinutes: number | null
  status: OrderStatus
  locationAt: string | null
}

// ---- support

export type DelayReason =
  | 'RESTAURANT_PREPARATION_DELAY' | 'RIDER_UNAVAILABLE' | 'RIDER_ACCEPTANCE_TIMEOUT' | 'TRAFFIC_DELAY'
  | 'LOCATION_STALE' | 'PAYMENT_DELAY' | 'UNKNOWN'

export interface Delay {
  delayed: boolean
  reason: DelayReason
  evidence: string[]
  confidence: number
}

export interface SupportAnswer {
  order_id: string
  answer: string
  source: 'AI' | 'FALLBACK'
  tools_used: string[]
  facts: {
    status: OrderStatus
    eta_minutes: number | null
    rider_lat: number | null
    rider_lng: number | null
    delay: Delay
  }
}

export interface Notification {
  id: string
  order_id: string | null
  message: string
  created_at: string
}

// ---- admin

export interface Overview {
  orders: number
  completed: number
  cancelled: number
  revenue: number
  average_dispatch_ms: number | null
  active_deliveries: number
  awaiting_dispatch: number
  failed_assignments: number
  available_riders: number
  busy_riders: number
  on_break_riders: number
  offline_riders: number
}

export interface Analytics {
  orders_per_hour: { hour: string; orders: number; delivered: number }[]
  dispatch_latency: { hour: string; p50_ms: number; p95_ms: number }[]
  used_capacity: number
  online_capacity: number
  delays: { sampled: number; reasons: Record<string, number> }
  daily_revenue: { day: string; revenue: number; orders: number }[]
}

export interface Latency {
  samples: number
  p50: number | null
  p95: number | null
  p99: number | null
  max: number | null
}

export interface DispatchMetrics {
  window_minutes: number
  ready_to_first_offer: Latency
  ready_to_assigned: Latency
  ready_orders: Record<string, number>
  offers: Record<string, number>
}

export interface Invariants {
  orders_with_two_riders: number
  riders_over_capacity: number
  riders_with_wrong_load: number
}

export interface OrderDispatch {
  tracking: TrackingView
  offers: {
    id: string
    rider_id: string
    rider_name: string
    status: OfferStatus
    distance_meters: number | null
    created_at: string
    expires_at: string
    responded_at: string | null
  }[]
  attempts: { outcome: 'OFFERED' | 'NO_RIDER' | 'EXHAUSTED'; radius_meters: number; candidates: number; created_at: string }[]
}

export interface RiderPerformance {
  rider_id: string
  name: string
  offers: number
  accepted: number
  rejected: number
  expired: number
  delivered: number
  average_delivery_minutes: number | null
}

export interface AdminRestaurant {
  id: string
  name: string
  cuisine: string
  address: string
  open: boolean
  rating: number | null
  menu_items: number
  open_orders: number
  orders: number
  revenue: number
}
