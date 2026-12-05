export type Difficulty = 'copper' | 'silver' | 'gold'

export type AchievementFamily =
  | 'arrival'
  | 'identity'
  | 'club_meeting'
  | 'mentions'
  | 'curation'
  | 'reading'
  | 'favorites'
  | 'easter_egg'
  | 'book_content'
  | 'calendar'
  | 'between_people'
  | 'curious_behavior'
  | 'meta'
  | 'reading_journey'
  | 'club_culture'
  | 'site_and_device'
  | 'site_feature'
  | 'legacy'

export interface Medal {
  key: string
  difficulty: Difficulty
  threshold: number
  description: string
}

export interface AchievementContent {
  categorias?: readonly string[]
  midias?: readonly string[]
  subgeneros?: readonly string[]
}

export interface AchievementDefinition {
  key: string
  name: string
  family: AchievementFamily
  hidden: boolean
  screen: boolean
  repeatable: boolean
  hidesProgress: boolean
  content?: AchievementContent
  medals: readonly Medal[]
}

export const FAMILY_NAMES: Record<AchievementFamily, string> = {
  arrival: 'Chegada e volta',
  identity: 'Identidade',
  club_meeting: 'Encontro do clube',
  mentions: 'Menções',
  curation: 'Curadoria',
  reading: 'Leitura',
  favorites: 'Favoritos',
  easter_egg: 'Easter egg',
  book_content: 'Conteúdo dos livros',
  calendar: 'Calendário',
  between_people: 'Entre pessoas',
  curious_behavior: 'Comportamento curioso',
  meta: 'Meta',
  reading_journey: 'Jornada de leitura',
  club_culture: 'Cultura do clube',
  site_and_device: 'O site e o aparelho',
  site_feature: 'Recurso do site',
  legacy: 'Legado',
}

type MedalSpec = readonly [difficulty: Difficulty, threshold: number, description: string]

interface AchievementSpec {
  name: string
  family: AchievementFamily
  hidden?: boolean
  screen?: boolean
  repeatable?: boolean
  hidesProgress?: boolean
  content?: AchievementContent
  medals: readonly MedalSpec[]
}

const define = (key: string, spec: AchievementSpec): AchievementDefinition => ({
  key,
  name: spec.name,
  family: spec.family,
  hidden: spec.hidden ?? false,
  screen: spec.screen ?? false,
  repeatable: spec.repeatable ?? false,
  hidesProgress: spec.hidesProgress ?? false,
  ...(spec.content && { content: spec.content }),
  medals: spec.medals.map(([difficulty, threshold, description]) => ({
    key: `${key}_${difficulty}`,
    difficulty,
    threshold,
    description,
  })),
})

const HORROR_SUBGENRES = [
  'horror',
  'horror-cosmico',
  'horror-gotico',
  'horror-psicologico',
  'horror-sobrenatural',
  'body-horror',
  'bio-horror',
  'vampiros',
] as const

const HIDDEN_ACHIEVEMENTS = 10

