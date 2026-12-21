import * as L from 'leaflet'
import leafletStyle from 'leaflet/dist/leaflet.css?inline'
import type { Feature, Polygon, Position } from 'geojson'
import { lookup, lookupLink, parseLink, statesSource, suggest } from 'precinct-lookup'
import type { Found, Shapes, Source } from 'precinct-lookup'

export * from './disclaimer.ts'
export type Env = Pick<typeof globalThis, 'document' | 'fetch'>
import { HOME, STATES, folder } from './states.ts'

// Every link names its state, as ca-41-44007, though a link without one still opens a home-state precinct.
const linkTo = ({ county, number }: Pick<Found, 'county' | 'number'>) => `${county.includes('-') ? county : `${HOME}-${county}`}-${number}`

const NO_SHAPES: Shapes = { type: 'FeatureCollection', features: [] }
const TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'
const ATTRIBUTION = 'Esri, HERE, Garmin, USGS, Intermap, INCREMENT P, NRCan, Esri Japan, METI, Esri China (Hong Kong), ' +
  'Esri Korea, Esri (Thailand), NGCC, &copy; OpenStreetMap contributors, and the GIS User Community'
const DEEPEST = 19
const MOST_SUGGESTIONS = 8
const DEEPEST_START = 18
const PRECINCT = { color: '#000', weight: 1, fill: false, interactive: false }
const VEIL = { stroke: false, fillColor: '#808080', fillOpacity: 1, interactive: false }
const FADE = { stroke: false, fillColor: '#fff', fillOpacity: 0.4, interactive: false }
const BOOST = { stroke: false, fillColor: '#f00', fillOpacity: 0.5, interactive: false }
const WIDE = 1// screens past each edge that the shapes are drawn, so a drag doesn't uncover the map
const CAPITOL: L.LatLngTuple = [38.5767, -121.4934]
const CAPITOL_ZOOM = 16
const WORLD: Position[] = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]

// Esri's street map, opening on the State Capitol, with the veil, the fade, the boost and the outline over it.
function precinctMap (element: HTMLElement): [L.Map, L.TileLayer] {
  const map = L.map(element, { maxZoom: DEEPEST, center: CAPITOL, zoom: CAPITOL_ZOOM })
  map.zoomControl.setPosition('bottomright')
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a> | Powered by <a href="https://www.esri.com">Esri</a>')
  const tiles = L.tileLayer(TILES, { maxZoom: DEEPEST, attribution: ATTRIBUTION }).addTo(map)
  map.createPane('veil').style.zIndex = '390'
  map.createPane('fade').style.zIndex = '395'
  map.createPane('boost').style.zIndex = '396'
  return [map, tiles]
}

