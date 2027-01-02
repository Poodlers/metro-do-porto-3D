import { isHoliday } from '../shared/dates.ts';
import type { Network, Notice, StrikeNotice } from '../shared/types.ts';

export type Language = 'pt' | 'en';

const lateness = (late: number) => {
  const s = Math.abs(Math.round(late));
  return `${s >= 60 ? `${Math.floor(s / 60)} min ` : ''}${s % 60} s`;
};

const en = {
  networks: { metro: 'Metro', stcp: 'STCP buses', unir: 'UNIR buses', metrobus: 'metroBus', tram: 'Historic trams', cp: 'CP Trains' } as Record<Network, string>,
  search: 'Stop or station',
  followIt: (line: string, to: string, wait: string) => `Follow ${line} to ${to}, due: ${wait}`,
  before: 'On another trip first',
  unofficial: 'An unofficial map, not run by any of these operators. Times and positions can be wrong.',
  fold: 'Collapse menu',
  unfold: 'Expand menu',
  tabs: { lines: 'Lines', nearby: 'Nearby', favourites: 'Favourites' },
  shown: 'On the map',
  clear: 'Clear filters',
  linesOf: (network: string) => `${network}: lines`,
  night: 'Night',
  star: 'Add to favourites',
  unstar: 'Remove from favourites',
  noFavourites: 'No favourites yet. Open a stop and press its star to keep it here.',
  notToday: 'Not served on this day',
  noMatch: 'No stop or station matches that.',
  stcpStop: (code: string) => `STCP stop ${code}`,
  unirStop: (code: string) => `UNIR stop ${code}`,
  nearby: {
    looking: 'Finding where you are…',
    again: 'Try again',
    rough: 'Your location is only roughly known, so distances are approximate.',
    hidden: 'Your filters leave no stops to list here. Change what is shown under Lines.',
    towards: (place: string) => `towards ${place}`,
    nothing: 'No departures soon',
    more: (n: number) => `Show ${n} more`,
  },
  present: 'Now',
  pickTime: 'Show another time',
  today: 'Today',
  weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hours: 'Hours',
  minutes: 'Minutes',
  timeOfDay: 'Time of day',
  monthBefore: 'Previous month',
  monthAfter: 'Next month',
  apply: 'Apply',
  noDay: 'there is no timetable for this day',
  loading: "Loading today's timetables…",
  loadFailed: (why: string) => `The timetables could not be loaded: ${why}. Trying again shortly.`,
  startFailed: (why: string) => `The map could not start: ${why}`,
  answered: (status: number) => `the server answered ${status}`,
  hint: 'Click a vehicle to follow it, or a stop to see what comes next.',
  none: 'None running now',
  running: (all: number, live: number) => (live === all ? `${all} running, live` : live ? `${all} running, ${live} live` : `${all} running, scheduled`),

  now: 'now',
  decimal: '.',
  onTime: 'On time',
  lateUnknown: 'Delay unknown',
  late: (s: number) => `${lateness(s)} ${s > 0 ? 'late' : 'early'}`,
  scheduled: 'Scheduled, not live',
  scheduledShort: 'Scheduled',

  asking: 'Asking STCP for live arrivals…',
  nothing: 'Nothing in the next three hours.',
  live: 'Live',

  back: 'Back',
  follow: 'Follow',
  unfollow: 'Stop following',
  stop: 'Stop',
  fullLine: 'Full line',
  to: (place: string) => `to ${place}`,
  next: 'Next',
  at: (place: string) => `At: ${place}`,
  stopped: (place: string) => `Stopped at ${place}`,
  arrived: (place: string) => `Arrived at ${place}`,
  atStop: 'at the stop',
  atStation: 'at the station',
  gone: 'No longer on the map',
  upcoming: (stations: boolean) => `Upcoming ${stations ? 'stations' : 'stops'}`,
  more: (n: number, stations: boolean, last: string) => `${n} more ${stations ? 'station' : 'stop'}${n === 1 ? '' : 's'} to ${last}`,
  source: (n: Network): string => (n === 'cp' ? 'the CP live feed' : n === 'unir' ? 'UNIR' : 'STCP'),
  heard: (source: string, age: number) => `Live from ${source}, last heard ${age} s ago. Between reports the position is estimated.`,
  notHeard: 'Scheduled: this position comes from the timetable, not from the vehicle.',
  bell: 'Ring the bell',
  horn: 'Sound the horn',
  muted: 'Bells and horns are off in the menu',
  sounds: 'Bells and horns',
  soundsNote: 'Heard when following up close',
  unirBus: 'UNIR bus',
  typeUnknown: 'Type unknown',
  type: (name: string) => name,
  fleetNumber: (n: string) => `no. ${n}`,

  strike: {
    title: 'Strike announced',
    short: (timetable: boolean): string => (timetable ? 'Strike timetable' : 'Strike: may not run'),
    free: 'Avoids the strike',
    stuck: 'We found no other way that avoids the strike.',
    text: (n: StrikeNotice) => (n.timetable ? `Running with the strike timetable.${n.text ? ` ${n.text.en}` : ''}`
      : `We couldn't get a strike timetable, so the usual one is shown. Some ${{ metro: 'metros', stcp: 'buses', unir: 'buses', cp: 'trains' }[n.network]} may not run.`),
  },
  notice: (n: Exclude<Notice, StrikeNotice>) =>
    n.kind === 'reused' && isHoliday(n.date) ? `The ${n.timetable} timetable has no holiday service for ${n.date}, so that of ${n.used} is used instead.`
    : n.kind === 'reused' ? `The ${n.timetable} timetable does not cover ${n.date}, so ${n.used} is used instead.`
    : n.kind === 'missing' ? `No ${n.timetable} timetable could be loaded.`
    : 'A CP Cut-off Station is missing from the timetable, so some trains may show too far out.',
  plan: {
    modes: { live: 'Live map', plan: 'Trip Planner' },
    from: 'Choose a starting point', to: 'Choose a destination',
    swap: 'Swap start and destination', erase: 'Clear',
    pins: 'Drop pins', here: 'My location',
    dropFrom: 'Click the map to drop the starting point', dropTo: 'Now click where you want to go', cancel: 'Cancel',
    noPlace: 'Your location could not be found.', outside: 'That is outside the area the planner covers.',
    when: { now: 'Leave now', leave: 'Depart at', arrive: 'Arrive by' }, whenLabel: 'When', timeLabel: 'Date and time',
    using: 'Networks to use', pin: 'Pin on the map', near: (street: string) => `Near ${street}`, me: 'My location',
    start: 'Where to? Type a place, an address or a stop, or drop pins on the map.',
    loading: 'Getting places and paths ready…', failed: 'The planner could not be loaded. Check your connection and try again.', retry: 'Try again',
    searching: 'Looking for the best ways…', none: 'No way found at that time. Try another time, or allow more networks.', noMatch: 'No place matches that.',
    broken: 'A delay breaks a connection in this journey. Another suggestion may be better.', gone: 'This journey has left already.',
    minutes: (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim()),
    direct: 'Direct', transfers: (n: number) => `${n} transfer${n === 1 ? '' : 's'}`, onFoot: 'On foot', walking: (d: string) => `${d} on foot`,
    leaves: (time: string, stop: string) => `${time} from ${stop}`,
    walk: (d: string, to: string) => `Walk ${d} to ${to}`, walkEnd: (d: string) => `Walk ${d} to your destination`, wait: (m: string) => `Wait ${m}`,
    towards: (to: string) => `towards ${to}`, stops: (n: number, m: string) => `${n} stop${n === 1 ? '' : 's'} · ${m}`,
    liveLate: (text: string) => `Live · ${text}`, scheduled: 'Scheduled', off: (stop: string) => `Get off at ${stop}`,
    play: 'Play this journey in 3D', next: (stop: string) => `Next: ${stop}`, avatar: 'Choose who travels', avatars: { alien: 'Alien', traveller: 'Boy', dragon: 'Dragão' }, playShort: 'Play', origin: 'Start', destination: 'Destination',
    getOn: (line: string, to: string) => `Get on ${line} towards ${to}`, goDown: 'Down to the platform', change: (line: string, platform: string | null) => `Change to ${line}${platform ? ` · platform ${platform}` : ''}`, goUp: 'Back up to the street', leave: 'Out to the square', atStop: (stop: string) => `Here it is: ${stop}`, arrived: 'You have arrived!', timeline: 'Time of the journey',
    pause: 'Pause', resume: 'Resume', exit: 'Leave the animation', faster: 'Speed',
    kinds: { landmark: 'Landmark', park: 'Park', area: 'Area', health: 'Health', education: 'Education', mall: 'Shopping centre', shop: 'Shop', food: 'Food and drink', lodging: 'Hotel', office: 'Office', worship: 'Church', sport: 'Sport', parking: 'Car park', transport: 'Transport', other: 'Place', street: 'Street', address: 'Address' } as Record<string, string>,
  },
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  here: 'Go to my location',
  hereYou: 'You are here',
  hereDenied: 'Your browser is not letting this site see your location. You can allow it in the site settings, next to the address.',
  hereUnknown: 'Your location could not be found.',
  hereOutside: 'You are outside the area of this map.',
  north: 'Drag to rotate map, click to reset north',
  credits: 'Toggle attribution',
};

