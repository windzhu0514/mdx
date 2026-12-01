/** @vitest-environment jsdom */

import { createApp, h, nextTick, ref, type Ref } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import SourceEditor from "./SourceEditor.vue";
import type { EditorCursorState, MoraEditorHandle } from "./editorTypes";

type MountedEditor = {
    documentId: Ref<string>;
    handle: Ref<MoraEditorHandle | null>;
    host: HTMLDivElement;
    markdown: Ref<string>;
    readonly: Ref<boolean>;
    updates: string[];
    cursors: EditorCursorState[];
    unmount: () => void;
};

function mountEditor(
    markdown = "",
    readonly = false,
    documentId = "doc-a",
): MountedEditor {
    const host = document.createElement("div");
    const updates: string[] = [];
    const cursors: EditorCursorState[] = [];
    const handle = ref<MoraEditorHandle | null>(null);
    const value = ref(markdown);
    const readonlyValue = ref(readonly);
    const documentIdValue = ref(documentId);
    const app = createApp({
        setup() {
            return () =>
                h(SourceEditor, {
                    ref: handle,
                    documentId: documentIdValue.value,
                    modelValue: value.value,
                    readonly: readonlyValue.value,
                    "onUpdate:modelValue": (updated: string) => {
                        updates.push(updated);
                        value.value = updated;
                    },
                    "onCursor-change": (cursor: EditorCursorState) => {
                        cursors.push(cursor);
                    },
                });
        },
    });

    document.body.append(host);
    app.mount(host);

    return {
        documentId: documentIdValue,
        handle,
        host,
        markdown: value,
        readonly: readonlyValue,
        updates,
        cursors,
        unmount: () => {
            app.unmount();
            host.remove();
        },
    };
}

let cleanup: (() => void) | undefined;

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    document.body.innerHTML = "";
});

