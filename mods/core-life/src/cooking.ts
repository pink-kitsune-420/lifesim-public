import { recordMeal } from './digestion';
// Modular Cooking System: 32 specific supermarket ingredients, 7 kitchen appliances, 20 curated recipes,
// Freestyle improvised cooking, skill-based Auto-Cook, meal quality tiers, leftovers, and sink dishwashing.

import { minuteOfDay, type EquipmentDef, type Game, type Id, type ItemDef, type Json, type ModApi, type RecipeDef, owns } from '@lifesim/engine';
import { containerContents, containerItemCount, homeContainerId, syncEncumbrance } from './carry';
import { ATTRIBUTES } from './character-state';
import {
  absorbNutrients,
  freshnessOf,
  isPerishableItem,
  itemGlycemicLoad,
  itemNutrients,
  recipeGlycemicLoad,
  recipeNutrients,
  triggerSpoiledFoodReaction,
  vitalsOf,
} from './food-health';

export const MAX_SINK_DISHES = 6;
export const CLUTTERED_SINK_AT = 4;

/** Everyday starter recipes every character naturally knows from day 1. */
export const STARTER_RECIPE_IDS: readonly string[] = [
  'recipe.herb-eggs',
  'recipe.honey-oats',
  'recipe.cheese-quesadillas',
  'recipe.tomato-basil-pasta',
  'recipe.sourdough-egg-toast',
];

/** Naturally ready-to-eat supermarket ingredients (edible raw anywhere as a quick bite or snack). */
export const READY_TO_EAT_INGREDIENT_IDS = new Set<string>([
  'ing.berries',
  'ing.tomatoes',
  'ing.milk',
  'ing.cheddar',
  'ing.sourdough',
  'ing.honey',
  'ing.chocolate',
]);

export interface SingleItemCookSpec {
  label: string;
  minutes: number;
  food: number;
  fun?: number;
  energy?: number;
  method?: string;
  /** Can be prepared with just an electric kettle (works in dorms as well as full kitchens). */
  kettleOnly?: boolean;
  sweet?: boolean;
}

/** Single-ingredient quick preparations so players can cook individual items solo as a simple meal. */
export const SINGLE_ITEM_COOK_SPECS: Record<string, SingleItemCookSpec> = {
  'ing.eggs': { label: 'Fried Eggs', minutes: 6, food: 30, fun: 4, energy: 2, method: 'pan-fried' },
  'ing.sourdough': { label: 'Toasted Sourdough Slices', minutes: 5, food: 24, fun: 4, method: 'toasted' },
  'ing.chicken': { label: 'Pan-Seared Chicken Breast', minutes: 12, food: 42, fun: 5, energy: 3, method: 'seared' },
  'ing.salmon': { label: 'Pan-Seared Salmon Fillet', minutes: 11, food: 44, fun: 7, energy: 4, method: 'seared' },
  'ing.beef': { label: 'Seared Seasoned Beef Patty', minutes: 11, food: 42, fun: 5, method: 'seared' },
  'ing.tofu': { label: 'Crispy Pan-Seared Tofu', minutes: 10, food: 34, fun: 5, energy: 3, method: 'crisped' },
  'ing.mushrooms': { label: 'Sautéed Cremini Mushrooms', minutes: 8, food: 24, fun: 5, method: 'sautéed' },
  'ing.potatoes': { label: 'Crispy Pan Home Fries', minutes: 12, food: 36, fun: 6, method: 'crisped' },
  'ing.spinach': { label: 'Warm Wilted Spinach', minutes: 6, food: 20, fun: 3, energy: 2, method: 'wilted' },
  'ing.pasta': { label: 'Simple Boiled Spaghetti', minutes: 10, food: 34, fun: 4, method: 'boiled' },
  'ing.rice': { label: 'Steamed Jasmine Rice Bowl', minutes: 12, food: 34, fun: 4, method: 'steamed' },
  'ing.oats': { label: 'Warm Plain Oatmeal', minutes: 7, food: 28, fun: 3, energy: 3, method: 'simmered', kettleOnly: true, sweet: true },
  'ing.tortillas': { label: 'Warm Griddled Tortillas', minutes: 5, food: 22, fun: 3, method: 'griddled' },
  'ing.tomatoes': { label: 'Blistered Pan Tomatoes', minutes: 7, food: 22, fun: 4, method: 'blistered' },
  'ing.onions': { label: 'Caramelized Sweet Onions', minutes: 10, food: 20, fun: 4, method: 'caramelized' },
  'ing.cheddar': { label: 'Melted Cheddar Crisps', minutes: 6, food: 26, fun: 5, method: 'crisped' },
  'ing.berries': { label: 'Warm Simmered Berry Compote', minutes: 6, food: 20, fun: 5, method: 'simmered', sweet: true },
  'ing.milk': { label: 'Steamed Warm Milk', minutes: 4, food: 16, fun: 4, method: 'steamed', kettleOnly: true, sweet: true },
  'ing.coffee-beans': { label: 'Fresh Brewed Mug of Coffee', minutes: 5, food: 6, fun: 5, energy: 18, method: 'brewed', kettleOnly: true },
  'instant-noodles': { label: 'Hot Instant Noodles', minutes: 6, food: 34, fun: 5, method: 'simmered', kettleOnly: true },
};

export interface HouseSpice {
  id: string;
  label: string;
  short: string;
  note: string;
  bonus: number;
  color: string;
  sweet?: boolean;
}

/** Free everyday spice-rack dashes available inside the cooking minigame. */
export const HOUSE_SPICES: readonly HouseSpice[] = [
  { id: 'salt-pepper', label: 'Sea Salt & Cracked Pepper', short: 'Seasoned', note: 'Crisp everyday balance', bonus: 9, color: '#cbd5e1' },
  { id: 'garlic-herb', label: 'Garlic & Herb Dash', short: 'Garlic-Herb', note: 'Fragrant savory lift', bonus: 11, color: '#4ade80' },
  { id: 'chili-flakes', label: 'Red Chili Flakes', short: 'Spicy', note: 'Warming kick & aroma', bonus: 12, color: '#f87171' },
  { id: 'smoked-paprika', label: 'Smoked Paprika & Butter', short: 'Smoky', note: 'Deep cozy warmth', bonus: 10, color: '#fbbf24' },
  {
    id: 'cinnamon-sugar',
    label: 'Cinnamon Sugar Dusting',
    short: 'Cinnamon',
    note: 'Cozy spiced sweetness',
    bonus: 11,
    color: '#d97706',
    sweet: true,
  },
  { id: 'honey-drizzle', label: 'Warm Honey Drizzle', short: 'Honeyed', note: 'Silky floral finish', bonus: 12, color: '#f59e0b', sweet: true },
  {
    id: 'vanilla-pinch',
    label: 'Vanilla & Sea Salt Pinch',
    short: 'Vanilla',
    note: 'Cafe-style aromatic finish',
    bonus: 10,
    color: '#ec4899',
    sweet: true,
  },
];

export interface PantrySeasoningSpec {
  id: Id;
  short: string;
  food: number;
  fun: number;
  energy?: number;
  sweet?: boolean;
}

/** Real pantry boosters/seasonings that players can optionally add (0-2) to upgrade any single-ingredient meal. */
export const PANTRY_SEASONING_SPECS: readonly PantrySeasoningSpec[] = [
  { id: 'ing.soy-sauce', short: 'Soy-Glazed', food: 4, fun: 4 },
  { id: 'ing.butter', short: 'Buttered', food: 5, fun: 5 },
  { id: 'ing.garlic', short: 'Garlic', food: 3, fun: 4 },
  { id: 'ing.spices', short: 'Spiced', food: 2, fun: 5 },
  { id: 'ing.olive-oil', short: 'Olive-Oil', food: 4, fun: 3 },
  { id: 'ing.basil', short: 'Herb', food: 2, fun: 4 },
  { id: 'ing.ginger', short: 'Ginger', food: 2, fun: 4, energy: 2 },
  { id: 'ing.lemons', short: 'Lemon', food: 2, fun: 4 },
  { id: 'ing.cheddar', short: 'Cheesy', food: 9, fun: 6 },
  { id: 'ing.parmesan', short: 'Parmesan', food: 7, fun: 5 },
  { id: 'ing.eggs', short: 'Egg-Topped', food: 14, fun: 6 },
  { id: 'ing.honey', short: 'Honey', food: 5, fun: 5, sweet: true },
];

export interface IngredientSpec {
  id: string;
  label: string;
  aisle: 'Produce' | 'Meat & Seafood' | 'Dairy & Eggs' | 'Bakery & Grains' | 'Pantry & Spices' | 'Drinks & Treats';
  price: number;
  size: 'tiny' | 'small';
  weightKg: number;
  description: string;
  role: 'protein' | 'produce' | 'base' | 'dairy' | 'aromatic' | 'sweet';
}

