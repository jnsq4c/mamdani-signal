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
        <strong key={index} className="font-bold text-[#111315]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={index}
          className="mono-code rounded-sm bg-[#F0EFEA] px-1 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-[#111315]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={index} className="italic text-[#42464D]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}
