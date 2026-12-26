// EVERY PAGE OF THE APP. Five tabs on the phone: Today, Stocks, Ideas, Read
// and More. The wide-screen rail shows the same five and, under Ideas and
// Read, the pages that live inside them (`railOnly`), because it has the
// height for them; CSS alone decides which is seen, never a width check.
//
// Every address that has ever been a page still is one: /today opened the
// daily brief, which is now Ideas, and old links with ?view= or #… still land
// where they did.

import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import Home from '../screens2/Home'

export interface RouteDef {
  path: string
  /** which of the five tabs lights up on this page */
  key: 'today' | 'stocks' | 'ideas' | 'read' | 'more'
  label?: string
  /** shown on the wide-screen rail only, under its parent tab */
  railOnly?: true
  component: ComponentType<Record<string, never>> | LazyExoticComponent<ComponentType<Record<string, never>>> | ComponentType<{ sym: string }>
}

const Stocks = lazy(() => import('../screens2/Stocks'))
const Ideas = lazy(() => import('../screens2/Ideas'))

export const ROUTES: readonly RouteDef[] = [
  { path: '/', key: 'today', label: 'Today', component: Home },
  { path: '/stocks', key: 'stocks', label: 'Stocks', component: Stocks },
  { path: '/stocks/movers', key: 'stocks', component: lazy(() => import('../screens2/Movers')) },
  { path: '/stocks/sectors', key: 'stocks', component: lazy(() => import('../screens2/Sectors')) },
  { path: '/stock/:sym', key: 'stocks', component: lazy(() => import('../screens2/StockPage')) as RouteDef['component'] },
  { path: '/ideas', key: 'ideas', label: 'Ideas', component: Ideas },
  { path: '/today', key: 'ideas', component: Ideas },
  { path: '/board', key: 'ideas', component: lazy(() => import('../screens2/Board')) },
  { path: '/record', key: 'ideas', label: 'Results', railOnly: true, component: lazy(() => import('../screens2/Record')) },
  { path: '/analytics', key: 'ideas', label: 'Analytics', railOnly: true, component: lazy(() => import('../screens2/Analytics')) },
  { path: '/more/gates', key: 'ideas', component: lazy(() => import('../screens2/GatesLearning')) },
  { path: '/read', key: 'read', label: 'Read', component: lazy(() => import('../screens2/Read')) },
  { path: '/more/paper', key: 'read', label: 'Daily report', railOnly: true, component: lazy(() => import('../screens2/Paper2')) },
  { path: '/intel', key: 'read', label: 'News', railOnly: true, component: lazy(() => import('../screens2/Intel')) },
  { path: '/more/street', key: 'read', label: 'YouTube & social', railOnly: true, component: lazy(() => import('../screens2/Street2')) },
  { path: '/more/research', key: 'read', label: 'Research', railOnly: true, component: lazy(() => import('../screens2/Research2')) },
  { path: '/more/calendar', key: 'read', label: 'Calendar', railOnly: true, component: lazy(() => import('../screens2/Calendar2')) },
  { path: '/more', key: 'more', label: 'More', component: lazy(() => import('../screens2/More')) },
  { path: '/settings', key: 'more', component: lazy(() => import('../screens2/Settings')) },
] as const

export const NAV_ROUTES = ROUTES.filter(r => r.label)