export const SUPERMARKET_INGREDIENTS: IngredientSpec[] = [
  // Produce (9)
  {
    id: 'ing.tomatoes',
    label: 'Fresh Tomatoes',
    aisle: 'Produce',
    price: 2.4,
    size: 'small',
    weightKg: 0.45,
    description: 'Ripe vine tomatoes for sauces, soups, and salads.',
    role: 'produce',
  },
  {
    id: 'ing.onions',
    label: 'Yellow Onions',
    aisle: 'Produce',
    price: 1.5,
    size: 'small',
    weightKg: 0.4,
    description: 'Sweet cooking onions — the base of half the world’s kitchens.',
    role: 'aromatic',
  },
  {
    id: 'ing.garlic',
    label: 'Garlic Bulbs',
    aisle: 'Produce',
    price: 1.2,
    size: 'tiny',
    weightKg: 0.12,
    description: 'Fragrant fresh garlic cloves for roasting and sautéing.',
    role: 'aromatic',
  },
  {
    id: 'ing.spinach',
    label: 'Baby Spinach',
    aisle: 'Produce',
    price: 2.2,
    size: 'small',
    weightKg: 0.25,
    description: 'Tender washed greens for omelettes, pastas, and bowls.',
    role: 'produce',
  },
  {
    id: 'ing.mushrooms',
    label: 'Cremini Mushrooms',
    aisle: 'Produce',
    price: 2.8,
    size: 'small',
    weightKg: 0.3,
    description: 'Earthy brown mushrooms that sear down rich and savoury.',
    role: 'produce',
  },
  {
    id: 'ing.potatoes',
    label: 'Yukon Potatoes',
    aisle: 'Produce',
    price: 2.1,
    size: 'small',
    weightKg: 0.8,
    description: 'Buttery golden potatoes for roasting, mashing, or crisping.',
    role: 'base',
  },
  {
    id: 'ing.lemons',
    label: 'Fresh Lemons',
    aisle: 'Produce',
    price: 1.4,
    size: 'tiny',
    weightKg: 0.2,
    description: 'Bright citrus juice and zest for seafood, chicken, and cakes.',
    role: 'aromatic',
  },
  {
    id: 'ing.berries',
    label: 'Mixed Berries',
    aisle: 'Produce',
    price: 3.4,
    size: 'small',
    weightKg: 0.3,
    description: 'Blueberries and raspberries for pancakes, oats, and tarts.',
    role: 'sweet',
  },
  {
    id: 'ing.basil',
    label: 'Fresh Basil & Herbs',
    aisle: 'Produce',
    price: 1.8,
    size: 'tiny',
    weightKg: 0.08,
    description: 'Aromatic sweet basil, thyme, and parsley.',
    role: 'aromatic',
  },

  // Meat & Seafood (4)
  {
    id: 'ing.chicken',
    label: 'Chicken Breast',
    aisle: 'Meat & Seafood',
    price: 5.2,
    size: 'small',
    weightKg: 0.55,
    description: 'Lean butcher-trimmed chicken for roasting, stir-fries, and bowls.',
    role: 'protein',
  },
  {
    id: 'ing.salmon',
    label: 'Fresh Salmon Fillet',
    aisle: 'Meat & Seafood',
    price: 6.8,
    size: 'small',
    weightKg: 0.45,
    description: 'Skin-on Atlantic salmon fillet rich in flavour.',
    role: 'protein',
  },
  {
    id: 'ing.beef',
    label: 'Ground Beef',
    aisle: 'Meat & Seafood',
    price: 5.5,
    size: 'small',
    weightKg: 0.5,
    description: 'Savoury butcher mince for slow ragù and hearty dinners.',
    role: 'protein',
  },
  {
    id: 'ing.tofu',
    label: 'Organic Firm Tofu',
    aisle: 'Meat & Seafood',
    price: 2.6,
    size: 'small',
    weightKg: 0.4,
    description: 'Press-ready plant protein that crisps up wonderfully.',
    role: 'protein',
  },

  // Dairy & Eggs (5)
  {
    id: 'ing.eggs',
    label: 'Free-Range Eggs',
    aisle: 'Dairy & Eggs',
    price: 3.1,
    size: 'small',
    weightKg: 0.4,
    description: 'Half-dozen rich golden-yolk eggs.',
    role: 'protein',
  },
  {
    id: 'ing.milk',
    label: 'Whole Milk',
    aisle: 'Dairy & Eggs',
    price: 1.8,
    size: 'small',
    weightKg: 0.9,
    description: 'Fresh farm milk for lattes, sauces, and baking.',
    role: 'dairy',
  },
  {
    id: 'ing.butter',
    label: 'Unsalted Butter',
    aisle: 'Dairy & Eggs',
    price: 2.5,
    size: 'tiny',
    weightKg: 0.25,
    description: 'Cultured block butter for pan sauces and pastries.',
    role: 'dairy',
  },
  {
    id: 'ing.cheddar',
    label: 'Aged Cheddar',
    aisle: 'Dairy & Eggs',
    price: 3.2,
    size: 'small',
    weightKg: 0.3,
    description: 'Sharp mature cheddar that melts smoothly.',
    role: 'dairy',
  },
  {
    id: 'ing.parmesan',
    label: 'Grated Parmesan',
    aisle: 'Dairy & Eggs',
    price: 3.6,
    size: 'tiny',
    weightKg: 0.18,
    description: 'Nutty aged cheese for pasta, risotto, and roasted veg.',
    role: 'dairy',
  },

  // Bakery & Grains (6)
  {
    id: 'ing.sourdough',
    label: 'Sourdough Loaf',
    aisle: 'Bakery & Grains',
    price: 3.4,
    size: 'small',
    weightKg: 0.5,
    description: 'Crusty hearth-baked bread sliced thick.',
    role: 'base',
  },
  {
    id: 'ing.pasta',
    label: 'Dry Spaghetti Pasta',
    aisle: 'Bakery & Grains',
    price: 1.7,
    size: 'small',
    weightKg: 0.5,
    description: 'Bronze-die durum pasta that holds sauce cleanly.',
    role: 'base',
  },
  {
    id: 'ing.rice',
    label: 'Jasmine Rice',
    aisle: 'Bakery & Grains',
    price: 2.2,
    size: 'small',
    weightKg: 0.65,
    description: 'Fragrant long-grain rice for bowls and stir-fries.',
    role: 'base',
  },
  {
    id: 'ing.oats',
    label: 'Rolled Oats',
    aisle: 'Bakery & Grains',
    price: 1.9,
    size: 'small',
    weightKg: 0.5,
    description: 'Hearty wholegrain oats for warm breakfast bowls.',
    role: 'base',
  },
  {
    id: 'ing.flour',
    label: 'All-Purpose Flour',
    aisle: 'Bakery & Grains',
    price: 1.6,
    size: 'small',
    weightKg: 0.75,
    description: 'Fine wheat flour for pancakes, tarts, and cakes.',
    role: 'base',
  },
  {
    id: 'ing.tortillas',
    label: 'Corn Tortillas',
    aisle: 'Bakery & Grains',
    price: 2.3,
    size: 'small',
    weightKg: 0.35,
    description: 'Soft stone-ground tortillas for quick skillets and melts.',
    role: 'base',
  },

  // Pantry & Spices (6)
  {
    id: 'ing.olive-oil',
    label: 'Extra-Virgin Olive Oil',
    aisle: 'Pantry & Spices',
    price: 4.5,
    size: 'small',
    weightKg: 0.55,
    description: 'Cold-pressed cooking oil for searing and drizzling.',
    role: 'aromatic',
  },
  {
    id: 'ing.broth',
    label: 'Rich Vegetable Broth',
    aisle: 'Pantry & Spices',
    price: 2.0,
    size: 'small',
    weightKg: 0.5,
    description: 'Slow-simmered stock for soups, stews, and grains.',
    role: 'aromatic',
  },
  {
    id: 'ing.soy-sauce',
    label: 'Brewed Soy Sauce',
    aisle: 'Pantry & Spices',
    price: 2.4,
    size: 'tiny',
    weightKg: 0.3,
    description: 'Deep umami seasoning for stir-fries and marinades.',
    role: 'aromatic',
  },
  {
    id: 'ing.ginger',
    label: 'Fresh Ginger Root',
    aisle: 'Pantry & Spices',
    price: 1.3,
    size: 'tiny',
    weightKg: 0.12,
    description: 'Zesty aromatic root for stir-fries and warming bowls.',
    role: 'aromatic',
  },
  {
    id: 'ing.spices',
    label: 'Chili Flakes & Spices',
    aisle: 'Pantry & Spices',
    price: 2.2,
    size: 'tiny',
    weightKg: 0.1,
    description: 'Smoked paprika, cracked pepper, and red chili flakes.',
    role: 'aromatic',
  },
  {
    id: 'ing.honey',
    label: 'Wildflower Honey',
    aisle: 'Pantry & Spices',
    price: 3.5,
    size: 'tiny',
    weightKg: 0.3,
    description: 'Golden local honey for oats, glazes, and tea cakes.',
    role: 'sweet',
  },

  // Drinks & Treats (2)
  {
    id: 'ing.coffee-beans',
    label: 'Roasted Coffee Beans',
    aisle: 'Drinks & Treats',
    price: 5.4,
    size: 'small',
    weightKg: 0.35,
    description: 'Small-batch medium roast beans for home espresso.',
    role: 'sweet',
  },
  {
    id: 'ing.chocolate',
    label: 'Dark Chocolate Bar',
    aisle: 'Drinks & Treats',
    price: 2.8,
    size: 'tiny',
    weightKg: 0.15,
    description: '70% cocoa baking & snacking bar.',
    role: 'sweet',
  },
];

export const APPLIANCE_LABELS: Record<string, string> = {
  'appliance:kettle': 'Electric Kettle',
  'appliance:stovetop': 'Home Stovetop',
  'appliance:skillet': 'Cast-Iron Cookware',
  'appliance:espresso': 'Compact Espresso Maker',
  'appliance:chef-knife': "Chef's Knife & Board",
  'appliance:air-fryer': 'Countertop Air Fryer',
  'appliance:slow-cooker': 'Smart Rice & Slow Cooker',
  'appliance:mixer': 'Stand Mixer & Bakeware',
  'appliance:dishwasher': 'Countertop Dishwasher',
};