export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  // ── Arrival ──
  define('first_visit', {
    name: 'Primeira página',
    family: 'arrival',
    medals: [['copper', 1, 'Acesse o Ecos pela primeira vez']],
  }),
  define('welcome_back', {
    name: 'De volta',
    family: 'arrival',
    repeatable: true,
    hidesProgress: true,
    medals: [['silver', 60, 'Volte ao Ecos depois de 60 dias sem acessar']],
  }),
  define('night_owl', {
    name: 'Coruja',
    family: 'arrival',
    medals: [['copper', 1, 'Acesse o Ecos entre meia-noite e 4h']],
  }),
  define('regular', {
    name: 'Frequentador',
    family: 'arrival',
    medals: [
      ['copper', 7, 'Acesse o Ecos em 7 dias diferentes'],
      ['silver', 30, 'Acesse o Ecos em 30 dias diferentes'],
      ['gold', 100, 'Acesse o Ecos em 100 dias diferentes'],
    ],
  }),
  define('shelf_birthday', {
    name: 'Aniversário de estante',
    family: 'arrival',
    repeatable: true,
    medals: [['silver', 1, 'Complete um ano de conta']],
  }),

  // ── Identity ──
  define('claim', {
    name: 'Esse sou eu',
    family: 'identity',
    medals: [['copper', 1, 'Vincule seu nome no grupo à sua conta']],
  }),
  define('inheritance', {
    name: 'Herança',
    family: 'identity',
    medals: [['silver', 5, 'Vincule seu nome e receba 5 menções ou mais']],
  }),
  define('identity_crisis', {
    name: 'Crise de identidade',
    family: 'identity',
    medals: [['copper', 1, 'Vincule um nome quando já tinha outro']],
  }),

  // ── Club meeting ──
  define('club_read', {
    name: 'Li a do encontro',
    family: 'club_meeting',
    medals: [
      ['copper', 1, 'Leia uma leitura do encontro'],
      ['silver', 4, 'Leia 4 leituras do encontro'],
    ],
  }),
  define('club_caught_up', {
    name: 'Em dia com o clube',
    family: 'club_meeting',
    repeatable: true,
    medals: [['gold', 1, 'Leia todas as leituras do encontro']],
  }),
  define('featured_read', {
    name: 'Ouvi o destaque',
    family: 'club_meeting',
    medals: [['copper', 1, 'Leia um Destaque do clube']],
  }),

  // ── Mentions ──
  define('first_echo', {
    name: 'Primeiro eco',
    family: 'mentions',
    medals: [
      ['copper', 1, 'Mencione um livro'],
      ['silver', 5, 'Mencione 5 livros'],
      ['gold', 15, 'Mencione 15 livros'],
    ],
  }),
  define('with_reason', {
    name: 'Tem um motivo',
    family: 'mentions',
    medals: [
      ['copper', 1, 'Mencione um livro dizendo por que vale a leitura'],
      ['silver', 10, 'Mencione 10 livros dizendo por que valem a leitura'],
    ],
  }),
  define('eclectic', {
    name: 'Eclético',
    family: 'mentions',
    medals: [
      ['silver', 3, 'Mencione livros de 3 categorias'],
      ['gold', 6, 'Mencione livros de 6 categorias'],
    ],
  }),
  define('author_loyal', {
    name: 'Fiel ao autor',
    family: 'mentions',
    medals: [['silver', 3, 'Mencione 3 livros do mesmo autor']],
  }),
  define('new_territory', {
    name: 'Território novo',
    family: 'mentions',
    repeatable: true,
    medals: [['copper', 1, 'Mencione o primeiro livro de uma categoria no catálogo']],
  }),
  define('doorstopper', {
    name: 'Calhamaço',
    family: 'mentions',
    medals: [['copper', 1, 'Mencione um livro com mais de 500 páginas']],
  }),
  define('short_breath', {
    name: 'Fôlego curto',
    family: 'mentions',
    medals: [['copper', 1, 'Mencione um livro com menos de 200 páginas']],
  }),
  define('classic', {
    name: 'Clássico',
    family: 'mentions',
    medals: [['copper', 1, 'Mencione um livro publicado antes de 1900']],
  }),

  // ── Curation ──
  define('first_edit', {
    name: 'Revisão',
    family: 'curation',
    medals: [['copper', 1, 'Edite um livro']],
  }),
  define('cover_artist', {
    name: 'Capista',
    family: 'curation',
    medals: [
      ['copper', 1, 'Coloque a capa de um livro'],
      ['silver', 10, 'Coloque a capa de 10 livros'],
      ['gold', 25, 'Coloque a capa de 25 livros'],
    ],
  }),
  define('detailer', {
    name: 'Detalhista',
    family: 'curation',
    medals: [
      ['copper', 1, 'Preencha um campo vazio de um livro'],
      ['silver', 10, 'Preencha 10 campos vazios'],
      ['gold', 50, 'Preencha 50 campos vazios'],
    ],
  }),
  define('postman', {
    name: 'Carteiro',
    family: 'curation',
    medals: [['copper', 1, 'Cadastre um livro que outra pessoa mencionou']],
  }),

  // ── Reading ──
  define('want_to_read', {
    name: 'Na lista',
    family: 'reading',
    medals: [['copper', 1, 'Coloque um livro em Quero ler']],
  }),
  define('read', {
    name: 'Lido',
    family: 'reading',
    medals: [['copper', 1, 'Marque um livro como lido']],
  }),
  define('reader', {
    name: 'Leitor',
    family: 'reading',
    medals: [
      ['silver', 10, 'Marque 10 livros como lidos'],
      ['gold', 30, 'Marque 30 livros como lidos'],
    ],
  }),
  define('obvious', {
    name: 'Óbvio',
    family: 'reading',
    medals: [['copper', 1, 'Leia um livro que você mencionou']],
  }),
  define('echoed', {
    name: 'Ecoou',
    family: 'reading',
    repeatable: true,
    medals: [['copper', 1, 'Outra pessoa leu um livro que você mencionou']],
  }),

  // ── Favorites ──
  define('favorite', {
    name: 'Do coração',
    family: 'favorites',
    medals: [['copper', 1, 'Coloque um livro nos Favoritos']],
  }),
  define('others_taste', {
    name: 'Gosto alheio',
    family: 'favorites',
    medals: [['copper', 1, 'Coloque nos Favoritos um livro que outra pessoa mencionou']],
  }),

  // ── Easter egg ──
  define('lost_page', {
    name: 'Página perdida',
    family: 'easter_egg',
    hidden: true,
    screen: true,
    medals: [['copper', 1, 'Encontre a página que não existe']],
  }),
  define('empty_search', {
    name: 'Busca no vazio',
    family: 'easter_egg',
    hidden: true,
    screen: true,
    medals: [['copper', 1, 'Busque algo sem nenhum resultado']],
  }),
  define('logo_taps', {
    name: 'Toque no logo',
    family: 'easter_egg',
    hidden: true,
    screen: true,
    medals: [['silver', 7, 'Toque 7 vezes seguidas no logo']],
  }),
  define('founding_date', {
    name: 'Data de fundação',
    family: 'easter_egg',
    hidden: true,
    screen: true,
    medals: [['silver', 1, 'Busque pela data de fundação do clube']],
  }),

  // ── Book content ──
  define('palindrome', {
    name: 'Capicua',
    family: 'book_content',
    medals: [['copper', 1, 'Leia um livro cujo número de páginas se lê igual de trás para frente']],
  }),
  define('brick', {
    name: 'Tijolo',
    family: 'book_content',
    medals: [['silver', 1, 'Leia um livro com mais de 1.000 páginas']],
  }),
  define('fear_collector', {
    name: 'Colecionador de medos',
    family: 'book_content',
    content: { subgeneros: HORROR_SUBGENRES },
    medals: [
      ['silver', 3, 'Leia livros de 3 subgêneros de horror'],
      ['gold', 6, 'Leia livros de 6 subgêneros de horror'],
    ],
  }),
  define('pantheon', {
    name: 'Panteão',
    family: 'book_content',
    content: { subgeneros: ['mitologia', 'mitologia-celta', 'mitologia-grega'] },
    medals: [['silver', 2, 'Leia livros de 2 mitologias']],
  }),
  define('book_about_books', {
    name: 'Livro sobre livros',
    family: 'book_content',
    content: { subgeneros: ['bibliofilia', 'romance-metalinguistico'] },
    medals: [['copper', 1, 'Leia um livro de Bibliofilia ou Romance Metalinguístico']],
  }),
  define('three_media', {
    name: 'Três mídias',
    family: 'book_content',
    content: { midias: ['livro', 'manga', 'hq'] },
    medals: [['silver', 3, 'Leia um livro, um mangá e uma HQ']],
  }),
  define('time_travel', {
    name: 'Viagem no tempo',
    family: 'book_content',
    medals: [['gold', 3, 'Leia livros publicados em 3 séculos diferentes']],
  }),
  define('fresh', {
    name: 'Fresquinho',
    family: 'book_content',
    repeatable: true,
    medals: [['copper', 1, 'Leia um livro publicado neste ano']],
  }),
  define('world_tour', {
    name: 'Volta ao mundo',
    family: 'book_content',
    content: {
      subgeneros: ['literatura-brasileira', 'literatura-africana', 'literatura-japonesa'],
    },
    medals: [['gold', 3, 'Leia Literatura Brasileira, Africana e Japonesa']],
  }),
  define('house_author', {
    name: 'Autor da casa',
    family: 'book_content',
    medals: [['silver', 3, 'Leia 3 livros do mesmo autor']],
  }),
  define('alphabet', {
    name: 'Sopa de letrinhas',
    family: 'book_content',
    medals: [
      ['silver', 10, 'Leia livros cujos títulos começam com 10 letras diferentes'],
      ['gold', 20, 'Leia livros cujos títulos começam com 20 letras diferentes'],
    ],
  }),
  define('bitten', {
    name: 'Mordida',
    family: 'book_content',
    content: { subgeneros: ['vampiros'] },
    medals: [['copper', 1, 'Leia um livro de Vampiros']],
  }),
  define('rhyme', {
    name: 'Rima',
    family: 'book_content',
    content: { categorias: ['poesia'] },
    medals: [['silver', 3, 'Leia 3 livros de Poesia']],
  }),

  // ── Calendar ──
  define('halloween', {
    name: 'Noite das bruxas',
    family: 'calendar',
    hidden: true,
    repeatable: true,
    content: { categorias: ['terror'] },
    medals: [['silver', 1, 'Marque um livro de Terror como lido em 31 de outubro']],
  }),
  define('book_day', {
    name: 'Dia do Livro',
    family: 'calendar',
    repeatable: true,
    medals: [['copper', 1, 'Acesse o Ecos no Dia do Livro, 23 de abril ou 29 de outubro']],
  }),
  define('friday13', {
    name: 'Sexta-feira 13',
    family: 'calendar',
    hidden: true,
    medals: [['silver', 1, 'Use o Ecos em uma sexta-feira 13']],
  }),
  define('club_birthday', {
    name: 'Aniversário do clube',
    family: 'calendar',
    repeatable: true,
    medals: [['copper', 1, 'Acesse o Ecos no aniversário do clube, 15 de maio']],
  }),

  // ── Between people ──
  define('contagious', {
    name: 'Contagioso',
    family: 'between_people',
    medals: [
      ['silver', 3, 'Três pessoas leram livros que você mencionou'],
      ['gold', 5, 'Cinco pessoas leram livros que você mencionou'],
    ],
  }),
  define('advice_taken', {
    name: 'Conselho aceito',
    family: 'between_people',
    medals: [
      ['copper', 1, 'Leia um livro que outra pessoa mencionou'],
      ['silver', 5, 'Leia 5 livros que outras pessoas mencionaram'],
    ],
  }),
  define('soulmates', {
    name: 'Almas gêmeas',
    family: 'between_people',
    repeatable: true,
    medals: [['silver', 1, 'Mencione um autor que outra pessoa também mencionou']],
  }),
  define('discoverer', {
    name: 'Descobridor',
    family: 'between_people',
    medals: [
      ['copper', 1, 'Cadastre um autor que o catálogo ainda não tinha'],
      ['silver', 5, 'Cadastre 5 autores que o catálogo ainda não tinha'],
    ],
  }),

  // ── Curious behavior ──
  define('indecisive', {
    name: 'Indeciso',
    family: 'curious_behavior',
    hidden: true,
    screen: true,
    medals: [['copper', 5, 'Troque a ordenação 5 vezes seguidas']],
  }),
  define('reread', {
    name: 'Releitura',
    family: 'curious_behavior',
    hidden: true,
    medals: [['silver', 1, 'Coloque em Quero ler um livro que você já leu']],
  }),
  define('ghost', {
    name: 'Fantasma',
    family: 'curious_behavior',
    hidden: true,
    screen: true,
    medals: [['silver', 1, 'Abra um livro que saiu do catálogo']],
  }),
  define('monday_echo', {
    name: 'Eco de segunda',
    family: 'curious_behavior',
    hidden: true,
    screen: true,
    medals: [['silver', 1, 'Abra o eco da semana no primeiro dia dele']],
  }),

  // ── Meta ──
  define('first_achievement', {
    name: 'Primeira conquista',
    family: 'meta',
    medals: [['copper', 1, 'Ganhe sua primeira conquista']],
  }),
  define('detective', {
    name: 'Detetive',
    family: 'meta',
    medals: [
      ['silver', 5, 'Descubra 5 conquistas ocultas'],
      ['gold', HIDDEN_ACHIEVEMENTS, 'Descubra todas as conquistas ocultas'],
    ],
  }),
  define('family_complete', {
    name: 'Família completa',
    family: 'meta',
    repeatable: true,
    medals: [['gold', 1, 'Ganhe todas as conquistas de uma família']],
  }),
  define('collector', {
    name: 'Colecionador',
    family: 'meta',
    hidesProgress: true,
    medals: [
      ['silver', 25, 'Ganhe 25% das medalhas'],
      ['gold', 50, 'Ganhe metade das medalhas'],
    ],
  }),

  // ── Reading journey ──
  define('tsundoku', {
    name: 'Tsundoku',
    family: 'reading_journey',
    medals: [['silver', 20, 'Tenha 20 livros em Quero ler ao mesmo tempo']],
  }),
  define('list_done', {
    name: 'Lista cumprida',
    family: 'reading_journey',
    medals: [
      ['copper', 1, 'Leia um livro que estava em Quero ler'],
      ['silver', 10, 'Leia 10 livros que estavam em Quero ler'],
      ['gold', 25, 'Leia 25 livros que estavam em Quero ler'],
    ],
  }),
  define('marathon', {
    name: 'Maratona',
    family: 'reading_journey',
    medals: [['silver', 3, 'Marque 3 livros como lidos no mesmo dia']],
  }),
  define('same_week', {
    name: 'Mesma semana',
    family: 'reading_journey',
    medals: [['copper', 1, 'Leia um livro até 7 dias depois de colocá-lo em Quero ler']],
  }),

  // ── Club culture ──
  define('your_echo', {
    name: 'Sua vez de ecoar',
    family: 'club_culture',
    screen: true,
    repeatable: true,
    medals: [['copper', 1, 'Um livro que você mencionou virou o eco da semana']],
  }),
  define('sensation', {
    name: 'Sensação',
    family: 'club_culture',
    repeatable: true,
    medals: [['gold', 1, 'Um livro que você mencionou virou Destaque do clube']],
  }),
  define('meeting_pick', {
    name: 'Escolha do encontro',
    family: 'club_culture',
    repeatable: true,
    medals: [['gold', 1, 'Um livro que você mencionou virou leitura do encontro']],
  }),
  define('five_stars', {
    name: 'Cinco estrelas',
    family: 'club_culture',
    medals: [['copper', 1, 'Leia uma leitura do encontro que o clube avaliou como Perfeito']],
  }),
  define('contrarian', {
    name: 'Do contra',
    family: 'club_culture',
    medals: [['copper', 1, 'Leia uma leitura do encontro que o clube avaliou como Ruim']],
  }),
  define('right_month', {
    name: 'No mês certo',
    family: 'club_culture',
    repeatable: true,
    medals: [['copper', 1, 'Leia a leitura do encontro no mês dela']],
  }),

  // ── Site and device ──
  define('home_screen', {
    name: 'Na tela inicial',
    family: 'site_and_device',
    screen: true,
    medals: [['copper', 1, 'Acesse o Ecos instalado no aparelho']],
  }),
  define('offline', {
    name: 'Sem sinal',
    family: 'site_and_device',
    screen: true,
    medals: [['copper', 1, 'Acesse o Ecos sem internet']],
  }),
  define('patience', {
    name: 'Paciência',
    family: 'site_and_device',
    screen: true,
    medals: [['copper', 1, 'Espere até aparecer Ainda carregando']],
  }),
  define('to_the_end', {
    name: 'Até o fim',
    family: 'site_and_device',
    screen: true,
    medals: [['copper', 1, 'Carregue a lista até o último livro']],
  }),
  define('club_messenger', {
    name: 'Mensageiro do clube',
    family: 'site_and_device',
    screen: true,
    medals: [
      ['copper', 1, 'Compartilhe um livro'],
      ['silver', 10, 'Compartilhe 10 livros'],
    ],
  }),
  define('early_bird', {
    name: 'Cotovia',
    family: 'site_and_device',
    medals: [['copper', 1, 'Acesse o Ecos entre 5h e 7h']],
  }),
  define('four_seasons', {
    name: 'Quatro estações',
    family: 'site_and_device',
    medals: [['gold', 4, 'Acesse o Ecos nas 4 estações do ano']],
  }),

  // ── Site feature ──
  define('digger', {
    name: 'Garimpo',
    family: 'site_feature',
    screen: true,
    medals: [['silver', 5, 'Use os filtros do catálogo em 5 dias diferentes']],
  }),
  define('other_order', {
    name: 'Outra ordem',
    family: 'site_feature',
    screen: true,
    medals: [['copper', 1, 'Ordene o catálogo de outro jeito']],
  }),
  define('found', {
    name: 'Achado',
    family: 'site_feature',
    screen: true,
    medals: [['copper', 1, 'Busque um livro e abra o resultado']],
  }),
  define('echo_ear', {
    name: 'Ouvido atento',
    family: 'site_feature',
    screen: true,
    medals: [['copper', 1, 'Abra o eco da semana']],
  }),
  define('my_way', {
    name: 'Do meu jeito',
    family: 'site_feature',
    medals: [['copper', 1, 'Escolha os formatos que quer ver']],
  }),
  define('where_to_find', {
    name: 'Onde encontrar',
    family: 'site_feature',
    screen: true,
    medals: [['copper', 3, 'Abra Onde encontrar em 3 livros diferentes']],
  }),
  define('full_profile', {
    name: 'Ficha completa',
    family: 'site_feature',
    medals: [['copper', 1, 'Preencha seu nome e o nome no grupo e escolha os formatos']],
  }),

  // ── Legacy ──
  define('jurassic', {
    name: 'Jurássico',
    family: 'legacy',
    medals: [['gold', 1, 'Tenha conta no Ecos desde antes de 28 de setembro de 2026']],
  }),
  define('club_first', {
    name: 'Primeira do clube',
    family: 'legacy',
    medals: [['silver', 1, 'Seja a primeira pessoa do clube a ganhar uma conquista']],
  }),
  define('pioneer', {
    name: 'Pioneira',
    family: 'legacy',
    medals: [['gold', 1, 'Acesse o Ecos na primeira semana das conquistas']],
  }),
]

export const MEDALS: readonly Medal[] = ACHIEVEMENTS.flatMap(({ medals }) => medals)
