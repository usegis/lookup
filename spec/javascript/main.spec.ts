// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { justBeforeEach } from 'penultimate'
import { start } from '../../src/main.ts'
import type { Index, Shapes, Streets } from 'precinct-lookup'

const drawn = vi.hoisted(() => ({ maps: 0, outlines: [] as unknown[], removed: 0, fitted: 0, loading: false, zoom: '', level: 0, center: [] as unknown }))
vi.mock('leaflet', () => {
  const layer = { addTo: () => layer, isLoading: () => drawn.loading, once: (_event: string, loaded: () => void) => { setTimeout(loaded) } }
  return {
    map: (_element: unknown, opening: { center: unknown, zoom: number }) => {
      drawn.maps++
      drawn.center = opening.center
      drawn.level = opening.zoom
      return {
        attributionControl: { setPrefix: () => {} },
        zoomControl: { setPosition: (corner: string) => { drawn.zoom = corner } },
        createPane: () => ({ style: {} }),
        invalidateSize: () => {},
        getBoundsZoom: () => 16,
        setView: (center: unknown, level: number) => { drawn.fitted++; drawn.center = center; drawn.level = level }
      }
    },
    point: (x: number, y: number) => ({ x, y }),
    tileLayer: () => layer,
    svg: () => ({}),
    geoJSON: (shape: unknown) => {
      drawn.outlines.push(shape)
      const outline = { addTo: () => outline, getBounds: () => ({ getCenter: () => 'the precinct' }), remove: () => { drawn.removed++ } }
      return outline
    }
  }
})

const SAN_JOSE: Streets = { 'BAMBI LN': [[2301, 2699, '430007904'], [2530, 2698, '430007904']] }

const NAMES: Record<string, string> = { 38: 'San Francisco County', 41: 'San Mateo County', 43: 'Santa Clara County' }
const indexOf = (paths: string[]): Index => Object.fromEntries(Object.keys(NAMES).map((county) => [county, {
  name: NAMES[county],
  zipcodes: paths.filter((path) => path.startsWith(`${county}/`)).map((path) => path.slice(3))
}]))
const shape = (id: string) => ({ type: 'Feature' as const, id, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [[[-121.8, 37.3], [-121.79, 37.3], [-121.79, 37.31], [-121.8, 37.3]]] } })
const SHAPES: Shapes = { type: 'FeatureCollection', features: [shape('7904'), shape('A101'), shape('10-0512'), shape('510100.01')] }
const settled = () => new Promise((resolve) => setTimeout(resolve, 0))
const INDEXES = ['counties/index.json', 'nv/counties/index.json', 'az/counties/index.json']

