import {
  BarChart3, Bike, ClipboardList, Headset, LayoutDashboard, MapPinned, Package, Radio, ReceiptText, Store, User,
  UtensilsCrossed, type LucideIcon,
} from 'lucide-react'
import type { Role } from '@/types/api'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** Starts a titled group in the sidebar. */
  group?: string
}

export const HOME: Record<Role, string> = {
  CUSTOMER: '/customer/dashboard',
  RESTAURANT: '/restaurant/dashboard',
  RIDER: '/rider/dashboard',
  ADMIN: '/admin/dashboard',
}

/** Pages that use the whole window instead of the centred column. */
export const FULL_BLEED = ['/admin/dispatch']

export const NAVIGATION: Record<Role, NavItem[]> = {
  CUSTOMER: [
    { to: '/customer/dashboard', label: 'Home', icon: LayoutDashboard },
    { to: '/customer/restaurants', label: 'Restaurants', icon: UtensilsCrossed },
    { to: '/customer/orders', label: 'Orders', icon: ReceiptText },
    { to: '/customer/profile', label: 'Profile', icon: User },
  ],
  RESTAURANT: [
    { to: '/restaurant/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/restaurant/orders', label: 'Orders', icon: ClipboardList },
    { to: '/restaurant/menu', label: 'Menu', icon: UtensilsCrossed },
    { to: '/restaurant/profile', label: 'Profile', icon: Store },
  ],
  RIDER: [
    { to: '/rider/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/rider/offers', label: 'Offers', icon: Radio },
    { to: '/rider/deliveries', label: 'Deliveries', icon: Package },
    { to: '/rider/profile', label: 'Profile', icon: User },
  ],
  ADMIN: [
    { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard, group: 'Operate' },
    { to: '/admin/dispatch', label: 'Live dispatch', icon: MapPinned },
    { to: '/admin/orders', label: 'Orders', icon: ClipboardList },
    { to: '/admin/riders', label: 'Riders', icon: Bike, group: 'Network' },
    { to: '/admin/restaurants', label: 'Restaurants', icon: Store },
    { to: '/admin/analytics', label: 'Analytics', icon: BarChart3, group: 'Insight' },
    { to: '/admin/support', label: 'Support assistant', icon: Headset },
  ],
}
