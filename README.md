# Metro do Porto 3D

A live 3D map of Porto's transport: Metro, STCP buses, metroBus and CP trains. It runs on your own computer.

## Run it

Needs Node 22 or newer.

```
npm install
npm start
```

Then open http://localhost:5180. Set `PORT` to use another port. The first start downloads the timetables; after that they are checked once a day.

## What is live

| Network | Position comes from |
|---|---|
| STCP | Live, from the city's message broker; if that stops, from the city's slower open-data feed, then the timetable |
| CP | Timetable, corrected by reported delays whenever the community feed is up |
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
- CP timetable: cp-gtfs-enhanced by joaodcp, from CP's published data.
- The vehicle models are our own, built in Blender from photographs and published dimensions.