describe('the page before anything is typed', () => {
  beforeEach(() => {
    document.documentElement.innerHTML = readFileSync('public/index.html', 'utf8')
  })

  it('starts with Apply disabled', () => {
    expect(document.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(true)
  })

  it('starts with no reset', () => {
    expect(document.querySelector<HTMLButtonElement>('button[type=reset]')?.hidden).toBe(true)
  })

  it('has a (?) that opens what a precinct is', () => {
    expect(document.querySelector('#help')?.getAttribute('popovertarget')).toBe('precinct-help')
    expect(document.querySelector('#precinct-help')?.textContent).toContain('A precinct is a small area')
  })
})

describe('start', () => {
  let fetchFile: ReturnType<typeof vi.fn>
  let typed: string

  const reply = (body: unknown) => ({ ok: body !== null, status: body === null ? 404 : 200, json: async () => body })
  const result = () => document.getElementById('result')?.textContent
  const applyButton = () => document.querySelector<HTMLButtonElement>('button[type=submit]')!
  const resetButton = () => document.querySelector<HTMLButtonElement>('button[type=reset]')!
  const map = () => document.querySelector<HTMLElement>('#map')!
  const countyData = () => document.querySelector<HTMLElement>('#county-data')!
  const copy = () => document.querySelector<HTMLAnchorElement>('#copy')!
  const box = () => document.querySelector('input')!
  const retype = (text: string) => {
    document.querySelector('input')!.value = text
    document.querySelector('input')!.dispatchEvent(new Event('input'))
  }

  // Each test starts the page again on the same window, so its listeners go when the test ends.
  const listening: Array<[string, EventListenerOrEventListenerObject]> = []
  afterEach(() => {
    vi.restoreAllMocks()
    listening.splice(0).forEach(([type, listener]) => { window.removeEventListener(type, listener) })
  })

  beforeEach(() => {
    const listen = window.addEventListener.bind(window)
    vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject) => {
      listening.push([type, listener])
      listen(type, listener)
    })
    document.documentElement.innerHTML = readFileSync('public/index.html', 'utf8')
    Object.assign(drawn, { maps: 0, outlines: [], removed: 0, fitted: 0, loading: false, zoom: '', level: 0, center: [] })
    document.documentElement.className = ''
    fetchFile = vi.fn(async (url: string) => reply(
      ({
        'counties/index.json': indexOf(['43/95116', '43/95117']),
        'counties/43/streets/95116.json': SAN_JOSE,
        'counties/43/shapes/index.json': { 7904: '95116', A101: '95116', '10-0512': '95116', 510100.01: '95116' },
        'counties/43/shapes/95116.json': SHAPES,
        'nv/counties/index.json': { '031': { name: 'Washoe County', zipcodes: ['89402'] } },
        'az/counties/index.json': { 27: { name: 'Yuma County', zipcodes: ['85364'] } },
        'nv/counties/031/streets/89402.json': { 'STATE ROUTE 28': [[1, 99, '0318110']] },
        'nv/counties/031/shapes/index.json': { 8110: '89402' },
        'nv/counties/031/shapes/89402.json': { type: 'FeatureCollection', features: [shape('8110')] }
      } as Record<string, unknown>)[url] ?? null))
    typed = '2501 Bambi Ln 95116'
    history.replaceState(null, '', '/')
  })

  justBeforeEach(async () => {
    start({ document, fetch: fetchFile as unknown as typeof fetch })
    if (typed) {
      retype(typed)
      document.querySelector('form')!.requestSubmit()
    }
    await settled()
  })

  context('when the page opens', () => {
    beforeEach(() => { typed = '' })

    it('shows the State Capitol', () => {
      expect(drawn.center).toEqual([38.5767, -121.4934])
      expect(drawn.level).toBe(16)
    })

    it('names it for screen readers', () => {
      expect(map().ariaLabel).toBe('Map of the California State Capitol')
    })
  })

  context('with an address in Nevada', () => {
    beforeEach(() => { typed = '5 State Route 28, Crystal Bay, NV 89402' })

    it('shows the precinct', () => {
      expect(result()).toBe('8110: Washoe County')
    })

    it('shows it on the map', () => {
      expect(map().classList).toContain('precinct')
    })

    it('links to it with its state', () => {
      expect(copy().getAttribute('href')).toBe('/#nv-031-8110')
    })
  })

  context('when the page opens with a link to a Nevada precinct', () => {
    beforeEach(() => {
      typed = ''
      history.replaceState(null, '', '/#NV-031-8110')
    })

    it('fills in the box', () => {
      expect(box().value).toBe('nv-031-8110')
    })

    it('shows the precinct', () => {
      expect(result()).toBe('8110: Washoe County')
    })
  })

  context('when the page opens with a link to a California precinct', () => {
    beforeEach(() => {
      typed = ''
      history.replaceState(null, '', '/#ca-43-7904')
    })

    it('keeps the state in the link', () => {
      expect(location.hash).toBe('#ca-43-7904')
    })
  })

  context("when another state's index is missing", () => {
    beforeEach(() => {
      const others = fetchFile.getMockImplementation() as (url: string) => Promise<unknown>
      fetchFile.mockImplementation(async (url: string) => url === 'az/counties/index.json' ? reply(null) : others(url))
    })

    it('still finds a California precinct', () => {
      expect(result()).toBe('7904: Santa Clara County')
    })
  })

  context('when the street ranges load', () => {
    it('disables Apply', () => {
      expect(applyButton().disabled).toBe(true)
    })

    it('offers a reset', () => {
      expect(resetButton().hidden).toBe(false)
    })

    it('shows the precinct', () => {
      expect(result()).toBe('7904: Santa Clara County')
    })

    it('asks for the index, then only the file for that zip code', () => {
      expect(fetchFile.mock.calls.map(([url]) => url)).toEqual([...INDEXES, 'counties/43/streets/95116.json', 'counties/43/shapes/95116.json'])
    })

    it('never sends the street or house number', () => {
      expect(JSON.stringify(fetchFile.mock.calls)).not.toMatch(/BAMBI|2501/i)
    })

    it("links to the county's data disclaimer", () => {
      expect(document.querySelector('#disclaimer')!.getAttribute('href')).toBe('disclaimer.html#ca-43-7904')
    })

    it('shows the data links', () => {
      expect(countyData().hidden).toBe(false)
    })
  })

  context('when the typed street could be several', () => {
    const list = () => document.querySelector<HTMLElement>('#suggestions')!
    const options = () => [...list().querySelectorAll('li')]
    const listed = () => options().map((option) => option.textContent)
    const chosen = () => options().findIndex((option) => option.ariaSelected === 'true')
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true })
      box().dispatchEvent(event)
      return event
    }
    let streets: Streets

    beforeEach(() => {
      typed = ''
      streets = { 'BAMBI LN': [[2301, 2699, '430007904']], 'BAMBOO CT': [[2501, 2599, '430007904']] }
      const others = fetchFile.getMockImplementation() as (url: string) => Promise<unknown>
      fetchFile = vi.fn(async (url: string) => url === 'counties/43/streets/95116.json' ? reply(streets) : others(url))
    })

    justBeforeEach(async () => {
      retype('2501 Bamb 95116')
      await settled()
    })

    it('lists them', () => {
      expect(listed()).toEqual(['2501 Bambi Ln 95116', '2501 Bamboo Ct 95116'])
    })

    it('tells screen readers the list is open', () => {
      expect([list().hidden, box().getAttribute('aria-expanded')]).toEqual([false, 'true'])
    })

    it('fetches only the index and the file for that zip code', () => {
      expect(fetchFile.mock.calls.map(([url]) => url)).toEqual([...INDEXES, 'counties/43/streets/95116.json'])
    })

    it('keeps the cursor in the box when the list is pressed', () => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      options()[0].dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    })

    context('and more is typed', () => {
      justBeforeEach(async () => {
        retype('2501 Bambo 95116')
        await settled()
      })

      it('lists only what still fits', () => {
        expect(listed()).toEqual(['2501 Bamboo Ct 95116'])
      })

      it('fetches nothing again', () => {
        expect(fetchFile).toHaveBeenCalledTimes(INDEXES.length + 1)
      })
    })

    context('and the box changes before the list is ready', () => {
      justBeforeEach(async () => {
        retype('2501 Bambo 95116')
        retype('2501 Bambi 95116')
        await settled()
      })

      it('lists only the latest', () => {
        expect(listed()).toEqual(['2501 Bambi Ln 95116'])
      })
    })

    context('and one is clicked', () => {
      justBeforeEach(async () => {
        options()[1].click()
        await settled()
      })

      it('fills in the address', () => {
        expect(box().value).toBe('2501 Bamboo Ct 95116')
      })

      it('looks it up', () => {
        expect(result()).toBe('7904: Santa Clara County')
      })

      it('closes the list', () => {
        expect([list().hidden, box().getAttribute('aria-expanded')]).toEqual([true, 'false'])
      })
    })

    context('and the space around them is clicked', () => {
      justBeforeEach(() => { list().click() })

      it('keeps the list open', () => {
        expect(list().hidden).toBe(false)
      })
    })

    context('and the arrow keys are pressed', () => {
      it('moves down, then around to the first', () => {
        expect(['ArrowDown', 'ArrowDown', 'ArrowDown'].map((key) => { press(key); return chosen() })).toEqual([0, 1, 0])
      })

      it('moves up from the last', () => {
        expect(['ArrowUp', 'ArrowUp', 'ArrowUp'].map((key) => { press(key); return chosen() })).toEqual([1, 0, 1])
      })

      it('names the one chosen for screen readers', () => {
        press('ArrowDown')
        expect(box().getAttribute('aria-activedescendant')).toBe(options()[0].id)
      })
    })

    context('and Enter is pressed on one', () => {
      justBeforeEach(async () => {
        press('ArrowDown')
        press('Enter')
        await settled()
      })

      it('looks it up', () => {
        expect([box().value, result()]).toEqual(['2501 Bambi Ln 95116', '7904: Santa Clara County'])
      })
    })

    context('and Enter is pressed before choosing', () => {
      it('leaves the key to the form', () => {
        expect(press('Enter').defaultPrevented).toBe(false)
      })
    })

    context('and the address is looked up before choosing', () => {
      beforeEach(() => { streets['BAMBOO CT'] = [[2501, 2599, '430007905']] })

      justBeforeEach(async () => {
        document.querySelector('form')!.requestSubmit()
        await settled()
      })

      it('lists them again', () => {
        expect(listed()).toEqual(['2501 Bambi Ln 95116', '2501 Bamboo Ct 95116'])
      })
    })

    context('and Escape is pressed', () => {
      justBeforeEach(() => { press('Escape') })

      it('closes the list', () => {
        expect(list().hidden).toBe(true)
      })

      it('leaves the arrow keys alone', () => {
        expect(press('ArrowDown').defaultPrevented).toBe(false)
      })
    })

    context('and the visitor leaves the box', () => {
      justBeforeEach(() => { box().dispatchEvent(new Event('blur')) })

      it('closes the list', () => {
        expect(list().hidden).toBe(true)
      })
    })

    context('and the visitor resets', () => {
      justBeforeEach(() => { resetButton().click() })

      it('closes the list', () => {
        expect(list().hidden).toBe(true)
      })
    })

    context('and more streets fit than the list holds', () => {
      beforeEach(() => {
        streets = Object.fromEntries('ABCDEFGHIJ'.split('').map((letter) => [`BAMB${letter} ST`, [[2501, 2599, '430007904']]]))
      })

      it('lists the first eight', () => {
        expect(listed()).toHaveLength(8)
      })
    })
  })

  context('when the street ranges fail to load while typing', () => {
    beforeEach(() => {
      typed = ''
      const others = fetchFile
      fetchFile = vi.fn(others).mockRejectedValueOnce(new Error('offline'))
    })

    justBeforeEach(async () => {
      retype('2501 Bamb 95116')
      await settled()
    })

    it('lists nothing', () => {
      expect(document.querySelector<HTMLElement>('#suggestions')!.hidden).toBe(true)
    })

    it('tries again with the next letter', async () => {
      retype('2501 Bambi 95116')
      await settled()
      expect(document.querySelector('#suggestions')!.textContent).toBe('2501 Bambi Ln 95116')
    })
  })

  context('when the visitor edits the address', () => {
    justBeforeEach(() => { retype('2503 Bambi Ln 95116') })

    it('enables Apply', () => {
      expect(applyButton().disabled).toBe(false)
    })
  })

  context('when the visitor retypes the same address', () => {
    justBeforeEach(() => { retype(typed) })

    it('keeps Apply disabled', () => {
      expect(applyButton().disabled).toBe(true)
    })
  })

  context('when the visitor empties the box', () => {
    justBeforeEach(() => { retype('') })

    it('keeps Apply disabled', () => {
      expect(applyButton().disabled).toBe(true)
    })
  })

  context('when the visitor resets', () => {
    justBeforeEach(() => { resetButton().click() })

    it('clears the address', () => {
      expect(document.querySelector('input')?.value).toBe('')
    })

    it('clears the precinct', () => {
      expect(result()).toBe('')
    })

    it('leaves Apply disabled until something is typed', () => {
      expect(applyButton().disabled).toBe(true)
    })

    it('hides the button again', () => {
      expect(resetButton().hidden).toBe(true)
    })

    it('puts the cursor back in the box', () => {
      expect(document.activeElement).toBe(document.querySelector('input'))
    })

    it('hides the data links', () => {
      expect(countyData().hidden).toBe(true)
    })
  })

  context('when the address has no precinct', () => {
    beforeEach(() => { typed = '99 Nowhere Ln 95116' })

    it('says so', () => {
      expect(result()).toBe("Sorry, that address isn't in the street ranges.")
    })

    it('shows no data links', () => {
      expect(countyData().hidden).toBe(true)
    })

    it('leaves Apply enabled to try again', () => {
      expect(applyButton().disabled).toBe(false)
    })

    it('offers a reset', () => {
      expect(resetButton().hidden).toBe(false)
    })

    context("and the visitor prints from the browser's menu", () => {
      justBeforeEach(() => { window.dispatchEvent(new Event('beforeprint')) })

      it('leaves the page as it is', () => {
        expect(document.documentElement.classList.contains('printing')).toBe(false)
      })
    })
  })

  context('when the zip code is in the index but its file is missing', () => {
    beforeEach(() => { typed = '100 Nowhere Ln 95117' })

    it('asks to try again', () => {
      expect(result()).toBe("Sorry, the street ranges couldn't be loaded. Please try again.")
    })
  })

  context('when the zip code is in no county', () => {
    beforeEach(() => { typed = '99 Nowhere Ln 90210' })

    it('says the address is invalid', () => {
      expect(result()).toBe('Invalid address')
    })

    it('never asks for a file', () => {
      expect(fetchFile.mock.calls.map(([url]) => url)).toEqual([...INDEXES])
    })
  })

  context('when the zip code is missing', () => {
    beforeEach(() => { typed = '2501 Bambi Ln' })

    it('leaves Apply enabled to try again', () => {
      expect(applyButton().disabled).toBe(false)
    })
  })

  context('when the street ranges fail to load', () => {
    beforeEach(() => { fetchFile.mockRejectedValue(new Error('offline')) })

    it('asks to try again', () => {
      expect(result()).toBe("Sorry, the street ranges couldn't be loaded. Please try again.")
    })

    it('leaves Apply enabled to try again', () => {
      expect(applyButton().disabled).toBe(false)
    })
  })

  context('when the precinct has a map', () => {
    it('shows it on the map', () => {
      expect(map().classList).toContain('precinct')
    })

    it('outlines the precinct from the file', () => {
      expect(drawn.outlines.at(-1)).toEqual({ type: 'FeatureCollection', features: [shape('7904')] })
    })

    it('fades everything outside it', () => {
      const [world, ...rings] = (drawn.outlines[0] as ReturnType<typeof shape>).geometry.coordinates
      expect(world).toContainEqual([180, 85])
      expect(rings).toEqual(shape('7904').geometry.coordinates)
    })

    it('fits the map to it, one step out so it has room', () => {
      expect(drawn.fitted).toBe(1)
      expect(drawn.level).toBe(15)
    })

    it('offers to print it', () => {
      expect(document.querySelector<HTMLAnchorElement>('#print')!.hidden).toBe(false)
    })

    context('when the visitor prints it', () => {
      let printed: ReturnType<typeof vi.fn>

      beforeEach(() => {
        printed = vi.fn()
        window.print = printed as typeof window.print
      })

      justBeforeEach(async () => {
        document.querySelector<HTMLAnchorElement>('#print')!.click()
        await settled()
      })

      it('sizes the map to the page, refits it snugly and prints', () => {
        expect(document.documentElement.classList.contains('printing')).toBe(true)
        expect(drawn.fitted).toBe(2)
        expect(drawn.level).toBe(16)
        expect(printed).toHaveBeenCalled()
      })

      context('while tiles are still loading', () => {
        beforeEach(() => { drawn.loading = true })

        it('prints once they load', () => {
          expect(printed).toHaveBeenCalled()
        })
      })

      it('names the address as plain text', () => {
        expect(document.getElementById('address-line')!.textContent).toBe('2501 Bambi Ln 95116')
      })

      it('notes the date, the site and the county disclaimer', () => {
        expect(document.getElementById('print-note')!.textContent).toMatch(
          /^Printed \d{4}-\d\d-\d\d from \S+ · County data and disclaimer: \S+\/disclaimer\.html#ca-43-7904 · Precincts change/)
      })

      context('from a precinct link', () => {
        beforeEach(() => { typed = '43-7904' })

        it('leaves the address line out', () => {
          expect(document.getElementById('address-line')!.textContent).toBe('')
        })
      })

      context('and the print dialog opens', () => {
        justBeforeEach(() => { window.dispatchEvent(new Event('beforeprint')) })

        it("doesn't refit again", () => {
          expect(drawn.fitted).toBe(2)
        })
      })

      context('and the print dialog closes', () => {
        justBeforeEach(() => { window.dispatchEvent(new Event('afterprint')) })

        it('puts the map back', () => {
          expect(document.documentElement.classList.contains('printing')).toBe(false)
          expect(drawn.fitted).toBe(3)
        })
      })
    })

    context("when the visitor prints from the browser's menu", () => {
      justBeforeEach(() => { window.dispatchEvent(new Event('beforeprint')) })

      it('sizes the map to the page, refits it snugly and notes the print', () => {
        expect(document.documentElement.classList.contains('printing')).toBe(true)
        expect(drawn.fitted).toBe(2)
        expect(drawn.level).toBe(16)
        expect(document.getElementById('print-note')!.textContent).toMatch(/^Printed /)
      })

      context('and the print dialog closes', () => {
        justBeforeEach(() => { window.dispatchEvent(new Event('afterprint')) })

        it('puts the map back', () => {
          expect(document.documentElement.classList.contains('printing')).toBe(false)
          expect(drawn.fitted).toBe(3)
        })
      })
    })

    it('puts the zoom buttons in the corner away from the search', () => {
      expect(drawn.zoom).toBe('bottomright')
    })

    context("when a print dialog closes that the page didn't size", () => {
      justBeforeEach(() => { window.dispatchEvent(new Event('afterprint')) })

      it('leaves the map alone', () => {
        expect(drawn.fitted).toBe(1)
      })
    })

    it('names it for screen readers', () => {
      expect(map().ariaLabel).toBe('Map of precinct 7904')
    })

    context('when the visitor looks up another precinct', () => {
      justBeforeEach(async () => {
        retype('43-A101')
        document.querySelector('form')!.requestSubmit()
        await settled()
      })

      it('keeps the one map', () => {
        expect(drawn.maps).toBe(1)
      })

      it('swaps the outline and every layer around it', () => {
        expect(drawn.removed).toBe(4)
        expect(drawn.outlines.at(-1)).toEqual({ type: 'FeatureCollection', features: [shape('A101')] })
      })
    })

    it('offers a link to the precinct, without the address', () => {
      expect(copy().getAttribute('href')).toBe('/#ca-43-7904')
    })

    it('shows the link', () => {
      expect(copy().hidden).toBe(false)
    })

    it('keeps the address out of the URL', () => {
      expect(location.hash).toBe('')
    })
  })

  context('when the address may be in two precincts', () => {
    beforeEach(() => {
      const files: Record<string, unknown> = {
        'counties/index.json': indexOf(['43/95116']),
        'counties/43/streets/95116.json': { 'BAMBI LN': [[2501, 2501, '430007904', '4300A101']] },
        'counties/43/shapes/95116.json': SHAPES
      }
      fetchFile = vi.fn(async (url: string) => reply(files[url] ?? null))
    })

    it('names both', () => {
      expect(result()).toBe('This address may be in 7904 or A101: Santa Clara County')
    })

    it('outlines both on the map', () => {
      expect(drawn.outlines.at(-1)).toEqual({ type: 'FeatureCollection', features: [shape('7904'), shape('A101')] })
    })

    it('names both for screen readers', () => {
      expect(map().ariaLabel).toBe('Map of precincts 7904 and A101')
    })

    it('offers no link, as a link names only one', () => {
      expect(document.querySelector<HTMLAnchorElement>('#copy')!.hidden).toBe(true)
    })

    it('still offers to print it', () => {
      expect(document.querySelector<HTMLAnchorElement>('#print')!.hidden).toBe(false)
    })
  })

  context('when the visitor resets after a map', () => {
    justBeforeEach(() => { resetButton().click() })

    it('takes the precinct off the map', () => {
      expect(map().classList).not.toContain('precinct')
    })

    it('leaves the map where it was', () => {
      expect(drawn.center).toBe('the precinct')
      expect(drawn.level).toBe(15)
    })

    it('hides the link', () => {
      expect(copy().hidden).toBe(true)
    })
  })

  context('when the visitor copies the link', () => {
    let writeText: ReturnType<typeof vi.fn>

    beforeEach(() => {
      writeText = vi.fn(async () => {})
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    })

    justBeforeEach(async () => {
      copy().click()
      await settled()
    })

    it('copies the whole URL', () => {
      expect(writeText).toHaveBeenCalledWith(`${location.origin}/#ca-43-7904`)
    })

    it('says so', () => {
      expect(copy().textContent).toBe('Copied')
    })

    context('when the browser refuses', () => {
      beforeEach(() => { writeText.mockRejectedValue(new Error('denied')) })

      it('suggests copying by hand', () => {
        expect(copy().textContent).toBe('Press and hold to copy')
      })
    })
  })

  context('when the precinct has no map', () => {
    beforeEach(() => { fetchFile.mockImplementation(async (url: string) => reply(url.includes('/shapes/') ? null : url.endsWith('index.json') ? indexOf(['43/95116']) : SAN_JOSE)) })

    it('still shows the precinct', () => {
      expect(result()).toBe('7904: Santa Clara County')
    })

    it('shows no precinct on the map', () => {
      expect(map().classList).not.toContain('precinct')
    })

    it('offers no link', () => {
      expect(copy().hidden).toBe(true)
    })
  })

  context('when the map fails to load', () => {
    beforeEach(() => {
      fetchFile.mockImplementation(async (url: string) => {
        if (url.includes('/shapes/')) throw new Error('offline')
        return reply(url.endsWith('index.json') ? indexOf(['43/95116']) : SAN_JOSE)
      })
    })

    it('still shows the precinct', () => {
      expect(result()).toBe('7904: Santa Clara County')
    })

    it('shows no precinct on the map', () => {
      expect(map().classList).not.toContain('precinct')
    })
  })

  context('when the visitor resets before the answer arrives', () => {
    beforeEach(() => {
      const button = resetButton()
      fetchFile.mockImplementation(async (url: string) => {
        button.click()
        return reply(url.endsWith('index.json') ? indexOf(['43/95116']) : SAN_JOSE)
      })
    })

    it('shows nothing', () => {
      expect(result()).toBe('')
    })
  })

  context('when the visitor resets before the map arrives', () => {
    beforeEach(() => {
      const button = resetButton()
      fetchFile.mockImplementation(async (url: string) => {
        if (url.includes('/shapes/')) button.click()
        return reply(url.includes('/shapes/') ? SHAPES : url.endsWith('index.json') ? indexOf(['43/95116']) : SAN_JOSE)
      })
    })

    it('shows no precinct on the map', () => {
      expect(map().classList).not.toContain('precinct')
    })
  })

  context('when the page opens with a link that names the home state', () => {
    beforeEach(() => {
      typed = ''
      history.replaceState(null, '', '/#ca-43-7904')
    })

    it('shows the precinct', () => {
      expect(result()).toBe('7904: Santa Clara County')
    })
  })

  context('when the page opens with a link', () => {
    beforeEach(() => {
      typed = ''
      history.replaceState(null, '', '/#43-7904')
    })

    it('fills in the box', () => {
      expect(box().value).toBe('ca-43-7904')
    })

    it('shows the precinct', () => {
      expect(result()).toBe('7904: Santa Clara County')
    })

    it('shows it on the map', () => {
      expect(map().classList).toContain('precinct')
    })

    it('disables Apply', () => {
      expect(applyButton().disabled).toBe(true)
    })

    it('offers a reset', () => {
      expect(resetButton().hidden).toBe(false)
    })

    it('never asks for the street ranges', () => {
      expect(fetchFile.mock.calls.map(([url]) => url)).toEqual([...INDEXES, 'counties/43/shapes/index.json', 'counties/43/shapes/95116.json'])
    })

    context('when the visitor resets', () => {
      justBeforeEach(() => { resetButton().click() })

      it('clears the URL', () => {
        expect(location.hash).toBe('')
      })
    })

    context('when the visitor types something else', () => {
      justBeforeEach(() => { retype('2501 Bambi') })

      it('clears the URL', () => {
        expect(location.hash).toBe('')
      })
    })

    context('when the visitor retypes the same link', () => {
      justBeforeEach(() => { retype('ca-43-7904') })

      it('keeps the URL', () => {
        expect(location.hash).toBe('#ca-43-7904')
      })
    })
  })

  context('when the link has leading zeros', () => {
    beforeEach(() => {
      typed = ''
      history.replaceState(null, '', '/#43-0007904')
    })

    it('shortens the box', () => {
      expect(box().value).toBe('ca-43-7904')
    })

    it('shortens the URL', () => {
      expect(location.hash).toBe('#ca-43-7904')
    })
  })

  context('when the URL has something else after the hash', () => {
    beforeEach(() => {
      typed = ''
      history.replaceState(null, '', '/#foo')
    })

    it('ignores it', () => {
      expect(result()).toBe('')
    })
  })

  context('when a link is pasted into an open page', () => {
    beforeEach(() => { typed = '' })

    justBeforeEach(async () => {
      location.hash = '#43-7904'
      await settled()
      await settled()
    })

    it('shows the precinct', () => {
      expect(result()).toBe('7904: Santa Clara County')
    })
  })

  context('when the visitor types a link', () => {
    beforeEach(() => { typed = '43-7904' })

    it('shows the precinct', () => {
      expect(result()).toBe('7904: Santa Clara County')
    })

    it('puts it in the URL', () => {
      expect(location.hash).toBe('#ca-43-7904')
    })
  })

  context('when the visitor types a link with letters', () => {
    beforeEach(() => { typed = '43-a101' })

    it('shows the precinct', () => {
      expect(result()).toBe('A101: Santa Clara County')
    })

    it('puts it in the URL', () => {
      expect(location.hash).toBe('#ca-43-A101')
    })
  })

  context('when the page opens with a hyphenated precinct', () => {
    beforeEach(() => {
      typed = ''
      history.replaceState(null, '', '/#43-10-0512')
    })

    it('shows the precinct', () => {
      expect(result()).toBe('10-0512: Santa Clara County')
    })

    it('keeps the URL', () => {
      expect(location.hash).toBe('#ca-43-10-0512')
    })
  })

  context('when the precinct number has a decimal', () => {
    beforeEach(() => {
      typed = ''
      history.replaceState(null, '', '/#43-510100.01')
    })

    it('shows the precinct', () => {
      expect(result()).toBe('510100.01: Santa Clara County')
    })

    it('keeps the URL', () => {
      expect(location.hash).toBe('#ca-43-510100.01')
    })
  })

  context('when the visitor types a link with no map', () => {
    beforeEach(() => { typed = '41-99999' })

    it('says so', () => {
      expect(result()).toBe("Sorry, there's no map for 41-99999.")
    })

    it('leaves Apply enabled to try again', () => {
      expect(applyButton().disabled).toBe(false)
    })

    it('keeps it out of the URL', () => {
      expect(location.hash).toBe('')
    })
  })

  context('when an address follows a link', () => {
    beforeEach(() => {
      typed = '2501 Bambi Ln 95116'
      history.replaceState(null, '', '/#43-7904')
    })

    it('clears the URL', () => {
      expect(location.hash).toBe('')
    })
  })
})
