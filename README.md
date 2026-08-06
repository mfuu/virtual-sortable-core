# Virtual Sortable Core

It combines a highly optimized virtual scrolling engine with drag-and-drop sortable lists, maintaining state, measuring dynamic items, and compensating for scroll offsets in highly uneven item list layouts.

## Architecture Overview

The core module consists of two main pillars:

1. **`Virtual`**: The virtual scrolling calculation engine. It monitors scroll events, dynamically measures DOM element heights, maintains a pool of rendered indices (`range`), calculates the virtual padding spaces (`front` and `behind` offsets), and manages scrolling anchoring compensations.
2. **`CoreService`**: The orchestrator wrapper that binds the `Virtual` scrolling engine with the drag-and-drop `Sortable` engine. It handles drag events, tracks item insertions and removals, and ensures smooth drag-and-drop across virtualized lists.

```txt
                  ┌──────────────────────┐
                  │     CoreService      │ (Main Orchestrator)
                  └──────────┬───────────┘
                             │
              ┌──────────────┴──────────────┐
              ▼                             ▼
   ┌──────────────────────┐      ┌──────────────────────┐
   │       Virtual        │      │       Sortable       │ (sortable-dnd)
   │  (Virtual Scrolling) │      │   (Drag & Drop)      │
   └──────────────────────┘      └──────────────────────┘
```

## Features & Highly Optimized Algorithms

### 1. $O(1)$ Constant-Time Running Average (`updateAverageSize`)

In virtual lists with highly uneven item heights, the average height is continuously calculated to estimate the size of unrendered elements.

* **Traditional Approach ($O(N)$)**: Summing up all measured element sizes by converting the Map to an array `[...sizes.values()].reduce()` scales linearly with the number of measured elements, introducing severe garbage collection (GC) and CPU pauses at 100k+ data volumes.
* **Our Optimization ($O(1)$)**: We maintain an incremental running total (`totalMeasuredSize`) and item count on the fly. Whenever an item's size is recorded or updated, the running total is adjusted in $O(1)$ time. This eliminates heap allocations and Map iterations entirely.

### 2. $O(\text{keeps})$ Upward Scrolling Anchor Compensation (`correctOffset`)

When scrolling upwards, newly rendered items above the viewport are measured for the first time. If their actual heights differ from the estimated average size, the list layout shifts, causing the screen to jump or flicker.

* **Traditional Approach ($O(N)$)**: Summing the absolute top offset of an anchor item from the start of the list is slow and causes major positioning jumps when the average size changes slightly (multiplying small fluctuations by huge indices).
* **Our Optimization ($O(\text{keeps})$)**: We track the exact mathematical difference between the actual and estimated heights of **only the newly rendered elements** during that single scroll step. Since the number of elements rendered in one scroll tick is at most `keeps` (usually ~30), this takes less than a microsecond, maintains absolute mathematical accuracy, and guarantees perfect scrolling stability on lists of any size.

### 3. Direction-Locked Batch Size Updates

To prevent micro-jitters on scrollbars, the running average height is updated in batches (every `keeps` measured elements) and is strictly **locked during upward scrolling (`direction === 'FRONT'`)**.

* When scrolling down, elements above the viewport are fully measured. Modifying the average height only affects unseen placeholder items below the viewport, shifting the scrollbar slider slightly while keeping the visible screen elements completely undisturbed.

## Configuration Options

When instantiating `CoreService`, you pass an `options` configuration object containing both Virtual and Drag-and-Drop options:

