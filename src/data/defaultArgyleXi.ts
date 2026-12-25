import type { PositionCode } from "./schema";

export interface DefaultArgyleStarter {
  id: string;
  shirtNumber: number;
  displayPosition: PositionCode;
  name: string;
  slot: string;
  tacticalRole: "GK" | "WIDE_DEFENDER" | "CB" | "MID" | "ST";
}

/** Plymouth Argyle v Mansfield Town, 19 December 2026. Ronan Curtis captained. */
export const DEFAULT_ARGYLE_XI: DefaultArgyleStarter[] = [
  { id: "player_arg_cooper", shirtNumber: 1, displayPosition: "GK", name: "M. Cooper", slot: "GK", tacticalRole: "GK" },
  { id: "player_arg_boateng", shirtNumber: 6, displayPosition: "CM", name: "M. Boateng", slot: "RCB", tacticalRole: "CB" },
  { id: "player_arg_hartridge", shirtNumber: 22, displayPosition: "CB", name: "A. Hartridge", slot: "CB", tacticalRole: "CB" },
  { id: "player_arg_mackenzie", shirtNumber: 3, displayPosition: "LB", name: "J. MacKenzie", slot: "LCB", tacticalRole: "CB" },
  { id: "player_arg_curtis", shirtNumber: 11, displayPosition: "RM", name: "R. Curtis", slot: "RWB", tacticalRole: "WIDE_DEFENDER" },
  { id: "player_arg_bakinson", shirtNumber: 19, displayPosition: "CM", name: "T. Bakinson", slot: "RCM", tacticalRole: "MID" },
  { id: "player_arg_white", shirtNumber: 7, displayPosition: "CM", name: "H. White", slot: "LCM", tacticalRole: "MID" },
  { id: "player_arg_rendle", shirtNumber: 42, displayPosition: "LWB", name: "J. Rendle", slot: "LWB", tacticalRole: "WIDE_DEFENDER" },
  { id: "player_arg_amaechi", shirtNumber: 10, displayPosition: "RW", name: "X. Amaechi", slot: "CAM", tacticalRole: "MID" },
  { id: "player_arg_evans", shirtNumber: 9, displayPosition: "ST", name: "W. Evans", slot: "RST", tacticalRole: "ST" },
  { id: "player_arg_people", shirtNumber: 27, displayPosition: "ST", name: "B. Pepple", slot: "LST", tacticalRole: "ST" },
];

export const DEFAULT_ARGYLE_FORMATION = "3-4-1-2";
