import type { ReactNode } from 'react';

/**
 * Renders lightweight inline Markdown (**bold**, `code`, *italic*) cleanly into
 * semantic JSX so raw Markdown delimiters never leak into user-facing civic copy.
 */
export function renderInlineTokens(text: string): ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-[#141926]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <span
          key={index}
          className="tabular-nums-strict bg-[#EFECE3] px-1.5 py-0.5 font-medium text-[#141926]"
        >
          {part.slice(1, -1)}
        </span>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={index} className="italic text-[#3E485C]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}
