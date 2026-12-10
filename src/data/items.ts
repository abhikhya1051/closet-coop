import type { Item } from '../game/types';

type Row = [
  id: string,
  name: string,
  slot: Item['slot'],
  warmth: number,
  formality: number,
  waterproof: boolean,
  color: string,
  colorName: string,
  shape: string,
  tags: string[],
];

const rows: Row[] = [
  // Tops
  ['tee_white', 'White tee', 'top', 1, 1, false, '#f4f1ea', 'white', 'tee', ['casual', 'basic']],
  ['tee_stripe', 'Breton stripe tee', 'top', 1, 2, false, '#f4f1ea', 'navy stripe', 'tee_stripe', ['casual', 'classic']],
  ['tank_coral', 'Coral tank top', 'top', 0, 0, false, '#ef7b5c', 'coral', 'tank', ['sporty', 'summer']],
  ['shirt_blue', 'Oxford shirt', 'top', 1, 4, false, '#9fbfe0', 'light blue', 'shirt', ['smart', 'classic']],
  ['blouse_silk', 'Silk blouse', 'top', 1, 4, false, '#ead9c3', 'cream', 'blouse', ['smart', 'dressy']],
  ['sweater_wool', 'Chunky wool sweater', 'top', 3, 2, false, '#c94f3d', 'rust', 'sweater', ['cozy', 'itchy']],
  ['sweater_cashmere', 'Cashmere knit', 'top', 2, 3, false, '#b9a6d6', 'lavender', 'sweater', ['cozy', 'smart']],
  ['hoodie_grey', 'Grey hoodie', 'top', 2, 0, false, '#8d939b', 'grey', 'hoodie', ['casual', 'sporty', 'cozy']],
  // Bottoms
  ['jeans_blue', 'Straight jeans', 'bottom', 2, 2, false, '#3b5b8c', 'denim blue', 'trousers', ['casual', 'classic']],
  ['shorts_denim', 'Denim shorts', 'bottom', 0, 1, false, '#7ea1cf', 'light denim', 'shorts', ['casual', 'summer', 'beach']],
  ['skirt_pleated', 'Pleated midi skirt', 'bottom', 1, 3, false, '#2f6f5e', 'forest green', 'skirt', ['dressy', 'classic']],
  ['trousers_black', 'Tailored trousers', 'bottom', 2, 4, false, '#26262e', 'black', 'trousers', ['smart', 'classic']],
  ['joggers', 'Joggers', 'bottom', 2, 0, false, '#4a4f57', 'charcoal', 'joggers', ['sporty', 'casual', 'cozy']],
  ['leggings', 'Leggings', 'bottom', 1, 0, false, '#1f1f2e', 'black', 'leggings', ['sporty', 'outdoor']],
  // Outerwear
  ['trench', 'Camel trench', 'outer', 2, 3, true, '#c9a27e', 'camel', 'trench', ['classic', 'rain']],
  ['puffer', 'Puffer jacket', 'outer', 5, 1, true, '#2a4d7a', 'navy', 'puffer', ['warm', 'outdoor', 'sporty']],
  ['blazer_navy', 'Navy blazer', 'outer', 1, 5, false, '#22325a', 'navy', 'blazer', ['smart']],
  ['raincoat_yellow', 'Yellow raincoat', 'outer', 1, 1, true, '#f2c14e', 'yellow', 'raincoat', ['rain', 'playful', 'outdoor']],
  ['cardigan', 'Oatmeal cardigan', 'outer', 2, 2, false, '#d8c9ad', 'oatmeal', 'cardigan', ['cozy', 'classic']],
  ['denim_jacket', 'Denim jacket', 'outer', 2, 1, false, '#5d7fb0', 'denim blue', 'jacket', ['casual', 'playful']],
  // Shoes
  ['sneakers_white', 'White sneakers', 'shoes', 1, 1, false, '#f4f1ea', 'white', 'sneakers', ['casual']],
  ['boots_leather', 'Leather ankle boots', 'shoes', 3, 3, true, '#5a3d2b', 'brown', 'boots', ['classic']],
  ['loafers', 'Loafers', 'shoes', 1, 4, false, '#2b2220', 'dark brown', 'loafers', ['smart', 'classic']],
  ['sandals', 'Sandals', 'shoes', 0, 0, false, '#c89466', 'tan', 'sandals', ['summer', 'beach']],
  ['rainboots', 'Rain boots', 'shoes', 2, 0, true, '#2f6f5e', 'green', 'rainboots', ['rain', 'playful']],
  ['trainers', 'Running shoes', 'shoes', 1, 0, false, '#ef7b5c', 'coral', 'sneakers', ['sporty']],
  ['hiking_boots', 'Hiking boots', 'shoes', 3, 0, true, '#7a5a3a', 'brown', 'boots', ['outdoor', 'sporty']],
  // Accessories
  ['scarf_red', 'Red scarf', 'accessory', 2, 2, false, '#b23a48', 'red', 'scarf', ['cozy', 'classic']],
  ['beanie', 'Knit beanie', 'accessory', 2, 0, false, '#e6a43a', 'mustard', 'beanie', ['cozy', 'casual', 'outdoor']],
  ['sunhat', 'Straw sun hat', 'accessory', 0, 1, false, '#e2c78f', 'straw', 'sunhat', ['summer', 'beach']],
  ['umbrella', 'Umbrella', 'accessory', 0, 2, true, '#3a3f58', 'slate', 'umbrella', ['rain', 'classic']],
  ['sunglasses', 'Sunglasses', 'accessory', 0, 2, false, '#26262e', 'black', 'sunglasses', ['summer', 'playful']],
  ['necklace', 'Pearl necklace', 'accessory', 0, 4, false, '#f1ece2', 'pearl', 'necklace', ['dressy']],
];

export const ITEMS: Item[] = rows.map(
  ([id, name, slot, warmth, formality, waterproof, color, colorName, shape, tags]) => ({
    id, name, slot, warmth, formality, waterproof, color, colorName, shape, tags,
  }),
);

export const ITEM_BY_ID: Record<string, Item> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

export function getItem(id: string): Item {
  const item = ITEM_BY_ID[id];
  if (!item) throw new Error(`Unknown item: ${id}`);
  return item;
}
