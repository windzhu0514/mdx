import { expect, it } from "vitest";
import { noteTemplates } from "./noteTemplates";
it("提供四种中文模板，使用本地日期且包含实际 Markdown 正文", () => {
    const templates = noteTemplates("zh-CN", new Date(2026, 10, 2));
    expect(templates.map((template) => template.name)).toEqual([
        "会议记录",
        "技术笔记",
        "日报",
        "项目计划",
    ]);
    for (const template of templates) {
        expect(template.content).toContain("2026-11-02");
        expect(template.content).toMatch(/^# /);
        expect(template.content).not.toContain("blob:");
    }
});
it("英文模板独立生成，已创建正文不因之后选择其他语言而改变", () => {
    const templates = noteTemplates("en", new Date(2026, 10, 2));
    expect(templates[0].name).toBe("Meeting notes");
    const content = templates[0].content;
    templates[0].content = "changed";
    noteTemplates("zh-CN");
    expect(noteTemplates("en", new Date(2026, 10, 2))[0].content).toBe(content);
});
