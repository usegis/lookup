# California Precinct Lookup

A sample app built on the [precinct-lookup](https://www.npmjs.com/package/precinct-lookup) npm package. Type a
California address at [lookup.usegis.org](https://lookup.usegis.org/) to see its voting precinct on a map. The
address never leaves the browser. Two demo counties from other states answer too: Washoe County, Nevada, and Yuma
County, Arizona.

<p>
  <img align="top" src="docs/41-46126.png" alt="Redwood City City Hall in San Mateo County precinct 46126" width="49%">
  <img align="top" src="docs/43-7461.png" alt="San Jose City Hall in Santa Clara County precinct 7461" width="49%">
</p>

## How it fits together

| Piece | What it does |
| --- | --- |
| [precinct-lookup](https://github.com/usegis/precinct-lookup) | The npm package. It reads an address, finds its street range and answers with the precinct and its outline. |
| [usegis/data](https://github.com/usegis/data) | Street ranges and precinct outlines for all 58 California counties and the two demo counties, with each release offering a zip per county. |
| This repo | The page: a search box, the answer and a map. Each deploy adds the newest files from usegis/data: California's under `counties/`, and the other states' under `nv/counties/` and `az/counties/`. |

## Use your own data

The page reads California's files in `counties/`, next to `index.html`, and each other state's in its own folder,
such as `nv/counties/`. Every link starts with its state, like `#ca-41-44007` or `#nv-031-8110`. California is the
home state, so a link without one, like `#41-44007`, still opens a California precinct. `HOME` and `STATES` in
`src/states.ts` set both. To run a copy for your own county:

1. Copy this repo.
2. In `.github/workflows/pages.yml`, change the step that adds the county files: download just your county's zip,
   such as `ca-41.zip` for San Mateo, or copy in files you build yourself in the same layout. The
   [usegis/data README](https://github.com/usegis/data#readme) describes the files and how to make ranges from a list
   of addresses.
3. Set `HOME` and `STATES` in `src/main.ts` to your state alone, so the page doesn't ask for files it doesn't have.
4. Publish `public/` with its `counties/` folder on any static host.

To show more with each precinct, such as its districts or polling place, add it where `src/main.ts` shows the
answer.

## Development

`make check` lints, type-checks, runs the specs at 100% coverage and confirms `public/main.js` is built from `src/`.
To try the page locally, unpack `ca-all.zip` from a [usegis/data release](https://github.com/usegis/data/releases),
move its `ca/counties` folder to `public/counties`, and serve `public/`. For Nevada and Arizona, do the same with
`nv-all.zip` and `az-all.zip`, moving their folders to `public/nv/counties` and `public/az/counties`:

```bash
python3 -m http.server --directory public
```

A push to `main` publishes the page to GitHub Pages, and so does a run every morning, which picks up a new data
release.

## License

The code is [MIT](LICENSE). The county files are CC BY 4.0, as [usegis/data](https://github.com/usegis/data)
describes.
