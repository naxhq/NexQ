// Finds `title=` attributes on plain HTML elements in source text. The OS draws those as
// tooltips, outside the window, where hide-from-screen-share cannot reach them. (A `title` prop
// on one of our own components, like <Dialog title="...">, is not an OS tooltip and is not counted.)

export interface TitleHit {
  line: number;
  tag: string;
}

/** Every lowercase-tag element in `source` that has a `title` attribute. */
export function findTitleAttributes(source: string): TitleHit[] {
  const hits: TitleHit[] = [];
  const openTag = /<([a-z][a-zA-Z0-9]*)(?=[\s/>])/g;
  let m: RegExpExecArray | null;
  while ((m = openTag.exec(source))) {
    const tag = m[1];
    let i = m.index + m[0].length;
    let depth = 0; // braces
    let quote: string | null = null;
    let found = false;
    for (; i < source.length; i++) {
      const c = source[i];
      if (quote) {
        if (c === "\\" && quote !== null && depth > 0) i++;
        else if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'" || (c === "`" && depth > 0)) {
        quote = c;
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (depth === 0) {
        if (c === ">") break;
        if (/\s/.test(c) && /^title\s*=/.test(source.slice(i + 1, i + 12))) found = true;
      }
      if (i - m.index > 4000) break; // not a tag
    }
    if (found) hits.push({ line: source.slice(0, m.index).split("\n").length, tag });
    openTag.lastIndex = Math.max(openTag.lastIndex, m.index + m[0].length);
  }
  return hits;
}
