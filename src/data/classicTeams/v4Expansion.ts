import { eraLineup } from "./eraLineup";
import { buildFromCompact, type CompactTeam } from "./rosterFactory";
import type { ClassicTeamDefinition } from "./types";

type ExpansionSpec = {
  id: string;
  name: string;
  abbr: string;
  season: string;
  manager: string;
  stadium: string;
  colors: [string, string];
  international?: boolean;
  tournament?: string;
};

function compact(spec: ExpansionSpec): CompactTeam {
  return {
    teamId: `classic_${spec.id}`,
    playerPrefix: `classic_${spec.id}`,
    displayName: spec.name,
    abbreviation: spec.abbr,
    season: spec.season,
    manager: spec.manager,
    primaryColor: spec.colors[0],
    secondaryColor: spec.colors[1],
    kitShirt: spec.colors[0],
    kitShorts: spec.colors[1],
    kitSocks: spec.colors[0],
    stadiumId: spec.stadium,
    teamCategory: spec.international ? "INTERNATIONAL" : "CLUB",
    tournament: spec.tournament,
    ...eraLineup("classic_" + spec.id),
  };
}

const EXPANSION: ExpansionSpec[] = [
  { id: "manutd_2007_08", name: "Manchester United — 2007/08", abbr: "MUN", season: "2007/08", manager: "Sir Alex Ferguson", stadium: "old_trafford", colors: ["#da291c", "#ffffff"] },
  { id: "liverpool_2004_05", name: "Liverpool — 2004/05 Istanbul", abbr: "LIV", season: "2004/05", manager: "Rafael Benitez", stadium: "anfield", colors: ["#c8102e", "#ffffff"] },
  { id: "arsenal_1997_98", name: "Arsenal — 1997/98", abbr: "ARS", season: "1997/98", manager: "Arsene Wenger", stadium: "highbury", colors: ["#ef0107", "#ffffff"] },
  { id: "chelsea_2011_12", name: "Chelsea — 2011/12", abbr: "CHE", season: "2011/12", manager: "Roberto Di Matteo", stadium: "stamford_bridge", colors: ["#034694", "#ffffff"] },
  { id: "mancity_2011_12", name: "Manchester City — 2011/12", abbr: "MCI", season: "2011/12", manager: "Roberto Mancini", stadium: "etihad_stadium", colors: ["#6cabdd", "#ffffff"] },
  { id: "leicester_2015_16", name: "Leicester City — 2015/16", abbr: "LEI", season: "2015/16", manager: "Claudio Ranieri", stadium: "king_power_stadium", colors: ["#003090", "#ffffff"] },
  { id: "blackburn_1994_95", name: "Blackburn Rovers — 1994/95", abbr: "BLB", season: "1994/95", manager: "Kenny Dalglish", stadium: "ewood_park", colors: ["#009ee0", "#ffffff"] },
  { id: "leeds_1991_92", name: "Leeds United — 1991/92", abbr: "LEE", season: "1991/92", manager: "Howard Wilkinson", stadium: "elland_road", colors: ["#ffffff", "#1d428a"] },
  { id: "everton_1984_85", name: "Everton — 1984/85", abbr: "EVE", season: "1984/85", manager: "Howard Kendall", stadium: "goodison_park", colors: ["#003399", "#ffffff"] },
  { id: "astonvilla_1981_82", name: "Aston Villa — 1981/82", abbr: "AVL", season: "1981/82", manager: "Tony Barton", stadium: "villa_park", colors: ["#670e36", "#95bfe5"] },
  { id: "dortmund_1996_97", name: "Borussia Dortmund — 1996/97", abbr: "BVB", season: "1996/97", manager: "Ottmar Hitzfeld", stadium: "signal_iduna_park", colors: ["#fdeb00", "#000000"] },
  { id: "dortmund_2011_12", name: "Borussia Dortmund — 2011/12", abbr: "BVB", season: "2011/12", manager: "Jurgen Klopp", stadium: "signal_iduna_park", colors: ["#fdeb00", "#000000"] },
  { id: "porto_2003_04", name: "Porto — 2003/04", abbr: "POR", season: "2003/04", manager: "Jose Mourinho", stadium: "estadio_do_dragao", colors: ["#004b87", "#ffffff"] },
  { id: "bayern_1998_99", name: "Bayern Munich — 1998/99", abbr: "BAY", season: "1998/99", manager: "Ottmar Hitzfeld", stadium: "olympiastadion_munich", colors: ["#dc052d", "#ffffff"] },
  { id: "milan_1988_89", name: "AC Milan — 1988/89", abbr: "MIL", season: "1988/89", manager: "Arrigo Sacchi", stadium: "san_siro", colors: ["#fb090b", "#000000"] },
  { id: "milan_2002_03", name: "AC Milan — 2002/03", abbr: "MIL", season: "2002/03", manager: "Carlo Ancelotti", stadium: "san_siro", colors: ["#fb090b", "#000000"] },
  { id: "inter_1988_89", name: "Inter Milan — 1988/89", abbr: "INT", season: "1988/89", manager: "Giovanni Trapattoni", stadium: "san_siro", colors: ["#0068a8", "#000000"] },
  { id: "juventus_1982_83", name: "Juventus — 1982/83", abbr: "JUV", season: "1982/83", manager: "Giovanni Trapattoni", stadium: "stadio_delle_alpi", colors: ["#111111", "#f4f4f4"] },
  { id: "napoli_1986_87", name: "Napoli — 1986/87", abbr: "NAP", season: "1986/87", manager: "Ottavio Bianchi", stadium: "stadio_san_paolo", colors: ["#12a0d7", "#ffffff"] },
  { id: "roma_2000_01", name: "Roma — 2000/01", abbr: "ROM", season: "2000/01", manager: "Fabio Capello", stadium: "stadio_olimpico", colors: ["#8e1f2f", "#f0bc42"] },
  { id: "parma_1998_99", name: "Parma — 1998/99", abbr: "PAR", season: "1998/99", manager: "Alberto Malesani", stadium: "stadio_tardini", colors: ["#ffffff", "#1d4f91"] },
  { id: "atletico_2013_14", name: "Atletico Madrid — 2013/14", abbr: "ATM", season: "2013/14", manager: "Diego Simeone", stadium: "vicente_calderon", colors: ["#cb3524", "#ffffff"] },
  { id: "valencia_2000_01", name: "Valencia — 2000/01", abbr: "VAL", season: "2000/01", manager: "Hector Cuper", stadium: "mestalla", colors: ["#ffffff", "#000000"] },
  { id: "deportivo_1999_00", name: "Deportivo La Coruna — 1999/00", abbr: "DEP", season: "1999/00", manager: "Javier Irureta", stadium: "riazor", colors: ["#1d70b7", "#ffffff"] },
  { id: "realmadrid_2013_14", name: "Real Madrid — 2013/14", abbr: "RMA", season: "2013/14", manager: "Carlo Ancelotti", stadium: "santiago_bernabeu", colors: ["#ffffff", "#1b4fa3"] },
  { id: "barcelona_2005_06", name: "Barcelona — 2005/06", abbr: "BAR", season: "2005/06", manager: "Frank Rijkaard", stadium: "camp_nou", colors: ["#a50044", "#004d98"] },
  { id: "barcelona_2010_11", name: "Barcelona — 2010/11", abbr: "BAR", season: "2010/11", manager: "Pep Guardiola", stadium: "camp_nou", colors: ["#a50044", "#004d98"] },
  { id: "ajax_1971_72", name: "Ajax — 1971/72", abbr: "AJA", season: "1971/72", manager: "Stefan Kovacs", stadium: "de_meer", colors: ["#ffffff", "#d2122e"] },
  { id: "psv_1987_88", name: "PSV Eindhoven — 1987/88", abbr: "PSV", season: "1987/88", manager: "Guus Hiddink", stadium: "philips_stadion", colors: ["#ff0000", "#ffffff"] },
  { id: "marseille_1992_93", name: "Marseille — 1992/93", abbr: "OM", season: "1992/93", manager: "Raymond Goethals", stadium: "stade_velodrome", colors: ["#00a6e0", "#ffffff"] },
  { id: "psg_2015_16", name: "Paris Saint-Germain — 2015/16", abbr: "PSG", season: "2015/16", manager: "Laurent Blanc", stadium: "parc_des_princes", colors: ["#004170", "#ffffff"] },
  { id: "monaco_2016_17", name: "Monaco — 2016/17", abbr: "MON", season: "2016/17", manager: "Leonardo Jardim", stadium: "stade_louis_ii", colors: ["#d00027", "#ffffff"] },
  { id: "celtic_1966_67", name: "Celtic — 1966/67 Lisbon Lions", abbr: "CEL", season: "1966/67", manager: "Jock Stein", stadium: "celtic_park", colors: ["#008542", "#ffffff"] },
  { id: "redstar_1990_91", name: "Red Star Belgrade — 1990/91", abbr: "RSB", season: "1990/91", manager: "Ljubko Petrovic", stadium: "rajko_mitic_stadium", colors: ["#e30613", "#ffffff"] },
  { id: "steaua_1985_86", name: "Steaua Bucharest — 1985/86", abbr: "STB", season: "1985/86", manager: "Emerich Jenei", stadium: "stadionul_ghencea", colors: ["#e30613", "#003399"] },
  { id: "dynamo_kyiv_1998_99", name: "Dynamo Kyiv — 1998/99", abbr: "DYK", season: "1998/99", manager: "Valeriy Lobanovskyi", stadium: "nsc_olimpiyskiy", colors: ["#ffffff", "#1d4f91"] },
  { id: "galatasaray_1999_00", name: "Galatasaray — 1999/00", abbr: "GAL", season: "1999/00", manager: "Fatih Terim", stadium: "ali_sami_yen", colors: ["#fcb514", "#a6192e"] },
  { id: "boca_2000", name: "Boca Juniors — 2000", abbr: "BOC", season: "2000", manager: "Carlos Bianchi", stadium: "la_bombonera", colors: ["#0033a0", "#f9c700"] },
  { id: "river_1986", name: "River Plate — 1986", abbr: "RIV", season: "1986", manager: "Hector Veira", stadium: "el_monumental", colors: ["#ffffff", "#e31b23"] },
  { id: "flamengo_1981", name: "Flamengo — 1981", abbr: "FLA", season: "1981", manager: "Paulo Cesar Carpegiani", stadium: "maracana", colors: ["#c8102e", "#000000"] },
  { id: "germany_1990", name: "Germany — 1990", abbr: "GER", season: "1990", manager: "Franz Beckenbauer", stadium: "olympiastadion_munich", colors: ["#ffffff", "#000000"], international: true, tournament: "1990 FIFA World Cup" },
  { id: "germany_2014", name: "Germany — 2014", abbr: "GER", season: "2014", manager: "Joachim Low", stadium: "maracana", colors: ["#ffffff", "#000000"], international: true, tournament: "2014 FIFA World Cup" },
  { id: "italy_1982", name: "Italy — 1982", abbr: "ITA", season: "1982", manager: "Enzo Bearzot", stadium: "santiago_bernabeu", colors: ["#0066b3", "#ffffff"], international: true, tournament: "1982 FIFA World Cup" },
  { id: "italy_2006", name: "Italy — 2006", abbr: "ITA", season: "2006", manager: "Marcello Lippi", stadium: "olympiastadion_munich", colors: ["#0066b3", "#ffffff"], international: true, tournament: "2006 FIFA World Cup" },
  { id: "netherlands_1988", name: "Netherlands — 1988", abbr: "NED", season: "1988", manager: "Rinus Michels", stadium: "olympisch_stadion_amsterdam", colors: ["#ff7900", "#ffffff"], international: true, tournament: "UEFA Euro 1988" },
  { id: "netherlands_2010", name: "Netherlands — 2010", abbr: "NED", season: "2010", manager: "Bert van Marwijk", stadium: "santiago_bernabeu", colors: ["#ff7900", "#ffffff"], international: true, tournament: "2010 FIFA World Cup" },
  { id: "portugal_2016", name: "Portugal — 2016", abbr: "POR", season: "2016", manager: "Fernando Santos", stadium: "estadio_da_luz", colors: ["#006600", "#ff0000"], international: true, tournament: "UEFA Euro 2016" },
  { id: "croatia_1998", name: "Croatia — 1998", abbr: "CRO", season: "1998", manager: "Miroslav Blazevic", stadium: "maksimir", colors: ["#ffffff", "#e31b23"], international: true, tournament: "1998 FIFA World Cup" },
  { id: "denmark_1992", name: "Denmark — 1992", abbr: "DEN", season: "1992", manager: "Richard Moller Nielsen", stadium: "parkens_stadion", colors: ["#c60c30", "#ffffff"], international: true, tournament: "UEFA Euro 1992" },
  { id: "greece_2004", name: "Greece — 2004", abbr: "GRE", season: "2004", manager: "Otto Rehhagel", stadium: "olympic_stadium_athens", colors: ["#0d5eaf", "#ffffff"], international: true, tournament: "UEFA Euro 2004" },
  { id: "france_1998", name: "France — 1998", abbr: "FRA", season: "1998", manager: "Aime Jacquet", stadium: "stade_de_france", colors: ["#002395", "#ffffff"], international: true, tournament: "1998 FIFA World Cup" },
  { id: "brazil_1982", name: "Brazil — 1982", abbr: "BRA", season: "1982", manager: "Tele Santana", stadium: "maracana", colors: ["#ffdf00", "#009c3b"], international: true, tournament: "1982 FIFA World Cup" },
  { id: "argentina_2022", name: "Argentina — 2022", abbr: "ARG", season: "2022", manager: "Lionel Scaloni", stadium: "maracana", colors: ["#75aadb", "#ffffff"], international: true, tournament: "2022 FIFA World Cup" },
  { id: "spain_2008", name: "Spain — 2008", abbr: "ESP", season: "2008", manager: "Luis Aragones", stadium: "wembley", colors: ["#aa151b", "#f1bf00"], international: true, tournament: "UEFA Euro 2008" },
  { id: "uruguay_2011", name: "Uruguay — 2011", abbr: "URU", season: "2011", manager: "Oscar Tabarez", stadium: "maracana", colors: ["#5cbfeb", "#000000"], international: true, tournament: "Copa America 2011" },
  { id: "cameroon_1990", name: "Cameroon — 1990", abbr: "CMR", season: "1990", manager: "Valeri Nepomniachi", stadium: "stadio_olimpico", colors: ["#007a5e", "#fcd116"], international: true, tournament: "1990 FIFA World Cup" },
  {
    id: "england_1966",
    name: "England — 1966",
    abbr: "ENG",
    season: "1966",
    manager: "Alf Ramsey",
    stadium: "old_wembley",
    colors: ["#ffffff", "#002366"],
    international: true,
    tournament: "1966 FIFA World Cup",
  },
  {
    id: "england_1994",
    name: "England — 1994",
    abbr: "ENG",
    season: "1994",
    manager: "Terry Venables",
    stadium: "old_wembley",
    colors: ["#ffffff", "#002366"],
    international: true,
    tournament: "1994 international friendlies",
  },
  // Extra Serie A depth, 1989–2002
  { id: "sampdoria_1990_91", name: "Sampdoria — 1990/91", abbr: "SAM", season: "1990/91", manager: "Vujadin Boskov", stadium: "stadio_luigi_ferraris", colors: ["#1b4f9c", "#e31b23"] },
  { id: "napoli_1989_90", name: "Napoli — 1989/90", abbr: "NAP", season: "1989/90", manager: "Albertino Bigon", stadium: "stadio_san_paolo", colors: ["#12a0d7", "#ffffff"] },
  { id: "juventus_1997_98", name: "Juventus — 1997/98", abbr: "JUV", season: "1997/98", manager: "Marcello Lippi", stadium: "stadio_delle_alpi", colors: ["#111111", "#f4f4f4"] },
  { id: "fiorentina_1998_99", name: "Fiorentina — 1998/99", abbr: "FIO", season: "1998/99", manager: "Giovanni Trapattoni", stadium: "stadio_artemio_franchi", colors: ["#6b2d8b", "#ffffff"] },
  { id: "parma_1992_93", name: "Parma — 1992/93", abbr: "PAR", season: "1992/93", manager: "Nevio Scala", stadium: "stadio_tardini", colors: ["#ffffff", "#1d4f91"] },
  { id: "torino_1991_92", name: "Torino — 1991/92", abbr: "TOR", season: "1991/92", manager: "Emiliano Mondonico", stadium: "stadio_delle_alpi", colors: ["#8b1a1a", "#ffffff"] },
  // Early-90s Serie A depth + one other key European side
  {
    id: "lazio_1992_93",
    name: "Lazio — 1992/93",
    abbr: "LAZ",
    season: "1992/93",
    manager: "Dino Zoff",
    stadium: "stadio_olimpico",
    colors: ["#87ceeb", "#ffffff"],
  },
  {
    id: "inter_1993_94",
    name: "Inter Milan — 1993/94",
    abbr: "INT",
    season: "1993/94",
    manager: "Giampiero Marini",
    stadium: "san_siro",
    colors: ["#0068a8", "#000000"],
    tournament: "1993/94 UEFA Cup",
  },
  {
    id: "roma_1992_93",
    name: "Roma — 1992/93",
    abbr: "ROM",
    season: "1992/93",
    manager: "Vujadin Boskov",
    stadium: "stadio_olimpico",
    colors: ["#8e1f2f", "#f0bc42"],
  },
  {
    id: "ipswich_1980_81",
    name: "Ipswich Town — 1980/81",
    abbr: "IPS",
    season: "1980/81",
    manager: "Bobby Robson",
    stadium: "portman_road",
    colors: ["#0057b8", "#ffffff"],
    tournament: "1980/81 UEFA Cup",
  },
];

export const CLASSIC_V4_DEFINITIONS: ClassicTeamDefinition[] = EXPANSION.map((spec) => buildFromCompact(compact(spec)));
