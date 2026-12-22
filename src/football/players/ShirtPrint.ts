export const shirtFonts = {
  classic: 'Arial, sans-serif',
  condensed: '"Oswald", "Arial Narrow", sans-serif',
  block: 'Impact, "Arial Black", sans-serif',
  retro: 'Georgia, serif',
  square: '"Courier New", monospace',
};

export interface ShirtPrint {
  name?: string;
  nameFont?: keyof typeof shirtFonts;
  numberFont?: keyof typeof shirtFonts;
  nameSize?: number;
  numberSize?: number;
  namePlate?: boolean;
}
