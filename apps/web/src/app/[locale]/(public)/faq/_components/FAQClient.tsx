'use client';

import { useEffect, useState } from 'react';

import { FaChevronDown } from 'react-icons/fa';

import type { FAQItem } from '../_lib/types';

type Props = {
  items: FAQItem[];
};

export function FAQClient({ items }: Props) {
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());

  // Auto-expand and scroll to the item matching the URL hash
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash && items.some((item) => item.id === hash)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setExpandedItems(new Set([hash]));
      // Defer scroll to allow the DOM to render the expanded content
      requestAnimationFrame(() => {
        const el = document.getElementById(hash);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, [items]);

  const toggleItem = (id: string) => {
    setExpandedItems((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  };

  return (
    <div className="space-y-4">
      {items.map((item) => {
        const isExpanded = expandedItems.has(item.id);

        return (
          <div
            key={item.id}
            id={item.id}
            className="bg-card rounded-md border border-border overflow-hidden"
          >
            <button
              onClick={() => toggleItem(item.id)}
              className="w-full px-6 py-4 text-left hover:bg-muted/50 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-inset"
              aria-expanded={isExpanded}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-medium text-foreground pr-4">{item.question}</h2>
                <FaChevronDown
                  className={`w-5 h-5 text-muted-foreground transform transition-transform duration-200 ${
                    isExpanded ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </button>

            <div
              className={`px-6 pb-4 text-muted-foreground transition-all duration-200 ${
                isExpanded ? 'block' : 'hidden'
              }`}
            >
              <div className="pt-2">{item.answer}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
