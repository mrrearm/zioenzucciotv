import type { EpgProgram } from '../types/tv';

interface ScheduleTemplateSlot {
  startHour: number;
  startMin: number;
  endHour: number;
  endMin: number;
  title: string;
  category: string;
  description: string;
}

const CHANNEL_TEMPLATES: Record<string, ScheduleTemplateSlot[]> = {
  'rsi-la-1': [
    { startHour: 6, startMin: 30, endHour: 9, endMin: 0, title: 'Euronews · Rassegna del Mattino', category: 'Informazione', description: 'Aggiornamenti internazionali, meteo della Svizzera Italiana e notizie del mattino.' },
    { startHour: 9, startMin: 0, endHour: 11, endMin: 0, title: 'Documentari della Svizzera Italiana', category: 'Documentario', description: 'Viaggi, natura alpina, storia del Ticino e approfondimenti culturali.' },
    { startHour: 11, startMin: 0, endHour: 12, endMin: 30, title: 'Cuochi d’Artificio', category: 'Cucina', description: 'Ricette del territorio, ingredienti locali e ospiti in cucina su RSI LA 1.' },
    { startHour: 12, startMin: 30, endHour: 13, endMin: 15, title: 'Telegiornale Flash & Meteo', category: 'Informazione', description: 'Edizione meridiana dell’informazione RSI con collegamenti da Lugano, Bellinzona e Berna.' },
    { startHour: 13, startMin: 15, endHour: 15, endMin: 30, title: 'Cinema Pomeridiano', category: 'Cinema', description: 'Film europeo in lingua italiana senza interruzioni pubblicitarie.' },
    { startHour: 15, startMin: 30, endHour: 18, endMin: 10, title: 'Serie TV · Storie di Confine', category: 'Serie TV', description: 'Doppio episodio della serie drammatica in prima visione svizzera.' },
    { startHour: 18, startMin: 10, endHour: 19, endMin: 0, title: 'Zerovero', category: 'Quiz', description: 'Il gioco a premi quotidiano di RSI LA 1 dedicato alle parole e alla lingua italiana.' },
    { startHour: 19, startMin: 0, endHour: 20, endMin: 0, title: 'Il Quotidiano', category: 'Attualità', description: 'Cronaca, territorio, storie e voci dal Canton Ticino e dal Grigioni italiano.' },
    { startHour: 20, startMin: 0, endHour: 20, endMin: 40, title: 'Telegiornale RSI', category: 'Informazione', description: 'Edizione principale del TG della Radiotelevisione svizzera con approfondimenti e Meteo.' },
    { startHour: 20, startMin: 40, endHour: 21, endMin: 10, title: 'Via col Vento · Meteo e Cultura', category: 'Cultura', description: 'Previsioni dettagliate per le Alpi e anticipazioni della serata.' },
    { startHour: 21, startMin: 10, endHour: 23, endMin: 0, title: 'Patti Chiari / Falò · Prima Serata', category: 'Inchiesta', description: 'Inchieste settimanali, tutela dei consumatori e grandi reportage d’attualità.' },
    { startHour: 23, startMin: 0, endHour: 24, endMin: 0, title: 'TG Notte & Cinema d’Autore', category: 'Cinema', description: 'Ultima edizione del telegiornale seguita dalla rassegna cinematografica notturna.' },
  ],
  'rsi-la-2': [
    { startHour: 6, startMin: 30, endHour: 10, endMin: 0, title: 'Mattina Sport · Repliche ed Highlights', category: 'Sport', description: 'Il meglio delle competizioni della notte: sci alpino, hockey su ghiaccio e motori.' },
    { startHour: 10, startMin: 0, endHour: 12, endMin: 30, title: 'Serie TV Internazionali', category: 'Serie TV', description: 'Maratona di serie poliziesche e action in doppia lingua italiano/originale.' },
    { startHour: 12, startMin: 30, endHour: 14, endMin: 30, title: 'Diretta Sportiva Pomeridiana', category: 'Sport', description: 'Coppa del Mondo di Sci, ciclismo e grandi appuntamenti internazionali con telecronaca italiana.' },
    { startHour: 14, startMin: 30, endHour: 17, endMin: 30, title: 'Cinema Action & Avventura', category: 'Cinema', description: 'Grande cinema internazionale in alta definizione su RSI LA 2.' },
    { startHour: 17, startMin: 30, endHour: 19, endMin: 30, title: 'Sport Live · Prepartita & Approfondimenti', category: 'Sport', description: 'Collegamenti dagli stadi, analisi tattiche e interviste a bordo campo.' },
    { startHour: 19, startMin: 30, endHour: 20, endMin: 45, title: 'Sport Sera', category: 'Sport', description: 'Tutti i risultati della giornata, Super League svizzera, Serie A e sport invernali.' },
    { startHour: 20, startMin: 45, endHour: 23, endMin: 0, title: 'Grande Evento Live · Calcio / Hockey / Motori', category: 'Sport', description: 'Diretta esclusiva della sfida di cartello serale con commento in italiano.' },
    { startHour: 23, startMin: 0, endHour: 24, endMin: 0, title: 'La Domenica Sportiva RSI · Postpartita', category: 'Sport', description: 'Moviola, interviste a caldo e sintesi di tutti gli incontri della serata.' },
  ],
  'tv8': [
    { startHour: 6, startMin: 30, endHour: 9, endMin: 30, title: 'Sky TG24 Mattina su TV8', category: 'Informazione', description: 'Rassegna stampa, economia e ultime notizie in diretta.' },
    { startHour: 9, startMin: 30, endHour: 12, endMin: 0, title: '4 Hotel con Bruno Barbieri', category: 'Intrattenimento', description: 'Sfida tra albergatori italiani per conquistare il titolo di miglior struttura.' },
    { startHour: 12, startMin: 0, endHour: 14, endMin: 0, title: 'Alessandro Borghese · 4 Ristoranti', category: 'Cucina', description: 'Quattro ristoratori della stessa area si sfidano su location, menu, servizio e conto.' },
    { startHour: 14, startMin: 0, endHour: 17, endMin: 30, title: 'Cinema Pomeridiano TV8', category: 'Cinema', description: 'Doppio appuntamento con i film romantici e thriller del pomeriggio.' },
    { startHour: 17, startMin: 30, endHour: 19, endMin: 15, title: 'Bruno Barbieri · 4 Hotel', category: 'Intrattenimento', description: 'Nuova tappa tra le migliori ospitalità d’Italia.' },
    { startHour: 19, startMin: 15, endHour: 20, endMin: 30, title: '4 Ristoranti · Edizione Serale', category: 'Cucina', description: 'Lo chef Alessandro Borghese valuta le specialità della tradizione locale.' },
    { startHour: 20, startMin: 30, endHour: 21, endMin: 30, title: '100% Italia', category: 'Quiz', description: 'Nicola Savino conduce il game show basato sulle abitudini degli italiani.' },
    { startHour: 21, startMin: 30, endHour: 23, endMin: 30, title: 'Prima Serata TV8 · GialappaShow / Sport / Cinema', category: 'Intrattenimento', description: 'Grandi serate di spettacolo, motori o coppe europee in chiaro su TV8.' },
    { startHour: 23, startMin: 30, endHour: 24, endMin: 0, title: 'TV8 Sport & Highlights', category: 'Sport', description: 'Sintesi delle gare di Formula 1, MotoGP e calcio europeo.' },
  ],
  'canale-5': [
    { startHour: 6, startMin: 0, endHour: 8, endMin: 40, title: 'Prima Pagina TG5 & TG5 Mattina', category: 'Informazione', description: 'Tutte le notizie del risveglio, viabilità, borsa e meteo.' },
    { startHour: 8, startMin: 40, endHour: 11, endMin: 0, title: 'Mattino Cinque News', category: 'Attualità', description: 'Cronaca, politica e approfondimenti in diretta dallo studio di Cologno Monzese.' },
    { startHour: 11, startMin: 0, endHour: 13, endMin: 0, title: 'Forum', category: 'Attualità', description: 'Cause civili e storie di vita quotidiana giudicate in studio.' },
    { startHour: 13, startMin: 0, endHour: 13, endMin: 40, title: 'TG5 Giorno', category: 'Informazione', description: 'Edizione delle 13 del telegiornale dell’ammiraglia Mediaset.' },
    { startHour: 13, startMin: 40, endHour: 14, endMin: 45, title: 'Beautiful & Endless Love', category: 'Soap', description: 'Nuovi episodi delle soap più amate del pomeriggio.' },
    { startHour: 14, startMin: 45, endHour: 17, endMin: 0, title: 'Uomini e Donne & Amici Daytime', category: 'Intrattenimento', description: 'Storie, emozioni e il racconto quotidiano della scuola di talenti.' },
    { startHour: 17, startMin: 0, endHour: 18, endMin: 45, title: 'Pomeriggio Cinque', category: 'Attualità', description: 'Collegamenti in diretta sui fatti del giorno e ospiti in studio.' },
    { startHour: 18, startMin: 45, endHour: 20, endMin: 0, title: 'La Ruota della Fortuna / Caduta Libera', category: 'Quiz', description: 'Il preserale di Canale 5 con sfide a colpi di parole e cultura generale.' },
    { startHour: 20, startMin: 0, endHour: 20, endMin: 35, title: 'TG5 Sera', category: 'Informazione', description: 'Edizione principale del telegiornale con servizi esclusivi e Meteo.it.' },
    { startHour: 20, startMin: 35, endHour: 21, endMin: 30, title: 'Striscia la Notizia', category: 'Satira', description: 'Il TG satirico con inchieste, inviati e segnalazioni da tutta Italia.' },
    { startHour: 21, startMin: 30, endHour: 24, endMin: 0, title: 'Grande Show / Fiction Prima Serata', category: 'Intrattenimento', description: 'Appuntamento di punta della prima serata di Canale 5.' },
  ],
  'rai-1': [
    { startHour: 6, startMin: 30, endHour: 9, endMin: 50, title: 'TG1 Mattina & Unomattina', category: 'Informazione', description: 'Notizie, collegamenti in diretta e temi di attualità per iniziare la giornata.' },
    { startHour: 9, startMin: 50, endHour: 11, endMin: 55, title: 'Storie Italiane', category: 'Attualità', description: 'Inchieste sociali, testimonianze e cronaca in diretta.' },
    { startHour: 11, startMin: 55, endHour: 13, endMin: 30, title: 'È sempre mezzogiorno!', category: 'Cucina', description: 'Antonella Clerici e i cuochi italiani preparano i piatti della tradizione.' },
    { startHour: 13, startMin: 30, endHour: 14, endMin: 5, title: 'TG1 Giorno', category: 'Informazione', description: 'Edizione meridiana del telegiornale della prima rete Rai.' },
    { startHour: 14, startMin: 5, endHour: 16, endMin: 55, title: 'La Volta Buona & Il Paradiso delle Signore', category: 'Intrattenimento', description: 'Interviste, spettacolo e nuova puntata della soap storica.' },
    { startHour: 16, startMin: 55, endHour: 18, endMin: 45, title: 'La Vita in Diretta', category: 'Attualità', description: 'Attualità, cronaca e spettacolo con inviati in tutta Italia.' },
    { startHour: 18, startMin: 45, endHour: 20, endMin: 0, title: 'L’Eredità', category: 'Quiz', description: 'La sfida finale della Ghigliottina nel quiz più longevo della TV italiana.' },
    { startHour: 20, startMin: 0, endHour: 20, endMin: 35, title: 'TG1 Sera', category: 'Informazione', description: 'Edizione principale del TG1 con aggiornamenti dall’Italia e dal mondo.' },
    { startHour: 20, startMin: 35, endHour: 21, endMin: 30, title: 'Affari Tuoi', category: 'Quiz', description: 'Il gioco dei pacchi con i rappresentanti delle venti regioni italiane.' },
    { startHour: 21, startMin: 30, endHour: 23, endMin: 30, title: 'Fiction / Grande Varietà Rai 1', category: 'Fiction', description: 'Prima serata ammiraglia Rai con serie evento e spettacolo dal vivo.' },
    { startHour: 23, startMin: 30, endHour: 24, endMin: 0, title: 'Porta a Porta', category: 'Attualità', description: 'Approfondimento serale su politica, economia e società.' },
  ],
  'la7': [
    { startHour: 7, startMin: 0, endHour: 9, endMin: 40, title: 'Omnibus', category: 'Informazione', description: 'Rassegna stampa ragionata e dibattito sui temi politici ed economici.' },
    { startHour: 9, startMin: 40, endHour: 11, endMin: 0, title: 'Coffee Break', category: 'Attualità', description: 'Approfondimento quotidiano con ospiti in studio e sondaggi.' },
    { startHour: 11, startMin: 0, endHour: 13, endMin: 30, title: 'L’Aria che Tira', category: 'Attualità', description: 'Economia, politica e collegamenti dal territorio in diretta.' },
    { startHour: 13, startMin: 30, endHour: 14, endMin: 15, title: 'TG LA7 Giorno', category: 'Informazione', description: 'Notiziario dell’ora di pranzo della redazione di LA7.' },
    { startHour: 14, startMin: 15, endHour: 17, endMin: 0, title: 'Tagadà', category: 'Attualità', description: 'Pomeriggio di informazione, interviste e analisi sui fatti del giorno.' },
    { startHour: 17, startMin: 0, endHour: 19, endMin: 55, title: 'La Torre di Babele / Serie Storica', category: 'Cultura', description: 'Documentari, storia e serie investigative del tardo pomeriggio.' },
    { startHour: 19, startMin: 55, endHour: 20, endMin: 35, title: 'TG LA7 · Enrico Mentana', category: 'Informazione', description: 'Edizione serale del telegiornale diretto da Enrico Mentana.' },
    { startHour: 20, startMin: 35, endHour: 21, endMin: 15, title: 'Otto e Mezzo', category: 'Attualità', description: 'Lilli Gruber analizza il fatto del giorno con giornalisti ed esperti.' },
    { startHour: 21, startMin: 15, endHour: 24, endMin: 0, title: 'Prima Serata LA7 · Piazzapulita / DiMartedì / Propaganda Live', category: 'Inchiesta', description: 'Reportage, dibattiti e inchieste in diretta fino a mezzanotte.' },
  ],
};

