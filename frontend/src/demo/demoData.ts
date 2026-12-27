import type { MenuItemInput } from '@/types/api'

/** Content for demo restaurants. It is sent to the backend through the normal API and never shown from here directly. */
const dish = (category: string, name: string, price: number, vegetarian: boolean, description: string): MenuItemInput =>
  ({ category, name, price, vegetarian, description, image_url: null, available: true })

export const DEMO_RESTAURANTS = [
  {
    name: 'Demo: Sabarmati Thali House', cuisine: 'Gujarati', description: 'Home-style thalis and farsan.', address: 'Ashram Road', avg_prep_minutes: 15,
    menu: [
      dish('Thali', 'Gujarati Thali', 260, true, 'Two shaak, dal, kadhi, rotli, rice and a sweet'),
      dish('Thali', 'Mini Thali', 160, true, 'One shaak, dal, rotli and rice'),
      dish('Farsan', 'Khaman', 80, true, 'Steamed gram flour cake with green chutney'),
      dish('Drinks', 'Masala Chaas', 40, true, 'Spiced buttermilk'),
    ],
  },
  {
    name: 'Demo: Tandoor Junction', cuisine: 'North Indian', description: 'Tandoor breads and slow-cooked curries.', address: 'CG Road', avg_prep_minutes: 20,
    menu: [
      dish('Starters', 'Paneer Tikka', 240, true, 'Char-grilled paneer with mint chutney'),
      dish('Starters', 'Chicken Seekh Kebab', 290, false, 'Minced chicken skewers'),
      dish('Mains', 'Dal Makhani', 220, true, 'Black lentils simmered overnight'),
      dish('Mains', 'Butter Chicken', 340, false, 'Tandoori chicken in tomato gravy'),
      dish('Breads', 'Garlic Naan', 60, true, 'From the tandoor'),
    ],
  },
  {
    name: 'Demo: Dosa Corner', cuisine: 'South Indian', description: 'Crisp dosas and filter coffee.', address: 'Law Garden', avg_prep_minutes: 12,
    menu: [
      dish('Dosa', 'Masala Dosa', 130, true, 'Potato filling, sambar and coconut chutney'),
      dish('Dosa', 'Mysore Dosa', 150, true, 'With spicy red chutney'),
      dish('Idli', 'Idli Sambar', 90, true, 'Three steamed idlis'),
      dish('Drinks', 'Filter Coffee', 50, true, 'Freshly brewed'),
    ],
  },
]