```typescript
interface Options<T> {
  // === Virtual Scroll Options ===
  size?: number;                      // Estimated/Default item size (height/width)
  keeps: number;                      // Number of items to keep rendered in the viewport
  buffer?: number;                    // Buffer of items to render above/below the viewport (defaults to keeps / 3)
  wrapper: HTMLElement;               // The scroll container wrapper element
  scroller: HTMLElement | Document | Window; // The element that listens to scroll events
  direction?: 'vertical' | 'horizontal'; // Layout scrolling direction
  uniqueKeys: T[];                    // List of unique item data-keys
  debounceTime?: number;              // Scroll event debounce timeout
  throttleTime?: number;              // Scroll event throttle timeout

  // === Drag-and-Drop Options ===
  delay?: number;                     // Drag delay time (ms)
  group?: string | Group;             // Drag group for sorting across lists
  handle?: string | Function;         // Drag handle selector
  lockAxis?: 'x' | 'y';               // Lock drag movement axis
  disabled?: boolean;                 // Disable sorting
  sortable?: boolean;                 // Enable sorting
  draggable?: string;                 // Draggable item selector
  animation?: number;                 // Sort swap animation speed (ms)
  autoScroll?: boolean;               // Enable auto scroll during drag near edges
  scrollSpeed?: ScrollSpeed;          // Auto scroll speed config
  appendToBody?: boolean;             // Clone drag element to document.body
  scrollThreshold?: number;           // Auto scroll boundary threshold
  delayOnTouchOnly?: boolean;         // Apply delay to touch events only
  dropOnAnimationEnd?: boolean;       // Trigger drop only after sorting animations finish
  ghostClass?: string;                // CSS class applied to the dragging ghost element
  ghostStyle?: Partial<CSSStyleDeclaration>; // CSS style applied to the dragging ghost element
  chosenClass?: string;               // CSS class applied to the chosen item
  placeholderClass?: string;          // CSS class applied to the drop placeholder

  // === Event Callbacks ===
  onDrag?: (event: DragEvent<T>) => void; // Triggered when drag starts
  onDrop?: (event: DropEvent<T>) => void; // Triggered when drop ends and list sorting completes
  onScroll?: (event: ScrollEvent) => void; // Triggered on scroller scrolling
  onUpdate?: (range: Range, changed: boolean) => void; // Triggered when rendered range changes
}
```

## Core API & Methods

### `CoreService` Class

* **`constructor(el: HTMLElement, options: Options<T>)`**: Initializes the virtual sorting instance.
* **`destroy()`**: Destroys the sortable engine and removes all scroll event listeners to prevent memory leaks.
* **`option<K extends keyof Options<T>>(key: K, value: Options<T>[K])`**: Sets or updates an option dynamically.
* **`dispatchVirtualEvent<K>(method: K, ...args: any[])`**: Dynamically calls a public method of the underlying `Virtual` engine safely with full type-safety checks.

### `Virtual` Class Methods (accessed via `dispatchVirtualEvent`)

* **`getSize(key: T): number`**: Gets the measured size of a specific item key (or the fallback default/average size).
* **`getOffset(): number`**: Returns the current scroll offset.
* **`getScrollSize(): number`**: Returns the total scrollable height/width of the scroller.
* **`getClientSize(): number`**: Returns the viewport client height/width.
* **`scrollToOffset(offset: number)`**: Scrolls the viewport directly to the specified scroll offset.
* **`scrollToIndex(index: number, align?: 'top' | 'bottom' | 'auto')`**: Scrolls the list to place the target index in position.
* **`scrollToBottom()`**: Scrolls the scroller all the way to the bottom.
* **`isReachedBottom(): boolean`**: Returns true if the scroll viewport has reached the bottom.
* **`updateRange(range?: Range)`**: Updates and recalibrates the visible rendering range manually.
* **`updateItemSize(key: T, size: number)`**: Records or updates the measured height/width of a specific item.
* **`correctOffset()`**: Performs the $O(\text{keeps})$ layout offset compensation to prevent screen jumps after render cycles.

## Core Lifecycle State Flow

1. **Instantiation**: `CoreService` creates a new `Virtual` scroll instance and a new `Sortable` instance.
2. **Scroll / Render Loop**:
   * Scroller scrolls $\rightarrow$ `Virtual` computes the visible item indices $\rightarrow$ `onUpdate(range)` triggers.
   * Host framework (e.g. React) re-renders elements based on `range`.
   * Newly mounted elements notify size changes $\rightarrow$ `updateItemSize` updates the incremental total size $\rightarrow$ `correctOffset` corrects scroll position in the layout phase before painting.
3. **Sorting**:
   * Item dragged $\rightarrow$ `onDrag` stores sorting indexes.
   * Range updates dynamically during drag if sorting shifts visible boundaries.
   * Item dropped $\rightarrow$ `onDrop` calculates the new index, modifies data arrays, and resets sorting states.
