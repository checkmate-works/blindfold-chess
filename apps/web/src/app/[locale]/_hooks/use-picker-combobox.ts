'use client';

import { useCombobox } from 'downshift';

type Options<T extends { label: string }> = {
  items: T[];
  /** Mirrors the typed query, for the caller's filtering. */
  onQueryChange: (query: string) => void;
  /** An item picked by Enter or a click. */
  onPick: (item: T) => void;
  /**
   * The menu after a pick: `'close'` for a picker that adds several items
   * from one field (the tag picker; typing again reopens it), `'open'` for
   * one whose pick replaces the list underneath (the chunk picker).
   */
  menuAfterPick: 'close' | 'open';
};

/**
 * The downshift combobox behind the search-and-pick fields (`TagPicker`,
 * `ChunkPicker`): the input clears after every pick, nothing stays selected,
 * and the workarounds below keep typing and focus working on iOS.
 */
export function usePickerCombobox<T extends { label: string }>({
  items,
  onQueryChange,
  onPick,
  menuAfterPick,
}: Options<T>) {
  return useCombobox<T>({
    items,
    // Downshift owns the input's text; the caller's query is only a mirror
    // for filtering. Passing it back as a controlled `inputValue` prop breaks
    // typing on iOS: downshift fires its change callbacks from an effect, so
    // the render right after each keystroke still carries the previous text,
    // and React writes that stale value into the DOM input. WebKit's
    // predictive-text / composition session is then out of sync with the
    // field, which shows up as doubled characters and a dead Backspace.
    onInputValueChange: ({ inputValue: nextInput }) => onQueryChange(nextInput ?? ''),
    selectedItem: null,
    defaultHighlightedIndex: 0,
    itemToString: (item) => (item ? item.label : ''),
    stateReducer: (state, { changes, type }) => {
      switch (type) {
        case useCombobox.stateChangeTypes.InputKeyDownEnter:
        case useCombobox.stateChangeTypes.ItemClick:
          return {
            ...changes,
            isOpen: menuAfterPick === 'open',
            highlightedIndex: 0,
            inputValue: '',
          };
        // On a blur that is not a mouse press outside (Tab, the iOS
        // keyboard's Done or next-field arrows) and on Alt+ArrowUp,
        // downshift "selects" the highlighted item, which with
        // `selectedItem` pinned to null only writes its label into the
        // field: the text would read "Fork" with no tag added. Keep what
        // the user typed instead.
        case useCombobox.stateChangeTypes.InputBlur:
        case useCombobox.stateChangeTypes.InputKeyDownArrowUp:
          return { ...changes, inputValue: state.inputValue };
        // Downshift's default InputClick action toggles isOpen, which
        // collides with the fields' onFocus → openMenu() flow: focus opens
        // the menu, then the click that caused the focus immediately
        // toggles it closed. Override to always open instead — clicks
        // outside the input still close the menu via the standard
        // outside-click handler.
        case useCombobox.stateChangeTypes.InputClick:
          return { ...changes, isOpen: true };
        default:
          return changes;
      }
    },
    onStateChange: ({ type, selectedItem }) => {
      switch (type) {
        case useCombobox.stateChangeTypes.InputKeyDownEnter:
        case useCombobox.stateChangeTypes.ItemClick:
          if (selectedItem) onPick(selectedItem);
          break;
        default:
          break;
      }
    },
  });
}
