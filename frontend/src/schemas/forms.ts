import { z } from 'zod'

// Without this Zod tries out `new Function`, which the production security policy blocks and reports.
z.config({ jitless: true })

/** Mirrors the API's validation so mistakes show up early. The server still has the last word. */
const name = z.string().trim().min(1, 'Enter a name').max(120)
const imageUrl = z.string().trim().max(500).regex(/^https?:\/\/\S+$/, 'Enter a web address starting with http').or(z.literal(''))

export const loginSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
})
export type LoginForm = z.infer<typeof loginSchema>

export const registerSchema = z.object({
  role: z.enum(['CUSTOMER', 'RESTAURANT', 'RIDER']),
  name,
  email: z.email('Enter a valid email address').max(255),
  password: z.string().min(8, 'Use at least 8 characters').refine((p) => new TextEncoder().encode(p).length <= 72, 'This password is too long'),
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords do not match' })
export type RegisterForm = z.infer<typeof registerSchema>

export const profileSchema = z.object({ name })
export type ProfileForm = z.infer<typeof profileSchema>

export const deliverySchema = z.object({ address: z.string().trim().min(5, 'Enter the full address').max(300) })
export type DeliveryForm = z.infer<typeof deliverySchema>

export const menuItemSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(200),
  category: z.string().trim().min(1, 'Enter a category').max(60),
  description: z.string().trim().max(500),
  price: z.number('Enter a price').min(0.01, 'The price must be above zero').max(9_999_999)
    .refine((p) => Math.abs(p * 100 - Math.round(p * 100)) < 1e-6, 'Use at most two decimals'),
  vegetarian: z.boolean(),
  image_url: imageUrl,
  available: z.boolean(),
})
export type MenuItemForm = z.infer<typeof menuItemSchema>

export const restaurantSchema = z.object({
  name,
  cuisine: z.string().trim().max(60),
  description: z.string().trim().max(500),
  address: z.string().trim().max(300),
  image_url: imageUrl,
  avg_prep_minutes: z.number('Enter minutes').int('Use whole minutes').min(0).max(240),
  open: z.boolean(),
})
export type RestaurantForm = z.infer<typeof restaurantSchema>
