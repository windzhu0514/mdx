export type NoteTemplate = { id: string; name: string; content: string };

export function noteTemplates(
    language: "zh-CN" | "en",
    date = new Date(),
): NoteTemplate[] {
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const chinese = language === "zh-CN";
    return [
        {
            id: "meeting",
            name: chinese ? "会议记录" : "Meeting notes",
            content: chinese
                ? `# 会议记录\n\n日期：${day}\n参会人员：\n\n## 会议目标\n\n- \n\n## 讨论记录\n\n- \n\n## 决议\n\n- \n\n## 待办事项\n\n- [ ] 事项（负责人 / 截止日期）\n`
                : `# Meeting notes\n\nDate: ${day}\nAttendees:\n\n## Goals\n\n- \n\n## Discussion\n\n- \n\n## Decisions\n\n- \n\n## Action items\n\n- [ ] Task (owner / due date)\n`,
        },
        {
            id: "technical",
            name: chinese ? "技术笔记" : "Technical note",
            content: chinese
                ? `# 技术笔记\n\n日期：${day}\n\n## 问题与目标\n\n## 环境与前提\n\n## 方案与步骤\n\n1. \n\n## 验证结果\n\n## 结论与限制\n\n## 参考资料\n\n- \n`
                : `# Technical note\n\nDate: ${day}\n\n## Problem and goals\n\n## Environment and prerequisites\n\n## Approach and steps\n\n1. \n\n## Validation results\n\n## Conclusions and limitations\n\n## References\n\n- \n`,
        },
        {
            id: "daily",
            name: chinese ? "日报" : "Daily report",
            content: chinese
                ? `# 日报 · ${day}\n\n## 今日完成\n\n- \n\n## 问题与阻塞\n\n- \n\n## 明日计划\n\n- [ ] \n\n## 备注\n`
                : `# Daily report · ${day}\n\n## Completed today\n\n- \n\n## Issues and blockers\n\n- \n\n## Plans for tomorrow\n\n- [ ] \n\n## Notes\n`,
        },
        {
            id: "project",
            name: chinese ? "项目计划" : "Project plan",
            content: chinese
                ? `# 项目计划\n\n日期：${day}\n负责人：\n\n## 背景与目标\n\n## 范围\n\n## 里程碑\n\n| 里程碑 | 负责人 | 截止日期 | 验收标准 |\n| --- | --- | --- | --- |\n| | | | |\n\n## 任务\n\n- [ ] \n\n## 风险与依赖\n\n- \n`
                : `# Project plan\n\nDate: ${day}\nOwner:\n\n## Background and goals\n\n## Scope\n\n## Milestones\n\n| Milestone | Owner | Due date | Acceptance criteria |\n| --- | --- | --- | --- |\n| | | | |\n\n## Tasks\n\n- [ ] \n\n## Risks and dependencies\n\n- \n`,
        },
    ];
}