function buildGenericSchedule(channelName: string, network: string): ScheduleTemplateSlot[] {
  const isNews = /news|tg|euronews/i.test(channelName);
  const isSport = /sport/i.test(channelName);
  const isMusic = /rtl|radio|deejay/i.test(channelName);
  const isKids = /gulp|yoyo/i.test(channelName);
  const isMovie = /movie|iris|cine|warner|twentyseven/i.test(channelName);

  if (isNews) {
    return [
      { startHour: 6, startMin: 0, endHour: 9, endMin: 0, title: `${channelName} · Rassegna Stampa Live`, category: 'Informazione', description: `Diretta continua con le prime pagine dei quotidiani e collegamenti dalle redazioni ${network}.` },
      { startHour: 9, startMin: 0, endHour: 12, endMin: 30, title: 'Mattina in Diretta · Economia e Esteri', category: 'Informazione', description: 'Aggiornamenti in tempo reale dai mercati, dalla politica e dal mondo.' },
      { startHour: 12, startMin: 30, endHour: 15, endMin: 0, title: 'Edizione del Giorno & Speciale Cronaca', category: 'Informazione', description: 'Collegamenti con gli inviati sul territorio e interviste in studio.' },
      { startHour: 15, startMin: 0, endHour: 18, endMin: 30, title: 'Pomeriggio Live · Notizie e Meteo', category: 'Informazione', description: 'Flusso continuo di notizie ogni mezz’ora con approfondimenti tematici.' },
      { startHour: 18, startMin: 30, endHour: 21, endMin: 0, title: 'Edizione Serale & Analisi', category: 'Informazione', description: 'Sintesi dei principali avvenimenti italiani e internazionali.' },
      { startHour: 21, startMin: 0, endHour: 24, endMin: 0, title: 'Notte Live · Speciali e Rassegna Anticipata', category: 'Informazione', description: 'Approfondimenti notturni e anticipazioni dei quotidiani di domani.' },
    ];
  }

  if (isSport) {
    return [
      { startHour: 6, startMin: 30, endHour: 10, endMin: 0, title: 'Sport Mattina · Sintesi e Repliche', category: 'Sport', description: 'Highlights delle competizioni nazionali e internazionali.' },
      { startHour: 10, startMin: 0, endHour: 13, endMin: 30, title: 'Diretta Discipline Olimpiche & Ciclismo', category: 'Sport', description: 'Gare live con telecronaca e analisi tecnica in italiano.' },
      { startHour: 13, startMin: 30, endHour: 17, endMin: 0, title: 'Pomeriggio Sportivo · Eventi Live', category: 'Sport', description: 'Calcio giovanile, pallavolo, basket e motori in diretta.' },
      { startHour: 17, startMin: 0, endHour: 20, endMin: 0, title: 'TG Sport & Rubriche di Approfondimento', category: 'Sport', description: 'Tutte le ultime dai ritiri, calciomercato e classifiche aggiornate.' },
      { startHour: 20, startMin: 0, endHour: 23, endMin: 0, title: 'Match di Prima Serata', category: 'Sport', description: 'Incontro principale della serata in diretta integrale.' },
      { startHour: 23, startMin: 0, endHour: 24, endMin: 0, title: 'Terzo Tempo · Commenti e Moviola', category: 'Sport', description: 'Interviste post-partita e sintesi della giornata sportiva.' },
    ];
  }

  if (isMusic) {
    return [
      { startHour: 6, startMin: 0, endHour: 10, endMin: 0, title: `${channelName} · Buongiorno in Musica`, category: 'Musica', description: 'I successi del momento, news del mattino e intrattenimento in diretta.' },
      { startHour: 10, startMin: 0, endHour: 14, endMin: 0, title: 'Hit Parade & Diretta dagli Studi', category: 'Musica', description: 'Ospiti musicali, interviste agli artisti e nuove uscite.' },
      { startHour: 14, startMin: 0, endHour: 18, endMin: 0, title: 'Pomeriggio Live · Classifiche & Videoclip', category: 'Musica', description: 'Selezione musicale continua e collegamenti con gli ascoltatori.' },
      { startHour: 18, startMin: 0, endHour: 21, endMin: 0, title: 'Drive Time · Le Hit della Sera', category: 'Musica', description: 'Ritmo, attualità e musica dal vivo per il rientro a casa.' },
      { startHour: 21, startMin: 0, endHour: 24, endMin: 0, title: 'Night Session & Concerti Live', category: 'Musica', description: 'Esibizioni dal vivo e grandi classici della musica italiana e internazionale.' },
    ];
  }

  if (isKids) {
    return [
      { startHour: 6, startMin: 30, endHour: 10, endMin: 0, title: 'Buongiorno Cartoni', category: 'Ragazzi', description: 'Le serie animate più amate per iniziare la mattina con il sorriso.' },
      { startHour: 10, startMin: 0, endHour: 13, endMin: 30, title: 'Avventure e Storie Animate', category: 'Ragazzi', description: 'Episodi educativi, giochi creativi e cartoni in lingua italiana.' },
      { startHour: 13, startMin: 30, endHour: 17, endMin: 0, title: 'Pomeriggio in Allegria', category: 'Ragazzi', description: 'Maratona di serie animate e laboratori creativi.' },
      { startHour: 17, startMin: 0, endHour: 20, endMin: 30, title: 'Prime Visioni Ragazzi', category: 'Ragazzi', description: 'Nuovi episodi delle serie di punta del palinsesto.' },
      { startHour: 20, startMin: 30, endHour: 24, endMin: 0, title: 'Storie della Buonanotte', category: 'Ragazzi', description: 'Racconti rilassanti e animazione per la sera.' },
    ];
  }

  if (isMovie) {
    return [
      { startHour: 7, startMin: 0, endHour: 9, endMin: 30, title: 'Cinema del Mattino · Commedia Classica', category: 'Cinema', description: 'Un grande classico del cinema restaurato in alta definizione.' },
      { startHour: 9, startMin: 30, endHour: 12, endMin: 0, title: 'Rassegna d’Autore', category: 'Cinema', description: 'Capolavori premiati ai festival internazionali.' },
      { startHour: 12, startMin: 0, endHour: 14, endMin: 30, title: 'Film di Mezzogiorno', category: 'Cinema', description: 'Avventura e commedia per tutta la famiglia.' },
      { startHour: 14, startMin: 30, endHour: 17, endMin: 0, title: 'Pomeriggio Cinema · Thriller & Azione', category: 'Cinema', description: 'Adrenalina e grandi interpreti del cinema internazionale.' },
      { startHour: 17, startMin: 0, endHour: 19, endMin: 15, title: 'Speciale Cinema & Backstage', category: 'Cinema', description: 'Film cult seguito da curiosità dal set e interviste.' },
      { startHour: 19, startMin: 15, endHour: 21, endMin: 15, title: 'Anteprima Serale · Commedia all’Italiana', category: 'Cinema', description: 'I protagonisti indimenticabili del grande schermo italiano.' },
      { startHour: 21, startMin: 15, endHour: 23, endMin: 15, title: `Prima Serata ${channelName} · Grande Film`, category: 'Cinema', description: 'Titolo di punta della serata in versione integrale.' },
      { startHour: 23, startMin: 15, endHour: 24, endMin: 0, title: 'Cinema di Seconda Serata', category: 'Cinema', description: 'Proiezione notturna dedicata agli appassionati di cinema.' },
    ];
  }

  return [
    { startHour: 6, startMin: 30, endHour: 9, endMin: 30, title: `${channelName} Mattina`, category: 'Attualità', description: `Informazione, rubriche e intrattenimento mattutino a cura di ${network}.` },
    { startHour: 9, startMin: 30, endHour: 12, endMin: 30, title: 'Serie & Storie del Giorno', category: 'Serie TV', description: 'Doppio episodio delle serie di successo in lingua italiana.' },
    { startHour: 12, startMin: 30, endHour: 14, endMin: 30, title: 'Appuntamento di Mezzogiorno', category: 'Intrattenimento', description: 'Notizie, cucina e rubriche dedicate all’attualità italiana.' },
    { startHour: 14, startMin: 30, endHour: 17, endMin: 30, title: `Pomeriggio su ${channelName}`, category: 'Intrattenimento', description: 'Documentari, serie TV e film selezionati per il pomeriggio.' },
    { startHour: 17, startMin: 30, endHour: 19, endMin: 30, title: 'Preserale & Serie TV', category: 'Serie TV', description: 'Episodi in prima visione e approfondimenti del tardo pomeriggio.' },
    { startHour: 19, startMin: 30, endHour: 21, endMin: 15, title: 'Access Prime Time', category: 'Intrattenimento', description: 'Notizie della sera e programma di lancio verso la prima serata.' },
    { startHour: 21, startMin: 15, endHour: 23, endMin: 15, title: `Prima Serata · ${channelName}`, category: 'Prima Serata', description: `Programma principale della serata su ${channelName} (${network}).` },
    { startHour: 23, startMin: 15, endHour: 24, endMin: 0, title: 'Seconda Serata & Approfondimenti', category: 'Cultura', description: 'Rubriche notturne, repliche e cinema di fine giornata.' },
  ];
}

export function generateDailyFallbackEpg(
  channelId: string,
  channelName: string,
  network: string,
  referenceDate: Date = new Date()
): EpgProgram[] {
  const slots = CHANNEL_TEMPLATES[channelId] ?? buildGenericSchedule(channelName, network);
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const day = referenceDate.getDate();

  return slots.map((slot, index) => {
    const start = new Date(year, month, day, slot.startHour, slot.startMin, 0, 0);
    const end =
      slot.endHour === 24
        ? new Date(year, month, day + 1, 0, 0, 0, 0)
        : new Date(year, month, day, slot.endHour, slot.endMin, 0, 0);

    return {
      id: `${channelId}-slot-${index}`,
      title: slot.title,
      description: slot.description,
      category: slot.category,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    };
  });
}