export const DEFAULT_RECIPES: RecipeDef[] = [
  // Breakfast
  {
    id: 'recipe.herb-eggs',
    label: 'Herb Scrambled Eggs',
    category: 'Breakfast',
    description: 'Soft-curd eggs folded with butter, cheddar, and fresh herbs.',
    ingredients: { 'ing.eggs': 1, 'ing.butter': 1, 'ing.basil': 1 },
    appliance: 'appliance:stovetop',
    minutes: 12,
    difficulty: 15,
    food: 46,
    fun: 5,
    energy: 4,
    portions: 1,
    dishes: 1,
  },
  {
    id: 'recipe.berry-pancakes',
    label: 'Fluffy Berry Pancakes',
    category: 'Breakfast',
    description: 'Golden buttermilk-style stack topped with berries and wildflower honey.',
    ingredients: { 'ing.flour': 1, 'ing.eggs': 1, 'ing.milk': 1, 'ing.berries': 1 },
    appliance: 'appliance:stovetop',
    minutes: 20,
    difficulty: 28,
    food: 54,
    fun: 10,
    energy: 5,
    portions: 2,
    dishes: 2,
  },
  {
    id: 'recipe.honey-oats',
    label: 'Warm Honey & Berry Oats',
    category: 'Breakfast',
    description: 'Creamy rolled oats simmered with milk, berries, and golden honey.',
    ingredients: { 'ing.oats': 1, 'ing.milk': 1, 'ing.honey': 1 },
    appliance: 'appliance:stovetop',
    minutes: 10,
    difficulty: 10,
    food: 44,
    fun: 4,
    energy: 6,
    portions: 1,
    dishes: 1,
  },
  {
    id: 'recipe.sourdough-egg-toast',
    label: 'Garlic Spinach & Egg Toast',
    category: 'Breakfast',
    description: 'Crisp toasted sourdough piled with wilted spinach, butter, and a fried egg.',
    ingredients: { 'ing.sourdough': 1, 'ing.eggs': 1, 'ing.spinach': 1 },
    appliance: 'appliance:stovetop',
    minutes: 12,
    difficulty: 18,
    food: 48,
    fun: 6,
    energy: 5,
    portions: 1,
    dishes: 1,
  },
  // Lunch
  {
    id: 'recipe.tomato-basil-soup',
    label: 'Creamy Tomato Basil Soup',
    category: 'Lunch',
    description: 'Velvety roasted tomato soup simmered with onions, garlic, broth, and sweet basil.',
    ingredients: { 'ing.tomatoes': 1, 'ing.onions': 1, 'ing.broth': 1, 'ing.basil': 1 },
    appliance: 'appliance:stovetop',
    minutes: 25,
    difficulty: 25,
    food: 52,
    fun: 8,
    portions: 2,
    dishes: 1,
  },
  {
    id: 'recipe.crispy-tofu-stirfry',
    label: 'Crispy Ginger Tofu Stir-Fry',
    category: 'Lunch',
    description: 'Seared tofu, baby spinach, ginger, and soy glaze over fragrant jasmine rice.',
    ingredients: { 'ing.tofu': 1, 'ing.rice': 1, 'ing.soy-sauce': 1, 'ing.ginger': 1 },
    appliance: 'appliance:stovetop',
    minutes: 22,
    difficulty: 32,
    food: 56,
    fun: 8,
    energy: 4,
    portions: 2,
    dishes: 1,
  },
  {
    id: 'recipe.cheese-quesadillas',
    label: 'Spiced Cheddar Quesadillas',
    category: 'Lunch',
    description: 'Golden griddled tortillas stuffed with aged cheddar, onions, and chili flakes.',
    ingredients: { 'ing.tortillas': 1, 'ing.cheddar': 1, 'ing.onions': 1 },
    appliance: 'appliance:stovetop',
    minutes: 12,
    difficulty: 14,
    food: 48,
    fun: 7,
    portions: 1,
    dishes: 1,
  },
  {
    id: 'recipe.spinach-mushroom-omelette',
    label: 'Savory Mushroom Omelette',
    category: 'Lunch',
    description: 'Folded three-egg omelette filled with seared cremini mushrooms and cheddar.',
    ingredients: { 'ing.eggs': 1, 'ing.mushrooms': 1, 'ing.cheddar': 1 },
    appliance: 'appliance:stovetop',
    minutes: 14,
    difficulty: 24,
    food: 52,
    fun: 7,
    portions: 1,
    dishes: 1,
  },
  {
    id: 'recipe.garlic-rice-bowl',
    label: 'Garlic Soy Egg Rice Bowl',
    category: 'Lunch',
    description: 'Quick comforting bowl of jasmine rice, jammy eggs, garlic, and brewed soy sauce.',
    ingredients: { 'ing.rice': 1, 'ing.eggs': 1, 'ing.soy-sauce': 1, 'ing.garlic': 1 },
    appliance: 'appliance:stovetop',
    minutes: 15,
    difficulty: 16,
    food: 50,
    fun: 6,
    portions: 1,
    dishes: 1,
  },
  // Dinner
  {
    id: 'recipe.mushroom-garlic-pasta',
    label: 'Creamy Mushroom & Garlic Pasta',
    category: 'Dinner',
    description: 'Al dente spaghetti tossed with seared mushrooms, butter, garlic, and parmesan.',
    ingredients: { 'ing.pasta': 1, 'ing.mushrooms': 1, 'ing.garlic': 1, 'ing.parmesan': 1 },
    appliance: 'appliance:stovetop',
    minutes: 24,
    difficulty: 30,
    food: 62,
    fun: 11,
    portions: 2,
    dishes: 2,
  },
  {
    id: 'recipe.tomato-basil-pasta',
    label: 'Classic Pomodoro Spaghetti',
    category: 'Dinner',
    description: 'Bright fresh tomato, olive oil, garlic, and basil pasta finished with parmesan.',
    ingredients: { 'ing.pasta': 1, 'ing.tomatoes': 1, 'ing.olive-oil': 1, 'ing.basil': 1 },
    appliance: 'appliance:stovetop',
    minutes: 22,
    difficulty: 24,
    food: 58,
    fun: 9,
    portions: 2,
    dishes: 2,
  },
  {
    id: 'recipe.garlic-butter-salmon',
    label: 'Pan-Seared Garlic Butter Salmon',
    category: 'Dinner',
    description: 'Crispy-skinned salmon basted with lemon, garlic, butter, and herbs.',
    ingredients: { 'ing.salmon': 1, 'ing.butter': 1, 'ing.lemons': 1, 'ing.garlic': 1 },
    appliance: 'appliance:skillet',
    minutes: 20,
    difficulty: 45,
    food: 68,
    fun: 14,
    energy: 6,
    portions: 1,
    dishes: 1,
  },
  {
    id: 'recipe.airfryer-herb-chicken',
    label: 'Crispy Herb Chicken & Potatoes',
    category: 'Dinner',
    description: 'Air-fried golden potatoes and juicy lemon-herb chicken breast with minimal cleanup.',
    ingredients: { 'ing.chicken': 1, 'ing.potatoes': 1, 'ing.olive-oil': 1, 'ing.spices': 1 },
    appliance: 'appliance:air-fryer',
    minutes: 22,
    difficulty: 28,
    food: 66,
    fun: 12,
    portions: 2,
    dishes: 1,
  },
  {
    id: 'recipe.airfryer-crispy-salmon',
    label: 'Crisp Lemon Salmon & Greens',
    category: 'Dinner',
    description: 'Flaky air-fried salmon fillet with lemon zest and quick wilted baby spinach.',
    ingredients: { 'ing.salmon': 1, 'ing.spinach': 1, 'ing.lemons': 1 },
    appliance: 'appliance:air-fryer',
    minutes: 16,
    difficulty: 25,
    food: 64,
    fun: 12,
    energy: 6,
    portions: 1,
    dishes: 1,
  },
  {
    id: 'recipe.slow-beef-ragu',
    label: 'Slow-Simmered Beef Ragù',
    category: 'Dinner',
    description: 'Rich slow-cooked beef, tomatoes, onions, and broth over pasta — makes 3 hearty portions!',
    ingredients: { 'ing.beef': 1, 'ing.tomatoes': 1, 'ing.onions': 1, 'ing.pasta': 1 },
    appliance: 'appliance:slow-cooker',
    minutes: 35,
    difficulty: 34,
    food: 68,
    fun: 13,
    portions: 3,
    dishes: 1,
  },
  {
    id: 'recipe.slow-lemon-chicken-rice',
    label: 'One-Pot Lemon Herb Chicken & Rice',
    category: 'Dinner',
    description: 'Tender slow-cooked chicken infused with broth, lemon, and herbs over fluffy rice (3 portions).',
    ingredients: { 'ing.chicken': 1, 'ing.rice': 1, 'ing.broth': 1, 'ing.lemons': 1 },
    appliance: 'appliance:slow-cooker',
    minutes: 30,
    difficulty: 26,
    food: 65,
    fun: 11,
    portions: 3,
    dishes: 1,
  },
  // Baking & Sweets
  {
    id: 'recipe.skillet-cookie',
    label: 'Warm Chocolate Skillet Cookie',
    category: 'Baking & Sweets',
    description: 'Gooey dark-chocolate cookie baked in cast iron with browned butter.',
    ingredients: { 'ing.flour': 1, 'ing.butter': 1, 'ing.chocolate': 1, 'ing.eggs': 1 },
    appliance: 'appliance:skillet',
    minutes: 24,
    difficulty: 38,
    food: 42,
    fun: 18,
    portions: 2,
    dishes: 1,
  },
  {
    id: 'recipe.berry-tart',
    label: 'Rustic Honey Berry Tart',
    category: 'Baking & Sweets',
    description: 'Flaky whipped pastry crust brimming with glazed berries and lemon zest.',
    ingredients: { 'ing.flour': 1, 'ing.butter': 1, 'ing.berries': 1, 'ing.honey': 1 },
    appliance: 'appliance:mixer',
    minutes: 35,
    difficulty: 52,
    food: 46,
    fun: 22,
    portions: 3,
    dishes: 2,
  },
  {
    id: 'recipe.lemon-tea-cake',
    label: 'Honey Lemon Tea Cake',
    category: 'Baking & Sweets',
    description: 'Tender bakery-grade sponge glazed with fresh lemon and wildflower honey.',
    ingredients: { 'ing.flour': 1, 'ing.eggs': 1, 'ing.butter': 1, 'ing.lemons': 1 },
    appliance: 'appliance:mixer',
    minutes: 32,
    difficulty: 46,
    food: 44,
    fun: 20,
    portions: 3,
    dishes: 2,
  },
  // Drinks & Snacks
  {
    id: 'recipe.iced-mocha',
    label: 'Artisanal Café Mocha',
    category: 'Drinks & Snacks',
    description: 'Rich home-pulled espresso swirled with steamed milk and melted dark chocolate.',
    ingredients: { 'ing.coffee-beans': 1, 'ing.milk': 1, 'ing.chocolate': 1 },
    appliance: 'appliance:espresso',
    minutes: 8,
    difficulty: 22,
    food: 18,
    fun: 12,
    energy: 22,
    portions: 1,
    dishes: 1,
  },
];

export function recipesOf(game: Game): RecipeDef[] {
  return (game.content.customRegistry<RecipeDef>('recipes')?.all() ?? []) as RecipeDef[];
}

export function dirtyDishesAt(game: Game, placeId: Id): number {
  return ((game.world.flags.kitchenDishes as Record<string, number> | undefined) ?? {})[placeId] ?? 0;
}

