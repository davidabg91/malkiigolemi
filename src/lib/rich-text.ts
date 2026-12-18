/**
 * Descriptions pasted from a chat or a post carry its marks: "\!" for "!", "**bold**", "- " for a list, spare
 * empty lines.
 * Returns the text without them, as pieces, so that what was bold is drawn bold.
 */
export function descriptionParts(text: string): { text: string; bold: boolean }[] {
  const clean = text
    .replace(/\\([!-/:-@[-`{-~])/g, "$1")
    .replace(/[ \t]+$/gm, "")
    .replace(/^[-*] +/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return clean
    .split("**")
    .map((part, i) => ({ text: part, bold: i % 2 === 1 }))
    .filter((part) => part.text);
}

/** Whether a description takes more than about ten lines on a phone. */
export const isLongText = (text: string) => text.split("\n").reduce((lines, line) => lines + Math.max(1, Math.ceil(line.length / 42)), 0) > 11;
