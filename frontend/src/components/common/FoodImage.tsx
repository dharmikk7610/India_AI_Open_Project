import {
  Beef, CakeSlice, Coffee, CookingPot, Croissant, CupSoda, Drumstick, EggFried, Fish, Hamburger, IceCreamCone, Pizza, Salad,
  Soup, UtensilsCrossed, Wheat, type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'

const KINDS: [RegExp, LucideIcon, string][] = [
  [/pizza|italian|pasta/, Pizza, 'bg-[#FCEDEA] text-[#B5432F]'],
  [/burger|sandwich|american/, Hamburger, 'bg-[#FDF0DF] text-[#A65300]'],
  [/coffee|tea|chai|cafe/, Coffee, 'bg-[#F1EAE2] text-[#6F4E37]'],
  [/chaas|lassi|juice|drink|soda|shake|beverage/, CupSoda, 'bg-[#E6F0F9] text-[#24598F]'],
  [/ice ?cream|kulfi/, IceCreamCone, 'bg-[#F3ECF7] text-[#74518C]'],
  [/cake|sweet|dessert|gulab|halwa/, CakeSlice, 'bg-[#F9EAF1] text-[#96436B]'],
  [/naan|roti|bread|paratha|kulcha/, Wheat, 'bg-[#FBF1D9] text-[#8A6100]'],
  [/bakery|croissant|puff/, Croissant, 'bg-[#FBF1D9] text-[#8A6100]'],
  [/chicken|tandoor|kebab|north indian|mughlai/, Drumstick, 'bg-[#FCEDEA] text-[#B5432F]'],
  [/fish|prawn|sushi|seafood/, Fish, 'bg-[#E6F0F9] text-[#24598F]'],
  [/mutton|lamb|beef|steak/, Beef, 'bg-[#FCEDEA] text-[#B5432F]'],
  [/egg|omelette/, EggFried, 'bg-[#FBF1D9] text-[#8A6100]'],
  [/salad|healthy|vegan|bowl/, Salad, 'bg-[#E9F3E6] text-[#3F7A35]'],
  [/dosa|idli|sambar|south indian|soup|noodle|chinese|ramen/, Soup, 'bg-[#E9F3E6] text-[#3F7A35]'],
  [/thali|dal|curry|paneer|biryani|rice|gujarati|punjabi|farsan|khaman/, CookingPot, 'bg-[#FDF0DF] text-[#A65300]'],
]

/** The owner's picture, or an icon for the kind of food. Never a stock photo standing in for the real dish. */
export function FoodImage({ src, name, hint = '', className }: { src: string | null; name: string; hint?: string; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  if (src && broken !== src) {
    return <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(src)} className={cn('object-cover', className)} />
  }
  const find = (text: string) => KINDS.find(([words]) => words.test(text.toLowerCase()))
  const [, Icon, tint] = find(name) ?? find(hint) ?? [null, UtensilsCrossed, 'bg-[#F1EAE2] text-[#7A6A5C]']
  return (
    <div aria-hidden className={cn('relative grid place-items-center overflow-hidden', tint, className)}>
      <Icon className="absolute -right-[8%] -bottom-[18%] h-[90%] w-auto opacity-10" strokeWidth={1.25} />
      <Icon className="h-2/5 max-h-14 w-auto" strokeWidth={1.5} />
    </div>
  )
}
