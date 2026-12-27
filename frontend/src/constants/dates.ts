import { startOfDay } from '@/utils/format'

export const PERIODS = { today: 'Today', week: 'Last 7 days', month: 'Last 30 days', all: 'Any date' }
export type Period = keyof typeof PERIODS

export const periodStart = (period: Period) => (period === 'all' ? undefined : startOfDay({ today: 0, week: 6, month: 29 }[period]))