export function start ({ document, fetch }: Env = globalThis): void {
  document.head.append(Object.assign(document.createElement('style'), { textContent: leafletStyle }))
  const form = document.querySelector('form')!
  const input = document.querySelector('input')!
  const list = document.querySelector<HTMLElement>('#suggestions')!
  const result = document.getElementById('result')!
  const apply = document.querySelector<HTMLButtonElement>('button[type=submit]')!
  const reset = document.querySelector<HTMLButtonElement>('button[type=reset]')!
  const copy = document.querySelector<HTMLAnchorElement>('#copy')!
  const copyLabel = copy.querySelector('span')!
  const print = document.querySelector<HTMLAnchorElement>('#print')!
  const map = document.querySelector<HTMLElement>('#map')!
  const countyData = document.querySelector<HTMLElement>('#county-data')!
  const disclaimer = document.querySelector<HTMLAnchorElement>('#disclaimer')!
  const addressLine = document.querySelector<HTMLElement>('#address-line')!
  const printNote = document.querySelector<HTMLElement>('#print-note')!
  const window = document.defaultView!
  const { history, location, navigator } = window
  let applied = ''
  let shownPrecinct = ''
  let latest = 0
  let latestTyped = 0
  let active = -1
  let outline: L.GeoJSON | undefined
  let veil: L.GeoJSON | undefined
  let fade: L.GeoJSON | undefined
  let boost: L.GeoJSON | undefined
  const renderers: Record<string, L.Renderer> = {}
  const drawIn = (pane: string) => {
    renderers[pane] ??= L.svg({ pane, padding: WIDE })
    return { pane, renderer: renderers[pane] }
  }
  const load = (path: string) => fetch(`${path}.json`).then((reply) => {
    if (!reply.ok) throw new Error(`${reply.status} ${path}`)
    return reply.json()
  })
  // Each file is fetched once, however many letters are typed; one that failed is tried again.
  const loaded = new Map<string, ReturnType<typeof load>>()
  const get = (path: string) => {
    const file = loaded.get(path) ?? load(path)
    loaded.set(path, file)
    file.catch(() => loaded.delete(path))
    return file
  }
  // A county with no shapes is not a failure.
  const getShapes = <T>(path: string, none: T): Promise<T> => fetch(`${path}.json`).then((reply) => reply.ok ? reply.json() : none)
  const stateSource = (state: string): Source => {
    const files = folder(state)
    return {
      // Another state's files missing leaves California's lookup working.
      index: () => state === HOME ? get(`${files}/index`) : get(`${files}/index`).catch(() => ({})),
      file: (county, zip) => get(`${files}/${county}/streets/${zip}`),
      mapIndex: (county) => getShapes(`${files}/${county}/shapes/index`, {}),
      maps: (county, zip) => getShapes(`${files}/${county}/shapes/${zip}`, NO_SHAPES).catch(() => NO_SHAPES)
    }
  }
  const source = statesSource(Object.fromEntries(STATES.map((state) => [state, stateSource(state)])), HOME)
  const [leaflet, tiles] = precinctMap(map)
  const clearHash = () => history.replaceState(null, '', location.pathname + location.search)
  const hideMap = () => {
    outline?.remove()
    veil?.remove()
    fade?.remove()
    boost?.remove()
    map.classList.remove('precinct')
    map.ariaLabel = 'Map of the California State Capitol'
    countyData.hidden = true
    copy.hidden = true
    print.hidden = true
  }
  const showCountyData = (found: Found) => {
    shownPrecinct = linkTo(found)
    disclaimer.href = `disclaimer.html#${shownPrecinct}`
    countyData.hidden = false
  }
  // On screen the map opens one step out from a snug fit, so the precinct has room around it; a print stays snug.
  const fit = () => {
    leaflet.invalidateSize()
    const bounds = outline!.getBounds()
    const snug = Math.min(leaflet.getBoundsZoom(bounds, false, L.point(32, 32)), DEEPEST_START)
    const roomy = document.documentElement.classList.contains('printing') ? 0 : 1
    leaflet.setView(bounds.getCenter(), snug - roomy, { animate: false })
  }
  const showMap = async ({ county, number, zip, other }: Found, run: number) => {
    const shapes = (await source.maps(county, zip)).features.filter(({ id }) => id === number || id === other)
    if (run !== latest || !shapes.length) return
    map.classList.add('precinct')
    map.ariaLabel = other ? `Map of precincts ${number} and ${other}` : `Map of precinct ${number}`
    // Everything but the precinct turns a lighter gray, so the precinct keeps its color and contrast.
    const outside: Feature<Polygon> = { ...shapes[0], geometry: { type: 'Polygon', coordinates: [WORLD, ...shapes.flatMap((shape) => shape.geometry.coordinates)] } }
    const inside: Shapes = { type: 'FeatureCollection', features: shapes }
    veil = L.geoJSON(outside, { style: VEIL, ...drawIn('veil') }).addTo(leaflet)
    fade = L.geoJSON(outside, { style: FADE, ...drawIn('fade') }).addTo(leaflet)
    boost = L.geoJSON(inside, { style: BOOST, ...drawIn('boost') }).addTo(leaflet)
    outline = L.geoJSON(inside, { style: PRECINCT, ...drawIn('overlayPane') }).addTo(leaflet)
    fit()
    copy.href = `${location.pathname}#${linkTo({ county, number })}`
    copyLabel.textContent = 'Copy link'
    copy.hidden = Boolean(other)// a link names one precinct, so it would drop the other
    print.hidden = false
  }
  const options = () => [...list.querySelectorAll<HTMLElement>('[role=option]')]
  const setActive = (index: number) => {
    active = index
    options().forEach((option, i) => { option.ariaSelected = String(i === index) })
    if (index < 0) input.removeAttribute('aria-activedescendant')
    else input.setAttribute('aria-activedescendant', options()[index].id)
  }
  const showSuggestions = (addresses: string[]) => {
    list.replaceChildren(...addresses.map((address, i) => {
      const option = Object.assign(document.createElement('li'), { id: `suggestion-${i}`, textContent: address })
      option.setAttribute('role', 'option')
      return option
    }))
    list.hidden = !addresses.length
    input.setAttribute('aria-expanded', String(!list.hidden))
    setActive(-1)
  }
  const hideSuggestions = () => {
    latestTyped++
    showSuggestions([])
  }
  const suggestStreets = async () => {
    const run = ++latestTyped
    const addresses = await suggest(input.value, source).catch(() => [])
    if (run === latestTyped) showSuggestions(addresses.slice(0, MOST_SUGGESTIONS))
  }
  const choose = (option: HTMLElement) => {
    input.value = option.textContent!
    form.requestSubmit()
  }
  list.addEventListener('mousedown', (event) => { event.preventDefault() })// keeps the cursor in the box
  list.addEventListener('click', (event) => {
    const option = (event.target as HTMLElement).closest<HTMLElement>('[role=option]')
    if (option) choose(option)
  })
  input.addEventListener('blur', hideSuggestions)
  input.addEventListener('keydown', (event) => {
    if (list.hidden) return
    const count = options().length
    if (event.key === 'ArrowDown') setActive(active + 1 < count ? active + 1 : 0)
    else if (event.key === 'ArrowUp') setActive(active > 0 ? active - 1 : count - 1)
    else if (event.key === 'Escape') hideSuggestions()
    else if (event.key === 'Enter' && active >= 0) choose(options()[active])
    else return
    event.preventDefault()
  })
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    hideSuggestions()
    const run = ++latest
    const typed = input.value.trim()
    const link = parseLink(typed, HOME)
    result.textContent = ''
    hideMap()
    try {
      const answer = await (link ? lookupLink(link.county, link.number, source) : lookup(typed, source))
      if (run !== latest) return
      result.textContent = answer.text
      if (answer.found) {
        if (link) {
          input.value = `${link.county}-${link.number}`
          history.replaceState(null, '', `#${input.value}`)
        }
        applied = input.value.trim()
        apply.disabled = true
        showCountyData(answer.found)
        await showMap(answer.found, run)
      } else await suggestStreets()
    } catch {
      result.textContent = "Sorry, the street ranges couldn't be loaded. Please try again."
    }
    reset.hidden = false
  })
  input.addEventListener('input', () => {
    const typed = input.value.trim()
    apply.disabled = !typed || typed === applied
    // The URL only ever names a precinct, never an address.
    if (location.hash !== `#${typed}`) clearHash()
    suggestStreets()
  })
  form.addEventListener('reset', () => {
    latest++
    hideSuggestions()
    applied = ''
    apply.disabled = true
    result.textContent = ''
    reset.hidden = true
    hideMap()
    clearHash()
    input.focus()
  })
  copy.addEventListener('click', async (event) => {
    event.preventDefault()
    try {
      await navigator.clipboard.writeText(copy.href)
      copyLabel.textContent = 'Copied'
    } catch {
      copyLabel.textContent = 'Press and hold to copy'
    }
  })
  // A printout names the address as plain text, and says when, from where, and whose data it is.
  const notePrint = () => {
    addressLine.textContent = parseLink(applied, HOME) ? '' : applied
    printNote.textContent = `Printed ${new Date().toLocaleDateString('en-CA')} from ${location.host} · County data and disclaimer: ` +
      `${location.host}/disclaimer.html#${shownPrecinct} · Precincts change between elections; confirm with the county elections office.`
  }
  // The map draws for the size it has, so Print sizes it to the page, waits for its tiles, then prints.
  print.addEventListener('click', async (event) => {
    event.preventDefault()
    notePrint()
    document.documentElement.classList.add('printing')
    fit()
    if (tiles.isLoading()) await new Promise((resolve) => tiles.once('load', resolve))
    window.print()
  })
  // Printing from the browser's menu sizes the map to the page too, without waiting for tiles.
  window.addEventListener('beforeprint', () => {
    if (!map.classList.contains('precinct') || document.documentElement.classList.contains('printing')) return
    notePrint()
    document.documentElement.classList.add('printing')
    fit()
  })
  window.addEventListener('afterprint', () => {
    if (!document.documentElement.classList.contains('printing')) return
    document.documentElement.classList.remove('printing')
    fit()
  })
  const openHash = () => {
    const id = location.hash.slice(1)
    if (!parseLink(id, HOME)) return
    input.value = id
    form.requestSubmit()
  }
  window.addEventListener('hashchange', openHash)
  openHash()
}
