import { classicTaker } from "./classicTeams";

export type Duty = "penalty" | "freeKick";

// 2026/27 preferences in descending order. A substitute may be first choice.
// Free kicks here are direct shots, not corners or wide deliveries.
// https://www.fantasyfootballscout.co.uk/fantasy-premier-league-set-piece-takers
// https://thefantasytool.com/penalty-takers-fantasy-efl
// https://magazine.comunio.es/lanzadores-de-penaltis-faltas-y-jugadas-estrategia-26-27/
// https://www.lottomatica.sport/news/calcio/fantacalcio/fantacalcio-tutti-i-rigoristi-serie-a-2026-27-la-guida-squadra-per-squadra/
// https://www.sosfanta.com/asta-fantacalcio/serie-a-2026-2027-tiratori-punizioni-corner-specialisti-fantacalcio-asta/
// Fan XI and the legacy sample have representative in-game assignments.
const preferences: Record<string, Record<Duty, string[]>> = {
  // Representative duties for the friendly squad, with backups for rotated XIs.
  hellas_verona_current: {
    penalty: ["player_verona_daniel_mosquera_25", "player_verona_abdou_harroui_21", "player_verona_samuele_mulattieri_19"],
    freeKick: ["player_verona_tomas_suslov_10", "player_verona_abdou_harroui_21", "player_verona_grigoris_kastanos_20"],
  },
  argyle_fans_xi: {
    penalty: ["player_fan_p_face"],
    freeKick: ["player_fan_s_down"],
  },
  argyle_historic_sample: {
    penalty: ["player_101_r_hardie"],
    freeKick: ["player_101_a_randell"],
  },
  birmingham_city_current: {
    penalty: ["player_birmingham_august_priske_9", "player_birmingham_demarai_gray_10"],
    freeKick: ["player_birmingham_liam_millar_17"],
  },
  blackburn_rovers_current: {
    penalty: ["player_blackburn_todd_cantwell_10", "player_blackburn_yuki_ohashi_23"],
    freeKick: ["player_blackburn_jayden_fevrier_11"],
  },
  bolton_wanderers_current: {
    penalty: ["player_bolton_ruben_rodrigues_20", "player_bolton_josh_sheehan_8"],
    freeKick: ["player_bolton_ruben_rodrigues_20"],
  },
  bristol_city_current: {
    penalty: ["player_bristol_city_lorent_tolaj_9", "player_bristol_city_tomi_horvat_14"],
    freeKick: ["player_bristol_city_sam_greenwood_20"],
  },
  burnley_current: {
    penalty: ["player_burnley_jacob_bruun_larsen_7", "player_burnley_zeki_amdouni_11"],
    freeKick: ["player_burnley_lucas_pires_23"],
  },
  cardiff_city_current: {
    penalty: ["player_cardiff_yousef_salech_9", "player_cardiff_jack_moylan_8"],
    freeKick: ["player_cardiff_rubin_colwill_10"],
  },
  charlton_athletic_current: {
    penalty: ["player_charlton_matt_godden_24", "player_charlton_charlie_kelman_23"],
    freeKick: ["player_charlton_millenic_alli_19"],
  },
  derby_county_current: {
    penalty: ["player_derby_rhian_brewster_10", "player_derby_carlton_morris_9"],
    freeKick: ["player_derby_lars_j_rgen_salvesen_15"],
  },
  lincoln_city_current: {
    penalty: ["player_lincoln_reeco_hackett_7", "player_lincoln_robert_street_17"],
    freeKick: ["player_lincoln_ivan_varfolomeev_24"],
  },
  middlesbrough_current: {
    penalty: ["player_middlesbrough_tommy_conway_9", "player_middlesbrough_amario_cozier_duberry_11"],
    freeKick: ["player_middlesbrough_sebastian_berhalter_6"],
  },
  millwall_current: {
    penalty: ["player_millwall_camiel_neghli_10", "player_millwall_lyndon_dykes_13"],
    freeKick: ["player_millwall_romain_esse_11"],
  },
  norwich_city_current: {
    penalty: ["player_norwich_kenny_mclean_23", "player_norwich_mathias_kvistgaarden_30"],
    freeKick: ["player_norwich_jacob_wright_16"],
  },
  portsmouth_current: {
    penalty: ["player_portsmouth_abu_kamara_11"],
    freeKick: ["player_portsmouth_marlon_pack_7"],
  },
  preston_north_end_current: {
    penalty: ["player_preston_alfie_devine_7", "player_preston_delano_burgzorg_37"],
    freeKick: ["player_preston_alfie_devine_7"],
  },
  queens_park_rangers_current: {
    penalty: ["player_qpr_nicolas_madsen_24", "player_qpr_richard_kone_22"],
    freeKick: ["player_qpr_ilias_chair_10"],
  },
  sheffield_united_current: {
    penalty: ["player_sheffield_utd_sydie_peck_42", "player_sheffield_utd_thomas_cannon_9"],
    freeKick: ["player_sheffield_utd_sydie_peck_42"],
  },
  southampton_current: {
    penalty: ["player_southampton_leo_scienza_7", "player_southampton_ryan_manning_3"],
    freeKick: ["player_southampton_james_ward_prowse_30"],
  },
  stoke_city_current: {
    penalty: ["player_stoke_george_hirst_15", "player_stoke_justin_devenny_13"],
    freeKick: ["player_stoke_jack_mcglynn_7"],
  },
  swansea_city_current: {
    penalty: ["player_swansea_zan_vipotnik_9", "player_swansea_ross_stewart_31"],
    freeKick: ["player_swansea_eom_ji_sung_10"],
  },
  watford_current: {
    penalty: ["player_watford_iker_bravo_17", "player_watford_edo_kayembe_39"],
    freeKick: ["player_watford_edo_kayembe_39"],
  },
  west_bromwich_albion_current: {
    penalty: ["player_west_brom_aune_selland_heggeb_19", "player_west_brom_kareem_tunde_26"],
    freeKick: ["player_west_brom_michael_johnston_10"],
  },
  west_ham_united_current: {
    penalty: ["player_west_ham_jarrod_bowen_20", "player_west_ham_valentin_castellanos_11"],
    freeKick: ["player_west_ham_divine_mukasa_14"],
  },
  wolverhampton_wanderers_current: {
    penalty: ["player_wolves_adam_armstrong_10", "player_wolves_rafiki_said_19"],
    freeKick: ["player_wolves_adam_armstrong_10"],
  },
  wrexham_current: {
    penalty: ["player_wrexham_kieffer_moore_19", "player_wrexham_josh_windass_10"],
    freeKick: ["player_wrexham_callum_doyle_2"],
  },
  athletic_current: {
    penalty: ["player_athletic_oihan_sancet_8"],
    freeKick: ["player_athletic_alex_berenguer_7", "player_athletic_yuri_berchiche_17", "player_athletic_peio_canales_28"],
  },
  osasuna_current: {
    penalty: ["player_osasuna_ante_budimir_9"],
    freeKick: ["player_osasuna_ruben_garcia_11", "player_osasuna_aimar_oroz_10"],
  },
  atletico_current: {
    penalty: ["player_atletico_julian_alvarez_19", "player_atletico_alexander_s_rloth_9", "player_atletico_ademola_lookman_11"],
    freeKick: ["player_atletico_alejandro_grimaldo_22", "player_atletico_julian_alvarez_19", "player_atletico_alex_baena_10"],
  },
  alaves_current: {
    penalty: ["player_alaves_toni_martinez_17", "player_alaves_lucas_boye_15"],
    freeKick: ["player_alaves_lucas_boye_15", "player_alaves_toni_martinez_17"],
  },
  elche_current: {
    penalty: ["player_elche_fer_nino_14"],
    freeKick: ["player_elche_victor_chust_23", "player_elche_german_valera_11", "player_elche_martim_neto_16"],
  },
  barcelona_current: {
    penalty: ["player_barcelona_raphinha_11", "player_barcelona_lamine_yamal_7"],
    freeKick: ["player_barcelona_raphinha_11", "player_barcelona_lamine_yamal_7"],
  },
  getafe_current: {
    penalty: ["player_getafe_martin_satriano_10", "player_getafe_borja_mayoral_9"],
    freeKick: ["player_getafe_ramon_terrats_11", "player_getafe_martin_satriano_10"],
  },
  levante_current: {
    penalty: ["player_levante_adrian_de_la_fuente_5", "player_levante_etta_eyong_21"],
    freeKick: ["player_levante_adrian_de_la_fuente_5"],
  },
  malaga_current: {
    penalty: ["player_malaga_chupe_9", "player_malaga_adrian_nino_21"],
    freeKick: ["player_malaga_juan_cruz_19", "player_malaga_joaquin_munoz_11", "player_malaga_david_larrubia_17"],
  },
  celta_current: {
    penalty: ["player_celta_borja_iglesias_9", "player_celta_iago_aspas_10"],
    freeKick: ["player_celta_marcos_alonso_20", "player_celta_iago_aspas_10"],
  },
  deportivo_current: {
    penalty: ["player_deportivo_pierre_emerick_aubameyang_7", "player_deportivo_yeremay_hernandez_7"],
    freeKick: ["player_deportivo_yeremay_hernandez_7", "player_deportivo_luismi_cruz_19"],
  },
  espanyol_current: {
    penalty: ["player_espanyol_roberto_fernandez_9", "player_espanyol_kike_garcia_19", "player_espanyol_edu_exposito_17"],
    freeKick: ["player_espanyol_edu_exposito_17", "player_espanyol_alex_calatrava_22", "player_espanyol_pere_milla_11"],
  },
  rayo_current: {
    penalty: ["player_rayo_isi_palazon_7", "player_rayo_jorge_de_frutos_19"],
    freeKick: ["player_rayo_florian_lejeune_5", "player_rayo_isi_palazon_7"],
  },
  betis_current: {
    penalty: ["player_betis_isco_10"],
    freeKick: ["player_betis_isco_10", "player_betis_giovani_lo_celso_14"],
  },
  realmadrid_current: {
    penalty: ["player_realmadrid_kylian_mbappe_9", "player_realmadrid_vinicius_junior_7"],
    freeKick: ["player_realmadrid_arda_guler_17", "player_realmadrid_kylian_mbappe_9", "player_realmadrid_trent_alexander_arnold_12"],
  },
  racing_current: {
    penalty: ["player_racing_andres_martin_7", "player_racing_sergio_canales_20"],
    freeKick: ["player_racing_sergio_canales_20", "player_racing_inigo_vicente_6"],
  },
  realsociedad_current: {
    penalty: ["player_realsociedad_mikel_oyarzabal_10"],
    freeKick: ["player_realsociedad_mikel_oyarzabal_10", "player_realsociedad_carlos_soler_18", "player_realsociedad_sergio_gomez_17"],
  },
  sevilla_current: {
    penalty: ["player_sevilla_ruben_vargas_11", "player_sevilla_isaac_romero_11"],
    freeKick: ["player_sevilla_andres_lopez_5", "player_sevilla_ruben_vargas_11"],
  },
  valencia_current: {
    penalty: ["player_valencia_luis_rioja_11", "player_valencia_umar_sadiq_6", "player_valencia_hugo_duro_9", "player_valencia_arnaut_danjuma_7"],
    freeKick: ["player_valencia_pepelu_6", "player_valencia_jose_gaya_14", "player_valencia_filip_ugrinic_23"],
  },
  villarreal_current: {
    penalty: ["player_villarreal_gerard_moreno_7", "player_villarreal_ayoze_perez_9"],
    freeKick: ["player_villarreal_nicolas_pepe_19", "player_villarreal_gerard_moreno_7", "player_villarreal_alberto_moleiro_10", "player_villarreal_carlos_romero_20"],
  },
  afc_wimbledon_current: {
    penalty: ["player_wimbledon_myles_hippolyte_21", "player_wimbledon_james_tilley_7"],
    freeKick: ["player_wimbledon_steve_seddon_3"],
  },
  barnsley_current: {
    penalty: ["player_barnsley_cameron_mcgeehan_8", "player_barnsley_rylan_brownlie_32"],
    freeKick: ["player_barnsley_cameron_mcgeehan_8"],
  },
  blackpool_current: {
    penalty: ["player_blackpool_jerry_yates_12", "player_blackpool_dale_taylor_18"],
    freeKick: ["player_blackpool_finley_munroe_26"],
  },
  bradford_city_current: {
    penalty: ["player_bradford_antoni_sarcevic_10", "player_bradford_jake_beesley_9"],
    freeKick: ["player_bradford_adam_phillips_8", "player_bradford_antoni_sarcevic_10"],
  },
  bromley_current: {
    penalty: ["player_bromley_michael_cheek_9", "player_bromley_nicke_kabamba_14"],
    freeKick: ["player_bromley_mickel_miller_19"],
  },
  burton_albion_current: {
    penalty: ["player_burton_gbemi_arubi_9"],
    freeKick: ["player_burton_caylan_vickers_18"],
  },
  cambridge_united_current: {
    penalty: ["player_cambridge_ben_knight_10", "player_cambridge_gassan_ahadme_14"],
    freeKick: ["player_cambridge_sullay_kaikai_11"],
  },
  doncaster_rovers_current: {
    penalty: ["player_doncaster_alfie_may_10", "player_doncaster_isaac_hutchinson_21"],
    freeKick: ["player_doncaster_jamie_sterry_2"],
  },
  huddersfield_town_current: {
    penalty: ["player_huddersfield_joe_taylor_9", "player_huddersfield_marcus_harness_10"],
    freeKick: ["player_huddersfield_derensili_sanches_fernandes_30"],
  },
  leicester_city_current: {
    penalty: ["player_leicester_emil_riis_jakobsen_17"],
    freeKick: ["player_leicester_kamari_doyle_27"],
  },
  leyton_orient_current: {
    penalty: ["player_leyton_orient_aaron_connolly_10", "player_leyton_orient_dane_scarlett_18"],
    freeKick: ["player_leyton_orient_alex_gilbert_20"],
  },
  luton_town_current: {
    penalty: ["player_luton_nahki_wells_21", "player_luton_callum_marshall_9"],
    freeKick: ["player_luton_liam_walsh_8"],
  },
  mansfield_town_current: {
    penalty: ["player_mansfield_michael_smith_14", "player_mansfield_lucas_akins_7"],
    freeKick: ["player_mansfield_louis_reed_25"],
  },
  mk_dons_current: {
    penalty: ["player_mk_dons_aaron_collins_10", "player_mk_dons_callum_paterson_13"],
    freeKick: ["player_mk_dons_cohen_bramall_15"],
  },
  notts_county_current: {
    penalty: ["player_notts_county_conor_grant_11", "player_notts_county_daniel_kanu_9"],
    freeKick: ["player_notts_county_dean_campbell_16"],
  },
  oxford_united_current: {
    penalty: ["player_oxford_cameron_brannagan_8", "player_oxford_mark_harris_9"],
    freeKick: ["player_oxford_louie_sibley_32"],
  },
  peterborough_united_current: {
    penalty: ["player_peterborough_harry_leonard_9", "player_peterborough_boluwatife_shofowoke_19"],
    freeKick: ["player_peterborough_harry_leonard_9"],
  },
  plymouth_argyle_current: {
    penalty: ["player_arg_people", "player_arg_oseni", "player_arg_curtis"],
    freeKick: ["player_arg_amaechi", "player_arg_white"],
  },
  reading_current: {
    penalty: ["player_reading_jack_marriott_7", "player_reading_lewis_wing_10"],
    freeKick: ["player_reading_lewis_wing_10"],
  },
  sheffield_wednesday_current: {
    penalty: ["player_sheffield_wed_jamal_lowe_9", "player_sheffield_wed_barry_bannan_10"],
    freeKick: ["player_sheffield_wed_barry_bannan_10"],
  },
  stevenage_current: {
    penalty: ["player_stevenage_dan_kemp_10", "player_stevenage_josh_magennis_9"],
    freeKick: ["player_stevenage_phoenix_patterson_44"],
  },
  stockport_county_current: {
    penalty: ["player_stockport_jack_diamond_7", "player_stockport_lewis_fiorini_18"],
    freeKick: ["player_stockport_oliver_norwood_10"],
  },
  wigan_athletic_current: {
    penalty: ["player_wigan_max_power_8", "player_wigan_scott_hogan_25"],
    freeKick: ["player_wigan_reggie_walsh_10"],
  },
  wycombe_wanderers_current: {
    penalty: ["player_wycombe_jayden_wareham_15", "player_wycombe_caolan_boyd_munce_8"],
    freeKick: ["player_wycombe_aaron_morley_5"],
  },
  bournemouth_current: {
    penalty: ["player_bournemouth_justin_kluivert_19", "player_bournemouth_marcus_tavernier_16", "player_bournemouth_junior_kroupi_22", "player_bournemouth_alvaro_rodriguez_30", "player_bournemouth_lewis_cook_4"],
    freeKick: ["player_bournemouth_marcus_tavernier_16", "player_bournemouth_alex_scott_8"],
  },
  arsenal_current: {
    penalty: ["player_arsenal_bukayo_saka_7", "player_arsenal_viktor_gyokeres_14", "player_arsenal_martin_degaard_8"],
    freeKick: ["player_arsenal_declan_rice_41", "player_arsenal_martin_degaard_8", "player_arsenal_eberechi_eze_10"],
  },
  aston_villa_current: {
    penalty: ["player_aston_villa_emiliano_buendia_10", "player_aston_villa_ross_barkley_6", "player_aston_villa_john_mcginn_7"],
    freeKick: ["player_aston_villa_johan_manzambi_44", "player_aston_villa_emiliano_buendia_10"],
  },
  brentford_current: {
    penalty: ["player_brentford_igor_thiago_9", "player_brentford_kevin_schade_7", "player_brentford_fabio_carvalho_14", "player_brentford_mathias_jensen_8"],
    freeKick: ["player_brentford_mathias_jensen_8"],
  },
  brighton_current: {
    penalty: ["player_brighton_pascal_gro_13", "player_brighton_matt_o_riley_33"],
    freeKick: ["player_brighton_maxim_de_cuyper_29", "player_brighton_luka_vuskovic_44"],
  },
  chelsea_current: {
    penalty: ["player_chelsea_cole_palmer_10", "player_chelsea_morgan_rogers_17"],
    freeKick: ["player_chelsea_reece_james_24", "player_chelsea_jordan_henderson_14", "player_chelsea_morgan_rogers_17", "player_chelsea_cole_palmer_10"],
  },
  coventry_city_current: {
    penalty: ["player_coventry_haji_wright_11", "player_coventry_victor_torp_29", "player_coventry_jack_rudoni_5"],
    freeKick: ["player_coventry_victor_torp_29", "player_coventry_jack_rudoni_5"],
  },
  crystal_palace_current: {
    penalty: ["player_crystal_palace_jean_philippe_mateta_14", "player_crystal_palace_ismaila_sarr_7", "player_crystal_palace_j_rgen_strand_larsen_22", "player_crystal_palace_eddie_nketiah_9"],
    freeKick: ["player_crystal_palace_yeremy_pino_10"],
  },
  everton_current: {
    penalty: ["player_everton_james_garner_37", "player_everton_thierno_barry_11"],
    freeKick: ["player_everton_james_garner_37"],
  },
  fulham_current: {
    penalty: ["player_fulham_rodrigo_muniz_9", "player_fulham_alex_iwobi_17", "player_fulham_antonee_robinson_33"],
    freeKick: ["player_fulham_oscar_bobb_14", "player_fulham_sander_berge_16"],
  },
  hull_city_current: {
    penalty: ["player_hull_oliver_mcburnie_9"],
    freeKick: ["player_hull_oliver_mcburnie_9", "player_hull_mohamed_belloumi_10"],
  },
  ipswich_town_current: {
    penalty: ["player_ipswich_jack_clarke_47", "player_ipswich_zian_flemming_9"],
    freeKick: ["player_ipswich_julio_enciso_10", "player_ipswich_leif_davis_3"],
  },
  leeds_united_current: {
    penalty: ["player_leeds_dominic_calvert_lewin_9", "player_leeds_lukas_nmecha_14"],
    freeKick: ["player_leeds_anton_stach_18", "player_leeds_harry_wilson_10"],
  },
  liverpool_current: {
    penalty: ["player_liverpool_dominik_szoboszlai_8", "player_liverpool_alexander_isak_9", "player_liverpool_cody_gakpo_18", "player_liverpool_alexis_mac_allister_10"],
    freeKick: ["player_liverpool_dominik_szoboszlai_8", "player_liverpool_alexis_mac_allister_10", "player_liverpool_florian_wirtz_7"],
  },
  manchester_city_current: {
    penalty: ["player_man_city_erling_haaland_9", "player_man_city_jeremy_doku_11", "player_man_city_matheus_nunes_27"],
    freeKick: ["player_man_city_enzo_fernandez_17", "player_man_city_rayan_cherki_10"],
  },
  manchester_united_current: {
    penalty: ["player_man_utd_bruno_fernandes_8"],
    freeKick: ["player_man_utd_marcus_rashford_9", "player_man_utd_bruno_fernandes_8"],
  },
  newcastle_united_current: {
    penalty: ["player_newcastle_yoane_wissa_9", "player_newcastle_harvey_barnes_11"],
    freeKick: ["player_newcastle_william_osula_10", "player_newcastle_amar_dedic_37"],
  },
  nottingham_forest_current: {
    penalty: ["player_forest_chris_wood_9", "player_forest_morgan_gibbs_white_10", "player_forest_igor_jesus_11", "player_forest_james_mcatee_24"],
    freeKick: ["player_forest_james_mcatee_24", "player_forest_morgan_gibbs_white_10", "player_forest_neco_williams_3"],
  },
  sunderland_current: {
    penalty: ["player_sunderland_enzo_le_fee_28", "player_sunderland_habib_diarra_19", "player_sunderland_trai_hume_32"],
    freeKick: ["player_sunderland_granit_xhaka_34", "player_sunderland_nilson_angulo_10", "player_sunderland_enzo_le_fee_28", "player_sunderland_wilson_isidor_18"],
  },
  tottenham_hotspur_current: {
    penalty: ["player_spurs_dominic_solanke_19", "player_spurs_mohammed_kudus_20", "player_spurs_xavi_simons_7"],
    freeKick: ["player_spurs_mathys_tel_11", "player_spurs_pedro_porro_23", "player_spurs_andy_robertson_3", "player_spurs_omar_marmoush_22", "player_spurs_james_maddison_10"],
  },
  milan_current: {
    penalty: ["player_milan_christian_pulisic_10", "player_milan_luka_modric_14", "player_milan_goncalo_ramos_9"],
    freeKick: ["player_milan_luka_modric_14", "player_milan_christian_pulisic_10", "player_milan_ardon_jashari_30"],
  },
  monza_current: {
    penalty: ["player_monza_matteo_pessina_32", "player_monza_patrick_cutrone_10", "player_monza_andrea_colpani_10"],
    freeKick: ["player_monza_andrea_colpani_10", "player_monza_matteo_pessina_32", "player_monza_patrick_ciurria_26"],
  },
  fiorentina_current: {
    penalty: ["player_fiorentina_franco_mastantuono_30", "player_fiorentina_mateo_pellegrino_32", "player_fiorentina_beto_23"],
    freeKick: ["player_fiorentina_franco_mastantuono_30", "player_fiorentina_nicolo_fagioli_44"],
  },
  roma_current: {
    penalty: ["player_roma_paulo_dybala_7", "player_roma_donyell_malen_14", "player_roma_matias_soule_11"],
    freeKick: ["player_roma_paulo_dybala_7", "player_roma_matias_soule_11", "player_roma_lorenzo_pellegrini_10"],
  },
  atalanta_current: {
    penalty: ["player_atalanta_gianluca_scamacca_9", "player_atalanta_giacomo_raspadori_18", "player_atalanta_lazar_samardzic_10"],
    freeKick: ["player_atalanta_lazar_samardzic_10", "player_atalanta_gianluca_gaetano_70", "player_atalanta_charles_de_ketelaere_11", "player_atalanta_giacomo_raspadori_18", "player_atalanta_ederson_13"],
  },
  bologna_current: {
    penalty: ["player_bologna_riccardo_orsolini_7", "player_bologna_federico_bernardeschi_10", "player_bologna_artem_dovbyk_9"],
    freeKick: ["player_bologna_riccardo_orsolini_7", "player_bologna_federico_bernardeschi_10", "player_bologna_lewis_ferguson_10"],
  },
  cagliari_current: {
    penalty: ["player_cagliari_jacopo_fazzini_10", "player_cagliari_yerry_mina_4", "player_cagliari_alessandro_deiola_10"],
    freeKick: ["player_cagliari_daniel_maldini_70", "player_cagliari_jacopo_fazzini_10", "player_cagliari_harry_winks_6", "player_cagliari_adam_obert_26"],
  },
  como_current: {
    penalty: ["player_como_lucas_da_cunha_7", "player_como_moise_kean_90", "player_como_nico_paz_10"],
    freeKick: ["player_como_nico_paz_10", "player_como_luis_milla_6", "player_como_martin_baturina_20", "player_como_lucas_da_cunha_7", "player_como_maximo_perrone_8"],
  },
  inter_current: {
    penalty: ["player_inter_hakan_calhanoglu_20", "player_inter_piotr_zielinski_8", "player_inter_federico_dimarco_32"],
    freeKick: ["player_inter_hakan_calhanoglu_20", "player_inter_federico_dimarco_32", "player_inter_piotr_zielinski_8", "player_inter_petar_sucic_8"],
  },
  frosinone_current: {
    penalty: ["player_frosinone_giacomo_calo_14", "player_frosinone_romano_schmid_10", "player_frosinone_giorgi_kvernadze_17"],
    freeKick: ["player_frosinone_giacomo_calo_14", "player_frosinone_fares_ghedjemis_7", "player_frosinone_giorgi_kvernadze_17"],
  },
  genoa_current: {
    penalty: ["player_genoa_lorenzo_colombo_29", "player_genoa_leo_stigard_5", "player_genoa_tommaso_baldanzi_8"],
    freeKick: ["player_genoa_tommaso_baldanzi_8", "player_genoa_junior_messias_10", "player_genoa_mario_mitaj_2", "player_genoa_morten_frendrup_8"],
  },
  juventus_current: {
    penalty: ["player_juventus_randal_kolo_muani_9", "player_juventus_kenan_y_ld_z_10"],
    freeKick: ["player_juventus_kenan_y_ld_z_10", "player_juventus_andrea_cambiaso_6", "player_juventus_manuel_locatelli_5", "player_juventus_teun_koopmeiners_8"],
  },
  parma_current: {
    penalty: ["player_parma_emanuele_valeri_14", "player_parma_adrian_bernabe_6"],
    freeKick: ["player_parma_adrian_bernabe_6", "player_parma_hans_nicolussi_caviglia_41", "player_parma_emanuele_valeri_14", "player_parma_christian_ordonez_32"],
  },
  lazio_current: {
    penalty: ["player_lazio_mattia_zaccagni_10", "player_lazio_kenneth_taylor_24", "player_lazio_andrea_pinamonti_9"],
    freeKick: ["player_lazio_mattia_zaccagni_10", "player_lazio_danilo_cataldi_32", "player_lazio_kenneth_taylor_24", "player_lazio_nicolo_rovella_6"],
  },
  napoli_current: {
    penalty: ["player_napoli_kevin_de_bruyne_11", "player_napoli_rasmus_h_jlund_19", "player_napoli_scott_mctominay_8"],
    freeKick: ["player_napoli_kevin_de_bruyne_11", "player_napoli_matteo_politano_7", "player_napoli_david_neres_7", "player_napoli_stanislav_lobotka_4"],
  },
  torino_current: {
    penalty: ["player_torino_nikola_vlasic_7", "player_torino_giovanni_simeone_18", "player_torino_duvan_zapata_17"],
    freeKick: ["player_torino_nikola_vlasic_7", "player_torino_rolando_mandragora_8", "player_torino_ricardo_rodriguez_13", "player_torino_saul_coco_23"],
  },
  lecce_current: {
    penalty: ["player_lecce_willem_geubbels_69", "player_lecce_nikola_stulic_9", "player_lecce_medon_berisha_10"],
    freeKick: ["player_lecce_ivan_ilic_20", "player_lecce_antonino_gallo_16", "player_lecce_medon_berisha_10", "player_lecce_santiago_pierotti_7"],
  },
  sassuolo_current: {
    penalty: ["player_sassuolo_domenico_berardi_7", "player_sassuolo_armand_lauriente_11", "player_sassuolo_sebastiano_esposito_94"],
    freeKick: ["player_sassuolo_domenico_berardi_7", "player_sassuolo_armand_lauriente_11", "player_sassuolo_sebastiano_esposito_94", "player_sassuolo_cristian_volpato_19"],
  },
  udinese_current: {
    penalty: ["player_udinese_keinan_davis_11", "player_udinese_oumar_solet_28", "player_udinese_jurgen_ekkelenkamp_32"],
    freeKick: ["player_udinese_david_alaba_5", "player_udinese_nicolo_zaniolo_10", "player_udinese_jurgen_ekkelenkamp_32", "player_udinese_mergim_vojvoda_23", "player_udinese_lennon_miller_38"],
  },
  venezia_current: {
    penalty: ["player_venezia_gianluca_busio_10", "player_venezia_akor_adams_45", "player_venezia_john_yeboah_7"],
    freeKick: ["player_venezia_gianluca_busio_10", "player_venezia_toma_basic_26", "player_venezia_kike_perez_71", "player_venezia_thorir_helgason_21", "player_venezia_john_yeboah_7"],
  },
};

export function preferredTaker(teamId: string, duty: Duty, override?: string, eligible = (_id: string) => true) {
  if (override && eligible(override)) return override;
  const classic = classicTaker(teamId, duty);
  if (classic && eligible(classic)) return classic;
  return preferences[teamId]?.[duty].find(eligible);
}
