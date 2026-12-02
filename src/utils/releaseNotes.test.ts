import { describe, expect, it } from "vitest";

import { parseReleaseNoteInline, parseReleaseNotes } from "./releaseNotes";

describe("parseReleaseNoteInline", () => {
    it("parses code, http/https links, bold, and italic tokens", () => {
        expect(
            parseReleaseNoteInline(
                "命令行名为 `mora-cli`，详见 [发布页](https://github.com/windzhu0514/mdx) 与 **重点** / *说明*",
            ),
        ).toEqual([
            { type: "text", text: "命令行名为 " },
            { type: "code", text: "mora-cli" },
            { type: "text", text: "，详见 " },
            { type: "link", text: "发布页", href: "https://github.com/windzhu0514/mdx" },
            { type: "text", text: " 与 " },
            { type: "strong", text: "重点" },
            { type: "text", text: " / " },
            { type: "em", text: "说明" },
        ]);
    });

    it("keeps markdown syntax inside backticks and non-http links as plain text", () => {
        expect(
            parseReleaseNoteInline(
                "`**not bold**` [xss](javascript:alert(1)) <strong>raw</strong>",
            ),
        ).toEqual([
            { type: "code", text: "**not bold**" },
            { type: "text", text: " [xss](javascript:alert(1)) <strong>raw</strong>" },
        ]);
    });
});

describe("parseReleaseNotes", () => {
    it("returns empty array for empty or whitespace-only input", () => {
        expect(parseReleaseNotes("")).toEqual([]);
        expect(parseReleaseNotes("  \r\n\t \n")).toEqual([]);
    });

    it("normalizes CRLF and parses headings, lists, continuation lines, code blocks, blockquotes, rules, and paragraphs", () => {
        const markdown = [
            "## Mora 0.2.0",
            "",
            "### 新增与改进",
            "",
            "- 支持 `mora-cli` 命令行",
            "  与自动更新弹窗渲染。",
            "* 第二项 **加粗**",
            "",
            "1. 第一步",
            "2. 第二步",
            "",
            "> 引用说明第一行",
            "> 引用说明第二行",
            "",
            "---",
            "",
            "```bash",
            'xattr -dr com.apple.quarantine "/Applications/Mora.app"',
            "```",
            "",
            "修复保存问题",
            "<strong>保持纯文本</strong>",
        ].join("\r\n");

        expect(parseReleaseNotes(markdown)).toEqual([
            {
                type: "heading",
                level: 2,
                inlines: [{ type: "text", text: "Mora 0.2.0" }],
            },
            {
                type: "heading",
                level: 3,
                inlines: [{ type: "text", text: "新增与改进" }],
            },
            {
                type: "list",
                ordered: false,
                items: [
                    [
                        { type: "text", text: "支持 " },
                        { type: "code", text: "mora-cli" },
                        { type: "text", text: " 命令行 与自动更新弹窗渲染。" },
                    ],
                    [
                        { type: "text", text: "第二项 " },
                        { type: "strong", text: "加粗" },
                    ],
                ],
            },
            {
                type: "list",
                ordered: true,
                items: [
                    [{ type: "text", text: "第一步" }],
                    [{ type: "text", text: "第二步" }],
                ],
            },
            {
                type: "blockquote",
                lines: [
                    [{ type: "text", text: "引用说明第一行" }],
                    [{ type: "text", text: "引用说明第二行" }],
                ],
            },
            { type: "rule" },
            {
                type: "code",
                language: "bash",
                text: 'xattr -dr com.apple.quarantine "/Applications/Mora.app"',
            },
            {
                type: "paragraph",
                lines: [
                    [{ type: "text", text: "修复保存问题" }],
                    [{ type: "text", text: "<strong>保持纯文本</strong>" }],
                ],
            },
        ]);
    });

    it("handles tilde fences, unclosed fences, and preserves code content verbatim", () => {
        const markdown = [
            "~~~",
            "## not a heading",
            "  indented",
            "~~~",
            "",
            "```ts",
            "const unclosed = true;",
        ].join("\n");

        expect(parseReleaseNotes(markdown)).toEqual([
            { type: "code", language: "", text: "## not a heading\n  indented" },
            { type: "code", language: "ts", text: "const unclosed = true;" },
        ]);
    });
});
