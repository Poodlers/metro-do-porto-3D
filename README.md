# Transportes do Porto 3D

A live 3D map of Porto's transport: Metro, STCP and UNIR buses, metroBus and CP trains. It is in Portuguese and English, and is not official.

## Run it

Needs Node 26 or newer.

```
npm install
npm start
```

Then open http://localhost:5180. The first start downloads the timetables; after that they are checked once a day.

## Online

The site runs on Vercel, with no server of its own:

- `npm run build` downloads the timetables and writes a file for each day, from yesterday to 16 days ahead. It fails if a timetable cannot be had, which leaves the site online as it was.
- Live buses are read by the visitor's browser. `api/` holds two small functions for what browsers may not read themselves: CP delays and STCP arrivals.
- `.github/workflows/daily.yml` asks Vercel for a new build every night. It needs a deploy hook's address in the repository secret `VERCEL_DEPLOY_HOOK`.

`npm run build` and then `npm run preview` show the same site on http://localhost:5190.

## What is live

| Network | Position comes from |
|---|---|
| STCP | Live, from the city's message broker; if that stops, from the city's slower open-data feed, then the timetable |
| UNIR | Live, from the open data hub of Lisbon's transport authority; companies that report nothing keep to the timetable |
| CP | Timetable, corrected by the delay reported for the train's next stop, from a volunteer's feed; a delay holds for 15 minutes when the feed leaves a train out, and a second such feed is the backup |
| Metro | Timetable. The city's broker lists Metro vehicles too, but they carry no time and do not move |
| metroBus | Published frequency, or live if a bus reports from its lanes |

A live bus reports about every 12 seconds, some 30 seconds after the fact. In between, its position is estimated.

## Other commands

| Command | What it does |
|---|---|
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks types |
| `npx tsx scripts/fetch-osm.ts` | Refreshes tracks and stations from OpenStreetMap |
| `npx tsx scripts/fetch-roads.ts` | Refreshes the streets around STCP routes; run it when STCP changes its routes |
| `blender --background --factory-startup --python models/build.py` | Rebuilds the vehicle models |

## Credits

- Map data © OpenStreetMap contributors (ODbL), served by OpenFreeMap with OpenMapTiles.
- STCP and Metro do Porto timetables, and live buses: Porto's open data.
- UNIR live positions and timetable: Transportes Metropolitanos do Porto, through the [TML GO Hub](https://go.tmlmobilidade.pt) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); timetable file built by bquelhas/gtfs-pt.
- CP timetable: cp-gtfs-enhanced by joaodcp, from CP's published data. Delays: the GTFS-RT exporters at rt.gtfs.baguette.pirnet.si, with joaodcp's cp-gtfsrt as backup.
- The vehicle models are our own, built in Blender from photographs and published dimensions.

## Rust server

`npm run build`, then `cargo run --release --manifest-path server/Cargo.toml` serves the site on http://localhost:5190. Build again each day for fresh timetables.
