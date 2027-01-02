![Gliding from the city down to a Metro train, and following it along its track](media/hero.gif)

# Transportes do Porto 3D

Porto's public transport, moving through a 3D map of the city: Metro, STCP and UNIR buses, metroBus, the historic trams and CP trains. STCP and UNIR buses are placed by their live positions, and the rest by the timetable, with the delays CP trains report. Pick any vehicle and ride along.

**[Open the map](https://transportes-do-porto.vercel.app)**, in Portuguese or English. It is not official.

## A look around

### The whole network

Every vehicle running now, on its real route. From afar they are dots; closer in, the city rises in 3D and they become models of the real trains and buses. Switch networks and lines on or off, or pick another day and time.

<p>
  <img src="media/city.jpg" width="49%" alt="The centre of Porto in 3D, with the menu of lines">
  <img src="media/region.jpg" width="49%" alt="The whole city seen from above">
</p>

### Follow a bus

Its next stop, how late it is, and which type of bus it is.

![Following an STCP bus, with its delay in a popup](media/bus.gif)

### Ride the Metro, or a train

The camera stays with the vehicle, with the stations ahead and the minutes to each. Lines that share track run side by side, and at São Bento, Campanhã, Contumil and Ermesinde each train takes the platform it usually has. Up close you hear them, every half minute: the Metro's bell, and a different horn for urban trains, the Alfa Pendular and Intercidades locomotives. The bell button sounds it at once, and a switch in the menu mutes them all.

<p>
  <img src="media/metro.jpg" width="49%" alt="Following a Metro train">
  <img src="media/train.jpg" width="49%" alt="A CP train at São Bento station">
</p>

### Hop on the elétrico

Lines 1, 18 and 22, with a model of the old Brill trams. Follow one up close and its bell rings now and then.

![Following tram 1 along the river](media/tram.jpg)

### See what is coming to a stop

Search for a stop or click one, or open Nearby for those closest to you. Click an arrival to follow the vehicle that will make it, and keep the stops you use as favourites.

![Arrivals at the Av. Aliados stop](media/stop.jpg)

### Plan a trip

The Trip Planner tab finds the way from one place to another. Type a place, an address or a stop, or drop pins on the map, and compare up to five ways to get there, with every walk, wait and ride. Delays known now are counted in. Everything is worked out in the browser, so nobody else learns where you are going. Only for STCP buses due within the hour does it ask STCP when they are expected, by the number of the stop.

The vehicles that will make the chosen trip are on the map as soon as they are running. Click one to follow it.

Press play on a suggestion to watch it in 3D: a blue alien, a dragon or a young traveller, whichever you pick, walks to the stop, waits impatiently, says hello to the bus driver, gazes out of the window and walks on to the destination, all in two minutes at most.

### On a phone

<img src="media/phone.jpg" width="300" alt="The map on a phone">

## Run it

Needs Node 26 or newer.

```
npm install
npm start
```

Then open http://localhost:5180. The first start downloads the timetables; after that they are checked once a day.

## Online

The site runs on Vercel, with no server of its own:

- `npm run build` downloads the timetables and writes a file for each day, from yesterday to 32 days ahead. It fails if a timetable cannot be had, which leaves the site online as it was.
- The same build looks for strikes, and the menu and the Trip Planner warn of them on the days they are for. It reads the notices of Metro do Porto and CP, the calendar of [Greves Hoje](https://greveshoje.pt), and the news of VIVA! Porto and O Minho. Metro do Porto's strike timetables are read from its PDFs, and the trains CP must run from the rulings on minimum service at [ces.pt](https://ces.pt), when they list them in a way that can be read. One that is only described in words can be written into `data/metro-strikes.json` by hand, which also wins over what was found.
- Live buses are read by the visitor's browser. `api/` holds two small functions for what browsers may not read themselves: CP delays and STCP arrivals.
- `.github/workflows/daily.yml` asks Vercel for a new build every night. It needs a deploy hook's address in the repository secret `VERCEL_DEPLOY_HOOK`.

`npm run build` and then `npm run preview` show the same site on http://localhost:5190.

## What is live

| Network | Position comes from |
|---|---|
| STCP | Live, from the city's message broker; if that stops, from the city's slower open-data feed, then the timetable |
| UNIR | Live, from the open data hub of Lisbon's transport authority; companies that report nothing keep to the timetable |
| CP | Timetable, corrected by the delay reported for the train's next stop, from a volunteer's feed; a delay holds for 15 minutes when the feed leaves a train out, and a second such feed is the backup. On strike days only the trains guaranteed by the minimum service are shown, if a list of them could be read |
| Metro | Timetable. The city's broker lists Metro vehicles too, but they carry no time and do not move. On strike days it follows the timetable Metro do Porto publishes for them, if it could be read |
| metroBus | Published frequency, or live if a bus reports from its lanes |
| Historic trams | Approximate: their usual hours and frequency. STCP publishes neither live positions nor a timetable file for them |

A live bus reports about every 10 seconds, some 15 seconds after the fact. Where it is by now is estimated from its own recent pace.

## Other commands

| Command | What it does |
|---|---|
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks types |
| `npx tsx scripts/fetch-osm.ts` | Refreshes tracks and stations from OpenStreetMap |
| `npx tsx scripts/fetch-trams.ts` | Refreshes the historic trams' tracks and stops from OpenStreetMap |
| `npx tsx scripts/fetch-rails.ts` | Refreshes the railway tracks and platforms from OpenStreetMap |
| `npx tsx scripts/fetch-platforms.ts` | Looks up the platforms CP last gave each train, in two months of timetables |
| `npx tsx scripts/fetch-roads.ts` | Refreshes the streets around STCP routes; run it when STCP changes its routes |
| `npx tsx scripts/fetch-planner.ts` | Refreshes the places and footpaths of the Trip Planner from OpenStreetMap |
| `blender --background --factory-startup --python models/build.py` | Rebuilds the vehicle models |
| `blender --background --factory-startup --python models/monument.py` | Rebuilds the monument of the Rotunda da Boavista |
| `blender --background --factory-startup --python models/casa_da_musica.py` | Rebuilds Casa da Música |
| `blender --background --factory-startup --python models/clerigos.py` | Rebuilds the church and tower of the Clérigos |
| `python models/hill.py` | Rebuilds the hills of Gaia and of the Sé (needs numpy and Pillow) |
| `blender --background --factory-startup --python models/ponte_luis.py` | Rebuilds the Ponte Luís I |
| `blender --background --factory-startup --python models/guindais.py` | Rebuilds the cliff where it lands in Porto, with the Fernandine wall and the funicular |
| `blender --background --factory-startup --python models/serra_do_pilar.py` | Rebuilds the monastery of Serra do Pilar and Jardim do Morro, on that hill |
| `blender --background --factory-startup --python models/anemona.py` | Rebuilds the Anémona in Matosinhos |
| `blender --background --factory-startup --python models/castelo_do_queijo.py` | Rebuilds the Castelo do Queijo |
| `blender --background --factory-startup --python models/dragao.py` | Rebuilds the Estádio do Dragão |
| `blender --background --factory-startup --python models/super_bock_arena.py` | Rebuilds the Super Bock Arena |
| `blender --background --factory-startup --python models/sao_bento.py` | Rebuilds São Bento station |
| `python models/hill_arrabida.py` | Bakes the heights at both ends of the Ponte da Arrábida |
| `blender --background --factory-startup --python models/arrabida.py` | Rebuilds the Ponte da Arrábida with the trees and rocks of its banks |
| `python models/hill_east.py` | Bakes the heights at the bridges up the river, from the Infante to the Freixo |
| `blender --background --factory-startup --python models/upriver.py` | Rebuilds the bridges Infante, Maria Pia, São João and Freixo (`-- --only NAME` for one) |
| `blender --background --factory-startup --python models/encostas.py` | Rebuilds the trees and rocks on the banks between them |
| `blender --background --factory-startup --python models/palacio_de_cristal.py` | Rebuilds the gardens of the Palácio de Cristal |
| `blender --background --factory-startup --python models/camara.py` | Rebuilds the city hall |
| `blender --background --factory-startup --python models/aliados.py` | Rebuilds the Avenida dos Aliados and the Praça da Liberdade |
| `blender --background --factory-startup --python models/bolhao.py` | Rebuilds the Mercado do Bolhão |
| `blender --background --factory-startup --python models/catarina.py` | Rebuilds the Rua de Santa Catarina with its houses and two tiled churches |
| `python models/hill_batalha.py` | Bakes the heights of Batalha and the streets that climb to it |
| `blender --background --factory-startup --python models/batalha.py` | Rebuilds the Praça da Batalha, and the stairs up to it from São Bento |
| `blender --background --factory-startup --python models/joao.py` | Rebuilds the Praça de Dom João I with its horses and a tent |
| `python models/hill_clerigos.py` | Bakes the heights of the Clérigos, the Praça dos Leões and the Cordoaria |
| `blender --background --factory-startup --python models/ladeira.py` | Rebuilds the Rua dos Clérigos, the Livraria Lello and the garden of olive trees |
| `blender --background --factory-startup --python models/leoes.py` | Rebuilds the Praça dos Leões, with the rectory and the churches of the Carmo and the Carmelitas |
| `python models/hill_trindade.py` | Bakes the hill around the station of Trindade |
| `blender --background --factory-startup --python models/trindade.py` | Rebuilds the station of Trindade, its square and the tunnels at both ends |
| `blender --background --factory-startup --python models/campanha.py` | Rebuilds the station of Campanhã: the old building, the platforms, the tower and the terminal Minho e Douro |
| `blender --background --factory-startup --python models/ribeira.py` | Rebuilds the Ribeira: its houses, the old wall, the square and the quay |
| `blender --background --factory-startup --python models/gaia.py` | Rebuilds the Cais de Gaia: the lodges of the port houses, the quay, the boats and the cable car |
| `blender --background --factory-startup --python models/se.py` | Rebuilds the Sé and its square |

## Credits

- Map data © OpenStreetMap contributors (ODbL), served by OpenFreeMap with OpenMapTiles.
- STCP and Metro do Porto timetables, and live buses: Porto's open data.
- UNIR live positions and timetable: Transportes Metropolitanos do Porto, through the [TML GO Hub](https://go.tmlmobilidade.pt) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); timetable file built by bquelhas/gtfs-pt.
- CP timetable: cp-gtfs-enhanced by joaodcp, from CP's published data. Delays: the GTFS-RT exporters at rt.gtfs.baguette.pirnet.si, with joaodcp's cp-gtfsrt as backup.
- Tram hours and frequencies: [transportes-online.info](https://www.transportes-online.info/2026/07/), [ECO](https://eco.sapo.pt/2026/07/27/eletrico-22-volta-a-circular-entre-o-carmo-e-a-batalha-no-porto-a-partir-de-sabado/), [Porto Secreto](https://portosecreto.co/eletrico-18-historica-linha-reposta), [busmaps](https://busmaps.com/en/portugal/public_transit-line-1-326394867-1350453217) and [Portoalities](https://portoalities.com/en/how-to-travel-by-tram-in-porto/). They disagree in places.
- Tram bell: cut from ["tram journey from Batalha to Carmo"](https://freesound.org/people/digitopia/sounds/76977/) by digitopia on Freesound, under [Sampling Plus 1.0](https://creativecommons.org/licenses/sampling+/1.0/), with the rumble filtered out.
- Other bells and horns, all cut and cleaned from recordings on Freesound:
  - Metro: ["Metro arriving at station"](https://freesound.org/people/Seconds_Elsewhere/sounds/621203/) by Seconds_Elsewhere (CC0).
  - Urban and regional trains: ["Soundwalk Sao Bento"](https://freesound.org/people/digitopia/sounds/77622/) by digitopia (Sampling Plus 1.0). The recording does not say which train sounded its horn.
  - Alfa Pendular: ["Pendolino Train 20090429"](https://freesound.org/people/Nuno_Mor%C3%A3o/sounds/76723/) by Nuno Morão ([CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)).
  - Intercidades: ["Electric Freight Train 20090429"](https://freesound.org/people/Nuno_Mor%C3%A3o/sounds/76722/) by Nuno Morão (CC BY-NC 4.0), an electric locomotive whose class is not stated.
- The logos of Metro do Porto, STCP, UNIR and CP come from their own sites and belong to them. They only show whose stop is whose: this site is not theirs, nor endorsed by them.
- The three who travel in the Trip Planner's animations are our own designs, built in Blender too. The dragon is a fan's nod to FC Porto's mascot: this site has nothing to do with the club, nor is it endorsed by it.
- The vehicle models are our own, built in Blender from photographs and published dimensions.
- So is the Monument to the Heroes of the Peninsular War (by José Marques da Silva and Alves de Sousa), sculpted by a script after [photographs on Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Monumento_aos_Her%C3%B3is_da_Guerra_Peninsular_(Porto)); none of them is part of the model. The model is 39 m tall, as measured from those photographs, not the 45 m often quoted; the map draws it twice as large.
- And so are Casa da Música (by OMA, Rem Koolhaas and Ellen van Loon) and the church and tower of the Clérigos (by Nicolau Nasoni), built by scripts after photographs on Wikimedia Commons ([hall](https://commons.wikimedia.org/wiki/Category:Exterior_of_Casa_da_M%C3%BAsica), [tower](https://commons.wikimedia.org/wiki/Category:Torre_dos_Cl%C3%A9rigos)) and their outlines in OpenStreetMap. The tower comes to about 56 m from those photographs, not the 75 m often quoted; the map draws it larger, at those 75 m.
- And the Ponte Luís I and the monastery of Serra do Pilar, after photographs on Wikimedia Commons ([bridge](https://commons.wikimedia.org/wiki/Category:Ponte_de_D._Lu%C3%ADs_I), [monastery](https://commons.wikimedia.org/wiki/Category:Mosteiro_da_Serra_do_Pilar)) and outlines in OpenStreetMap. So is the cliff in Porto, with the Fernandine wall and the Funicular dos Guindais ([wall](https://commons.wikimedia.org/wiki/Category:Muralhas_Fernandinas), [funicular](https://commons.wikimedia.org/wiki/Category:Funicular_dos_Guindais)). The hills at both ends of the bridges over the Douro are the only ones on the map. Their heights come from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen, with data of the EU-DEM, SRTM and others), drawn a third lower so that they meet the bridge, and sink into the flat map farther on. Where each tree stands is made up, and so are the tourists who wave from the bridge.
- And the Anémona ("She Changes", by Janet Echelman), the Castelo do Queijo, the Estádio do Dragão (by Manuel Salgado), the Super Bock Arena (by José Carlos Loureiro), São Bento station (by José Marques da Silva) and the Sé with its square, after photographs on Wikimedia Commons ([Anémona](https://commons.wikimedia.org/wiki/Category:A_an%C3%A9mona_(sculpture)), [castle](https://commons.wikimedia.org/wiki/Category:Castelo_do_Queijo), [stadium](https://commons.wikimedia.org/wiki/Category:Est%C3%A1dio_do_Drag%C3%A3o), [arena](https://commons.wikimedia.org/wiki/Category:Pavilh%C3%A3o_Rosa_Mota), [station](https://commons.wikimedia.org/wiki/Category:Porto_S%C3%A3o_Bento_train_station), [Sé](https://commons.wikimedia.org/wiki/Category:S%C3%A9_do_Porto)) and outlines in OpenStreetMap. Heights are estimates. The ground under the station and the square of the Sé is drawn level. The skaters before Casa da Música are made up, but people do skate there.
- And the city hall (by António Correia da Silva), the Avenida dos Aliados and the Praça da Liberdade, after photographs on Wikimedia Commons ([city hall](https://commons.wikimedia.org/wiki/Category:Edif%C3%ADcio_da_C%C3%A2mara_Municipal_do_Porto), [avenue](https://commons.wikimedia.org/wiki/Category:Avenida_dos_Aliados), [square](https://commons.wikimedia.org/wiki/Category:Pra%C3%A7a_da_Liberdade_(Porto))) and outlines and trees in OpenStreetMap. The towers, domes and gables stand where they do in Porto; the windows between them are a likeness, and where the street lamps stand is made up.
- And the Mercado do Bolhão (by António Correia da Silva), after photographs on [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Mercado_do_Bolh%C3%A3o) and its outline in OpenStreetMap. Heights are estimates. The street behind it is a storey higher in Porto, but the map is flat there. The stalls, their goods and the shoppers are made up.
- And the Rua de Santa Catarina, from the church of Santo Ildefonso (tiles by Jorge Colaço) past the Casa Inglesa, the Palladium (by José Marques da Silva), the Café Majestic (by João Queiroz), the Grande Hotel do Porto and the Via Catarina to the Capela das Almas (tiles by Eduardo Leite), after photographs on Wikimedia Commons ([street](https://commons.wikimedia.org/wiki/Category:Rua_de_Santa_Catarina_(Porto)), [Santo Ildefonso](https://commons.wikimedia.org/wiki/Category:Igreja_de_Santo_Ildefonso), [Palladium](https://commons.wikimedia.org/wiki/Category:Edif%C3%ADcio_Palladium), [Majestic](https://commons.wikimedia.org/wiki/Category:Exterior_of_Caf%C3%A9_Majestic), [hotel](https://commons.wikimedia.org/wiki/Category:Grande_Hotel_do_Porto), [Via Catarina](https://commons.wikimedia.org/wiki/Category:Via_Catarina), [Capela das Almas](https://commons.wikimedia.org/wiki/Category:Capela_das_Almas_(Porto))). All other houses have their outlines and floors from OpenStreetMap (in `src/client/catarina.json`), but their fronts, colours and shops are a likeness. Heights are estimates. The scenes on the tiles, the umbrellas, the lamps, the musicians and the people who stroll by are made up.
- And the Praça da Batalha, with the Teatro Nacional São João (by José Marques da Silva), the Cinema Batalha (by Artur Andrade, its relief by Américo Braga), the Palácio da Batalha and King Pedro V, and the mouths of the tunnels at São Bento, after photographs on Wikimedia Commons ([square](https://commons.wikimedia.org/wiki/Category:Pra%C3%A7a_da_Batalha_(Porto)), [theatre](https://commons.wikimedia.org/wiki/Category:Exterior_of_Teatro_Nacional_S%C3%A3o_Jo%C3%A3o), [cinema](https://commons.wikimedia.org/wiki/Category:Cinema_Batalha), [palace](https://commons.wikimedia.org/wiki/Category:Pal%C3%A1cio_da_Batalha), [king](https://commons.wikimedia.org/wiki/Category:Est%C3%A1tua_de_D._Pedro_V_na_Pra%C3%A7a_da_Batalha), [tunnels](https://commons.wikimedia.org/wiki/Category:T%C3%BAnel_de_S%C3%A3o_Bento_(Esta%C3%A7%C3%A3o_de_S%C3%A3o_Bento_portal))). Their sizes are estimates, and what is on at the cinema is made up. The heights come from the Terrain Tiles too, 44 m for every 63; as the map is flat to the north, the Rua de Santa Catarina falls more steeply than it does. The Rua da Madeira and its steps lie as in OpenStreetMap, without photographs; the walls and lamps along them are a guess.
- And the Praça de Dom João I, with the Teatro Rivoli (by Júlio de Brito, its relief by Henrique Moreira), the Palácio Atlântico (by ARS Arquitectos), the Edifício Rialto (by Rogério de Azevedo) and the two Corcéis (by João Fragoso), after photographs on Wikimedia Commons ([Rivoli](https://commons.wikimedia.org/wiki/Category:Teatro_Rivoli), [Palácio Atlântico](https://commons.wikimedia.org/wiki/Category:Pal%C3%A1cio_Atl%C3%A2ntico)) and outlines in OpenStreetMap. Heights are estimates. The tent is a nod to the camp for housing that stood there from October 2026; what its banner says is made up.
- And the Rua dos Clérigos and the Praça dos Leões, with the Livraria Lello (by Xavier Esteves), the Passeio dos Clérigos (by Balonas & Menano), the Fonte dos Leões, the rectory of the university, the Armazéns Cunhas (by Manuel Marques) and the churches of the Carmo and the Carmelitas with the narrow house between them, after photographs on Wikimedia Commons ([street](https://commons.wikimedia.org/wiki/Category:Rua_dos_Cl%C3%A9rigos), [Lello](https://commons.wikimedia.org/wiki/Category:Exterior_of_Livraria_Lello), [Passeio](https://commons.wikimedia.org/wiki/Category:Passeio_dos_Cl%C3%A9rigos), [fountain](https://commons.wikimedia.org/wiki/Category:Fonte_dos_Le%C3%B5es), [Carmo](https://commons.wikimedia.org/wiki/Category:Exterior_of_Igreja_do_Carmo_(Porto)), [Carmelitas](https://commons.wikimedia.org/wiki/Category:Igreja_dos_Carmelitas_Descal%C3%A7os_(Porto))) and outlines in OpenStreetMap. The other fronts are a likeness, and so is what the tiles of the Carmo show. The street climbs as it does in Porto, but the land sinks into the flat map behind the Cordoaria.
- And the metro station of Trindade (by Eduardo Souto de Moura), with the tunnel under the Rua de Gonçalo Cristóvão, after photographs on Wikimedia Commons ([the tunnel in the north](https://commons.wikimedia.org/wiki/File:Noordelijke_tunnelingang_van_station_Trindade.jpg), [the trains coming out](https://commons.wikimedia.org/wiki/File:Metro_do_Porto_-_Esta%C3%A7%C3%A3o_Trindade_(8232665837).jpg), [the front](https://commons.wikimedia.org/wiki/File:Trindade_Station_exterior_Porto.jpg), [the cutting in the south](https://commons.wikimedia.org/wiki/File:Trindade_050.jpg)) and the outline in OpenStreetMap. Its roof is see-through only here, to show the trains. The hill is a likeness that sinks into the flat map around it.
- And the Ribeira, with the Muro da Ribeira, the fountain of São João and the cube by José Rodrigues, after photographs on Wikimedia Commons ([quay](https://commons.wikimedia.org/wiki/Category:Cais_da_Ribeira), [square](https://commons.wikimedia.org/wiki/Category:Pra%C3%A7a_da_Ribeira), [fronts](https://commons.wikimedia.org/wiki/Category:Facades_in_Pra%C3%A7a_da_Ribeira), [cube](https://commons.wikimedia.org/wiki/Category:O_Cubo_(sculpture))) and outlines in OpenStreetMap. Which house has which colour is a likeness, and so are the boats, which are our own.
- And the station of Porto-Campanhã, after photographs on Wikimedia Commons ([front](https://commons.wikimedia.org/wiki/Category:Exterior_of_Porto_Campanh%C3%A3_train_station), [platforms](https://commons.wikimedia.org/wiki/Category:Platforms_in_Campanh%C3%A3_train_station)) and outlines, platforms and tracks in OpenStreetMap. Heights are estimates, the offices are a likeness, and the square before it lies level. The tuna that plays at the Fonte dos Leões is made up.
- And the metro's stations under the ground in a Playback, one and the same for all but Trindade, after photographs on Wikimedia Commons ([Bolhão](https://commons.wikimedia.org/wiki/File:Bolhao_station_platforms.jpg), [Marquês](https://commons.wikimedia.org/wiki/Category:Marqu%C3%AAs_metro_station_(Porto))). The letters on their signs are [D-DIN](https://www.fontsquirrel.com/fonts/d-din) by Datto, under the [SIL Open Font License](public/fonts/D-DIN-LICENSE.txt), in place of the FF DIN of the real ones.
- And the Cais de Gaia with the Teleférico, after photographs on Wikimedia Commons ([Sandeman](https://commons.wikimedia.org/wiki/Category:Sandeman_wine_cellars), [Ramos Pinto](https://commons.wikimedia.org/wiki/Category:Ramos_Pinto_wine_cellars), [Ferreira](https://commons.wikimedia.org/wiki/Category:Ferreira_wine_cellars), [cellars](https://commons.wikimedia.org/wiki/Category:Wine_cellars_in_Vila_Nova_de_Gaia)) and outlines in OpenStreetMap. Most fronts are a likeness, the names of some port houses stand nearer to the river than they do, and the cabins of the cable car are larger than life and keep to no timetable. The names belong to their owners, who have nothing to do with this map.
- And the Ponte da Arrábida (by Edgar Cardoso), after photographs on [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Ponte_da_Arr%C3%A1bida) and its outline in OpenStreetMap. The heights on both sides come from the same Terrain Tiles as those at the Ponte Luís I, as they are, smoothed under the roads that buses take, and sink into the flat map farther on. Where each tree and rock stands is made up.
- And the bridges farther up the river: the Ponte do Infante (by António Adão da Fonseca and José Antonio Fernández Ordóñez), the Ponte Maria Pia (by Gustave Eiffel and Théophile Seyrig, without trains since 1991), the Ponte de São João (by Edgar Cardoso) and the Ponte do Freixo (by António Reis), after photographs on Wikimedia Commons ([Infante](https://commons.wikimedia.org/wiki/Category:Ponte_do_Infante_Dom_Henrique), [Maria Pia](https://commons.wikimedia.org/wiki/Category:Ponte_de_D._Maria_Pia), [São João](https://commons.wikimedia.org/wiki/Category:Ponte_de_S%C3%A3o_Jo%C3%A3o_(Porto)), [Freixo](https://commons.wikimedia.org/wiki/Category:Ponte_do_Freixo)) and OpenStreetMap. Some measures are estimates. The heights around them come from the same Terrain Tiles, evened out under the tracks and roads. Where each tree and rock stands is made up.
- And the gardens of the Palácio de Cristal, after photographs on [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Jardins_do_Pal%C3%A1cio_de_Cristal_(Porto)) and outlines in OpenStreetMap. Of the Biblioteca Municipal Almeida Garrett there was no free photograph, so only its outline is true and its walls are a guess. Where each tree, flower and peacock is, is made up.
