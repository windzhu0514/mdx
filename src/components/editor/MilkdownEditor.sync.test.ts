/** @vitest-environment jsdom */

import { createApp, h, nextTick, ref } from "vue";
import { expect, it, vi } from "vitest";
import MilkdownEditor from "./MilkdownEditor.vue";
import type { EditorCursorState, MoraEditorHandle } from "./editorTypes";

it("同步外部 Markdown 展示内容时不回写规范化后的正文，实际编辑仍会回写", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const markdown = ref("# 标题\r\n\r\n* 一项\r\n");
    const editor = ref<MoraEditorHandle | null>(null);
    const updates: string[] = [];
    const app = createApp({
        setup: () => () =>
            h(MilkdownEditor, {
                ref: editor,
                documentId: "note",
                modelValue: markdown.value,
                "onUpdate:modelValue": (value: string) => updates.push(value),
            }),
    });
    app.mount(host);
    try {
        await editor.value!.whenReady();
        markdown.value = "# 标题\r\n\r\n* 一项\r\n\r\n![图](blob:mora-image)\r\n";
        await nextTick();
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(updates).toEqual([]);

        editor.value!.moveCursor("start");
        editor.value!.replaceSelection("编辑");
        await expect.poll(() => updates[updates.length - 1]).toContain("编辑");
    } finally {
        app.unmount();
        host.remove();
    }
});

it("恢复可编辑后顶部工具栏和撤销历史仍可用", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const readonly = ref(false);
    const editor = ref<MoraEditorHandle | null>(null);
    const app = createApp({
        setup: () => () =>
            h(MilkdownEditor, {
                ref: editor,
                documentId: "toolbar-note",
                modelValue: "原文",
                readonly: readonly.value,
                showTopBar: true,
            }),
    });
    app.mount(host);
    try {
        await editor.value!.whenReady();
        await vi.waitFor(() =>
            expect(host.querySelector(".top-bar-item")).not.toBeNull(),
        );
        editor.value!.moveCursor("end");
        editor.value!.replaceSelection("编辑");
        await vi.waitFor(() =>
            expect(host.querySelector(".ProseMirror")?.textContent).toBe("原文编辑"),
        );

        readonly.value = true;
        await vi.waitFor(() => expect(host.querySelector(".top-bar-item")).toBeNull());
        readonly.value = false;
        await vi.waitFor(() =>
            expect(host.querySelector(".top-bar-item")).not.toBeNull(),
        );
        editor.value!.execute({ name: "undo" });
        expect(host.querySelector(".ProseMirror")?.textContent).toBe("原文");
    } finally {
        app.unmount();
        host.remove();
    }
});

it("在真实 Crepe 编辑器中上报初始行列、光标移动与全选行数字符数", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const editor = ref<MoraEditorHandle | null>(null);
    const cursors: EditorCursorState[] = [];
    const app = createApp({
        setup: () => () =>
            h(MilkdownEditor, {
                ref: editor,
                documentId: "cursor-note",
                modelValue: "# 标题\n\n你好世界\n",
                "onCursor-change": (cursor: EditorCursorState) => cursors.push(cursor),
            }),
    });
    app.mount(host);
    try {
        await editor.value!.whenReady();
        await vi.waitFor(() =>
            expect(cursors[cursors.length - 1]).toEqual({
                line: 1,
                column: 1,
                selectedLines: 0,
                selectedWords: 0,
                selectedChars: 0,
                allSelected: false,
            }),
        );

        editor.value!.moveCursor("end");
        await vi.waitFor(() =>
            expect(cursors[cursors.length - 1]).toEqual({
                line: 2,
                column: 5,
                selectedLines: 0,
                selectedWords: 0,
                selectedChars: 0,
                allSelected: false,
            }),
        );

        editor.value!.execute({ name: "selectAll" });
        await vi.waitFor(() =>
            expect(cursors[cursors.length - 1]).toEqual({
                line: 2,
                column: 5,
                selectedLines: 2,
                selectedWords: 6,
                selectedChars: 7,
                allSelected: true,
            }),
        );
    } finally {
        app.unmount();
        host.remove();
    }
});
