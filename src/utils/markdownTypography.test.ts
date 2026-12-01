import { describe, expect, it } from "vitest";
import { transformMarkdownText } from "./markdownTypography";

describe("Markdown 中文排版", () => {
    it("规范正文间距、全角字母数字和邻接中文的标点，并可重复执行", () => {
        const source =
            "# 学习TypeScript编程\n\n共１００个ＡＰＩ,你好!价格3.14元,版本v1.2.3发布。";
        const expected =
            "# 学习 TypeScript 编程\n\n共 100 个 API，你好！价格 3.14 元，版本 v1.2.3 发布。";
        expect(transformMarkdownText(source, "cjk")).toBe(expected);
        expect(transformMarkdownText(expected, "cjk")).toBe(expected);
    });

    it("保留元数据、围栏代码、缩进代码、内联代码、链接及资源路径的原始字节", () => {
        const protectedParts = [
            "\uFEFF---\r\ntitle: 中文ＡＰＩ\r\n---\r\n",
            "```ts\nconst 中文API = '你好!';  \n```",
            "    const 中文API = 100;  ",
            "`中文API`",
            "![图片ＡＰＩ](assets/图片１００.png)",
            '[链接ＡＰＩ](attachments/资料１００.pdf "中文API")',
            "<https://example.com/中文API>",
            '[资料]: assets/中文１００.png "中文API"',
            '<div data-title="中文API">\n中文API\n</div>',
        ];
        const source =
            protectedParts[0] +
            protectedParts.slice(1).join("\r\n\r\n") +
            "\r\n\r\n正文API";
        expect(transformMarkdownText(source, "cjk")).toBe(
            source.replace(/正文API$/, "正文 API"),
        );
    });

    it("保护公式、转义、实体、Wiki 链接和裸技术地址", () => {
        const source = String.raw`正文API $中文x+１００$ $$中文x=１００$$ \(中文x+１００\) \[中文x=１００\] \! &#123; [[中文API]] https://a.com/中文API user@example.com C:\资料\中文API.txt`;
        expect(transformMarkdownText(source, "cjk")).toBe(
            source.replace("正文API", "正文 API"),
        );
    });

    it("对未闭合代码和公式保守处理，不重写后续内容", () => {
        expect(transformMarkdownText("正文API\n\n```\n中文API", "cjk")).toBe(
            "正文 API\n\n```\n中文API",
        );
        expect(transformMarkdownText("正文API\n\n$$\n中文API", "cjk")).toBe(
            "正文 API\n\n$$\n中文API",
        );
    });

    it("代码里的美元符号不会把后续正文误判成公式", () => {
        const source = "`$HOME`正文API $中文x$正文API";
        expect(transformMarkdownText(source, "cjk")).toBe(
            "`$HOME`正文 API $中文x$正文 API",
        );
    });

    it("保留 TOML frontmatter、表格结构、韩文词尾和技术数字标点", () => {
        const source =
            "+++\ntitle = '中文API'\n+++\n\n| 中文API | 价格 |\n| --- | --- |\n| VMark에는 | $100,000 |\n\n时间12:30和v1.2.3,英文hello!";
        expect(transformMarkdownText(source, "cjk")).toBe(
            "+++\ntitle = '中文API'\n+++\n\n| 中文 API | 价格 |\n| --- | --- |\n| VMark에는 | $100,000 |\n\n时间 12:30 和 v1.2.3，英文 hello!",
        );
    });
});

describe("Markdown 文本清理", () => {
    it("清理行尾空白，同时保留双空格硬换行、代码与 Frontmatter", () => {
        const source =
            "---\ntitle: test  \n---\n\n正文 \n硬换行   \n继续\t\r\n\n```\ncode   \n```\n\n    code   \n";
        expect(transformMarkdownText(source, "trailing-spaces")).toBe(
            "---\ntitle: test  \n---\n\n正文\n硬换行  \n继续\r\n\n```\ncode   \n```\n\n    code   \n",
        );
    });

    it("将连续空白行折叠为一行，同时保持代码、HTML 和换行风格", () => {
        const source =
            "正文\r\n\r\n \t\r\n\r\n下一段\r\n\r\n```\r\na\r\n\r\n\r\nb\r\n```\r\n\r\n\r\n末尾";
        expect(transformMarkdownText(source, "blank-lines")).toBe(
            "正文\r\n\r\n下一段\r\n\r\n```\r\na\r\n\r\n\r\nb\r\n```\r\n\r\n末尾",
        );
    });
});
