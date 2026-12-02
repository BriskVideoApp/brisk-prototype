import type { ScriptRow, ScriptTextField, ScriptTextMark, ScriptTextRange } from "./script";

export function scriptTextMarksKey(field: ScriptTextField) {
  return field === "words" ? "textMarks" : "visualTextMarks";
}

export function updateScriptRowText(row: ScriptRow, field: ScriptTextField, text: string): ScriptRow {
  if (row[field] === text) return row;
  const key = scriptTextMarksKey(field);
  const marks = row[key];
  return marks?.length
    ? { ...row, [field]: text, [key]: rebaseTextMarks(row[field], text, marks) }
    : { ...row, [field]: text };
}

export function linkScriptText(marks: ScriptTextMark[] | undefined, range: ScriptTextRange, href: string): ScriptTextMark[] {
  const existing = (marks ?? []).flatMap((mark): ScriptTextMark[] => {
    if (mark.type !== "link" || mark.end <= range.start || mark.start >= range.end) return [mark];
    const remaining: ScriptTextMark[] = [];
    if (mark.start < range.start) remaining.push({ ...mark, end: range.start });
    if (mark.end > range.end) remaining.push({ ...mark, start: range.end });
    return remaining;
  });
  return [...existing, { ...range, type: "link", href }];
}

export function normaliseBoldTextMarks(marks: ScriptTextMark[] | undefined, textLength: number) {
  const sortedMarks = (marks ?? [])
    .filter(mark => mark.type === "bold")
    .map((mark) => ({
      ...mark,
      start: Math.max(0, Math.min(mark.start, textLength)),
      end: Math.max(0, Math.min(mark.end, textLength)),
    }))
    .filter((mark) => mark.end > mark.start)
    .sort((first, second) => first.start - second.start);

  return sortedMarks.reduce<ScriptTextMark[]>((mergedMarks, mark) => {
    const previousMark = mergedMarks[mergedMarks.length - 1];

    if (previousMark && mark.start <= previousMark.end) {
      previousMark.end = Math.max(previousMark.end, mark.end);
      return mergedMarks;
    }

    return [...mergedMarks, { ...mark }];
  }, []);
}

export function toggleBoldTextMark(marks: ScriptTextMark[] | undefined, { start, end }: ScriptTextRange) {
  const links = (marks ?? []).filter(mark => mark.type === "link");
  const normalisedMarks = normaliseBoldTextMarks(marks, Number.POSITIVE_INFINITY);
  const selectionIsBold = normalisedMarks.some((mark) => mark.start <= start && mark.end >= end);

  if (!selectionIsBold) {
    return [...links, ...normaliseBoldTextMarks([...normalisedMarks, { type: "bold", start, end }], Number.POSITIVE_INFINITY)];
  }

  return [...links, ...normalisedMarks.flatMap((mark): ScriptTextMark[] => {
    if (mark.end <= start || mark.start >= end) {
      return [mark];
    }

    const remainingMarks: ScriptTextMark[] = [];

    if (mark.start < start) {
      remainingMarks.push({ ...mark, end: start });
    }

    if (mark.end > end) {
      remainingMarks.push({ ...mark, start: end });
    }

    return remainingMarks;
  })];
}

function rebaseTextMarks(
  previousText: string,
  nextText: string,
  marks: ScriptTextMark[] | undefined,
) {
  if (!marks?.length || previousText === nextText) {
    return marks;
  }

  let editStart = 0;
  const sharedPrefixLength = Math.min(previousText.length, nextText.length);

  while (editStart < sharedPrefixLength && previousText[editStart] === nextText[editStart]) {
    editStart += 1;
  }

  let previousEditEnd = previousText.length;
  let nextEditEnd = nextText.length;

  while (
    previousEditEnd > editStart
    && nextEditEnd > editStart
    && previousText[previousEditEnd - 1] === nextText[nextEditEnd - 1]
  ) {
    previousEditEnd -= 1;
    nextEditEnd -= 1;
  }

  const characterDelta = (nextEditEnd - editStart) - (previousEditEnd - editStart);
  const rebasedMarks = marks.flatMap((mark): ScriptTextMark[] => {
    if (mark.end <= editStart) {
      return [mark];
    }

    if (mark.start >= previousEditEnd) {
      return [{ ...mark, start: mark.start + characterDelta, end: mark.end + characterDelta }];
    }

    const nextMark = {
      ...mark,
      start: Math.min(mark.start, editStart),
      end: Math.max(editStart, mark.end + characterDelta),
    };

    return nextMark.end > nextMark.start ? [nextMark] : [];
  });

  return [...rebasedMarks.filter(mark => mark.type === "link"), ...normaliseBoldTextMarks(rebasedMarks, nextText.length)];
}