describe("SourceEditor", () => {
    it("writes the initial model value into CodeMirror", async () => {
        const editor = mountEditor("# Initial note");
        cleanup = editor.unmount;
        await nextTick();

        expect(editor.host.querySelector(".cm-content")?.textContent).toBe(
            "# Initial note",
        );
    });

    it("does not emit while applying an external model value update", async () => {
        const editor = mountEditor("before");
        cleanup = editor.unmount;
        await nextTick();

        editor.markdown.value = "from parent";
        await nextTick();

        expect(editor.host.querySelector(".cm-content")?.textContent).toBe("from parent");
        expect(editor.updates).toEqual([]);
    });

    it("emits exactly once when replaceSelection changes the document", async () => {
        const editor = mountEditor("note");
        cleanup = editor.unmount;
        await nextTick();

        editor.handle.value?.replaceSelection("new ");
        await nextTick();

        expect(editor.updates).toEqual(["new note"]);
    });

    it("restores text, selection, scroll, and undo history per document", async () => {
        const editor = mountEditor("alpha");
        cleanup = editor.unmount;
        await nextTick();

        editor.handle.value?.replaceSelection("A ");
        await nextTick();
        const scroller = editor.host.querySelector<HTMLElement>(".cm-scroller");
        expect(scroller).not.toBeNull();
        if (scroller) scroller.scrollTop = 120;

        editor.documentId.value = "doc-b";
        editor.markdown.value = "beta";
        await nextTick();
        editor.handle.value?.replaceSelection("B ");
        await nextTick();

        editor.documentId.value = "doc-a";
        editor.markdown.value = "A alpha";
        await nextTick();

        expect(editor.host.querySelector(".cm-content")?.textContent).toBe("A alpha");
        expect(scroller?.scrollTop).toBe(120);
        editor.handle.value?.replaceSelection("X");
        await nextTick();
        expect(editor.updates[editor.updates.length - 1]).toBe("A Xalpha");
        editor.handle.value?.execute({ name: "undo" });
        await nextTick();
        editor.handle.value?.execute({ name: "undo" });
        await nextTick();
        expect(editor.updates[editor.updates.length - 1]).toBe("alpha");
    });

    it("drops a released document state", async () => {
        const editor = mountEditor("alpha");
        cleanup = editor.unmount;
        await nextTick();

        editor.handle.value?.replaceSelection("A ");
        await nextTick();
        (
            editor.handle.value as MoraEditorHandle & {
                releaseDocument(documentId: string): void;
            }
        ).releaseDocument("doc-a");
        editor.documentId.value = "doc-b";
        editor.markdown.value = "beta";
        await nextTick();
        editor.documentId.value = "doc-a";
        editor.markdown.value = "fresh";
        await nextTick();
        editor.handle.value?.execute({ name: "undo" });
        await nextTick();

        expect(editor.host.querySelector(".cm-content")?.textContent).toBe("fresh");
    });

    it("does not cache the active state after releasing it and switching away", async () => {
        const editor = mountEditor("alpha");
        cleanup = editor.unmount;
        await nextTick();

        editor.handle.value?.releaseDocument("doc-a");
        const scroller = editor.host.querySelector<HTMLElement>(".cm-scroller");
        expect(scroller).not.toBeNull();
        if (scroller) scroller.scrollTop = 45;

        editor.documentId.value = "doc-b";
        editor.markdown.value = "beta";
        await nextTick();
        editor.documentId.value = "doc-a";
        editor.markdown.value = "alpha";
        await nextTick();

        expect(scroller?.scrollTop).toBe(0);
    });

    it("recreates the active state when a released document reloads in place", async () => {
        const editor = mountEditor("alpha");
        cleanup = editor.unmount;
        await nextTick();

        editor.handle.value?.replaceSelection("A ");
        await nextTick();
        editor.handle.value?.releaseDocument("doc-a");
        editor.markdown.value = "fresh";
        await nextTick();
        editor.handle.value?.execute({ name: "undo" });
        await nextTick();

        expect(editor.host.querySelector(".cm-content")?.textContent).toBe("fresh");
    });

    it("caches a new state after reopening a released document id", async () => {
        const editor = mountEditor("alpha");
        cleanup = editor.unmount;
        await nextTick();

        editor.handle.value?.releaseDocument("doc-a");
        editor.documentId.value = "doc-b";
        editor.markdown.value = "beta";
        await nextTick();
        editor.documentId.value = "doc-a";
        editor.markdown.value = "fresh";
        await nextTick();

        editor.handle.value?.replaceSelection("R ");
        await nextTick();
        const scroller = editor.host.querySelector<HTMLElement>(".cm-scroller");
        expect(scroller).not.toBeNull();
        if (scroller) scroller.scrollTop = 45;

        editor.documentId.value = "doc-b";
        editor.markdown.value = "beta";
        await nextTick();
        editor.documentId.value = "doc-a";
        editor.markdown.value = "R fresh";
        await nextTick();

        expect(scroller?.scrollTop).toBe(45);
        editor.handle.value?.execute({ name: "undo" });
        await nextTick();
        expect(editor.host.querySelector(".cm-content")?.textContent).toBe("fresh");
    });

    it("sets CodeMirror to non-editable when readonly", async () => {
        const editor = mountEditor("locked", true);
        cleanup = editor.unmount;
        await nextTick();

        expect(
            editor.host.querySelector(".cm-content")?.getAttribute("contenteditable"),
        ).toBe("false");
    });

    it("reconfigures editability when readonly changes", async () => {
        const editor = mountEditor("editable");
        cleanup = editor.unmount;
        await nextTick();

        editor.readonly.value = true;
        await nextTick();

        expect(
            editor.host.querySelector(".cm-content")?.getAttribute("contenteditable"),
        ).toBe("false");
    });

    it("is ready immediately after CodeMirror mounts", async () => {
        const editor = mountEditor("ready");
        cleanup = editor.unmount;
        await nextTick();

        const readyHandle = editor.handle.value as MoraEditorHandle & {
            whenReady(): Promise<void>;
        };
        await expect(readyHandle.whenReady()).resolves.toBeUndefined();
    });

    it("exposes an empty Mermaid export snapshot for the shared editor handle", async () => {
        const editor = mountEditor("# source only");
        cleanup = editor.unmount;
        await nextTick();

        const getMermaidDiagrams = editor.handle.value?.getMermaidDiagrams;
        expect(getMermaidDiagrams).toEqual(expect.any(Function));
        if (!getMermaidDiagrams) return;

        await expect(getMermaidDiagrams()).resolves.toEqual([]);
    });

    it("finds the first ATX heading by TOC text and moves the source cursor to it", async () => {
        const editor = mountEditor("# 开始\n正文\n## **目标标题** ##\n结尾");
        cleanup = editor.unmount;
        await nextTick();

        expect(editor.handle.value?.scrollToHeading("目标标题")).toBe(true);
        editor.handle.value?.replaceSelection("光标：");
        await nextTick();

        expect(editor.updates).toEqual(["# 开始\n正文\n光标：## **目标标题** ##\n结尾"]);
        expect(editor.handle.value?.scrollToHeading("不存在")).toBe(false);
    });

    it("finds an ATX heading with three leading spaces and moves the source cursor to it", async () => {
        const editor = mountEditor("前言\n   ## 缩进标题\n正文\n    ### 非标题");
        cleanup = editor.unmount;
        await nextTick();

        expect(editor.handle.value?.scrollToHeading("缩进标题")).toBe(true);
        editor.handle.value?.replaceSelection("定位：");
        await nextTick();

        expect(editor.updates).toEqual([
            "前言\n定位：   ## 缩进标题\n正文\n    ### 非标题",
        ]);
    });
});

