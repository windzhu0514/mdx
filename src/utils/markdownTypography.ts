import { markdownLanguage } from "@codemirror/lang-markdown";
import { splitMarkdownPrefix } from "./markdownFrontMatter";

export type MarkdownTextTransform = "cjk" | "trailing-spaces" | "blank-lines";

type Range = { from: number; to: number };

const protectedNodes = new Set([
    "FencedCode",
    "CodeBlock",
    "InlineCode",
    "Link",
    "Image",
    "Autolink",
    "LinkReference",
    "HTMLBlock",
    "HTMLTag",
    "Escape",
    "Entity",
]);
const cjk = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Bopomofo}";
const latin = "\\p{Script=Latin}\\p{Number}";
const beforeLatin = new RegExp(`([${cjk}])([${latin}])`, "gu");
const afterLatin = new RegExp(`([${latin}])([${cjk}])`, "gu");
const beforePunctuation = new RegExp(`([${cjk}])([,!?;:])`, "gu");
const afterPunctuation = new RegExp(`([,!?;:])([${cjk}])`, "gu");
const punctuation: Record<string, string> = {
    ",": "，",
    "!": "！",
    "?": "？",
    ";": "；",
    ":": "：",
};

function protectedRanges(markdown: string): Range[] {
    const ranges: Range[] = [];
    const escapes: Range[] = [];
    // Lezer's string input treats CR as content; spaces preserve source offsets.
    markdownLanguage.parser.parse(markdown.replace(/\r(?=\n)/g, " ")).iterate({
        enter(node) {
            if (!protectedNodes.has(node.name)) return;
            const to = markdown[node.to - 1] === "\r" ? node.to - 1 : node.to;
            const target =
                node.name === "Escape" || node.name === "Entity" ? escapes : ranges;
            target.push({ from: node.from, to });
            return false;
        },
    });
    // The Markdown grammar does not interpret these optional extensions.
    const literal =
        /\$\$[\s\S]*?(?:\$\$|$)|(?<!\\)\$(?:\\.|[^\r\n$])*(?:\$|$)|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\[\[[^\]\r\n]*\]\]|\[\^[^\]\r\n]*\]|(?:https?:\/\/|www\.)[^\s<>"`]+|[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}|[a-zA-Z]:[\\/][^\s<>"`]+/gu;
    let from = 0;
    for (const range of [...ranges, { from: markdown.length, to: markdown.length }]) {
        for (const match of markdown.slice(from, range.from).matchAll(literal))
            ranges.push({
                from: from + match.index,
                to: from + match.index + match[0].length,
            });
        from = range.to;
    }
    ranges.push(...escapes);
    ranges.sort((a, b) => a.from - b.from);
    const merged: Range[] = [];
    for (const range of ranges) {
        const previous = merged[merged.length - 1];
        if (previous && range.from <= previous.to)
            previous.to = Math.max(previous.to, range.to);
        else merged.push({ ...range });
    }
    return merged;
}

function formatCjk(text: string): string {
    return text
        .replace(/[Ａ-Ｚａ-ｚ０-９]/gu, (char) =>
            String.fromCharCode(char.charCodeAt(0) - 0xfee0),
        )
        .replace(beforeLatin, "$1 $2")
        .replace(afterLatin, "$1 $2")
        .replace(
            beforePunctuation,
            (_match, left: string, mark: string) => left + punctuation[mark],
        )
        .replace(
            afterPunctuation,
            (_match, mark: string, right: string) => punctuation[mark] + right,
        );
}

export function transformMarkdownText(
    markdown: string,
    kind: MarkdownTextTransform,
): string {
    let { prefix, body } = splitMarkdownPrefix(markdown);
    const toml = body.match(
        /^\+\+\+[ \t]*\r?\n(?:[^\n]*\n)*?\+\+\+[ \t]*(?:\r?\n|$)/,
    )?.[0];
    if (toml) {
        prefix += toml;
        body = body.slice(toml.length);
    }
    const ranges = protectedRanges(body);
    if (kind === "cjk") {
        let result = "";
        let from = 0;
        for (const range of ranges) {
            result +=
                formatCjk(body.slice(from, range.from)) +
                body.slice(range.from, range.to);
            from = range.to;
        }
        return prefix + result + formatCjk(body.slice(from));
    }
    const pattern =
        kind === "trailing-spaces"
            ? /[ \t]+(?=\r?$)/gm
            : /\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)+/g;
    let rangeIndex = 0;
    return (
        prefix +
        body.replace(pattern, (match: string, offset: number) => {
            while (ranges[rangeIndex] && ranges[rangeIndex].to <= offset) rangeIndex += 1;
            const range = ranges[rangeIndex];
            if (range && range.from < offset + match.length) return match;
            if (kind === "blank-lines") {
                const newline = match.startsWith("\r\n") ? "\r\n" : "\n";
                return newline + newline;
            }
            // Two literal spaces before a newline are a Markdown hard break.
            return / {2,}$/.test(match) && offset + match.length < body.length
                ? "  "
                : "";
        })
    );
}
