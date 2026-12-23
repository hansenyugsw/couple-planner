export type Person = 'a' | 'b';
export type Owner = Person | 'both';
export type Who = Owner | 'pet'; // only to-dos can be for the pet
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';

export type EventRepeat = Exclude<Repeat, 'none'> | 'yearly';

// date is the first day. The rest is only set on repeating events, and null means the same as missing:
// every: 2 with weekly is every other week. until: last day it may fall on. skip: days left out of the series.
export interface CalEvent {
  id: string; title: string; date: string; time: string; owner: Owner; apple?: AppleInfo;
  repeat?: EventRepeat | null; every?: number | null; until?: string | null; skip?: string[] | null;
  gone?: boolean;
}
// gone: brought in from Apple Calendar, then deleted here. It is kept, hidden, so pasting again doesn't bring it back.
// Set on events that live in the connected Apple calendar. These are never stored in Firestore.
export interface AppleInfo { href: string; etag: string; date: string; time: string; pending: boolean; locked?: 'repeats' | 'invite' }
// pet: for the pet. owner is then 'both', so a phone on an older version shows it as Both instead of failing.
export interface Todo { id: string; title: string; owner: Owner; pet?: boolean; due: string; repeat: Repeat; done: boolean }
// by/at: who added it and when. boughtBy/boughtAt: who bought it and when; empty until it is checked off.
export interface ShopItem {
  id: string; name: string; store: string; by: Person; done: boolean; at: number;
  boughtBy?: Person | null; boughtAt?: number | null;
}
// name is empty when only a cuisine or how is chosen. cuisine: missing means go by the dish, '' means deliberately none.
// how: cooked at home, or takeout or delivery. Missing or '' when they haven't said.
export interface Meal { id: string; date: string; name: string; cuisine?: string; how?: MealHow | '' }
export type MealHow = 'cooked' | 'takeout';
export interface Expense { id: string; what: string; amount: number; cat: string; by: Person; shared: boolean; date: string }
export interface Note { id: string; title: string; body: string; at: number }
export interface Activity { id: string; by: Person; text: string; at: number }
// helper: address of the Apple Calendar helper. stores: shops the couple added themselves.
// hiddenStores: ready-made shops they removed.
// cuisines: the ones they cook, for random picks. There are no built-in ones, on purpose.
// pet: the pet's name, if there is one to give to-dos to.
// colors: who has which color. Missing means the usual ones.
// They sit inside names because that is the only household field the published Firestore rules let members change.
export interface Meta { names: { a: string; b: string; helper?: string; stores?: string[]; hiddenStores?: string[]; cuisines?: string[]; pet?: string; colors?: Partial<Colors> } }
export type Color = 'orange' | 'blue' | 'aqua' | 'yellow' | 'black';
export type Colors = Record<Who, Color>;
export type SharedList = 'stores' | 'hiddenStores' | 'cuisines';

export interface Collections {
  events: CalEvent; todos: Todo; shop: ShopItem; meals: Meal; expenses: Expense; notes: Note; activity: Activity;
}
export type ColName = keyof Collections;