/** All kitchen appliance tags available to `who` at `placeId` (built-in kitchen + carried/home equipment + placed furniture). */
export function ownedAppliances(game: Game, who: Id, placeId = game.char(who).location): Set<string> {
  const out = new Set<string>();
  const place = game.world.places[placeId];
  if (place?.tags.includes('kitchen')) {
    out.add('appliance:stovetop');
    out.add('appliance:kettle');
    out.add('appliance:sink');
  } else if (place?.tags.includes('dorm') || place?.owner === who) {
    out.add('appliance:kettle');
  }
  const me = game.char(who);
  const atHome = !!me.homeId && placeId === me.homeId;
  const stashId = atHome ? homeContainerId(me.homeId!, 'general') : undefined;

  // Check equipment in inventory or home stash
  const equipReg = game.content.customRegistry<EquipmentDef>('equipment');
  for (const eq of equipReg?.all() ?? []) {
    const has = (me.inventory[eq.id] ?? 0) > 0 || (stashId ? containerItemCount(game, stashId, eq.id) > 0 : false);
    if (!has) continue;
    for (const tag of eq.effects?.unlocksTags ?? []) {
      if (tag.startsWith('appliance:')) out.add(tag);
    }
    if (eq.id === 'espresso-maker') out.add('appliance:espresso');
  }

  // Check placed home furniture
  const placed = ((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[placeId] ?? [];
  for (const fid of placed) {
    if (fid === 'cookware-set') out.add('appliance:skillet');
    if (fid === 'stand-mixer') out.add('appliance:mixer');
    if (fid === 'dishwasher') out.add('appliance:dishwasher');
    const it = game.content.items.get(fid);
    for (const tag of it?.tags ?? []) {
      if (tag.startsWith('appliance:')) out.add(tag);
    }
  }
  return out;
}

/** Combined available fresh/usable quantities of ingredients & food from Pockets + Home Fridge/Freezer/Pantry. */
export function kitchenStockOf(game: Game, who: Id): Record<string, number> {
  const me = game.char(who);
  const out: Record<string, number> = {};
  const addFrom = (containerKey: string, map: Record<string, number>) => {
    for (const [id, q] of Object.entries(map)) {
      if (q <= 0) continue;
      if (freshnessOf(game, containerKey, id).state === 'spoiled') continue;
      out[id] = (out[id] ?? 0) + q;
    }
  };
  addFrom('person', me.inventory);
  if (me.homeId && me.location === me.homeId) {
    for (const kind of ['fridge', 'pantry', 'freezer'] as const) {
      const cid = homeContainerId(me.homeId, kind);
      addFrom(cid, containerContents(game, cid));
    }
  }
  return out;
}

export interface RecipeCheck {
  ok: boolean;
  missingIngredients: { id: Id; label: string; need: number; have: number }[];
  missingAppliance?: string;
  sinkFull: boolean;
  reason?: string;
}

export function checkRecipe(game: Game, who: Id, recipe: RecipeDef): RecipeCheck {
  const me = game.char(who);
  const stock = kitchenStockOf(game, who);
  const appliances = ownedAppliances(game, who, me.location);
  const missingIngredients: RecipeCheck['missingIngredients'] = [];
  for (const [id, need] of Object.entries(recipe.ingredients)) {
    const have = stock[id] ?? 0;
    if (have < need) {
      missingIngredients.push({ id, label: game.content.items.get(id)?.label ?? id, need, have });
    }
  }
  const reqApp = recipe.appliance ?? 'appliance:stovetop';
  const missingAppliance = appliances.has(reqApp) ? undefined : reqApp;
  const sinkFull = (recipe.dishes ?? 1) > 0 && dirtyDishesAt(game, me.location) >= MAX_SINK_DISHES;

  let reason: string | undefined;
  if (sinkFull) reason = 'The kitchen sink is piled full of dirty dishes — wash up first.';
  else if (missingAppliance) reason = `Needs ${APPLIANCE_LABELS[missingAppliance] ?? missingAppliance}.`;
  else if (missingIngredients.length) reason = `Missing ${missingIngredients.map((m) => m.label).join(', ')}.`;

  return { ok: !reason, missingIngredients, missingAppliance, sinkFull, reason };
}

export type MealQualityTier = 'burnt' | 'homemade' | 'delicious' | 'chef';

export function qualityTierOf(score: number): { tier: MealQualityTier; label: string; mult: number } {
  if (score >= 90) return { tier: 'chef', label: 'Chef-Grade', mult: 1.35 };
  if (score >= 70) return { tier: 'delicious', label: 'Delicious', mult: 1.18 };
  if (score >= 35) return { tier: 'homemade', label: 'Homemade', mult: 1.0 };
  return { tier: 'burnt', label: 'Burnt', mult: 0.6 };
}

function deterministicHash(seed: number, time: number, tag: string): number {
  let h = (seed ^ (time * 2654435761)) >>> 0;
  for (let i = 0; i < tag.length; i++) h = Math.imul(h ^ tag.charCodeAt(i), 16777619) >>> 0;
  return (h % 1000) / 1000;
}

export const SIGNATURE_MASTERY_TARGET = 3;

/** Persistent per-recipe hands-on mastery counts (0..3; 3 = Signature Dish). */
export function recipeMasteryOf(game: Game, who: Id): Record<string, number> {
  const all = (game.world.flags.recipeMastery as Record<string, Record<string, number>> | undefined) ?? {};
  return { ...(all[who] ?? {}) };
}

export function recipeMasteryCount(game: Game, who: Id, recipeId: Id): number {
  return Math.min(SIGNATURE_MASTERY_TARGET, recipeMasteryOf(game, who)[recipeId] ?? 0);
}

/** Deterministic skill + appliance score (0..100) for 1-click Auto-Cook / Skip without touching game.rng. */
export function resolveAutoCookScore(game: Game, who: Id, recipe: RecipeDef): number {
  const skill = game.stat(who, 'skill.cooking');
  const composure = game.content.stats.has(ATTRIBUTES.composure) ? game.stat(who, ATTRIBUTES.composure) : 50;
  const appliances = ownedAppliances(game, who);
  const mastery = recipeMasteryCount(game, who, recipe.id);
  const signatureDish = mastery >= SIGNATURE_MASTERY_TARGET;
  let bonus = signatureDish ? 12 : mastery * 2;
  if (appliances.has('appliance:skillet')) bonus += 7;
  if (appliances.has('appliance:chef-knife')) bonus += 6;
  if (appliances.has('appliance:air-fryer') || appliances.has('appliance:slow-cooker')) bonus += 5;
  if (dirtyDishesAt(game, game.char(who).location) >= CLUTTERED_SINK_AT) bonus -= 6;
  const jitter = (deterministicHash(game.world.seed, game.world.time, recipe.id) - 0.5) * 16;
  const raw = 48 + skill * 0.62 - recipe.difficulty * 0.42 + (composure - 50) * 0.12 + bonus + jitter;
  // Unmastered auto-cook caps at solid Homemade (74), rewarding Hands-On craft (or mastering a Signature Dish 3x!)
  const cap = signatureDish ? 92 : 74;
  return Math.max(15, Math.min(cap, Math.round(raw)));
}

export interface CookOutcome {
  ok: boolean;
  message: string;
  score: number;
  tier: MealQualityTier;
  tierLabel: string;
  foodGain: number;
  funGain: number;
  energyGain: number;
  leftoversStored: number;
  dishesAdded: number;
  minutes: number;
  discoveredRecipe?: { id: Id; label: string };
  masteryCount?: number;
  justMastered?: boolean;
  craftBonus?: boolean;
}

const DEFAULT_RECIPE_ID_SET = new Set(DEFAULT_RECIPES.map((r) => r.id));

/** Set of recipe IDs a character currently knows (starters + learned + skill unlocks + custom pack recipes). */
export function knownRecipeIds(game: Game, who: Id): Set<string> {
  const out = new Set<string>(STARTER_RECIPE_IDS);
  const learnedMap = (game.world.flags.knownRecipes as Record<string, string[]> | undefined) ?? {};
  for (const id of learnedMap[who] ?? []) out.add(id);

  const skill = game.stat(who, 'skill.cooking');
  const unlockedMaxDiff = skill >= 65 ? 100 : skill >= 45 ? 45 : skill >= 30 ? 32 : skill >= 15 ? 20 : 0;

  for (const r of recipesOf(game)) {
    // Custom Pack v2 recipes (outside built-in defaults) are known immediately so creators see them right away.
    if (!DEFAULT_RECIPE_ID_SET.has(r.id)) out.add(r.id);
    else if (unlockedMaxDiff > 0 && r.difficulty <= unlockedMaxDiff) out.add(r.id);
  }
  return out;
}

export function isRecipeKnown(game: Game, who: Id, recipeId: Id): boolean {
  return knownRecipeIds(game, who).has(recipeId);
}

/** Permanently teach a character a recipe via event-sourced world state. */
export function learnRecipe(game: Game, who: Id, recipeId: Id): boolean {
  if (isRecipeKnown(game, who, recipeId)) return false;
  if (!recipesOf(game).some((r) => r.id === recipeId)) return false;
  game.emit('kitchen.learn-recipe', { who, recipeId });
  return true;
}

/** Study a recipe from the Kitchen Cookbook or an in-game food blog to add it to your Known Recipe Book. */
export function studyRecipe(
  game: Game,
  who: Id,
  recipeId: Id,
  opts?: { minutes?: number; source?: 'cookbook' | 'blog' },
): { ok: boolean; message: string } {
  const rec = recipesOf(game).find((r) => r.id === recipeId);
  if (!rec) return { ok: false, message: 'Recipe not found.' };
  if (isRecipeKnown(game, who, recipeId)) return { ok: false, message: `You already know ${rec.label}.` };
  const minutes = opts?.minutes ?? (opts?.source === 'blog' ? 3 : 15);
  game.advance(minutes);
  game.emit('kitchen.learn-recipe', { who, recipeId });
  game.addStats(who, { 'skill.cooking': opts?.source === 'blog' ? 0.6 : 1.4, 'need.fun': 2 });
  const from = opts?.source === 'blog' ? 'from an online food blog' : 'in your kitchen cookbook';
  game.narrate(`You study ${rec.label} ${from} and jot the steps down in your Recipe Book.`, 'good');
  return { ok: true, message: `Learned ${rec.label}! Added to your Recipe Book.` };
}

/** Check whether a set of ingredients matches any registered recipe (exact subset match on required ingredients). */
export function matchRecipeForIngredients(game: Game, ingredientIds: Id[]): RecipeDef | undefined {
  const picked = new Set(ingredientIds);
  if (picked.size < 2) return undefined;
  let best: RecipeDef | undefined;
  let bestSize = 0;
  for (const r of recipesOf(game)) {
    const req = Object.keys(r.ingredients);
    if (req.length < 2) continue;
    if (req.every((id) => picked.has(id)) && req.length > bestSize) {
      best = r;
      bestSize = req.length;
    }
  }
  return best;
}

/** Whether an item can be eaten directly right now as a ready-to-eat snack or quick bite. */
export function isReadyToEatItem(item: ItemDef): boolean {
  if (item.tags.includes('leftover') || item.tags.includes('served') || item.tags.includes('groceries')) return false;
  if (item.tags.includes('snack')) return true;
  if (item.id in SINGLE_ITEM_COOK_SPECS) return false;
  return item.tags.includes('food') && !item.tags.includes('ingredient');
}

/** Pantry seasonings/boosters the player currently has in stock (excluding `excludeItemId`). */
export function ownedSeasoningsOf(
  game: Game,
  who: Id,
  excludeItemId?: Id,
  sweetOnly?: boolean,
): (PantrySeasoningSpec & { label: string; qty: number })[] {
  const stock = kitchenStockOf(game, who);
  const out: (PantrySeasoningSpec & { label: string; qty: number })[] = [];
  for (const spec of PANTRY_SEASONING_SPECS) {
    if (spec.id === excludeItemId) continue;
    if (sweetOnly !== undefined && Boolean(spec.sweet) !== sweetOnly) continue;
    const qty = stock[spec.id] ?? 0;
    if (qty <= 0) continue;
    out.push({ ...spec, label: game.content.items.get(spec.id)?.label ?? spec.short, qty });
  }
  return out;
}

/** Build a 1-ingredient Simple Meal RecipeDef, optionally upgraded with 1-2 pantry seasonings. */
export function buildSingleItemRecipe(game: Game, itemId: Id, applianceTag = 'appliance:stovetop', seasoningIds: Id[] = []): RecipeDef | undefined {
  const spec = SINGLE_ITEM_COOK_SPECS[itemId];
  const item = game.content.items.get(itemId);
  if (!spec || !item) return undefined;
  const specById = new Map(PANTRY_SEASONING_SPECS.map((s) => [s.id, s]));
  const picked: PantrySeasoningSpec[] = [];
  for (const sid of seasoningIds) {
    if (sid === itemId || picked.some((p) => p.id === sid)) continue;
    const found = specById.get(sid);
    if (found) picked.push(found);
    if (picked.length >= 2) break;
  }
  const ingredients: Record<string, number> = { [itemId]: 1 };
  let extraFood = 0;
  let extraFun = 0;
  let extraEnergy = 0;
  for (const s of picked) {
    ingredients[s.id] = 1;
    extraFood += s.food;
    extraFun += s.fun;
    extraEnergy += s.energy ?? 0;
  }
  const prefix = picked.length ? `${picked.map((p) => p.short).join(' & ')} ` : '';
  const suffixKey = picked.length ? `.${picked.map((p) => p.id.replace(/^ing\./, '')).join('_')}` : '';
  const resolvedAppliance = spec.kettleOnly ? 'appliance:kettle' : applianceTag;
  const hasSink = ownedAppliances(game, game.player.id).has('appliance:sink');
  return {
    id: `single.${itemId}${suffixKey}`,
    label: `${prefix}${spec.label}`,
    category:
      itemId === 'ing.coffee-beans' || itemId === 'ing.milk'
        ? 'Drinks & Snacks'
        : itemId === 'ing.eggs' || itemId === 'ing.oats' || itemId === 'ing.sourdough' || itemId === 'ing.berries'
          ? 'Breakfast'
          : 'Lunch',
    description: picked.length
      ? `Simple ${item.label.toLowerCase()} ${spec.method ?? 'cooked'} fresh with ${picked.map((p) => game.content.items.get(p.id)?.label.toLowerCase() ?? p.short.toLowerCase()).join(' and ')}.`
      : `Simple meal: ${item.label.toLowerCase()} ${spec.method ?? 'cooked'} fresh on its own.`,
    ingredients,
    appliance: resolvedAppliance,
    minutes: spec.minutes + (picked.length > 0 ? 1 : 0),
    difficulty: 10,
    food: spec.food + extraFood,
    fun: (spec.fun ?? 4) + extraFun,
    energy: (spec.energy ?? 0) + extraEnergy,
    portions: 1,
    dishes: hasSink ? 1 : 0,
    tags: ['single-item', ...(spec.sweet ? ['sweet'] : []), ...(picked.length ? ['seasoned'] : [])],
  };
}

/** Eat 1 ready-to-eat item directly from Home Fridge, Pantry, or Pockets. */
export function eatKitchenItem(game: Game, who: Id, itemId: Id): { ok: boolean; message: string } {
  const item = game.content.items.get(itemId);
  if (!item || !isReadyToEatItem(item)) return { ok: false, message: 'That item needs cooking first.' };
  const me = game.char(who);
  const atHome = !!me.homeId && me.location === me.homeId;
  const sources: string[] = atHome ? [homeContainerId(me.homeId!, 'fridge'), homeContainerId(me.homeId!, 'pantry'), 'person'] : ['person'];
  let chosenSource: string | undefined;
  for (const src of sources) {
    const qty = src === 'person' ? game.has(who, itemId) : containerItemCount(game, src, itemId);
    if (qty > 0) {
      chosenSource = src;
      break;
    }
  }
  if (!chosenSource) return { ok: false, message: `You don't have any ${item.label}.` };
  const fresh = freshnessOf(game, chosenSource, itemId);
  if (chosenSource === 'person') game.give(who, itemId, -1);
  else game.emit('storage.adjust', { container: chosenSource, item: itemId, delta: -1 });

  const minutes = item.minutes ?? 5;
  game.advance(minutes);
  if (fresh.state === 'spoiled') {
    triggerSpoiledFoodReaction(game, who, item.label);
    syncEncumbrance(game, who);
    return { ok: true, message: `Ugh — ${item.label} had spoiled! Upset stomach.` };
  }
  const foodGain = item.effects?.stats?.['need.food'] ?? 14;
  const deltas: Record<string, number> = { ...(item.effects?.stats ?? { 'need.food': foodGain }) };
  if (!('need.food' in deltas)) deltas['need.food'] = foodGain;
  game.addStats(who, deltas);
  const mealProfile = itemNutrients(itemId, item);
  recordMeal(game, who, mealProfile, 'snack');
  absorbNutrients(game, who, mealProfile, {
    sugary: itemId === 'ing.honey' || itemId === 'ing.chocolate',
    carbsGrams: itemGlycemicLoad(itemId, item).carbsGrams,
  });
  syncEncumbrance(game, who);
  game.narrate(`You grab some ${item.label.toLowerCase()} for a quick bite (+${Math.round(deltas['need.food'] ?? foodGain)} food).`, 'info');
  return { ok: true, message: `Ate ${item.label} (+${Math.round(deltas['need.food'] ?? foodGain)} food).` };
}

export type Mealtime = 'Breakfast' | 'Lunch' | 'Dinner' | 'Late-Night';

export interface SmartCookPlan {
  kind: 'recipe' | 'freestyle' | 'single' | 'groceries';
  mealtime: Mealtime;
  label: string;
  dishName: string;
  note: string;
  minutes: number;
  foodGain: number;
  recipe?: RecipeDef;
  autoScore?: number;
}

/** Determine the current mealtime from world minutes. */
export function mealtimeOf(worldTime: number): Mealtime {
  const h = minuteOfDay(worldTime) / 60;
  if (h >= 5 && h < 11) return 'Breakfast';
  if (h >= 11 && h < 16) return 'Lunch';
  if (h >= 16 && h < 22) return 'Dinner';
  return 'Late-Night';
}

function shortIngredientNames(game: Game, ids: string[]): string {
  return ids
    .slice(0, 4)
    .map((id) =>
      (game.content.items.get(id)?.label ?? id)
        .replace(/^(Fresh|Organic|Free-Range|Aged|Dry|Extra-Virgin|Rich|Brewed|Whole|Unsalted|Baby|Yellow|Yukon|Cremini|Wildflower|Roasted)\s+/i, '')
        .toLowerCase(),
    )
    .join(', ');
}

/**
 * Automatically plan the most appropriate meal for the character right now based on
 * time of day, Cooking skill, owned appliances, and current Pantry + Pockets stock.
 */
export function planSmartAutoCook(game: Game, who: Id): SmartCookPlan | null {
  const me = game.char(who);
  const placeId = me.location;
  const mealtime = mealtimeOf(game.world.time);
  const stock = kitchenStockOf(game, who);
  const appliances = ownedAppliances(game, who, placeId);
  const knifeBoost = appliances.has('appliance:chef-knife') ? 0.8 : 1;
  const sinkFull = dirtyDishesAt(game, placeId) >= MAX_SINK_DISHES;
  const known = knownRecipeIds(game, who);
  const bestDevice = appliances.has('appliance:skillet')
    ? 'appliance:skillet'
    : appliances.has('appliance:air-fryer')
      ? 'appliance:air-fryer'
      : 'appliance:stovetop';

  if (!sinkFull) {
    // 1. Prefer a Known Recipe that fits current mealtime & skill
    const readyKnown = recipesOf(game).filter((r) => known.has(r.id) && checkRecipe(game, who, r).ok);
    if (readyKnown.length > 0) {
      const scored = readyKnown
        .map((r) => {
          const autoScore = resolveAutoCookScore(game, who, r);
          let fit = autoScore;
          if (r.category === mealtime) fit += 34;
          else if (mealtime === 'Late-Night' && (r.category === 'Lunch' || r.category === 'Drinks & Snacks' || r.minutes <= 15)) fit += 18;
          else if (mealtime === 'Dinner' && r.category === 'Lunch') fit += 10;
          else if (mealtime === 'Lunch' && r.category === 'Dinner') fit += 8;
          else if (mealtime === 'Breakfast' && r.category === 'Drinks & Snacks') fit += 12;
          return { r, autoScore, fit };
        })
        .sort((a, b) => b.fit - a.fit || a.r.minutes - b.r.minutes);

      const pick = scored[0]!;
      const minutes = Math.max(5, Math.round(pick.r.minutes * knifeBoost));
      const ingText = shortIngredientNames(game, Object.keys(pick.r.ingredients));
      return {
        kind: 'recipe',
        mealtime,
        label: `Cook ${pick.r.label}`,
        dishName: pick.r.label,
        note: `${mealtime} · uses ${ingText} · skill-based`,
        minutes,
        foodGain: pick.r.food,
        recipe: pick.r,
        autoScore: pick.autoScore,
      };
    }

    // 2. Combine 2–3 complementary raw ingredients (can organically discover unknown recipes!)
    const ownedIngIds = Object.entries(stock)
      .filter(([id, q]) => q > 0 && (game.content.items.get(id)?.tags.includes('ingredient') ?? false))
      .map(([id]) => id);

    if (ownedIngIds.length >= 2) {
      // Check if an undiscovered recipe's exact ingredients are all in stock & appliance is owned
      const discoverable = recipesOf(game)
        .filter((r) => !known.has(r.id) && checkRecipe(game, who, r).ok)
        .sort((a, b) => Number(b.category === mealtime) - Number(a.category === mealtime) || a.difficulty - b.difficulty)[0];

      const pickedIds = discoverable
        ? Object.keys(discoverable.ingredients)
        : (() => {
            const byRole = (role: IngredientSpec['role']) =>
              ownedIngIds.filter((id) => SUPERMARKET_INGREDIENTS.find((s) => s.id === id)?.role === role);
            const chosen: string[] = [];
            const take = (arr: string[]) => {
              const next = arr.find((id) => !chosen.includes(id));
              if (next) chosen.push(next);
            };
            if (mealtime === 'Breakfast') {
              take(byRole('base'));
              take(byRole('sweet'));
              take(byRole('dairy'));
              take(byRole('protein'));
            } else {
              take(byRole('protein'));
              take(byRole('base'));
              take(byRole('produce'));
              if (chosen.length < 3) take(byRole('aromatic'));
            }
            for (const id of ownedIngIds) {
              if (chosen.length >= 3) break;
              if (!chosen.includes(id)) chosen.push(id);
            }
            return chosen.slice(0, 3);
          })();

      const freestyle = buildFreestyleRecipe(game, pickedIds, discoverable?.appliance ?? bestDevice);
      if (checkRecipe(game, who, freestyle).ok) {
        const autoScore = resolveAutoCookScore(game, who, freestyle);
        const minutes = Math.max(5, Math.round(freestyle.minutes * knifeBoost));
        const ingText = shortIngredientNames(game, pickedIds);
        return {
          kind: 'freestyle',
          mealtime,
          label: `Cook ${freestyle.label}`,
          dishName: freestyle.label,
          note: `${mealtime} · mixes ${ingText} · skill-based`,
          minutes,
          foodGain: freestyle.food,
          recipe: freestyle,
          autoScore,
        };
      }
    }

    // 3. Single-Item Quick Cook (e.g., Fried Eggs, Pan-Seared Salmon, Boiled Spaghetti, Hot Instant Noodles)
    const cookableSingle = Object.entries(stock)
      .filter(
        ([id, q]) => q > 0 && id in SINGLE_ITEM_COOK_SPECS && (id !== 'instant-noodles' || mealtime === 'Late-Night' || (stock.groceries ?? 0) <= 0),
      )
      .map(([id]) => buildSingleItemRecipe(game, id, bestDevice)!)
      .filter((r) => checkRecipe(game, who, r).ok)
      .sort((a, b) => Number(b.category === mealtime) - Number(a.category === mealtime) || b.food - a.food);

    if (cookableSingle.length > 0) {
      const single = cookableSingle[0]!;
      const autoScore = resolveAutoCookScore(game, who, single);
      const minutes = Math.max(5, Math.round(single.minutes * knifeBoost));
      const ingText = shortIngredientNames(game, Object.keys(single.ingredients));
      return {
        kind: 'single',
        mealtime,
        label: `Cook ${single.label}`,
        dishName: single.label,
        note: `Quick cook · uses ${ingText}`,
        minutes,
        foodGain: single.food,
        recipe: single,
        autoScore,
      };
    }
  }

  // 4. Classic generic groceries bag fallback
  if ((stock.groceries ?? 0) > 0) {
    return {
      kind: 'groceries',
      mealtime,
      label: 'Cook a meal',
      dishName: 'Home-Cooked Groceries Meal',
      note: 'Uses one bag of groceries',
      minutes: 45,
      foodGain: 55,
    };
  }

  return null;
}

export interface ExpiringItemInfo {
  id: Id;
  label: string;
  freshness: number;
  where: 'Fridge' | 'Pantry' | 'Bag';
}

/** Perishable food/ingredients below `maxFreshness`% (not yet spoiled) across Fridge, Pantry, and Bag. */
export function expiringSoonItems(game: Game, who: Id, maxFreshness = 35): ExpiringItemInfo[] {
  const me = game.char(who);
  const atHome = !!me.homeId && me.location === me.homeId;
  const sources: { key: string; where: ExpiringItemInfo['where']; items: Record<string, number> }[] = [
    { key: 'person', where: 'Bag', items: me.inventory },
  ];
  if (atHome) {
    const fId = homeContainerId(me.homeId!, 'fridge');
    const pId = homeContainerId(me.homeId!, 'pantry');
    sources.unshift({ key: pId, where: 'Pantry', items: containerContents(game, pId) });
    sources.unshift({ key: fId, where: 'Fridge', items: containerContents(game, fId) });
  }
  const bestByItem = new Map<Id, ExpiringItemInfo>();
  for (const src of sources) {
    for (const [id, qty] of Object.entries(src.items)) {
      if (qty <= 0 || !isPerishableItem(id)) continue;
      const fr = freshnessOf(game, src.key, id);
      if (fr.state === 'spoiled' || fr.freshness > maxFreshness) continue;
      const prev = bestByItem.get(id);
      if (!prev || fr.freshness < prev.freshness) {
        bestByItem.set(id, {
          id,
          label: game.content.items.get(id)?.label ?? id,
          freshness: Math.round(fr.freshness),
          where: src.where,
        });
      }
    }
  }
  return [...bestByItem.values()].sort((a, b) => a.freshness - b.freshness || a.label.localeCompare(b.label));
}

export interface FridgeIdea {
  id: string;
  tier: 'beginner' | 'intermediate' | 'chef';
  badge: string;
  recipe: RecipeDef;
  reason: string;
  autoScore: number;
  isDiscovery?: boolean;
  usesExpiring?: string[];
}

/**
 * Brainstorm 2–3 realistic meal ideas strictly from what's currently in your Pantry & Pockets,
 * dynamically shaped by your character's Cooking skill, appliances, and time of day.
 */
export function brainstormFridgeIdeas(game: Game, who: Id, max = 3): FridgeIdea[] {
  const me = game.char(who);
  const placeId = me.location;
  if (dirtyDishesAt(game, placeId) >= MAX_SINK_DISHES) return [];

  const stock = kitchenStockOf(game, who);
  const appliances = ownedAppliances(game, who, placeId);
  const skill = game.stat(who, 'skill.cooking');
  const mealtime = mealtimeOf(game.world.time);
  const known = knownRecipeIds(game, who);
  const bestDevice = appliances.has('appliance:skillet')
    ? 'appliance:skillet'
    : appliances.has('appliance:air-fryer')
      ? 'appliance:air-fryer'
      : 'appliance:stovetop';
  const tier: FridgeIdea['tier'] = skill >= 40 ? 'chef' : skill >= 15 ? 'intermediate' : 'beginner';

  const ideas: FridgeIdea[] = [];
  const seenKeys = new Set<string>();
  const pushIdea = (idea: FridgeIdea) => {
    if (ideas.length >= max) return;
    if (!checkRecipe(game, who, idea.recipe).ok) return;
    const key = `${idea.recipe.id}|${Object.keys(idea.recipe.ingredients).sort().join(',')}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    ideas.push(idea);
  };

  // 1. Best ready Known Recipe(s) matching mealtime, skill & expiring-soon ingredients
  const expiringList = expiringSoonItems(game, who);
  const expiringMap = new Map(expiringList.map((e) => [e.id, e.label]));
  const readyKnown = recipesOf(game)
    .filter((r) => known.has(r.id) && checkRecipe(game, who, r).ok)
    .map((r) => {
      const autoScore = resolveAutoCookScore(game, who, r);
      const usesExpiring = Object.keys(r.ingredients)
        .filter((id) => expiringMap.has(id))
        .map((id) => expiringMap.get(id)!);
      const fit =
        autoScore + (usesExpiring.length ? 42 : 0) + (r.category === mealtime ? 30 : r.category === 'Lunch' || r.category === 'Dinner' ? 8 : 0);
      return { r, autoScore, fit, usesExpiring };
    })
    .sort((a, b) => b.fit - a.fit || a.r.minutes - b.r.minutes);

  for (const item of readyKnown.slice(0, tier === 'beginner' ? 1 : 2)) {
    pushIdea({
      id: `idea.${item.r.id}`,
      tier,
      badge: item.usesExpiring.length ? 'Use soon' : item.r.category === mealtime ? `Known · ${mealtime}` : 'Known recipe',
      recipe: item.r,
      reason: item.usesExpiring.length
        ? `Rescues ${item.usesExpiring.join(' & ')} before it spoils!`
        : `You already know this one and have all ${Object.keys(item.r.ingredients).length} ingredients ready.`,
      autoScore: item.autoScore,
      ...(item.usesExpiring.length ? { usesExpiring: item.usesExpiring } : {}),
    });
  }

  // 2. Chef (Lv 40+): instincts spot undiscovered recipes hiding in your fridge!
  if (skill >= 40) {
    const hidden = recipesOf(game)
      .filter((r) => !known.has(r.id) && checkRecipe(game, who, r).ok)
      .sort((a, b) => Number(b.category === mealtime) - Number(a.category === mealtime) || a.difficulty - b.difficulty)[0];
    if (hidden) {
      pushIdea({
        id: `idea.discover.${hidden.id}`,
        tier: 'chef',
        badge: '✦ Chef discovery!',
        recipe: { ...hidden, tags: [...(hidden.tags ?? []), 'freestyle'] },
        reason: 'Your cooking instincts spot how these fridge ingredients combine into something new.',
        autoScore: resolveAutoCookScore(game, who, hidden),
        isDiscovery: true,
      });
    }
  }

  // 3. Intermediate+ (Lv 15+): smart everyday upgrades & pairings from what's on hand
  if (skill >= 15) {
    // Upgraded Instant Noodles (e.g. + Eggs / Mushrooms / Spinach / Garlic / Soy Sauce)
    if ((stock['instant-noodles'] ?? 0) > 0) {
      const boosters = ['ing.eggs', 'ing.spinach', 'ing.mushrooms', 'ing.garlic', 'ing.soy-sauce', 'ing.cheddar'].filter(
        (id) => (stock[id] ?? 0) > 0,
      );
      if (boosters.length > 0) {
        const picked = ['instant-noodles', ...boosters.slice(0, 2)];
        const label = boosters.includes('ing.eggs')
          ? 'Egg-Topped Loaded Instant Noodles'
          : boosters.includes('ing.mushrooms')
            ? 'Garlic Mushroom Instant Noodles'
            : 'Upgraded Pantry Ramen Bowl';
        const rec: RecipeDef = {
          id: `upgrade.noodles.${boosters.slice(0, 2).join('_')}`,
          label,
          category: mealtime === 'Breakfast' ? 'Lunch' : 'Dinner',
          description: `Instant noodles leveled up with ${shortIngredientNames(game, boosters.slice(0, 2))}.`,
          ingredients: Object.fromEntries(picked.map((id) => [id, 1])),
          appliance: bestDevice,
          minutes: 10,
          difficulty: 18,
          food: 48,
          fun: 9,
          portions: 1,
          dishes: 1,
          tags: ['freestyle', 'upgrade'],
        };
        pushIdea({
          id: rec.id,
          tier,
          badge: 'Smart upgrade',
          recipe: rec,
          reason: `Level up your instant noodles with ${shortIngredientNames(game, boosters.slice(0, 2))} from the fridge.`,
          autoScore: resolveAutoCookScore(game, who, rec),
        });
      }
    }

    // Savory Sourdough Melt / Garlic Mushroom Toast
    if ((stock['ing.sourdough'] ?? 0) > 0) {
      const toppers = ['ing.cheddar', 'ing.mushrooms', 'ing.garlic', 'ing.tomatoes', 'ing.butter'].filter((id) => (stock[id] ?? 0) > 0);
      if (toppers.length > 0) {
        const picked = ['ing.sourdough', ...toppers.slice(0, 2)];
        const label = toppers.includes('ing.cheddar')
          ? 'Toasted Cheddar Sourdough Melt'
          : toppers.includes('ing.mushrooms')
            ? 'Sautéed Mushroom Sourdough Toast'
            : 'Warm Buttered Tomato Sourdough';
        const rec: RecipeDef = {
          id: `upgrade.toast.${toppers.slice(0, 2).join('_')}`,
          label,
          category: mealtime === 'Dinner' ? 'Lunch' : 'Breakfast',
          description: `Crisp sourdough topped with ${shortIngredientNames(game, toppers.slice(0, 2))}.`,
          ingredients: Object.fromEntries(picked.map((id) => [id, 1])),
          appliance: bestDevice,
          minutes: 9,
          difficulty: 16,
          food: 44,
          fun: 8,
          portions: 1,
          dishes: 1,
          tags: ['freestyle', 'upgrade'],
        };
        pushIdea({
          id: rec.id,
          tier,
          badge: 'Smart upgrade',
          recipe: rec,
          reason: `A cozy skillet upgrade using your sourdough and ${shortIngredientNames(game, toppers.slice(0, 2))}.`,
          autoScore: resolveAutoCookScore(game, who, rec),
        });
      }
    }
  }

  // 4. Beginner-friendly & Quick Single-Item Ideas from what's actually in the fridge
  const singles = Object.entries(stock)
    .filter(([id, q]) => q > 0 && id in SINGLE_ITEM_COOK_SPECS)
    .map(([id]) => buildSingleItemRecipe(game, id, bestDevice)!)
    .filter((r) => checkRecipe(game, who, r).ok)
    .sort((a, b) => Number(b.category === mealtime) - Number(a.category === mealtime) || a.minutes - b.minutes || b.food - a.food);

  for (const s of singles.slice(0, tier === 'beginner' ? 2 : 1)) {
    pushIdea({
      id: `idea.${s.id}`,
      tier: 'beginner',
      badge: 'Quick idea',
      recipe: s,
      reason:
        s.id === 'single.instant-noodles'
          ? 'Fast 6-minute hot bowl straight from the cupboard.'
          : 'Simple, quick single-item cook — hard to mess up.',
      autoScore: resolveAutoCookScore(game, who, s),
    });
  }

  // 5. Creative Freestyle Combo if we still have room and 2+ ingredients on hand
  if (ideas.length < max) {
    const ownedIngs = Object.entries(stock)
      .filter(([id, q]) => q > 0 && (game.content.items.get(id)?.tags.includes('ingredient') ?? false))
      .map(([id]) => id);
    if (ownedIngs.length >= 2) {
      const count = skill >= 40 ? Math.min(4, ownedIngs.length) : skill >= 15 ? Math.min(3, ownedIngs.length) : 2;
      const combo = buildFreestyleRecipe(game, ownedIngs.slice(0, count), bestDevice);
      const matched = matchRecipeForIngredients(game, Object.keys(combo.ingredients));
      const isDisc = !!matched && !known.has(matched.id);
      pushIdea({
        id: `idea.freestyle.${combo.id}`,
        tier,
        badge: isDisc ? '✦ Possible discovery' : 'Improvise',
        recipe: combo,
        reason: isDisc ? 'These ingredients look like they could become a real recipe!' : 'Toss what you have on hand into a warm home-cooked bowl.',
        autoScore: resolveAutoCookScore(game, who, combo),
        isDiscovery: isDisc,
      });
    }
  }

  return ideas.slice(0, max);
}

/** Execute a cooked recipe (from either the 3-Step Minigame, 1-Click Auto-Cook, or Freestyle Kitchen). */
export function executeCookRecipe(
  game: Game,
  who: Id,
  recipe: RecipeDef,
  scoreInput?: number,
  mode: 'minigame' | 'auto' | 'freestyle' = 'auto',
  opts?: { skipAdvance?: boolean },
): CookOutcome {
  const check = checkRecipe(game, who, recipe);
  if (!check.ok) {
    return {
      ok: false,
      message: check.reason ?? 'Cannot cook right now.',
      score: 0,
      tier: 'burnt',
      tierLabel: 'Cancelled',
      foodGain: 0,
      funGain: 0,
      energyGain: 0,
      leftoversStored: 0,
      dishesAdded: 0,
      minutes: 0,
    };
  }

  const me = game.char(who);
  const appliances = ownedAppliances(game, who, me.location);
  const hadSparkling = game.hasCondition(who, 'sparkling-kitchen');
  const baseScore = scoreInput ?? resolveAutoCookScore(game, who, recipe);
  const score = Math.max(5, Math.min(100, Math.round(baseScore + (hadSparkling ? 10 : 0))));
  if (hadSparkling) game.removeCondition(who, 'sparkling-kitchen');
  const { tier, label: tierLabel, mult } = qualityTierOf(score);
  const isHandsOn = mode === 'minigame' || mode === 'freestyle';
  const craftBonus = isHandsOn && score >= 80;

  // Consume fresh ingredients (Fridge -> Pantry -> Freezer -> Pockets)
  const atHome = !!me.homeId && me.location === me.homeId;
  const fridgeId = atHome ? homeContainerId(me.homeId!, 'fridge') : undefined;
  const pantryId = atHome ? homeContainerId(me.homeId!, 'pantry') : undefined;
  const freezerId = atHome ? homeContainerId(me.homeId!, 'freezer') : undefined;
  const containers = [fridgeId, pantryId, freezerId].filter((c): c is string => !!c);
  for (const [id, need] of Object.entries(recipe.ingredients)) {
    let left = need;
    for (const cid of containers) {
      if (left <= 0) break;
      if (freshnessOf(game, cid, id).state === 'spoiled') continue;
      const inBox = containerItemCount(game, cid, id);
      const take = Math.min(left, inBox);
      if (take > 0) {
        game.emit('storage.adjust', { container: cid, item: id, delta: -take });
        left -= take;
      }
    }
    if (left > 0) game.give(who, id, -left);
  }

  const knifeBoost = appliances.has('appliance:chef-knife') ? 0.8 : 1;
  const minutes = Math.max(5, Math.round(recipe.minutes * knifeBoost));
  if (!opts?.skipAdvance) game.advance(minutes);

  const craftMult = craftBonus ? 1.12 : 1;
  const foodGain = Math.round(recipe.food * mult * craftMult);
  const funGain = Math.round((recipe.fun ?? 6) * mult + (tier === 'burnt' ? -6 : 0) + (craftBonus ? 6 : 0));
  const energyGain = Math.round((recipe.energy ?? 0) * mult);
  const skill = game.stat(who, 'skill.cooking');
  const skillGain = Math.max(0.6, (3.2 - skill / 38) * (isHandsOn ? 2.0 : 1));

  const deltas: Record<string, number> = {
    'need.food': foodGain,
    'need.fun': funGain,
    'skill.cooking': skillGain,
  };
  if (energyGain !== 0) deltas['need.energy'] = energyGain;
  if (game.content.stats.has(ATTRIBUTES.creativity) && (tier === 'delicious' || tier === 'chef')) {
    deltas[ATTRIBUTES.creativity] = mode === 'freestyle' ? 0.45 : 0.25;
  }
  game.addStats(who, deltas);
  const mealProfile = recipeNutrients(recipe, mult * craftMult);
  recordMeal(game, who, mealProfile, 'meal');
  absorbNutrients(game, who, mealProfile, {
    sugary: recipe.category === 'Baking & Sweets',
    caffeinated: Object.keys(recipe.ingredients).includes('ing.coffee-beans'),
    carbsGrams: recipeGlycemicLoad(recipe).carbsGrams,
  });

  if (craftBonus) {
    const vNow = vitalsOf(game, who);
    game.emit('vitals.update', {
      who,
      vitals: {
        ...vNow,
        hormones: {
          ...vNow.hormones,
          cortisol: Math.max(0, Math.round(vNow.hormones.cortisol - 6)),
          serotonin: Math.min(100, Math.round(vNow.hormones.serotonin + 5)),
        },
      } as unknown as Json,
    });
    if (game.content.conditions.has('chefs-pride')) game.addCondition(who, 'chefs-pride', 4);
  }

  let masteryCount = recipeMasteryCount(game, who, recipe.id);
  let justMastered = false;
  if (isHandsOn && score >= 85 && recipe.id && !recipe.id.startsWith('freestyle.')) {
    const prev = masteryCount;
    game.emit('kitchen.mastery', { who, recipeId: recipe.id });
    masteryCount = Math.min(SIGNATURE_MASTERY_TARGET, prev + 1);
    justMastered = prev < SIGNATURE_MASTERY_TARGET && masteryCount >= SIGNATURE_MASTERY_TARGET;
  }

  if (tier === 'delicious' || tier === 'chef') {
    game.addCondition(who, 'full', 4);
    if (game.content.conditions.has('home-cooked')) game.addCondition(who, 'home-cooked', tier === 'chef' ? 6 : 4);
  } else if (tier === 'homemade') {
    game.addCondition(who, 'full', 3);
  }

  // Extra batch portions + bonus Chef's Craft leftover (85+ hands-on!) stored cleanly in Home Fridge
  const extraPortions = Math.max(0, (recipe.portions ?? 1) - 1) + (isHandsOn && score >= 85 ? 1 : 0);
  if (extraPortions > 0 && tier !== 'burnt') {
    if (fridgeId) {
      game.emit('storage.adjust', { container: fridgeId, item: 'leftover-meal', delta: extraPortions });
      game.emit('food.freshness.set', { container: fridgeId, item: 'leftover-meal', freshness: 100 });
    } else if (pantryId) {
      game.emit('storage.adjust', { container: pantryId, item: 'leftover-meal', delta: extraPortions });
    } else {
      game.give(who, 'leftover-meal', extraPortions);
    }
  }

  // Dirty dishes tracking (only when the venue has a sink to wash them in)
  const dishesAdded = appliances.has('appliance:sink') ? (recipe.dishes ?? 1) : 0;
  if (dishesAdded > 0) {
    game.emit('kitchen.dishes', { place: me.location, delta: dishesAdded });
    if (dirtyDishesAt(game, me.location) >= CLUTTERED_SINK_AT && game.content.conditions.has('cluttered-sink')) {
      game.addCondition(who, 'cluttered-sink', 24);
    }
  }
  syncEncumbrance(game, who);

  // Organic recipe discovery when freestyle-combining ingredients that match an unknown recipe
  let discoveredRecipe: { id: Id; label: string } | undefined;
  if (tier !== 'burnt') {
    const matched = recipe.tags?.includes('freestyle')
      ? matchRecipeForIngredients(game, Object.keys(recipe.ingredients))
      : recipesOf(game).find((r) => r.id === recipe.id);
    if (matched && !isRecipeKnown(game, who, matched.id)) {
      game.emit('kitchen.learn-recipe', { who, recipeId: matched.id });
      discoveredRecipe = { id: matched.id, label: matched.label };
    }
  }

  const summary =
    tier === 'chef'
      ? `You cook ${recipe.label} — ${tierLabel} (${score}/100)! Restaurant-worthy aromas fill the flat.`
      : tier === 'delicious'
        ? `You cook ${recipe.label} — ${tierLabel} (${score}/100). Warm, balanced, and deeply satisfying.`
        : tier === 'homemade'
          ? `You cook ${recipe.label} — ${tierLabel} (${score}/100). Simple, filling, and hits the spot.`
          : `Your ${recipe.label} catches on the pan — ${tierLabel} (${score}/100). Edible, just barely.`;

  const leftoverText =
    extraPortions > 0 && tier !== 'burnt' ? ` Stored ${extraPortions} leftover portion${extraPortions === 1 ? '' : 's'} in your Fridge.` : '';
  const discoveryText = discoveredRecipe ? ` Discovered recipe: ${discoveredRecipe.label}!` : '';
  game.narrate(`${summary}${leftoverText}${discoveryText}`, tier === 'burnt' ? 'warn' : 'good');

  return {
    ok: true,
    message: `${tierLabel} ${recipe.label} (${score}/100)!${leftoverText}${discoveryText}`,
    score,
    tier,
    tierLabel,
    foodGain,
    funGain,
    energyGain,
    leftoversStored: tier === 'burnt' ? 0 : extraPortions,
    dishesAdded,
    minutes,
    discoveredRecipe,
    masteryCount,
    justMastered,
    craftBonus,
  };
}

/** Build a Freestyle improvised RecipeDef from any 2–4 ingredients + an owned appliance. */
export function buildFreestyleRecipe(game: Game, ingredientIds: Id[], applianceTag = 'appliance:stovetop', customTitle = ''): RecipeDef {
  const unique = [...new Set(ingredientIds)].slice(0, 4);
  const specs = unique.map((id) => SUPERMARKET_INGREDIENTS.find((s) => s.id === id));
  const roles = new Set(specs.map((s) => s?.role).filter(Boolean));
  const labels = unique.map((id) => game.content.items.get(id)?.label ?? id);

  // Flavor synergy rewards balanced combos (protein + base + produce/aromatic)
  let synergy = 0;
  if (roles.has('protein') && roles.has('base')) synergy += 10;
  if (roles.has('aromatic')) synergy += 8;
  if (roles.has('produce')) synergy += 6;
  if (roles.has('dairy')) synergy += 5;

  const methodWord =
    applianceTag === 'appliance:air-fryer'
      ? 'Crispy Air-Fried'
      : applianceTag === 'appliance:slow-cooker'
        ? 'Slow-Simmered'
        : applianceTag === 'appliance:skillet'
          ? 'Cast-Iron Seared'
          : applianceTag === 'appliance:mixer'
            ? 'Whipped & Baked'
            : 'Pan-Cooked';

  const shortNames = labels
    .slice(0, 2)
    .map((l) =>
      l.replace(/^(Fresh|Organic|Free-Range|Aged|Dry|Extra-Virgin|Rich|Brewed|Whole|Unsalted|Baby|Yellow|Yukon|Cremini|Wildflower|Roasted)\s+/i, ''),
    );
  const title = customTitle.trim() || `${methodWord} ${shortNames.join(' & ')} Bowl`;

  return {
    id: `freestyle.${unique.join('_')}`,
    label: title,
    category: roles.has('sweet') ? 'Baking & Sweets' : 'Dinner',
    description: `Freestyle dish improvised from ${labels.join(', ')}.`,
    ingredients: Object.fromEntries(unique.map((id) => [id, 1])),
    appliance: applianceTag,
    minutes: applianceTag === 'appliance:slow-cooker' ? 28 : 18,
    difficulty: Math.max(18, 38 - synergy),
    food: Math.min(72, 34 + unique.length * 8 + Math.round(synergy * 0.4)),
    fun: 8 + Math.round(synergy * 0.35),
    portions: applianceTag === 'appliance:slow-cooker' ? 2 : 1,
    dishes: 1,
    tags: ['freestyle'],
  };
}

/** Wash all dirty dishes in the sink at `placeId` (2 min free energy with Countertop Dishwasher, 10 min by hand, bonus when hand-scrubbed). */
export function washKitchenDishes(
  game: Game,
  who: Id,
  placeId = game.char(who).location,
  opts?: { scrubbed?: boolean },
): { ok: boolean; message: string; minutes: number; usedDishwasher: boolean } {
  const count = dirtyDishesAt(game, placeId);
  if (count <= 0) return { ok: false, message: 'The sink is already spotless.', minutes: 0, usedDishwasher: false };
  const appliances = ownedAppliances(game, who, placeId);
  const usedDishwasher = !opts?.scrubbed && appliances.has('appliance:dishwasher');
  const minutes = usedDishwasher ? 2 : opts?.scrubbed ? 5 : 10;
  game.advance(minutes);
  game.emit('kitchen.dishes', { place: placeId, set: 0 });
  if (game.hasCondition(who, 'cluttered-sink')) game.removeCondition(who, 'cluttered-sink');

  if (usedDishwasher) {
    if (game.content.stats.has(ATTRIBUTES.composure)) game.addStats(who, { [ATTRIBUTES.composure]: 0.1 });
    game.narrate(`You load ${count} dirty dish${count === 1 ? '' : 'es'} into the countertop dishwasher and press start. Spotless.`, 'good');
    return { ok: true, message: `Dishwasher cleared ${count} dish${count === 1 ? '' : 'es'} in 2 min.`, minutes, usedDishwasher: true };
  }

  const hygieneGain = opts?.scrubbed ? 4 : 1;
  const funGain = opts?.scrubbed ? 6 : 0;
  const composureGain = opts?.scrubbed ? 0.35 : 0.15;
  game.addStats(who, {
    'need.energy': opts?.scrubbed ? -1 : -2,
    'need.hygiene': hygieneGain,
    ...(funGain ? { 'need.fun': funGain } : {}),
    ...(game.content.stats.has(ATTRIBUTES.composure) ? { [ATTRIBUTES.composure]: composureGain } : {}),
  });
  if (opts?.scrubbed) {
    const vNow = vitalsOf(game, who);
    game.emit('vitals.update', {
      who,
      vitals: {
        ...vNow,
        hormones: {
          ...vNow.hormones,
          cortisol: Math.max(0, Math.round(vNow.hormones.cortisol - 12)),
          serotonin: Math.min(100, Math.round(vNow.hormones.serotonin + 5)),
        },
      } as unknown as Json,
    });
    if (game.content.conditions.has('sparkling-kitchen')) game.addCondition(who, 'sparkling-kitchen', 12);
    game.narrate(
      `Warm soapy water and mindful scrubbing — ${count === 1 ? '1 dish gleams' : `all ${count} dishes gleam`} dry on the rack (5m · -12 stress · Sparkling Kitchen +10% next meal).`,
      'good',
    );
    return {
      ok: true,
      message: `Scrubbed ${count} dish${count === 1 ? '' : 'es'} sparkling clean (${minutes}m · +${hygieneGain} hygiene · -12 stress · +10% next meal).`,
      minutes,
      usedDishwasher: false,
    };
  }
  game.narrate(`Hot soapy water and ten quiet minutes at the sink — all ${count} dish${count === 1 ? '' : 'es'} washed and stacked dry.`, 'info');
  return { ok: true, message: `Washed ${count} dish${count === 1 ? '' : 'es'} by hand (10 min).`, minutes, usedDishwasher: false };
}

/** Persistent per-character grocery list stored cleanly in world flags. */
export function groceryListOf(game: Game, who: Id): Record<string, number> {
  const all = (game.world.flags.groceryList as Record<string, Record<string, number>> | undefined) ?? {};
  return { ...(all[who] ?? {}) };
}

export function addToGroceryList(game: Game, who: Id, items: Record<string, number>): number {
  const valid: Record<string, number> = {};
  for (const [id, raw] of Object.entries(items)) {
    const qty = Math.max(0, Math.floor(raw));
    if (qty > 0 && game.content.items.has(id)) valid[id] = qty;
  }
  const count = Object.keys(valid).length;
  if (count > 0) game.emit('kitchen.grocery-list', { who, items: valid });
  return count;
}

export function addRecipeMissingToGroceryList(game: Game, who: Id, recipe: RecipeDef): { ok: boolean; added: number; message: string } {
  const stock = kitchenStockOf(game, who);
  const missing: Record<string, number> = {};
  for (const [id, need] of Object.entries(recipe.ingredients)) {
    const gap = Math.max(0, need - (stock[id] ?? 0));
    if (gap > 0) missing[id] = gap;
  }
  const added = addToGroceryList(game, who, missing);
  if (!added) return { ok: false, added: 0, message: `You already have all ingredients for ${recipe.label}!` };
  return {
    ok: true,
    added,
    message: `Added ${added} missing ingredient${added === 1 ? '' : 's'} for ${recipe.label} to your Grocery List.`,
  };
}

export function removeFromGroceryList(game: Game, who: Id, itemId: Id): void {
  game.emit('kitchen.grocery-list', { who, remove: [itemId] });
}

export function clearGroceryList(game: Game, who: Id): void {
  game.emit('kitchen.grocery-list', { who, clear: true });
}

/**
 * Unpack one legacy/starter generic "Groceries" bag into real everyday ingredients
 * stored neatly in your Home Pantry (or Pockets), removing any mystery bag confusion.
 */
export function unpackGroceriesBag(game: Game, who: Id): { ok: boolean; items: string[]; message: string } {
  const me = game.char(who);
  const atHome = !!me.homeId && me.location === me.homeId;
  const fridgeId = atHome ? homeContainerId(me.homeId!, 'fridge') : undefined;
  const pantryId = atHome ? homeContainerId(me.homeId!, 'pantry') : undefined;
  const inPantry = pantryId ? containerItemCount(game, pantryId, 'groceries') : 0;
  const inHand = game.has(who, 'groceries');
  if (inPantry + inHand <= 0) return { ok: false, items: [], message: 'No groceries bag to unpack.' };

  if (inPantry > 0 && pantryId) game.emit('storage.adjust', { container: pantryId, item: 'groceries', delta: -1 });
  else game.give(who, 'groceries', -1);

  const stock = kitchenStockOf(game, who);
  const hasBreakfast = (stock['ing.eggs'] ?? 0) > 0 && (stock['ing.oats'] ?? 0) > 0;
  const bundle = hasBreakfast
    ? ['ing.pasta', 'ing.tomatoes', 'ing.olive-oil', 'ing.basil', 'ing.garlic', 'ing.cheddar']
    : ['ing.eggs', 'ing.butter', 'ing.sourdough', 'ing.oats', 'ing.milk', 'ing.honey'];

  const addedLabels: string[] = [];
  for (const id of bundle) {
    const it = game.content.items.get(id);
    if (!it) continue;
    const targetBox = isPerishableItem(id) ? fridgeId : pantryId;
    if (targetBox) {
      game.emit('storage.adjust', { container: targetBox, item: id, delta: 1 });
      if (isPerishableItem(id)) game.emit('food.freshness.set', { container: targetBox, item: id, freshness: 100 });
    } else {
      game.give(who, id, 1);
    }
    addedLabels.push(it.label);
  }
  game.advance(3);
  syncEncumbrance(game, who);

  const msg = `Unpacked your groceries into Fridge & Pantry: ${addedLabels.join(', ')}.`;
  game.narrate(msg, 'info');
  return { ok: true, items: addedLabels, message: msg };
}

/** Reheat one Home-Cooked Leftover portion from Home Fridge, Freezer, Pantry, or Pockets. */
export function reheatLeftover(game: Game, who: Id): { ok: boolean; message: string } {
  const me = game.char(who);
  const atHome = !!me.homeId && me.location === me.homeId;
  const sources: string[] = atHome
    ? [homeContainerId(me.homeId!, 'fridge'), homeContainerId(me.homeId!, 'pantry'), homeContainerId(me.homeId!, 'freezer'), 'person']
    : ['person'];
  let chosen: string | undefined;
  for (const src of sources) {
    const qty = src === 'person' ? game.has(who, 'leftover-meal') : containerItemCount(game, src, 'leftover-meal');
    if (qty > 0) {
      chosen = src;
      break;
    }
  }
  if (!chosen) return { ok: false, message: 'No leftover portions in your fridge or pantry.' };
  const fresh = freshnessOf(game, chosen, 'leftover-meal');
  if (chosen === 'person') game.give(who, 'leftover-meal', -1);
  else game.emit('storage.adjust', { container: chosen, item: 'leftover-meal', delta: -1 });
  game.advance(6);
  if (fresh.state === 'spoiled') {
    triggerSpoiledFoodReaction(game, who, 'leftover meal');
    return { ok: true, message: 'Ugh — those leftovers had turned! Upset stomach.' };
  }
  game.addStats(who, { 'need.food': 46, 'need.fun': 6 });
  const mealProfile = itemNutrients('leftover-meal');
  recordMeal(game, who, mealProfile, 'meal');
  absorbNutrients(game, who, mealProfile, { carbsGrams: itemGlycemicLoad('leftover-meal').carbsGrams });
  game.addCondition(who, 'full', 3);
  game.emit('kitchen.dishes', { place: me.location, delta: 1 });
  if (dirtyDishesAt(game, me.location) >= CLUTTERED_SINK_AT && game.content.conditions.has('cluttered-sink')) {
    game.addCondition(who, 'cluttered-sink', 24);
  }
  game.narrate('Six minutes to reheat a portion of your own leftovers. Just as good the next day.', 'good');
  return { ok: true, message: 'Reheated a home-cooked leftover portion (+46 food).' };
}

export function registerCookingSystem(api: ModApi): void {
  const recipes = api.defineRegistry<RecipeDef>('recipes');
  for (const r of DEFAULT_RECIPES) recipes.add(r);

  // Register 32 specific supermarket ingredients (sold via StorefrontPop & smart shopping at shop:groceries without cluttering quick-Act)
  for (const ing of SUPERMARKET_INGREDIENTS) {
    const readyToEat = READY_TO_EAT_INGREDIENT_IDS.has(ing.id);
    api.item({
      id: ing.id,
      label: ing.label,
      price: ing.price,
      size: ing.size,
      weightKg: ing.weightKg,
      tags: readyToEat
        ? ['ingredient', 'food', 'snack', `aisle:${ing.aisle}`, 'sold:market']
        : ['ingredient', 'food', `aisle:${ing.aisle}`, 'sold:market'],
      description: ing.description,
      minutes: 5,
      effects: { stats: { 'need.food': readyToEat ? 16 : 12 } },
    });
  }

  api.item({
    id: 'leftover-meal',
    label: 'Home-Cooked Leftovers',
    price: 0,
    size: 'small',
    weightKg: 0.45,
    tags: ['food', 'leftover'],
    description: 'A neatly packed home-cooked portion ready to reheat in minutes.',
    minutes: 6,
    effects: { stats: { 'need.food': 46, 'need.fun': 6 } },
  });

  api.condition({
    id: 'home-cooked',
    label: 'Home-Cooked Glow',
    description: 'Warm and energized from a freshly cooked meal.',
    tone: 'good',
    category: 'physical',
    mood: 4,
    gains: { 'need.energy': 1.08 },
    remedyHint: 'Cook Delicious or Chef-Grade recipes at home to keep this warm buff.',
  });

  api.condition({
    id: 'chefs-pride',
    label: "Chef's Pride",
    description: 'Glowing satisfaction from crafting a restaurant-worthy meal with your own hands.',
    tone: 'good',
    category: 'mood',
    mood: 5,
    gains: { 'need.fun': 1.1 },
    remedyHint: 'Cook hands-on at 80+ quality to earn this uplifting boost.',
  });

  api.condition({
    id: 'sparkling-kitchen',
    label: 'Sparkling Kitchen',
    description: 'Spotless sink and drying rack — your next cooked meal gets +10% quality!',
    tone: 'good',
    category: 'environment',
    mood: 2,
    remedyHint: 'Scrub dirty dishes hands-on to keep your kitchen gleaming.',
  });

  api.event<{ who: Id; recipeId: Id }>({
    id: 'kitchen.mastery',
    reduce(world, d) {
      const all = { ...((world.flags.recipeMastery as Record<string, Record<string, number>> | undefined) ?? {}) };
      const mine = { ...(all[d.who] ?? {}) };
      mine[d.recipeId] = Math.min(SIGNATURE_MASTERY_TARGET, (mine[d.recipeId] ?? 0) + 1);
      all[d.who] = mine;
      world.flags.recipeMastery = all;
    },
    describe: () => null,
  });

  api.condition({
    id: 'cluttered-sink',
    label: 'Cluttered Sink',
    description: 'Dirty pans and plates are piling up in the kitchen sink.',
    tone: 'bad',
    category: 'environment',
    mood: -2,
    remedyHint: 'Wash the dirty dishes in your home kitchen (or run your Countertop Dishwasher).',
    remedyTags: ['wash'],
  });

  api.event<{ place: Id; delta?: number; set?: number }>({
    id: 'kitchen.dishes',
    reduce(world, d) {
      const all = { ...((world.flags.kitchenDishes as Record<string, number> | undefined) ?? {}) };
      const cur = all[d.place] ?? 0;
      const next = Math.max(0, d.set !== undefined ? d.set : cur + (d.delta ?? 0));
      if (next === 0) delete all[d.place];
      else all[d.place] = next;
      world.flags.kitchenDishes = all;
    },
    describe: () => null,
  });

  api.event<{ who: Id; recipeId: Id }>({
    id: 'kitchen.learn-recipe',
    reduce(world, d) {
      const all = { ...((world.flags.knownRecipes as Record<string, string[]> | undefined) ?? {}) };
      const list = new Set(all[d.who] ?? []);
      list.add(d.recipeId);
      all[d.who] = [...list];
      world.flags.knownRecipes = all;
    },
    describe: () => null,
  });

  api.event<{ who: Id; items?: Record<string, number>; remove?: Id[]; clear?: boolean }>({
    id: 'kitchen.grocery-list',
    reduce(world, d) {
      const all = { ...((world.flags.groceryList as Record<string, Record<string, number>> | undefined) ?? {}) };
      const next: Record<string, number> = d.clear ? {} : { ...(all[d.who] ?? {}) };
      if (d.items) {
        for (const [id, qty] of Object.entries(d.items)) {
          const v = Math.max(0, Math.floor(qty));
          if (v > 0) next[id] = Math.max(next[id] ?? 0, v);
        }
      }
      if (d.remove) {
        for (const id of d.remove) delete next[id];
      }
      if (Object.keys(next).length === 0) delete all[d.who];
      else all[d.who] = next;
      world.flags.groceryList = all;
    },
    describe: () => null,
  });

  api.action({
    id: 'core-life.wash-dishes',
    label: 'Wash dishes',
    category: 'Home',
    priority: 28,
    visible: (ctx) => ctx.place.tags.includes('kitchen') && owns(ctx.place, ctx.actor.id) && dirtyDishesAt(ctx.game, ctx.place.id) > 0,
    available: () => true,
    minutes: (ctx) => (ownedAppliances(ctx.game, ctx.actor.id, ctx.place.id).has('appliance:dishwasher') ? 2 : 10),
    description: 'Clear dirty dishes from your kitchen sink.',
    perform(ctx) {
      washKitchenDishes(ctx.game, ctx.actor.id, ctx.place.id);
    },
  });

  api.action({
    id: 'core-life.reheat-leftover',
    label: 'Reheat leftovers',
    category: 'Needs',
    priority: 18,
    note: 'Uses 1 leftover portion',
    visible(ctx) {
      if (!ctx.place.tags.includes('kitchen') || !owns(ctx.place, ctx.actor.id)) return false;
      const pantryId = ctx.actor.homeId ? homeContainerId(ctx.actor.homeId, 'pantry') : undefined;
      return (pantryId ? containerItemCount(ctx.game, pantryId, 'leftover-meal') : 0) + ctx.game.has(ctx.actor.id, 'leftover-meal') > 0;
    },
    minutes: 6,
    benefits: () => ({ 'need.food': 46 }),
    perform(ctx) {
      reheatLeftover(ctx.game, ctx.actor.id);
    },
  });
}
