import { lazy, Suspense, type ComponentType } from 'react'
import { Route, Routes } from 'react-router-dom'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { HomeRedirect, PublicOnly, RequireRole } from './guards'

/** Each page is its own download, so a customer never loads the admin dashboard. */
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(async () => ({ default: (await load())[name] }))

const LoginPage = page(() => import('@/pages/auth/LoginPage'), 'LoginPage')
const RegisterPage = page(() => import('@/pages/auth/RegisterPage'), 'RegisterPage')

const CustomerLayout = page(() => import('@/components/layout/CustomerLayout'), 'CustomerLayout')
const CustomerDashboard = page(() => import('@/pages/customer/CustomerDashboard'), 'CustomerDashboard')
const RestaurantsPage = page(() => import('@/pages/customer/RestaurantsPage'), 'RestaurantsPage')
const RestaurantPage = page(() => import('@/pages/customer/RestaurantPage'), 'RestaurantPage')
const CartPage = page(() => import('@/pages/customer/CartPage'), 'CartPage')
const CheckoutPage = page(() => import('@/pages/customer/CheckoutPage'), 'CheckoutPage')
const CustomerOrdersPage = page(() => import('@/pages/customer/CustomerOrdersPage'), 'CustomerOrdersPage')
const CustomerOrderPage = page(() => import('@/pages/customer/CustomerOrderPage'), 'CustomerOrderPage')
const TrackOrderPage = page(() => import('@/pages/customer/TrackOrderPage'), 'TrackOrderPage')
const CustomerProfilePage = page(() => import('@/pages/customer/CustomerProfilePage'), 'CustomerProfilePage')

const RestaurantLayout = page(() => import('@/components/layout/RestaurantLayout'), 'RestaurantLayout')
const RestaurantDashboard = page(() => import('@/pages/restaurant/RestaurantDashboard'), 'RestaurantDashboard')
const RestaurantOrdersPage = page(() => import('@/pages/restaurant/RestaurantOrdersPage'), 'RestaurantOrdersPage')
const RestaurantOrderPage = page(() => import('@/pages/restaurant/RestaurantOrderPage'), 'RestaurantOrderPage')
const MenuPage = page(() => import('@/pages/restaurant/MenuPage'), 'MenuPage')
const RestaurantProfilePage = page(() => import('@/pages/restaurant/RestaurantProfilePage'), 'RestaurantProfilePage')

const RiderLayout = page(() => import('@/components/layout/RiderLayout'), 'RiderLayout')
const RiderDashboard = page(() => import('@/pages/rider/RiderDashboard'), 'RiderDashboard')
const OffersPage = page(() => import('@/pages/rider/OffersPage'), 'OffersPage')
const DeliveriesPage = page(() => import('@/pages/rider/DeliveriesPage'), 'DeliveriesPage')
const DeliveryPage = page(() => import('@/pages/rider/DeliveryPage'), 'DeliveryPage')
const RiderProfilePage = page(() => import('@/pages/rider/RiderProfilePage'), 'RiderProfilePage')

const AdminLayout = page(() => import('@/components/layout/AdminLayout'), 'AdminLayout')
const AdminDashboard = page(() => import('@/pages/admin/AdminDashboard'), 'AdminDashboard')
const AdminOrdersPage = page(() => import('@/pages/admin/AdminOrdersPage'), 'AdminOrdersPage')
const AdminRidersPage = page(() => import('@/pages/admin/AdminRidersPage'), 'AdminRidersPage')
const AdminRestaurantsPage = page(() => import('@/pages/admin/AdminRestaurantsPage'), 'AdminRestaurantsPage')
const DispatchPage = page(() => import('@/pages/admin/DispatchPage'), 'DispatchPage')
const AnalyticsPage = page(() => import('@/pages/admin/AnalyticsPage'), 'AnalyticsPage')
const AdminSupportPage = page(() => import('@/pages/admin/AdminSupportPage'), 'AdminSupportPage')

export function AppRoutes() {
  return (
    <Suspense fallback={<p role="status" className="grid min-h-dvh place-items-center text-muted-foreground">Loading…</p>}>
      <Routes>
        <Route index element={<HomeRedirect />} />
        <Route element={<PublicOnly />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
        </Route>

        <Route path="customer" element={<RequireRole role="CUSTOMER" />}>
          <Route element={<CustomerLayout />}>
            <Route path="dashboard" element={<CustomerDashboard />} />
            <Route path="restaurants" element={<RestaurantsPage />} />
            <Route path="restaurants/:id" element={<RestaurantPage />} />
            <Route path="cart" element={<CartPage />} />
            <Route path="checkout" element={<CheckoutPage />} />
            <Route path="orders" element={<CustomerOrdersPage />} />
            <Route path="orders/:id" element={<CustomerOrderPage />} />
            <Route path="orders/:id/track" element={<TrackOrderPage />} />
            <Route path="profile" element={<CustomerProfilePage />} />
          </Route>
        </Route>

        <Route path="restaurant" element={<RequireRole role="RESTAURANT" />}>
          <Route element={<RestaurantLayout />}>
            <Route path="dashboard" element={<RestaurantDashboard />} />
            <Route path="orders" element={<RestaurantOrdersPage />} />
            <Route path="orders/:id" element={<RestaurantOrderPage />} />
            <Route path="menu" element={<MenuPage />} />
            <Route path="profile" element={<RestaurantProfilePage />} />
          </Route>
        </Route>

        <Route path="rider" element={<RequireRole role="RIDER" />}>
          <Route element={<RiderLayout />}>
            <Route path="dashboard" element={<RiderDashboard />} />
            <Route path="offers" element={<OffersPage />} />
            <Route path="deliveries" element={<DeliveriesPage />} />
            <Route path="deliveries/:id" element={<DeliveryPage />} />
            <Route path="profile" element={<RiderProfilePage />} />
          </Route>
        </Route>

        <Route path="admin" element={<RequireRole role="ADMIN" />}>
          <Route element={<AdminLayout />}>
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="orders" element={<AdminOrdersPage />} />
            <Route path="riders" element={<AdminRidersPage />} />
            <Route path="restaurants" element={<AdminRestaurantsPage />} />
            <Route path="dispatch" element={<DispatchPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="support" element={<AdminSupportPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}
