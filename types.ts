import Sortable, {
  type EventType,
  type Group,
  type ScrollSpeed,
  type SortableEvent,
} from 'sortable-dnd';

type Primitive = string | number | boolean | bigint | symbol | null | undefined | Function;

type NextPath<K extends string, V> = V extends Primitive
  ? K
  : V extends readonly (infer U)[]
  ? K | `${K}.${number}` | `${K}.${number}.${KeyPath<U>}`
  : K | `${K}.${KeyPath<V>}`;

export type KeyPath<T> = T extends Primitive
  ? never
  : T extends readonly (infer U)[]
  ? `${number}` | `${number}.${KeyPath<U>}`
  : {
      [K in Extract<keyof T, string>]: NextPath<K, T[K]>;
    }[Extract<keyof T, string>];

export type KeySegment = string | number | symbol;

export type Func = (...args: any[]) => any;

export type SizeType = 'INIT' | 'FIXED' | 'DYNAMIC';

export type Direction = 'FRONT' | 'BEHIND' | 'STATIONARY';

export type MethodNames<T> = {
  [P in keyof T]: NonNullable<T[P]> extends (...args: any[]) => any ? P : never;
}[keyof T];

export interface Cancelable {
  (...args: any[]): void;
  cancel(): void;
}

export interface Range {
  start: number;
  end: number;
  front: number;
  behind: number;
}

export interface ScrollEvent {
  top: boolean;
  bottom: boolean;
  offset: number;
  direction: Direction;
}

export interface VirtualOptions<T> {
  size?: number;
  keeps: number;
  buffer?: number;
  wrapper: HTMLElement;
  scroller: HTMLElement | Document | Window;
  direction?: 'vertical' | 'horizontal';
  uniqueKeys: T[];
  debounceTime?: number;
  throttleTime?: number;
  onScroll: (event: ScrollEvent) => void;
  onUpdate: (range: Range, changed: boolean) => void;
}

export interface DragEvent<T> {
  key: T;
  index: number;
  event: SortableEvent;
}

export interface DropEvent<T> {
  key: T;
  event: SortableEvent;
  changed: boolean;
  oldIndex: number;
  newIndex: number;
}

export interface SortableOptions<T> {
  delay?: number;
  group?: string | Group;
  handle?: string | ((event: EventType) => boolean);
  lockAxis?: 'x' | 'y';
  disabled?: boolean;
  sortable?: boolean;
  draggable?: string;
  animation?: number;
  autoScroll?: boolean;
  scrollSpeed?: ScrollSpeed;
  appendToBody?: boolean;
  ghostContainer?: HTMLElement | ((sortable: Sortable) => HTMLElement);
  scrollThreshold?: number;
  delayOnTouchOnly?: boolean;
  dropOnAnimationEnd?: boolean;
  ghostClass?: string;
  ghostStyle?: Partial<CSSStyleDeclaration>;
  chosenClass?: string;
  placeholderClass?: string;
  onDrag?: (event: DragEvent<T>) => void;
  onDrop?: (event: DropEvent<T>) => void;
}

export type CoreOptions<T> = SortableOptions<T> & VirtualOptions<T>;
