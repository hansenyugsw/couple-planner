import type { Meal } from './types';

// What a few common dinners count as, so a random cuisine doesn't land next to the same thing.
const OF_DISH: Record<string, string> = {
  'Chicken stir-fry': 'Chinese', 'Pasta primavera': 'Italian', 'Tacos': 'Mexican', 'Homemade pizza': 'Italian', 'Chili': 'American'
};

export const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const cuisineOfDish = (dish: string) => OF_DISH[dish] || '';
export const cuisineOf = (m?: Meal) => (m ? m.cuisine ?? cuisineOfDish(m.name) : '');
const HOW_TITLE = { cooked: 'Cooking at home', takeout: 'Takeout night' };
export const mealTitle = (m?: Meal) => (m ? m.name || (m.cuisine ? `${m.cuisine} night` : m.how ? HOW_TITLE[m.how] : '') : '');

// Any cuisine except the ones to avoid; '' when none is left.
export function randomCuisine(list: string[], avoid: string[]) {
  const ok = list.filter((c) => !avoid.some((x) => same(x, c)));
  return ok.length ? ok[Math.floor(Math.random() * ok.length)] : '';
}
