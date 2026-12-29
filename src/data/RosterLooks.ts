// Art direction on the game's 0–1 palette. Exact full names only for recurring
// Classic players. No assignment by surname, country, position or squad slot.
// References: bundled classic_milan portraits and squad photographs at
// https://trivela.com.br/italia/serie-a/imbativeis-ha-30-anos-o-milan-conquistava-um-scudetto-que-se-confirmaria-invicto/
// https://soccermagazine.jp/_ct/17370906/p3
// https://www.liverpool.no/nyheter/2018/9/sjekk-liverpools-nye-lagbilde/
const classic = new Map(Object.entries({
  "Angelo Colombo":.93, "Kakhaber Kaladze":.8, "Kakha Kaladze":.8, "Rui Costa":.78,
  "Manuel Rui Costa":.78, "Serginho":.38, "Massimo Ambrosini":.93, "Jon Dahl Tomasson":.96,
  "Paolo Maldini":.78, "Marco van Basten":.91, "Ruud Gullit":.34, "Frank Rijkaard":.31,
  "Giovanni Galli":.88, "Mauro Tassotti":.76, "Franco Baresi":.89, "Alessandro Costacurta":.74,
  "Roberto Donadoni":.83, "Carlo Ancelotti":.88, "Filippo Galli":.87, "Alberigo Evani":.77,
  "Alberico Evani":.77, "Pietro Paolo Virdis":.83, "Daniele Massaro":.84,
  "Marco Simone":.81, "Roberto Baggio":.83, "George Weah":.12,
  "Sebastiano Rossi":.81, "Demetrio Albertini":.75, "Marcel Desailly":.14,
  "Zvonimir Boban":.89, "Dejan Savićević":.82, "Christian Panucci":.77,
  "Francesco Antonioli":.79, "Aldo Serena":.83, "Diego Fuser":.87,
  "Nélson Dida":.32, "Cafu":.44, "Alessandro Nesta":.79, "Gennaro Gattuso":.73,
  "Andrea Pirlo":.81, "Clarence Seedorf":.13, "Filippo Inzaghi":.78,
  "Andriy Shevchenko":.93, "Ricardo Kaká":.83, "Jaap Stam":.97, "Hernán Crespo":.76,
  // Further Classic portrait references in public/assets/players.
  "Angelo Peruzzi":.8, "Ciro Ferrara":.76, "Moreno Torricelli":.83, "Didier Deschamps":.94,
  "Massimo Carrera":.86, "Pietro Vierchowod":.84, "Angelo Di Livio":.74, "Antonio Conte":.81,
  "Gianluca Vialli":.78, "Alessandro Del Piero":.85, "Giancarlo Marocchi":.86,
  "Michelangelo Rampulla":.82, "Gianluca Pessotto":.92, "Michele Padovano":.85,
  "Alessio Tacchinardi":.86, "Vladimir Jugović":.89, "Fabrizio Ravanelli":.85, "Paulo Sousa":.8,
  "Luca Marchegiani":.81, "Siniša Mihajlović":.83, "Giuseppe Pancaro":.77,
  "Sérgio Conceição":.76, "Diego Simeone":.79, "Juan Sebastián Verón":.72, "Pavel Nedvěd":.94,
  "Marcelo Salas":.65, "Simone Inzaghi":.82, "Marco Ballotta":.85, "Emanuele Concetti":.82,
  "Fernando Couto":.78, "Giuseppe Favalli":.87, "Matías Almeyda":.8, "Dejan Stanković":.85,
  "Roberto Mancini":.81, "Attilio Lombardo":.78, "Gianluca Pagliuca":.81,
  "Srecko Katanec":.84, "Toninho Cerezo":.51, "Giuseppe Dossena":.83, "Amedeo Carboni":.85,
  "Marco Baroni":.82, "Fernando De Napoli":.82, "Diego Maradona":.7, "Andrea Silenzi":.82,
  "Massimo Oddo":.84, "Antonio Benarrivo":.81, "Tomas Brolin":.96, "Roberto Mussi":.85,
  "Paul Gascoigne":.97, "Karl-Heinz Riedle":.86, "Valerio Fiori":.86, "Pierluigi Casiraghi":.84,
  "Thomas Doll":.94, "Giuseppe Bergomi":.76, "Massimo Paganin":.74, "Wim Jonk":.9,
  "Igor Shalimov":.92, "Darko Pancev":.8, "Giuseppe Giannini":.82, "Rudi Voller":.94,
  "Claudio Caniggia":.82, "Abel Balbo":.8, "Marco Delvecchio":.81,
  "Terry Butcher":.96, "Mick Mills":.94, "John Wark":.96, "Paul Mariner":.9,
  "Aron Winter":.34, "Dennis Bergkamp":.98, "Faustino Asprilla":.21,
  "Alisson Becker":.8, "Trent Alexander-Arnold":.48, "Joël Matip":.32,
  "Virgil van Dijk":.53, "Andy Robertson":.98, "Jordan Henderson":.94, "Fabinho":.51,
  "Georginio Wijnaldum":.23, "Mohamed Salah":.57, "Roberto Firmino":.66,
  "Sadio Mané":.09, "Joe Gomez":.39, "James Milner":.95, "Naby Keïta":.14,
  "Divock Origi":.17, "Xherdan Shaqiri":.86, "Alex Oxlade-Chamberlain":.53,
}));

// https://www.liverpoolfc.com/news/liverpools-2025-26-mens-squad-photo-released
// https://x.com/Arsenal/status/1836042451632492825
const current = new Map(Object.entries({
  "Alisson Becker":.8, "Virgil van Dijk":.53, "Florian Wirtz":.95,
  "Dominik Szoboszlai":.87, "Alexis Mac Allister":.91, "Alexander Isak":.24,
  "Cody Gakpo":.42, "Jeremie Frimpong":.13, "Joe Gomez":.39,
  "David Raya":.78, "William Saliba":.36, "Ben White":.79, "Martin Ødegaard":.99,
  "Bukayo Saka":.16, "Gabriel Magalhaes":.32, "Jurrien Timber":.31,
}));

export function reviewedTone({id,name}:{id:string; name:string}) {
  if (id.startsWith("classic_milan_") && name==="Dida") return .32;
  if (id.startsWith("classic_")) return classic.get(name);
  if (/^player_(arsenal|liverpool)_/.test(id)) return current.get(name);
}
