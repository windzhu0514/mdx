export type ReleaseNoteInline =
    | { type: "text"; text: string }
    | { type: "code"; text: string }
    | { type: "strong"; text: string }
    | { type: "em"; text: string }
    | { type: "link"; text: string; href: string };

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type ReleaseNoteBlock =
    | { type: "heading"; level: HeadingLevel; inlines: ReleaseNoteInline[] }
    | { type: "paragraph"; lines: ReleaseNoteInline[][] }
    | { type: "list"; ordered: boolean; items: ReleaseNoteInline[][] }
    | { type: "code"; language: string; text: string }
    | { type: "blockquote"; lines: ReleaseNoteInline[][] }
    | { type: "rule" };

const FENCE_OPEN_RE = /^\s*(`{3,}|~{3,})\s*([^\s`~]*)\s*$/;
const RULE_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const HEADING_RE = /^\s*(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/;
const BLOCKQUOTE_RE = /^\s*>\s?(.*)$/;
const UNORDERED_LIST_RE = /^\s*[-*+]\s+(.+)$/;
const ORDERED_LIST_RE = /^\s*\d+[.)]\s+(.+)$/;
const INDENTED_CONTINUATION_RE = /^(?: {2,}|\t)(.+)$/;

const INLINE_PATTERN =
    /`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*\*(?=\S)([^*\n]+?)(?<=\S)\*\*|(?<!\*)\*(?!\*)(?=\S)([^*\n]+?)(?<=\S)\*(?!\*)/g;

/** Parse inline Markdown spans (code, http/https links, bold, italic) safely as data tokens. */
export function parseReleaseNoteInline(text: string): ReleaseNoteInline[] {
    if (!text) return [];
    const tokens: ReleaseNoteInline[] = [];
    let cursor = 0;

    INLINE_PATTERN.lastIndex = 0;
    for (
        let match = INLINE_PATTERN.exec(text);
        match !== null;
        match = INLINE_PATTERN.exec(text)
    ) {
        if (match.index > cursor) {
            tokens.push({ type: "text", text: text.slice(cursor, match.index) });
        }

        if (match[1] !== undefined) {
            tokens.push({ type: "code", text: match[1] });
        } else if (match[2] !== undefined && match[3] !== undefined) {
            tokens.push({ type: "link", text: match[2], href: match[3] });
        } else if (match[4] !== undefined) {
            tokens.push({ type: "strong", text: match[4] });
        } else if (match[5] !== undefined) {
            tokens.push({ type: "em", text: match[5] });
        }

        cursor = match.index + match[0].length;
    }

    if (cursor < text.length) {
        tokens.push({ type: "text", text: text.slice(cursor) });
    }

    return tokens;
}

function isBlockStart(line: string): boolean {
    return (
        FENCE_OPEN_RE.test(line) ||
        RULE_RE.test(line) ||
        HEADING_RE.test(line) ||
        BLOCKQUOTE_RE.test(line) ||
        UNORDERED_LIST_RE.test(line) ||
        ORDERED_LIST_RE.test(line)
    );
}

function parseListItem(line: string): { ordered: boolean; text: string } | null {
    const unordered = UNORDERED_LIST_RE.exec(line);
    if (unordered) return { ordered: false, text: unordered[1] };
    const ordered = ORDERED_LIST_RE.exec(line);
    if (ordered) return { ordered: true, text: ordered[1] };
    return null;
}

/** Parse GitHub release-note Markdown into structured blocks without HTML evaluation. */
export function parseReleaseNotes(markdown: string): ReleaseNoteBlock[] {
    const normalized = markdown.replace(/\r\n?/g, "\n");
    if (!normalized.trim()) return [];

    const lines = normalized.split("\n");
    const blocks: ReleaseNoteBlock[] = [];
    let index = 0;

    while (index < lines.length) {
        const line = lines[index];

        if (!line.trim()) {
            index += 1;
            continue;
        }

        const fenceMatch = FENCE_OPEN_RE.exec(line);
        if (fenceMatch) {
            const fenceChar = fenceMatch[1][0];
            const fenceLength = fenceMatch[1].length;
            const language = fenceMatch[2] ?? "";
            const closeFenceRe = new RegExp(`^\\s*${fenceChar}{${fenceLength},}\\s*$`);
            const codeLines: string[] = [];
            index += 1;

            while (index < lines.length && !closeFenceRe.test(lines[index])) {
                codeLines.push(lines[index]);
                index += 1;
            }
            if (index < lines.length) {
                index += 1;
            }

            blocks.push({ type: "code", language, text: codeLines.join("\n") });
            continue;
        }

        if (RULE_RE.test(line)) {
            blocks.push({ type: "rule" });
            index += 1;
            continue;
        }

        const headingMatch = HEADING_RE.exec(line);
        if (headingMatch) {
            const level = headingMatch[1].length as HeadingLevel;
            blocks.push({
                type: "heading",
                level,
                inlines: parseReleaseNoteInline(headingMatch[2].trim()),
            });
            index += 1;
            continue;
        }

        if (BLOCKQUOTE_RE.test(line)) {
            const quoteLines: ReleaseNoteInline[][] = [];
            while (index < lines.length) {
                const quoteMatch = BLOCKQUOTE_RE.exec(lines[index]);
                if (!quoteMatch) break;
                const inner = quoteMatch[1].trim();
                if (inner) {
                    quoteLines.push(parseReleaseNoteInline(inner));
                }
                index += 1;
            }
            if (quoteLines.length > 0) {
                blocks.push({ type: "blockquote", lines: quoteLines });
            }
            continue;
        }

        const firstListItem = parseListItem(line);
        if (firstListItem) {
            const ordered = firstListItem.ordered;
            const rawItems: string[] = [];

            while (index < lines.length) {
                const itemMatch = parseListItem(lines[index]);
                if (!itemMatch || itemMatch.ordered !== ordered) break;

                let itemText = itemMatch.text.trim();
                index += 1;

                while (index < lines.length) {
                    const nextLine = lines[index];
                    if (!nextLine.trim() || isBlockStart(nextLine)) break;
                    const contMatch = INDENTED_CONTINUATION_RE.exec(nextLine);
                    if (!contMatch) break;
                    itemText = `${itemText} ${contMatch[1].trim()}`;
                    index += 1;
                }

                rawItems.push(itemText);
            }

            blocks.push({
                type: "list",
                ordered,
                items: rawItems.map(parseReleaseNoteInline),
            });
            continue;
        }

        const paragraphLines: ReleaseNoteInline[][] = [];
        while (index < lines.length) {
            const current = lines[index];
            if (!current.trim() || isBlockStart(current)) break;
            paragraphLines.push(parseReleaseNoteInline(current.trim()));
            index += 1;
        }

        if (paragraphLines.length > 0) {
            blocks.push({ type: "paragraph", lines: paragraphLines });
        }
    }

    return blocks;
}
