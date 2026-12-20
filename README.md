# California Precinct Lookup

A sample app built on the [precinct-lookup](https://www.npmjs.com/package/precinct-lookup) npm package. Type a
California address at [lookup.usegis.org](https://lookup.usegis.org/) to see its voting precinct on a map. The
address never leaves the browser.

## How it fits together

| Piece | What it does |
| --- | --- |
| [precinct-lookup](https://github.com/usegis/precinct-lookup) | The npm package. It reads an address, finds its street range and answers with the precinct and its outline. |
| [usegis/data](https://github.com/usegis/data) | Street ranges and precinct outlines for all 58 California counties, with each release offering a zip per county. |
| This repo | The page: a search box, the answer and a map. Each deploy adds the newest files from usegis/data under `counties/`. |

## Use your own data

The page reads the files in `counties/`, next to `index.html`. To run a copy for your own county:

1. Copy this repo.
2. In `.github/workflows/pages.yml`, change the step that adds the county files: download just your county's zip,
   such as `ca-41.zip` for San Mateo, or copy in files you build yourself in the same layout. The
   [usegis/data README](https://github.com/usegis/data#readme) describes the files and how to make ranges from a list
   of addresses.
3. Publish `public/` with its `counties/` folder on any static host.

To show more with each precinct, such as its districts or polling place, add it where `src/main.ts` shows the
answer.

## Development

`make check` lints, type-checks, runs the specs at 100% coverage and confirms `public/main.js` is built from `src/`.
To try the page locally, unpack `ca-all.zip` from a [usegis/data release](https://github.com/usegis/data/releases),
move its `ca/counties` folder to `public/counties`, and serve `public/`:

```bash
python3 -m http.server --directory public
```

A push to `main` publishes the page to GitHub Pages, and so does a run every morning, which picks up a new data
release.

## License

The code is [MIT](LICENSE). The county files are CC BY 4.0, as [usegis/data](https://github.com/usegis/data)
describes.
