import type { SquadPlayer } from "../core/Database";

// 2026/27 club appointments are separate from captaincy in a specific match.
// https://www.premierleague.com/en/news/4706912/premier-league-club-captains-for-202627-season
// Personnel tables at https://en.wikipedia.org/wiki/2026%E2%80%9327_
// EFL_Championship, EFL_League_One, La_Liga and Serie_A.
// Leicester use a match captain (https://www.lcfc.com/media-article/team-news-leicester-city-vs-stevenage-sky-bet-league-one).
// Keep names for squad refreshes, including captains absent from the bundled squads.
export const clubCaptains: Record<string, { name: string; id?: string }> = {
  hellas_verona_current: { name: "Andrias Edmundsson", id: "player_verona_andrias_edmundsson_5" },
  plymouth_argyle_current: { name: "Joe Edwards", id: "player_arg_edwards" },
  barnsley_current: { name: "Cameron McGeehan", id: "player_barnsley_cameron_mcgeehan_8" },
  arsenal_current: { name: "Martin Ødegaard", id: "player_arsenal_martin_degaard_8" },
  aston_villa_current: { name: "John McGinn", id: "player_aston_villa_john_mcginn_7" },
  bournemouth_current: { name: "Adam Smith", id: "player_bournemouth_adam_smith_15" },
  brentford_current: { name: "Nathan Collins", id: "player_brentford_nathan_collins_22" },
  brighton_current: { name: "Lewis Dunk", id: "player_brighton_lewis_dunk_5" },
  chelsea_current: { name: "Reece James", id: "player_chelsea_reece_james_24" },
  coventry_city_current: { name: "Matt Grimes", id: "player_coventry_matt_grimes_6" },
  crystal_palace_current: { name: "Dean Henderson", id: "player_crystal_palace_dean_henderson_1" },
  everton_current: { name: "James Tarkowski", id: "player_everton_james_tarkowski_6" },
  fulham_current: { name: "Tom Cairney", id: "player_fulham_tom_cairney_10" },
  hull_city_current: { name: "Lewie Coyle", id: "player_hull_lewie_coyle_2" },
  ipswich_town_current: { name: "Dara O'Shea", id: "player_ipswich_dara_o_shea_26" },
  leeds_united_current: { name: "Ethan Ampadu", id: "player_leeds_ethan_ampadu_4" },
  liverpool_current: { name: "Virgil van Dijk", id: "player_liverpool_virgil_van_dijk_4" },
  manchester_city_current: { name: "Ruben Dias", id: "player_man_city_ruben_dias_3" },
  manchester_united_current: { name: "Bruno Fernandes", id: "player_man_utd_bruno_fernandes_8" },
  newcastle_united_current: { name: "Dan Burn", id: "player_newcastle_dan_burn_33" },
  nottingham_forest_current: { name: "Ryan Yates" },
  sunderland_current: { name: "Granit Xhaka", id: "player_sunderland_granit_xhaka_34" },
  tottenham_hotspur_current: { name: "Micky van de Ven" },
  birmingham_city_current: { name: "Christoph Klarer", id: "player_birmingham_christoph_klarer_4" },
  blackburn_rovers_current: { name: "Todd Cantwell", id: "player_blackburn_todd_cantwell_10" },
  bolton_wanderers_current: { name: "Eoin Toal", id: "player_bolton_eoin_toal_18" },
  bristol_city_current: { name: "Jason Knight", id: "player_bristol_city_jason_knight_12" },
  burnley_current: { name: "Josh Cullen" },
  cardiff_city_current: { name: "Calum Chambers" },
  charlton_athletic_current: { name: "Lloyd Jones", id: "player_charlton_lloyd_jones_5" },
  derby_county_current: { name: "Lewis Travis" },
  lincoln_city_current: { name: "Tendayi Darikwa", id: "player_lincoln_tendayi_darikwa_2" },
  middlesbrough_current: { name: "Luke Ayling", id: "player_middlesbrough_luke_ayling_12" },
  millwall_current: { name: "Jake Cooper", id: "player_millwall_jake_cooper_5" },
  norwich_city_current: { name: "Kenny McLean" },
  portsmouth_current: { name: "Marlon Pack", id: "player_portsmouth_marlon_pack_7" },
  preston_north_end_current: { name: "Ali McCann" },
  queens_park_rangers_current: { name: "Jimmy Dunne", id: "player_qpr_jimmy_dunne_3" },
  sheffield_united_current: { name: "Japhet Tanganga", id: "player_sheffield_utd_japhet_tanganga_5" },
  stoke_city_current: { name: "Viktor Johansson", id: "player_stoke_viktor_johansson_1" },
  swansea_city_current: { name: "Ben Cabango", id: "player_swansea_ben_cabango_5" },
  watford_current: { name: "Mattie Pollock", id: "player_watford_mattie_pollock_6" },
  west_bromwich_albion_current: { name: "George Campbell", id: "player_west_brom_george_campbell_6" },
  west_ham_united_current: { name: "Jarrod Bowen" },
  wolverhampton_wanderers_current: { name: "Toti Gomes", id: "player_wolves_toti_gomes_24" },
  wrexham_current: { name: "Dominic Hyam", id: "player_wrexham_dominic_hyam_5" },
  southampton_current: { name: "Jack Stephens" },
  afc_wimbledon_current: { name: "Ryan Johnson", id: "player_wimbledon_ryan_johnson_6" },
  blackpool_current: { name: "George Honeyman", id: "player_blackpool_george_honeyman_10" },
  bradford_city_current: { name: "Antoni Sarcevic", id: "player_bradford_antoni_sarcevic_10" },
  bromley_current: { name: "Omar Sowunmi", id: "player_bromley_omar_sowunmi_5" },
  burton_albion_current: { name: "Curtis Tilt", id: "player_burton_curtis_tilt_16" },
  cambridge_united_current: { name: "Dominic Ball", id: "player_cambridge_dominic_ball_4" },
  doncaster_rovers_current: { name: "Owen Bailey", id: "player_doncaster_owen_bailey_4" },
  huddersfield_town_current: { name: "Ryan Ledson", id: "player_huddersfield_ryan_ledson_4" },
  leicester_city_current: { name: "John Lundstram" },
  leyton_orient_current: { name: "Isaac Hayden", id: "player_leyton_orient_isaac_hayden_14" },
  luton_town_current: { name: "Kal Naismith", id: "player_luton_kal_naismith_3" },
  mansfield_town_current: { name: "Ryan Sweeney", id: "player_mansfield_ryan_sweeney_5" },
  mk_dons_current: { name: "Alex Gilbey", id: "player_mk_dons_alex_gilbey_8" },
  notts_county_current: { name: "Matthew Palmer" },
  oxford_united_current: { name: "Cameron Brannagan", id: "player_oxford_cameron_brannagan_8" },
  peterborough_united_current: { name: "Carl Johnston", id: "player_peterborough_carl_johnston_2" },
  reading_current: { name: "Lewis Wing", id: "player_reading_lewis_wing_10" },
  sheffield_wednesday_current: { name: "Liam Palmer", id: "player_sheffield_wed_liam_palmer_2" },
  stevenage_current: { name: "Carl Piergianni", id: "player_stevenage_carl_piergianni_5" },
  stockport_county_current: { name: "Oliver Norwood", id: "player_stockport_oliver_norwood_10" },
  wigan_athletic_current: { name: "Max Power" },
  wycombe_wanderers_current: { name: "Jack Grimmer", id: "player_wycombe_jack_grimmer_2" },
  athletic_current: { name: "Iñaki Williams", id: "player_athletic_inaki_williams_11" },
  osasuna_current: { name: "Kike Barja", id: "player_osasuna_kike_barja_19" },
  atletico_current: { name: "Koke", id: "player_atletico_koke_6" },
  alaves_current: { name: "Antonio Sivera", id: "player_alaves_antonio_sivera_1" },
  elche_current: { name: "Pedro Bigas", id: "player_elche_pedro_bigas_5" },
  barcelona_current: { name: "Raphinha", id: "player_barcelona_raphinha_11" },
  getafe_current: { name: "Djené", id: "player_getafe_djene_2" },
  levante_current: { name: "Roger Brugué", id: "player_levante_roger_brugue_9" },
  malaga_current: { name: "Alfonso Herrero", id: "player_malaga_alfonso_herrero_1" },
  celta_current: { name: "Iago Aspas", id: "player_celta_iago_aspas_10" },
  deportivo_current: { name: "Diego Villares", id: "player_deportivo_diego_villares_6" },
  espanyol_current: { name: "Javi Puado", id: "player_espanyol_javi_puado_7" },
  rayo_current: { name: "Óscar Valentín", id: "player_rayo_oscar_valentin_6" },
  betis_current: { name: "Isco", id: "player_betis_isco_10" },
  realmadrid_current: { name: "Federico Valverde", id: "player_realmadrid_federico_valverde_8" },
  racing_current: { name: "Íñigo Sainz-Maza", id: "player_racing_inigo_sainz_maza_4" },
  realsociedad_current: { name: "Mikel Oyarzabal", id: "player_realsociedad_mikel_oyarzabal_10" },
  sevilla_current: { name: "Gabriel Suazo" },
  valencia_current: { name: "José Gayà" },
  villarreal_current: { name: "Gerard Moreno", id: "player_villarreal_gerard_moreno_7" },
  milan_current: { name: "Mike Maignan", id: "player_milan_mike_maignan_16" },
  monza_current: { name: "Matteo Pessina", id: "player_monza_matteo_pessina_32" },
  fiorentina_current: { name: "David de Gea", id: "player_fiorentina_david_de_gea_1" },
  roma_current: { name: "Bryan Cristante", id: "player_roma_bryan_cristante_4" },
  atalanta_current: { name: "Éderson", id: "player_atalanta_ederson_13" },
  bologna_current: { name: "Lorenzo De Silvestri", id: "player_bologna_lorenzo_de_silvestri_2" },
  cagliari_current: { name: "Alessandro Deiola", id: "player_cagliari_alessandro_deiola_10" },
  como_current: { name: "Lucas Da Cunha" },
  inter_current: { name: "Lautaro Martínez", id: "player_inter_lautaro_martinez_10" },
  frosinone_current: { name: "Ilario Monterisi" },
  genoa_current: { name: "Johan Vásquez" },
  juventus_current: { name: "Manuel Locatelli", id: "player_juventus_manuel_locatelli_5" },
  parma_current: { name: "Enrico Delprato", id: "player_parma_enrico_delprato_2" },
  lazio_current: { name: "Mattia Zaccagni" },
  napoli_current: { name: "Giovanni Di Lorenzo", id: "player_napoli_giovanni_di_lorenzo_22" },
  torino_current: { name: "Duvan Zapata", id: "player_torino_duvan_zapata_17" },
  lecce_current: { name: "Wladimiro Falcone", id: "player_lecce_wladimiro_falcone_1" },
  sassuolo_current: { name: "Domenico Berardi", id: "player_sassuolo_domenico_berardi_7" },
  udinese_current: { name: "Jesper Karlström", id: "player_udinese_jesper_karlstrom_6" },
  venezia_current: { name: "Gianluca Busio", id: "player_venezia_gianluca_busio_10" },
};

function normalized(name: string): string {
  return name.normalize("NFD").toLowerCase().replace(/[^a-zø]/g, "");
}

export function formationCaptains(teamId: string, starters: SquadPlayer[], bench: SquadPlayer[], choice?: string) {
  const squad = [...starters, ...bench];
  const listed = clubCaptains[teamId];
  const preferred = squad.find(p => p.player.id === choice)
    ?? (listed
      ? squad.find(p => p.player.id === listed.id)
        ?? squad.find(p => normalized(p.player.name) === normalized(listed.name))
      : squad.find(p => p.membership.captain));
  // Never force a change to the XI. Prefer its match captain, then its strongest starter.
  const acting = starters.find(p => p.player.id === preferred?.player.id)
    ?? starters.find(p => p.membership.captain)
    ?? starters.reduce<SquadPlayer | undefined>((best, p) =>
      !best || p.overall > best.overall ? p : best, undefined);
  return { preferred: preferred?.player.id, onPitch: acting?.player.id };
}
