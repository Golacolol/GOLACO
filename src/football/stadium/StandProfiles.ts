import type { StandSide } from "./HomePark";

// Compressed visual rows, not physical capacities. Each number starts a new
// deck. The game places the principal long side north and the Kop to the west.
function stand(...tiers:number[]) {
  const rows=tiers.reduce((n,t)=>n+t,0);
  const breaks=tiers.slice(1).map((_,i)=>tiers.slice(0,i+1).reduce((n,t)=>n+t,0));
  const lift=(row:number)=>breaks.reduce((y,r)=>y+(row>=r?2.35:0),0);
  return {rows,breaks,lift,roof:6.1+rows*.62+lift(rows),depth:rows*.9};
}
type Stand=ReturnType<typeof stand>;
function ground(north:Stand,south:Stand,west:Stand,east:Stand,open=false){
  return {north,south,west,east,open};
}
export type Bowl=Record<StandSide,Stand>&{open:boolean};
const s=stand;
const marassi=ground(s(11,8,6),s(11,8,6),s(11,12),s(11,12));
export const profiles:Partial<Record<string,Bowl>>={
  // Italy. The two Genoa records share the same ground.
  san_siro:ground(s(14,12,10),s(14,12),s(14,12,10),s(14,12,10)),
  stadio_olimpico:ground(s(31),s(31),s(29),s(29)),
  stadio_delle_alpi:ground(s(12,10,9),s(12,10,9),s(12,10),s(12,10)),
  luigi_ferraris:marassi,
  stadio_luigi_ferraris:marassi,
  juventus_stadium:ground(s(15,13),s(15,13),s(15,13),s(15,13)),
  stadio_san_paolo:ground(s(12,18),s(12,18),s(12,18),s(12,18)),
  stadio_tardini:ground(s(18),s(11,7),s(15),s(14)),
  stadio_artemio_franchi:ground(s(23),s(22),s(19),s(19)),
  brianteo:ground(s(15),s(14),s(12),s(12)),
  gewiss_stadium:ground(s(12,8),s(17),s(20),s(20)),
  renato_dall_ara:ground(s(22),s(21),s(19),s(19)),
  unica_stadium:ground(s(14),s(13),s(12),s(12)),
  giuseppe_sinigaglia:ground(s(13),s(11),s(10),s(8)),
  benito_stirpe:ground(s(16),s(15),s(14),s(14)),
  olimpico_grande_torino:ground(s(11,8,5),s(11,8,5),s(11,8,5),s(11,8,5)),
  via_del_mare:ground(s(12,11),s(12,11),s(12,11),s(12,11)),
  mapi_stadium:ground(s(18),s(17),s(15),s(15)),
  friuli:ground(s(12,10),s(17),s(17),s(17)),
  pier_luigi_penzo:ground(s(12),s(9),s(11),s(8)),

  // Spain. Use the completed Camp Nou design and the modern Bernabéu.
  camp_nou:ground(s(15,14,12),s(15,14,12),s(15,14,12),s(15,14,12)),
  santiago_bernabeu:ground(s(14,10,8,6),s(14,10,8,6),s(14,10,8,6),s(14,10,8,6)),
  san_mames:ground(s(15,14),s(15,14),s(15,14),s(15,14)),
  el_sadar:ground(s(12,10),s(12,8),s(12,8),s(12,8)),
  civitas_metropolitano:ground(s(15,7,12),s(15,7,12),s(15,7,10),s(15,7,10)),
  mendizorroza:ground(s(17),s(16),s(16),s(16)),
  martinez_valero:ground(s(14,10),s(14,10),s(14,10),s(14,10)),
  coliseum:ground(s(13,6),s(14),s(11),s(11)),
  ciutat_de_valencia:ground(s(13,8),s(13,8),s(13,8),s(13,8)),
  la_rosaleda:ground(s(14,10),s(14,10),s(14,9),s(14,9)),
  balaidos:ground(s(13,10),s(13,9),s(18),s(16)),
  riazor:ground(s(13,10),s(13,10),s(20),s(18)),
  rcde_stadium:ground(s(14,12),s(14,12),s(14,12),s(14,12)),
  vallecas:ground(s(15),s(13),s(14),s(4)),
  benito_villamarin:ground(s(14,10),s(14,10,10),s(14,10,10),s(14,10,10)),
  el_sardinero:ground(s(12,8),s(12,8),s(12,8),s(12,8)),
  anoeta:ground(s(14,13),s(14,13),s(14,13),s(14,13)),
  ramon_sanchez_pizjuan:ground(s(14,13),s(14,13),s(14,13),s(14,13)),
  mestalla:ground(s(13,9,8),s(13,9,12),s(13,9,11),s(13,9,11)),
  estadio_de_la_ceramica:ground(s(13,9),s(13,9),s(13,9),s(13,9)),
  vicente_calderon:ground(s(16,14),s(16,12),s(16,12),s(16,12)),

  // League One. Three continuous sides at Home Park and a set-back Mayflower.
  home_park:ground(s(16),s(8,11),s(16),s(16)),
  oakwell:ground(s(12,9),s(7,5),s(15),s(17)),
  plough_lane:ground(s(13),s(7),s(9),s(7)),
  bloomfield_road:ground(s(16),s(10),s(16),s(16)),
  valley_parade:ground(s(13,12),s(13),s(13,11),s(6,5)),
  hayes_lane:ground(s(8),s(6),s(8),s(5)),
  prow_pilsner_stadium:ground(s(10),s(6),s(7),s(7)),
  abbey_stadium:ground(s(11),s(8),s(8),s(12)),
  ecopower_stadium:ground(s(15),s(15),s(15),s(15)),
  kirklees_stadium:ground(s(12,10),s(16),s(10,8),s(15)),
  king_power_stadium:ground(s(21),s(21),s(21),s(21)),
  brisbane_road:ground(s(12),s(10),s(11),s(10)),
  kenilworth_road:ground(s(14),s(6),s(14),s(10)),
  field_mill:ground(s(10,7),s(5),s(12),s(12)),
  stadium_mk:ground(s(13,10),s(13,10),s(13,10),s(13,10)),
  meadow_lane:ground(s(17),s(14),s(19),s(11)),
  kassam_stadium:ground(s(10,7),s(13),s(0),s(13)),
  london_road:ground(s(9,6),s(10,7),s(10),s(13)),
  madejski_stadium:ground(s(12,9),s(18),s(18),s(18)),
  hillsborough:ground(s(15,10),s(22),s(24),s(10,10)),
  broadhall_way:ground(s(10),s(8),s(10),s(9)),
  edgeley_park:ground(s(12),s(10),s(13,9),s(7)),
  dw_stadium:ground(s(19),s(19),s(15),s(15)),
  adams_park:ground(s(9,7),s(10),s(7),s(11)),

  // Championship. The last flag keeps a separate-stand layout at Ewood.
  st_andrews:ground(s(15),s(19),s(19),s(9,7)),
  ewood_park:ground(s(12,9),s(11),s(12,9),s(12,9),true),
  toughsheet_community_stadium:ground(s(11,10),s(11,10),s(10,8),s(10,8)),
  ashton_gate:ground(s(13,10),s(16),s(16),s(11)),
  turf_moor:ground(s(10,9),s(14),s(10,8),s(11)),
  cardiff_city_stadium:ground(s(16,9),s(17),s(16),s(16)),
  the_valley:ground(s(11,10),s(16),s(11,9),s(10)),
  pride_park:ground(s(13,9),s(19),s(19),s(19)),
  sincil_bank:ground(s(13),s(8),s(9),s(6)),
  riverside_stadium:ground(s(14,9),s(19),s(18),s(18)),
  the_den:ground(s(9,8),s(9,8),s(8,8),s(8,8)),
  carrow_road:ground(s(18),s(12),s(10,8),s(10,8)),
  fratton_park:ground(s(8,6),s(8,7),s(17),s(11)),
  deepdale:ground(s(18),s(14),s(17),s(17)),
  loftus_road:ground(s(8,7),s(14),s(8,7),s(8,7)),
  bramall_lane:ground(s(19),s(11,8),s(21),s(10,8)),
  bet365_stadium:ground(s(12,9),s(17),s(17),s(17)),
  swansea_com_stadium:ground(s(9,8),s(9,8),s(9,8),s(9,8)),
  vicarage_road:ground(s(10,8),s(12),s(16),s(15)),
  the_hawthorns:ground(s(20),s(14),s(17),s(15)),
  london_stadium:ground(s(14,18),s(14,18),s(12,16),s(12,16)),
  molineux:ground(s(12,10),s(10,9),s(13,12),s(18)),
  racecourse_ground:ground(s(14),s(9,7),s(16),s(12)),
  st_marys:ground(s(20),s(20),s(20),s(20)),

  anfield:ground(s(15,6,15),s(12,9),s(25),s(14,15),true),
  emirates_stadium:ground(s(12,5,12),s(12,5,12),s(12,5,9),s(12,5,9)),
  villa_park:ground(s(12,5,10),s(12,10),s(13,13),s(9,8)),
  vitality_stadium:ground(s(14),s(11),s(11),s(9)),
  gtech_community_stadium:ground(s(10,8),s(13),s(12),s(15)),
  amex_stadium:ground(s(12,4,10),s(12,7),s(14),s(15)),
  stamford_bridge:ground(s(11,7,10),s(11,6,9),s(11,10),s(10,8)),
  coventry_building_society_arena:ground(s(21),s(20),s(20),s(20)),
  selhurst_park:ground(s(15),s(17),s(12,9),s(10)),
  hill_dickinson_stadium:ground(s(15,14),s(15,14),s(31),s(14,12)),
  craven_cottage:ground(s(10,10),s(13),s(15),s(15)),
  mkm_stadium:ground(s(13,8),s(15),s(14),s(14)),
  portman_road:ground(s(9,6,7),s(15),s(10,10),s(10,9)),
  elland_road:ground(s(15,14),s(16),s(18),s(10,6)),
  etihad_stadium:ground(s(13,6,12),s(13,6,12),s(13,15),s(13,6,12)),
  old_trafford:ground(s(14,10,8),s(18),s(15,14),s(15,12)),
  st_james_park:ground(s(13,7,13),s(17),s(13,7,13),s(20)),
  city_ground:ground(s(12,10),s(13),s(11,9),s(10,6)),
  stadium_of_light:ground(s(16,11),s(18),s(18),s(16,11)),
  tottenham_hotspur_stadium:ground(s(14,6,12),s(14,6,12),s(34),s(14,6,11)),
};
