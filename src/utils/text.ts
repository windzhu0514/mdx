import { t } from "../i18n";
import { splitMarkdownPrefix } from "./markdownFrontMatter";

export const UNNAMED_DOCUMENT_NAME = t("未命名文档", "Untitled document");

export function documentNameFromPath(path: string | null | undefined): string {
    const fileName = path?.split(/[\\/]/u).pop()?.trim() ?? "";
    const documentName = fileName.replace(/\.mdx$/iu, "").trim();
    return documentName || UNNAMED_DOCUMENT_NAME;
}

export function countNonWhitespaceCharacters(value: string) {
    let count = 0;

    for (const character of value) {
        if (!/\s/u.test(character)) count += 1;
    }

    return count;
}

export function countCharacters(value: string) {
    return [...value.replace(/\r\n/gu, "\n")].length;
}

export function normalizeMarkdownHeadingText(value: string): string {
    return value
        .trim()
        .replace(/\s+#+\s*$/u, "")
        .replace(/!\[([^\]]*)\]\([^)]+\)/gu, "$1")
        .replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
        .replace(/`([^`]+)`/gu, "$1")
        .replace(/~~(.*?)~~/gu, "$1")
        .replace(/(\*\*|__)(.*?)\1/gu, "$2")
        .replace(/(\*|_)(.*?)\1/gu, "$2")
        .trim();
}

export type MarkdownHeading = {
    level: number;
    text: string;
    id: number;
};

export function extractMarkdownHeadings(markdown: string): MarkdownHeading[] {
    const { prefix, body } = splitMarkdownPrefix(markdown);
    const headings: MarkdownHeading[] = [];
    let fence: { character: "`" | "~"; length: number } | undefined;
    let offset = prefix.length;

    for (const rawLine of body.split("\n")) {
        const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
        const fenceMatch = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);

        if (fence) {
            const closingFence = new RegExp(
                `^ {0,3}${fence.character}{${fence.length},}[ \\t]*$`,
            );
            if (closingFence.test(line)) fence = undefined;
            offset += rawLine.length + 1;
            continue;
        }

        if (fenceMatch && (fenceMatch[1][0] !== "`" || !fenceMatch[2].includes("`"))) {
            fence = {
                character: fenceMatch[1][0] as "`" | "~",
                length: fenceMatch[1].length,
            };
            offset += rawLine.length + 1;
            continue;
        }

        const headingMatch = /^ {0,3}(#{1,6})[ \t]+(.+)$/.exec(line);
        if (headingMatch) {
            const text = normalizeMarkdownHeadingText(headingMatch[2]);
            if (text) {
                headings.push({
                    level: headingMatch[1].length,
                    text,
                    id: offset,
                });
            }
        }
        offset += rawLine.length + 1;
    }

    return headings;
}
