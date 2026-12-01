import { describe, expect, it } from "vitest";

import {
    countCharacters,
    countNonWhitespaceCharacters,
    documentNameFromPath,
    extractMarkdownHeadings,
    normalizeMarkdownHeadingText,
} from "./text";

describe("documentNameFromPath", () => {
    it.each([
        ["C:\\notes\\项目计划.mdx", "项目计划"],
        ["/notes/项目计划.MDX", "项目计划"],
        ["/notes/archive.mdx.backup", "archive.mdx.backup"],
        ["", "未命名文档"],
        ["C:\\notes\\", "未命名文档"],
    ])("从路径 %s 提取文档名称", (path, expected) => {
        expect(documentNameFromPath(path)).toBe(expected);
    });
});

describe("countNonWhitespaceCharacters", () => {
    it("忽略空白并按 Unicode 字符计数", () => {
        expect(countNonWhitespaceCharacters("你 好\n😀")).toBe(3);
    });
});

describe("countCharacters", () => {
    it("统计包含空白与换行的 Unicode 字符数并统一 CRLF", () => {
        expect(countCharacters("你 好\r\n😀")).toBe(5);
    });
});

describe("normalizeMarkdownHeadingText", () => {
    it("removes closing hashes and emphasis markers from a heading label", () => {
        expect(normalizeMarkdownHeadingText("**标题** ##")).toBe("标题");
    });

    it("keeps link labels and inline-code text without their Markdown syntax", () => {
        expect(
            normalizeMarkdownHeadingText("[文档](https://example.com) 与 `代码`"),
        ).toBe("文档 与 代码");
    });
});

describe("extractMarkdownHeadings", () => {
    it("excludes YAML headings while preserving full-source offsets through BOM and CRLF", () => {
        expect(
            extractMarkdownHeadings(
                "\uFEFF---\r\n# Metadata\r\n---\r\n# Body\r\n## Next",
            ),
        ).toEqual([
            { level: 1, text: "Body", id: 23 },
            { level: 2, text: "Next", id: 31 },
        ]);
        expect(extractMarkdownHeadings("\uFEFF# Body")).toEqual([
            { level: 1, text: "Body", id: 1 },
        ]);
    });

    it("keeps headings in an incomplete YAML-looking prefix", () => {
        expect(extractMarkdownHeadings("---\n# Body")).toEqual([
            { level: 1, text: "Body", id: 4 },
        ]);
    });

    it("recognizes ATX headings with up to three leading spaces while excluding four-space lines and fenced pseudo headings", () => {
        expect(
            extractMarkdownHeadings(
                "   ## 缩进标题\n    ### 代码缩进\n   ```md\n   ### 围栏伪标题\n    ```\n   ## 仍在围栏\n   ```\n   ## 第二标题\n    ```\n    ### 非围栏也非标题",
            ).map(({ level, text }) => ({ level, text })),
        ).toEqual([
            { level: 2, text: "缩进标题" },
            { level: 2, text: "第二标题" },
        ]);
    });

    it("忽略反引号和波浪围栏代码块中的伪 ATX 标题", () => {
        expect(
            extractMarkdownHeadings(
                "# 外部\n```ts\n## 反引号伪标题\n```\n~~~md\n### 波浪伪标题\n~~~",
            ),
        ).toEqual([{ level: 1, text: "外部", id: 0 }]);
    });

    it("does not treat tab-indented headings or fences as block syntax", () => {
        expect(
            extractMarkdownHeadings(
                "\t# Tab 标题\n\t```\n# 反引号 Tab 围栏后\n\t~~~\n# 波浪 Tab 围栏后\n```\n# 围栏内\n\t```\n# Tab 关闭围栏后仍在围栏内\n```\n# 真正关闭围栏后",
            ).map(({ text }) => text),
        ).toEqual(["反引号 Tab 围栏后", "波浪 Tab 围栏后", "真正关闭围栏后"]);
    });

    it("rejects backtick fences whose info string contains a backtick while allowing tilde fences", () => {
        expect(
            extractMarkdownHeadings(
                "```info`invalid\n# 无效反引号围栏后的标题\n~~~info`allowed\n# 波浪围栏内\n~~~\n# 波浪围栏后的标题",
            ).map(({ text }) => text),
        ).toEqual(["无效反引号围栏后的标题", "波浪围栏后的标题"]);
    });
});
