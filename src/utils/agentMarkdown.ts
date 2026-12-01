import { commonmarkLanguage } from "@codemirror/lang-markdown";

import type { AgentHeading, AgentSectionEdit } from "../types/agent";
import { splitMarkdownPrefix } from "./markdownFrontMatter";
import { normalizeMarkdownHeadingText } from "./text";

type Section = { heading: AgentHeading; bodyStart: number; bodyEnd: number };

export function markdownSections(markdown: string): Section[] {
    const { prefix, body } = splitMarkdownPrefix(markdown);
    const sections: Section[] = [];
    const cursor = commonmarkLanguage.parser.parse(body).cursor();
    if (!cursor.firstChild()) return sections;

    do {
        const match = /^(ATXHeading|SetextHeading)([1-6])$/u.exec(cursor.name);
        if (!match) continue;
        const source = body.slice(cursor.from, cursor.to);
        const title =
            match[1] === "ATXHeading"
                ? source.replace(/^#{1,6}(?=[\s]|$)/u, "")
                : source.slice(0, source.lastIndexOf("\n")).replace(/\s*\r?\n/g, " ");
        const id = prefix.length + body.lastIndexOf("\n", cursor.from - 1) + 1;
        const lineEnd = body.indexOf("\n", cursor.to);
        const previous = sections[sections.length - 1];
        if (previous) previous.bodyEnd = id;
        sections.push({
            heading: {
                id,
                level: Number(match[2]),
                text: normalizeMarkdownHeadingText(title),
            },
            bodyStart: lineEnd < 0 ? markdown.length : prefix.length + lineEnd + 1,
            bodyEnd: markdown.length,
        });
    } while (cursor.nextSibling());
    return sections;
}

export function sectionById(sections: Section[], sectionId: number) {
    const section = sections.find(({ heading }) => heading.id === sectionId);
    if (!section) throw { code: "SECTION_NOT_FOUND" };
    return section;
}

const MAX_EDIT_LENGTH = 64 * 1024;

export function prepareSectionEdit(
    markdown: string,
    sectionId: number,
    edit: AgentSectionEdit,
) {
    const sections = markdownSections(markdown);
    const { heading, bodyStart, bodyEnd } = sectionById(sections, sectionId);
    const body = markdown.slice(bodyStart, bodyEnd);
    const newline = markdown.match(/\r?\n/u)?.[0] ?? "\n";
    let from: number;
    let to: number;
    let before: string;
    let after: string;

    if (edit.operation === "replace") {
        if (edit.oldText.length + edit.newText.length > MAX_EDIT_LENGTH)
            throw { code: "REQUEST_TOO_LARGE" };
        const offset = body.indexOf(edit.oldText);
        if (
            !edit.oldText.trim() ||
            offset < 0 ||
            body.indexOf(edit.oldText, offset + 1) >= 0
        )
            throw { code: "INVALID_SECTION_PATCH" };
        from = bodyStart + offset;
        before = edit.oldText;
        after = edit.newText.replace(/\r?\n/gu, newline);
        to = from + before.length;
    } else {
        if (edit.content.length > MAX_EDIT_LENGTH) throw { code: "REQUEST_TOO_LARGE" };
        const content = edit.content.replace(/^(?:[ \t]*\r?\n)+|(?:\r?\n[ \t]*)+$/gu, "");
        if (!content.trim()) throw { code: "INVALID_SECTION_PATCH" };
        from = to = bodyEnd;
        before = "";
        const prefix = markdown.slice(0, from);
        const separator = /\n[ \t]*\r?\n$/u.test(prefix)
            ? ""
            : prefix.endsWith("\n")
              ? newline
              : newline + newline;
        const suffix =
            from < markdown.length
                ? newline + newline
                : prefix.endsWith("\n")
                  ? newline
                  : "";
        after = separator + content.replace(/\r?\n/gu, newline) + suffix;
    }

    if (before === after) throw { code: "INVALID_SECTION_PATCH" };
    const next = markdown.slice(0, from) + after + markdown.slice(to);
    const nextHeadings = new Map(
        markdownSections(next).map(({ heading }) => [heading.id, heading.level]),
    );
    const delta = after.length - before.length;
    // A block delimiter introduced by an edit can hide the next heading without changing its bytes.
    if (
        sections.some(({ heading: original }) => {
            const nextId =
                original.id >= bodyEnd && original.id !== sectionId
                    ? original.id + delta
                    : original.id;
            return nextHeadings.get(nextId) !== original.level;
        })
    )
        throw { code: "INVALID_SECTION_PATCH" };

    return { heading, from, to, before, after };
}
