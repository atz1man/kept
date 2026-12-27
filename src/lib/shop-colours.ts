import { AA_TEXT, contrast } from './contrast';
import { findStore } from './stores';

/**
 * The main colour of each shop's own website icon, for the round badge that
 * stands for it (`Avatar`).
 *
 * The colour and the shop's initials, never its logo: a logo is the shop's
 * trademark, and showing it would mean carrying a hundred of them or fetching
 * them. Measured from the icon each shop serves on its own site, not
 * remembered: store/brand-check/ holds the icon and the share of it each
 * colour covers, and test/shop-colours.test.ts holds this list to that record.
 *
 * A shop missing here is one whose site could not be read or whose icon has no
 * one main colour. It keeps its category's tint, which claims nothing.
 */
export const SHOP_COLOURS: Readonly<Record<string, string>> = {
  'Apple': '#1d1d1f',
  'Amazon': '#ff6200',
  'IKEA': '#0057a4',
  'Zara': '#231f20',
  'Uniqlo': '#fe0102',
  'M&S': '#010101',
  'Screwfix': '#0053a0',
  'B&Q': '#ff6600',
  'Sainsbury’s': '#fa8b03',
  'Tesco': '#e52922',
  'Lidl': '#fff000',
  'Fenwick': '#215732',
  'Debenhams': '#7be7d8',
  'PrettyLittleThing': '#141414',
  'Monsoon': '#1d181a',
  'AllSaints': '#000000',
  'Nike': '#000000',
  'Dunelm': '#0b8a00',
  'Toolstation': '#ffe103',
  'Habitat': '#000000',
  'The Body Shop': '#004236',
  'Lookfantastic': '#222b31',
  'Holland & Barrett': '#005335',
  'Samsung': '#008aff',
  'Card Factory': '#005bbc',
  'Seasalt': '#16325c',
  'Mint Velvet': '#000000',
  'Hobbs': '#1d1d1d',
  'Whistles': '#e4f411',
  'Jigsaw': '#020202',
  'Boden': '#17965c',
  'Gymshark': '#030303',
  'Dune London': '#000000',
  'Crew Clothing': '#081f2c',
  'Peacocks': '#000000',
  'Cult Beauty': '#231f20',
  'Charlotte Tilbury': '#000000',
  'Trespass': '#015197',
  'Poundstretcher': '#e4151d',
  'Jack & Jones': '#000000',
  'Bershka': '#000000',
  'Massimo Dutti': '#000000',
  'Accessorize': '#231f20',
  'Appliances Direct': '#ff6340',
  'Bose': '#1f1f1f',
  "Nobody's Child": '#020202',
  'Karen Millen': '#000000',
  'Toast': '#1a171b',
  'Liberty': '#4e003f',
  'Snow+Rock': '#c00b25',
  'Home Bargains': '#e3241a',
  'Space NK': '#181818',
  'Rixo': '#013715',
  'Sosandar': '#000000',
  'In The Style': '#010101',
  'Laptops Direct': '#006dfb',
  'Overclockers UK': '#cc1420',
  'Dell': '#0672cb',
  'JD Sports': '#000000',
  'Halfords': '#242424',
  'Mountain Warehouse': '#124433',
  'Zalando': '#ff4d00',
  'Temu': '#fb7701',
  'Barker and Stonehouse': '#182a4a',
  'Beauty Bay': '#000000',
  'Box': '#4c005d',
  'CeX': '#fe0005',
  'Craghoppers': '#221f1f',
  'Crocs': '#80a344',
  'Disney Store': '#020303',
  'Dreams': '#3a356d',
  'Dyson': '#000000',
  'Emma Bridgewater': '#1d1d1b',
  'F.Hinds': '#411547',
  'Flying Tiger': '#030303',
  'Footasylum': '#000000',
  'Freemans': '#b9d989',
  'Goldsmiths': '#ffb200',
  'Hughes': '#151412',
  'JoJo Maman Bébé': '#013b60',
  'Lenovo': '#e31d1a',
  'Phase Eight': '#010101',
  'Pro:Direct': '#000000',
  'Puma': '#131313',
  'Radley': '#020202',
  'Rohan': '#00101c',
  'Sigma Sports': '#e93633',
  'SportsShoes': '#000000',
  'Swoon': '#000000',
  'Ted Baker': '#000000',
  'The Perfume Shop': '#1d1d1b',
  'Tredz': '#d21615',
  'Under Armour': '#000000',
  'Victorian Plumbing': '#32aa3c',
  'Vision Express': '#000000',
  'Zooplus': '#278403',
};

export interface ShopTone {
  ground: string;
  /** White or black, whichever reads on the ground. */
  ink: string;
  /** The disc's own edge, for a ground close to the page behind it. */
  ring: string;
}

const LIGHT_INK = '#FFFFFF';
/** Black, not a softer near-black: on a mid red like Tesco's only one of pure black and pure white reads. */
const DARK_INK = '#000000';

/** The badge's colours for a shop by any name it goes by, or null to use the category's. */
export function shopTone(store: string): ShopTone | null {
  const shop = findStore(store);
  const ground = shop && SHOP_COLOURS[shop.name];
  if (!ground) return null;
  return contrast(LIGHT_INK, ground) >= AA_TEXT
    ? { ground, ink: LIGHT_INK, ring: 'rgba(255,255,255,0.45)' }
    : { ground, ink: DARK_INK, ring: 'rgba(0,0,0,0.45)' };
}
