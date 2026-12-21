export type Person = 'a' | 'b';
export type Owner = Person | 'both';
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';

export interface CalEvent { id: string; title: string; date: string; time: string; owner: Owner }
export interface Todo { id: string; title: string; owner: Owner; due: string; repeat: Repeat; done: boolean }
export interface ShopItem { id: string; name: string; store: string; by: Person; done: boolean; at: number }
export interface Meal { id: string; date: string; name: string; cook: Owner | '' }
export interface Expense { id: string; what: string; amount: number; cat: string; by: Person; shared: boolean; date: string }
export interface Note { id: string; title: string; body: string; at: number }
export interface Activity { id: string; by: Person; text: string; at: number }
export interface Meta { names: { a: string; b: string } }

export interface Collections {
  events: CalEvent; todos: Todo; shop: ShopItem; meals: Meal; expenses: Expense; notes: Note; activity: Activity;
}
export type ColName = keyof Collections;
