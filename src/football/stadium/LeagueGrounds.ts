import type { Ground } from "./PremierGrounds";

// Colours are independent of the fixture kits. Ends run west to east in
// game coordinates. A blank end leaves the terrace and its crowd out.
export function ground(seats:number,trim:number,roof:Ground["roof"],rise:number,bays:number,
  landmark:string,west:string,east:string):Ground {
  return {seats,trim,roof,rise,bays,landmark,ends:[west,east]};
}

export const leagueGrounds:Record<string,Ground>={
  // Championship
  st_andrews:ground(0x174ca4,0x15306d,"brace",4,10,"St Andrew's blue frames","TILTON ROAD","GIL MERRICK STAND"),
  ewood_park:ground(0x3971aa,0x163d7b,"truss",4.5,14,"Ewood lattice","BLACKBURN END","DARWEN END"),
  toughsheet_community_stadium:ground(0x235284,0x1b344d,"bow",8,16,"Bolton curved spans","NORTH STAND","SOUTH STAND"),
  ashton_gate:ground(0xb82030,0x821526,"gallery",6,14,"Lansdown glass gallery","SOUTH STAND","ATYEO STAND"),
  turf_moor:ground(0x74203f,0x531635,"truss",3.4,12,"Turf Moor cross bracing","JIMMY McILROY STAND","CRICKET FIELD"),
  cardiff_city_stadium:ground(0x1858a4,0x102f65,"wave",5,16,"Cardiff upper sweep","CANTON STAND","GRANGE STAND"),
  the_valley:ground(0xc9242a,0x901024,"ridge",2.5,8,"Valley ridged canopy","COVERED END","JIMMY SEED STAND"),
  pride_park:ground(0x393e45,0x1d232c,"portal",3,16,"Pride Park concourse","SOUTH STAND","NORTH STAND"),
  sincil_bank:ground(0xbd202b,0x971523,"posts",2,8,"Sincil Bank light towers","STACEY WEST","SOUTH STAND"),
  riverside_stadium:ground(0xd22336,0x921925,"wave",4,18,"Riverside sweeping roof","NORTH STAND","SOUTH STAND"),
  the_den:ground(0x214780,0x112b58,"truss",3,8,"Den navy girders","COLD BLOW LANE","NORTH STAND"),
  carrow_road:ground(0xf3cc20,0x146439,"brace",4.5,12,"Carrow Road green frames","BARCLAY END","RIVER END"),
  fratton_park:ground(0x22559f,0x152d66,"ridge",3.6,10,"Fratton gables","FRATTON END","MILTON END"),
  deepdale:ground(0x243c72,0x14294f,"cable",10,12,"Deepdale mast supports","ALAN KELLY TOWN END","BILL SHANKLY KOP"),
  loftus_road:ground(0x225ba4,0x173e7d,"gallery",3,12,"Loftus Road upper boxes","LOFT END","SCHOOL END"),
  bramall_lane:ground(0xcd2332,0x8c1724,"truss",5.4,14,"Bramall Lane lattice","KOP","BRAMALL LANE END"),
  bet365_stadium:ground(0xd71d32,0x97132b,"fold",3,12,"Stoke angled spans","BOOTHEN END","SOUTH STAND"),
  swansea_com_stadium:ground(0x383b40,0x161a22,"halo",3.6,14,"Swansea canopy rim","NORTH STAND","SOUTH STAND"),
  vicarage_road:ground(0xf6c914,0x242526,"truss",3.2,10,"Vicarage Road dark girders","ROOKERY END","VICARAGE ROAD END"),
  the_hawthorns:ground(0x233e68,0x111e38,"arch",5,14,"Hawthorns arch","BIRMINGHAM ROAD END","SMETHWICK END"),
  london_stadium:ground(0x732242,0x50213c,"halo",5,24,"London Stadium light crowns","BOBBY MOORE STAND","TREVOR BROOKING STAND"),
  molineux:ground(0xf2a21a,0x262322,"gallery",7,12,"Molineux upper tier","STAN CULLIS STAND","SIR JACK HAYWARD STAND"),
  racecourse_ground:ground(0xb11b2b,0x84172a,"brace",6,8,"Racecourse red frames","KOP","TECH END"),
  st_marys:ground(0xcc2334,0x8b1626,"halo",3,18,"St Mary's continuous rim","NORTHAM END","CHAPEL END"),

  // League One. Home Park has a dedicated model.
  oakwell:ground(0xc72833,0x851527,"ridge",2.8,10,"Oakwell roof bays","PONTY END","NORTH STAND"),
  plough_lane:ground(0x144ca1,0x142e66,"fold",2.2,9,"Plough Lane roof folds","SOUTH STAND","NORTH STAND"),
  bloomfield_road:ground(0xe87b26,0x963e19,"wave",3.2,12,"Bloomfield Road curved roof","NORTH STAND","ARMFIELD STAND"),
  valley_parade:ground(0x76213a,0x5c1833,"gallery",7.6,16,"Valley Parade high gallery","KOP","BRADFORD END"),
  hayes_lane:ground(0x383b40,0x17191c,"posts",2,6,"Hayes Lane floodlights","HOME END","AWAY END"),
  prow_pilsner_stadium:ground(0xf1be1b,0x29261c,"ridge",1.6,6,"Pirelli low ridges","WEST STAND","EAST STAND"),
  abbey_stadium:ground(0xeca91a,0x272320,"posts",2,10,"Abbey corner lights","NEWMARKET ROAD END","SOUTH STAND"),
  ecopower_stadium:ground(0xc81f30,0x941b25,"wave",2.6,16,"Doncaster curved panels","SOUTH STAND","NORTH STAND"),
  kirklees_stadium:ground(0x2669ac,0x174681,"bow",10,20,"Huddersfield barrel vaults","NORTH STAND","SOUTH STAND"),
  king_power_stadium:ground(0x194aaf,0x112c74,"halo",3,20,"Leicester silver rim","KOP","FAMILY STAND"),
  brisbane_road:ground(0xc91c31,0x8d1425,"gallery",3.5,8,"Brisbane Road glass bays","SOUTH STAND","NORTH STAND"),
  kenilworth_road:ground(0xe86c21,0x182d55,"ridge",1.8,12,"Kenilworth Road rooftops","KENILWORTH END","OAK ROAD END"),
  field_mill:ground(0x23499a,0x183778,"brace",3,8,"Field Mill blue braces","QUARRY LANE END","NORTH STAND"),
  stadium_mk:ground(0x242831,0x16191d,"halo",4,16,"MK dark canopy","COWSHED END","NORTH STAND"),
  meadow_lane:ground(0x34363a,0x171922,"truss",3.6,8,"Meadow Lane girders","KOP","FAMILY STAND"),
  kassam_stadium:ground(0x294e83,0x172c52,"truss",3,12,"Kassam three-sided roof","","EAST STAND"),
  london_road:ground(0x1551a5,0x123672,"ridge",2.8,8,"London Road stepped roof","LONDON ROAD END","MOTORPOINT END"),
  madejski_stadium:ground(0x1855a1,0x133b80,"arch",4,18,"Reading curved ribs","NORTH STAND","SOUTH STAND"),
  hillsborough:ground(0x265ba3,0x163774,"truss",6.4,16,"Hillsborough deep lattice","SPION KOP","LEPPINGS LANE"),
  broadhall_way:ground(0xcd2934,0x961527,"fold",2,6,"Stevenage short spans","NORTH STAND","SOUTH STAND"),
  edgeley_park:ground(0x284d9b,0x142e65,"posts",2,12,"Edgeley Park lights","CHEADLE END","RAILWAY END"),
  dw_stadium:ground(0x1963b5,0x184075,"cable",7,8,"Wigan mast roof","SOUTH STAND","NORTH STAND"),
  adams_park:ground(0x5599c7,0x162a58,"brace",3.8,10,"Adams Park roof braces","HOME TERRACE","AWAY STAND"),
};
