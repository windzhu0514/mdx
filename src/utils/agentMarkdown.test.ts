import { describe, expect, it } from "vitest";
import { markdownSections, prepareSectionEdit } from "./agentMarkdown";

describe("Agent Markdown sections", () => {
    it("recognizes top-level headings without touching front matter, fences or comments", () => {
        const source =
            "\uFEFF---\r\n# YAML\r\n---\r\n# 重复\r\nold\r\n\r\n```md\r\n# fenced\r\n```\r\n\r\n<!--\r\n# comment\r\n-->\r\n\r\n重复\r\n====\r\nold\r\n";
        const sections = markdownSections(source);
        expect(sections.map(({ heading }) => heading.text)).toEqual(["重复", "重复"]);
        const edit = prepareSectionEdit(source, sections[1].heading.id, {
            operation: "replace",
            oldText: "old",
            newText: "new\nline",
        });
        expect(source.slice(0, edit.from) + edit.after + source.slice(edit.to)).toBe(
            source.slice(0, -5) + "new\r\nline\r\n",
        );
    });

    it("appends before the next heading and supports a title without a trailing newline", () => {
        const source = "# Parent\n\nText  \n\n## Child\nChild text\n";
        const edit = prepareSectionEdit(source, 0, {
            operation: "append",
            content: "Added",
        });
        expect(source.slice(0, edit.from) + edit.after + source.slice(edit.to)).toBe(
            "# Parent\n\nText  \n\nAdded\n\n## Child\nChild text\n",
        );
        expect(
            prepareSectionEdit("# Title", 0, { operation: "append", content: "Added" })
                .after,
        ).toBe("\n\nAdded");
    });

    it("rejects ambiguous replacements and edits that hide another heading", () => {
        const source = "# One\n\nbanana\n\n# Two\nKeep\n";
        for (const edit of [
            { operation: "replace", oldText: "ana", newText: "new" },
            { operation: "replace", oldText: "missing", newText: "new" },
            { operation: "append", content: "```" },
        ] as const) {
            expect(() => prepareSectionEdit(source, 0, edit)).toThrow(
                expect.objectContaining({ code: "INVALID_SECTION_PATCH" }),
            );
        }
        expect(() =>
            prepareSectionEdit(source, 999, { operation: "append", content: "new" }),
        ).toThrow(expect.objectContaining({ code: "SECTION_NOT_FOUND" }));
    });
});