const pt: typeof en = {
  networks: { metro: 'Metro', stcp: 'Autocarros STCP', unir: 'Autocarros UNIR', metrobus: 'metroBus', tram: 'Elétricos', cp: 'Comboios CP' },
  search: 'Paragem ou estação',
  followIt: (line, to, wait) => `Seguir ${line} para ${to}, chegada: ${wait}`,
  before: 'Ainda noutra viagem',
  unofficial: 'Mapa não oficial, sem ligação aos operadores. Os horários e as posições podem ter erros.',
  fold: 'Recolher menu',
  unfold: 'Expandir menu',
  tabs: { lines: 'Linhas', nearby: 'Perto', favourites: 'Favoritos' },
  shown: 'No mapa',
  clear: 'Limpar filtros',
  linesOf: (network) => `${network}: linhas`,
  night: 'Noite',
  star: 'Adicionar aos favoritos',
  unstar: 'Remover dos favoritos',
  noFavourites: 'Ainda não há favoritos. Abra uma paragem e carregue na estrela para a guardar aqui.',
  notToday: 'Sem serviço neste dia',
  noMatch: 'Nenhuma paragem ou estação encontrada.',
  stcpStop: (code) => `Paragem STCP ${code}`,
  unirStop: (code) => `Paragem UNIR ${code}`,
  nearby: {
    looking: 'A procurar a sua localização…',
    again: 'Tentar de novo',
    rough: 'A sua localização é apenas aproximada, tal como as distâncias.',
    hidden: 'Os filtros não deixam nenhuma paragem para mostrar aqui. Mude o que é mostrado em Linhas.',
    towards: (place) => `para ${place}`,
    nothing: 'Sem partidas em breve',
    more: (n) => `Mostrar mais ${n}`,
  },
  present: 'Agora',
  pickTime: 'Mostrar outra hora',
  today: 'Hoje',
  weekdays: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'],
  months: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  hours: 'Horas',
  minutes: 'Minutos',
  timeOfDay: 'Hora do dia',
  monthBefore: 'Mês anterior',
  monthAfter: 'Mês seguinte',
  apply: 'Aplicar',
  noDay: 'não há horário para este dia',
  loading: 'A carregar os horários de hoje…',
  loadFailed: (why) => `Não foi possível carregar os horários: ${why}. Nova tentativa dentro de momentos.`,
  startFailed: (why) => `Não foi possível abrir o mapa: ${why}`,
  answered: (status) => `o servidor respondeu ${status}`,
  hint: 'Clique num veículo para o seguir, ou numa paragem para ver o que vem a seguir.',
  none: 'Nenhum em circulação',
  running: (all, live) => (live === all ? `${all} em circulação, em direto` : live ? `${all} em circulação, ${live} em direto` : `${all} em circulação, pelo horário`),

  now: 'agora',
  decimal: ',',
  onTime: 'A horas',
  lateUnknown: 'Atraso desconhecido',
  late: (s) => (s > 0 ? `${lateness(s)} de atraso` : `${lateness(s)} adiantado`),
  scheduled: 'Pelo horário, não em direto',
  scheduledShort: 'Agendado',

  asking: 'A pedir à STCP as chegadas em direto…',
  nothing: 'Nada nas próximas três horas.',
  live: 'Em direto',

  back: 'Voltar',
  follow: 'Seguir',
  unfollow: 'Deixar de seguir',
  stop: 'Parar',
  fullLine: 'Linha completa',
  to: (place) => `para ${place}`,
  next: 'Próxima',
  at: (place) => `Na paragem: ${place}`,
  stopped: (place) => `Parado em ${place}`,
  arrived: (place) => `Chegou a ${place}`,
  atStop: 'na paragem',
  atStation: 'na estação',
  gone: 'Já não está no mapa',
  upcoming: (stations) => `Próximas ${stations ? 'estações' : 'paragens'}`,
  more: (n, stations, last) => `Mais ${n} ${stations ? (n === 1 ? 'estação' : 'estações') : n === 1 ? 'paragem' : 'paragens'} até ${last}`,
  source: (n) => (n === 'cp' ? 'dados da CP' : n === 'unir' ? 'dados da UNIR' : 'dados da STCP'),
  heard: (source, age) => `Em direto, com ${source} de há ${age} s. Entre atualizações, a posição é estimada.`,
  notHeard: 'Pelo horário: esta posição vem do horário, não do veículo.',
  bell: 'Tocar o sino',
  horn: 'Tocar a buzina',
  muted: 'Os sinos e buzinas estão desligados no menu',
  sounds: 'Sinos e buzinas',
  soundsNote: 'Ouvem-se ao seguir de perto',
  unirBus: 'Autocarro UNIR',
  typeUnknown: 'Modelo desconhecido',
  type: (name) => name.replace('articulated', 'articulado').replace('double-decker', 'de dois pisos').replace('electric', 'elétrico'),
  fleetNumber: (n) => `n.º ${n}`,

  strike: {
    title: 'Greve anunciada',
    short: (timetable) => (timetable ? 'Horário de greve' : 'Greve: pode não circular'),
    free: 'Evita a greve',
    stuck: 'Não encontrámos outra forma que evite a greve.',
    text: (n) => (n.timetable ? `A circular com o horário de greve.${n.text ? ` ${n.text.pt}` : ''}`
      : `Não conseguimos obter o horário de greve, por isso é mostrado o habitual. Alguns ${{ metro: 'metros', stcp: 'autocarros', unir: 'autocarros', cp: 'comboios' }[n.network]} podem não circular.`),
  },
  notice: (n) =>
    n.kind === 'reused' && isHoliday(n.date) ? `O horário ${n.timetable} não tem serviço de feriado para ${n.date}, por isso é usado o de ${n.used}.`
    : n.kind === 'reused' ? `O horário ${n.timetable} não abrange ${n.date}, por isso é usado o de ${n.used}.`
    : n.kind === 'missing' ? `Não foi possível carregar o horário ${n.timetable}.`
    : 'Falta no horário uma das estações onde o mapa da CP termina, por isso alguns comboios podem aparecer demasiado longe.',
  plan: {
    modes: { live: 'Mapa ao vivo', plan: 'Planear viagem' },
    from: 'Escolha o ponto de partida', to: 'Escolha o destino',
    swap: 'Trocar partida e destino', erase: 'Limpar',
    pins: 'Marcar no mapa', here: 'A minha posição',
    dropFrom: 'Clique no mapa para marcar a partida', dropTo: 'Agora clique no destino', cancel: 'Cancelar',
    noPlace: 'Não foi possível encontrar a sua posição.', outside: 'Fica fora da área abrangida.',
    when: { now: 'Sair agora', leave: 'Partir às', arrive: 'Chegar até' }, whenLabel: 'Quando', timeLabel: 'Data e hora',
    using: 'Redes a usar', pin: 'Ponto no mapa', near: (street) => `Perto de ${street}`, me: 'A minha posição',
    start: 'Para onde vamos? Escreva um local, uma morada ou uma paragem, ou marque pontos no mapa.',
    loading: 'A preparar locais e caminhos…', failed: 'Não foi possível carregar o planeador. Verifique a ligação e tente de novo.', retry: 'Tentar de novo',
    searching: 'À procura dos melhores percursos…', none: 'Nenhum percurso a essa hora. Tente outra hora ou permita mais redes.', noMatch: 'Nenhum local encontrado.',
    broken: 'Um atraso impede uma ligação nesta viagem. Outra sugestão pode ser melhor.', gone: 'Esta viagem já começou.',
    minutes: (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim()),
    direct: 'Direto', transfers: (n) => `${n} transbordo${n === 1 ? '' : 's'}`, onFoot: 'A pé', walking: (d) => `${d} a pé`,
    leaves: (time, stop) => `${time} de ${stop}`,
    walk: (d, to) => `Caminhar ${d} até ${to}`, walkEnd: (d) => `Caminhar ${d} até ao destino`, wait: (m) => `Esperar ${m}`,
    towards: (to) => `direção ${to}`, stops: (n, m) => `${n} parage${n === 1 ? 'm' : 'ns'} · ${m}`,
    liveLate: (text) => `Em direto · ${text}`, scheduled: 'Pelo horário', off: (stop) => `Sair em ${stop}`,
    play: 'Ver esta viagem em 3D', next: (stop) => `Próxima: ${stop}`, avatar: 'Escolher quem viaja', avatars: { alien: 'Extraterrestre', traveller: 'Rapaz', dragon: 'Dragão' }, playShort: 'Ver', origin: 'Partida', destination: 'Destino',
    getOn: (line, to) => `Entrar no ${line}, direção ${to}`, goDown: 'Descer à plataforma', change: (line, platform) => `Mudar para ${line}${platform ? ` · cais ${platform}` : ''}`, goUp: 'De volta à rua', leave: 'Sair para a praça', atStop: (stop) => `É aqui: ${stop}`, arrived: 'Chegou ao destino!', timeline: 'Hora da viagem',
    pause: 'Pausar', resume: 'Continuar', exit: 'Sair da animação', faster: 'Velocidade',
    kinds: { landmark: 'Ponto de interesse', park: 'Parque', area: 'Zona', health: 'Saúde', education: 'Ensino', mall: 'Centro comercial', shop: 'Loja', food: 'Restauração', lodging: 'Alojamento', office: 'Serviços', worship: 'Igreja', sport: 'Desporto', parking: 'Estacionamento', transport: 'Transportes', other: 'Local', street: 'Rua', address: 'Morada' },
  },
  zoomIn: 'Aproximar',
  zoomOut: 'Afastar',
  here: 'Ir para a minha localização',
  hereYou: 'Está aqui',
  hereDenied: 'O navegador não permite que este site veja a sua localização. Pode autorizá-lo nas definições do site, junto ao endereço.',
  hereUnknown: 'Não foi possível encontrar a sua localização.',
  hereOutside: 'Está fora da área deste mapa.',
  north: 'Arraste para rodar o mapa, clique para repor o norte',
  credits: 'Mostrar ou ocultar créditos',
};

const TEXTS = { pt, en };
const KEY = 'language';

export let language: Language = 'en';
/** Every text of the interface, in the language chosen. */
export let t = en;

export function setLanguage(l: Language): void {
  language = l;
  t = TEXTS[l];
  try {
    localStorage.setItem(KEY, l);
  } catch {
    // Not remembered, then.
  }
}

/** The language chosen last time. */
export function rememberedLanguage(): Language {
  try {
    return localStorage.getItem(KEY) === 'pt' ? 'pt' : 'en';
  } catch {
    return 'en';
  }
}