it("does not scroll to an ATX-looking line inside a fenced code block", async () => {
    const editor = mountEditor("# 外部\n```ts\n## 伪标题\n```");
    cleanup = editor.unmount;
    await nextTick();

    expect(editor.handle.value?.scrollToHeading("伪标题")).toBe(false);
    expect(editor.handle.value?.scrollToHeading("外部")).toBe(true);
});

describe("搜索定位", () => {
    it("选中重复中文第二处且保留正文", async () => {
        const editor = mountEditor("😀墨笺，墨笺");
        cleanup = editor.unmount;
        await editor.handle.value?.whenReady();
        expect(editor.handle.value?.findText("墨笺", 1)).toBe(true);
        expect(editor.handle.value?.getSelectedText()).toBe("墨笺");
        editor.handle.value?.replaceSelection("目标");
        expect(editor.markdown.value).toBe("😀墨笺，目标");
    });
});

describe("过期搜索命中", () => {
    it("重复命中消失后不错误选中第一处", async () => {
        const editor = mountEditor("墨笺");
        cleanup = editor.unmount;
        await editor.handle.value?.whenReady();
        expect(editor.handle.value?.findText("墨笺", 1)).toBe(false);
    });
});

describe("光标与选区统计", () => {
    it("准确上报初始行列、多行选区、尾随换行、Emoji 列数并在切换文档后恢复", async () => {
        const editor = mountEditor("# 标题\n你好世界");
        cleanup = editor.unmount;
        await nextTick();

        expect(editor.cursors[editor.cursors.length - 1]).toEqual({
            line: 1,
            column: 1,
            selectedLines: 0,
            selectedWords: 0,
            selectedChars: 0,
            allSelected: false,
        });

        editor.handle.value?.moveCursor("end");
        await nextTick();
        expect(editor.cursors[editor.cursors.length - 1]).toEqual({
            line: 2,
            column: 5,
            selectedLines: 0,
            selectedWords: 0,
            selectedChars: 0,
            allSelected: false,
        });

        expect(editor.handle.value?.findText("标题")).toBe(true);
        await nextTick();
        expect(editor.cursors[editor.cursors.length - 1]).toEqual({
            line: 1,
            column: 5,
            selectedLines: 1,
            selectedWords: 2,
            selectedChars: 2,
            allSelected: false,
        });

        editor.handle.value?.execute({ name: "selectAll" });
        await nextTick();
        expect(editor.cursors[editor.cursors.length - 1]).toEqual({
            line: 2,
            column: 5,
            selectedLines: 2,
            selectedWords: 7,
            selectedChars: 9,
            allSelected: true,
        });

        editor.documentId.value = "doc-trailing";
        editor.markdown.value = "a\nb\n";
        await nextTick();
        editor.handle.value?.execute({ name: "selectAll" });
        await nextTick();
        expect(editor.cursors[editor.cursors.length - 1]).toEqual({
            line: 3,
            column: 1,
            selectedLines: 2,
            selectedWords: 2,
            selectedChars: 4,
            allSelected: true,
        });

        editor.documentId.value = "doc-emoji";
        editor.markdown.value = "😀a";
        await nextTick();
        editor.handle.value?.moveCursor("end");
        await nextTick();
        expect(editor.cursors[editor.cursors.length - 1]).toEqual({
            line: 1,
            column: 3,
            selectedLines: 0,
            selectedWords: 0,
            selectedChars: 0,
            allSelected: false,
        });

        editor.documentId.value = "doc-a";
        editor.markdown.value = "# 标题\n你好世界";
        await nextTick();
        expect(editor.cursors[editor.cursors.length - 1]).toEqual({
            line: 2,
            column: 5,
            selectedLines: 2,
            selectedWords: 7,
            selectedChars: 9,
            allSelected: true,
        });
    });
});
