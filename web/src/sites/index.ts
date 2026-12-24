import { workflows } from './workflows'
import { scienceFair } from './science-fair'
import { city, clinic, library } from './civic'
import { schedule, store, volunteer } from './community'
import { market, orchard, repairCafe, trails, transit } from './neighborhood'
import { ceramics, radio } from './baselines'

export const originalSites = Object.freeze([
  scienceFair, library, city, clinic, store, schedule, volunteer,
  trails, market, transit, repairCafe, orchard, radio, ceramics,
])

export const developmentSites = Object.freeze([...originalSites, ...workflows])

export function lookupSite(id: string) {
  return developmentSites.find((site) => site.id === id)
}
