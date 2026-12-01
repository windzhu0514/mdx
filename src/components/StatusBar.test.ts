/** @vitest-environment jsdom */

import { createApp, h, nextTick, reactive, type App } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import { locale } from "../i18n";

import StatusBar from "./StatusBar.vue";

let app: App<Element> | null = null;
afterEach(() => {
    app?.unmount();
    app = null;
    document.body.innerHTML = "";
    vi.restoreAllMocks();
});

it("places workspace and outline controls at opposite status-bar edges", () => {
    const events: string[] = [];
    const host = document.createElement("div");
    document.body.append(host);
    app = createApp({
        render: () =>
            h(StatusBar, {
                errorMessage: "",
                statusMessage: "准备就绪",
                wordCount: 10,
                workspaceVisible: true,
                outlineVisible: false,
                outlineAvailable: false,
                onToggleWorkspace: () => events.push("workspace"),
                onToggleOutline: () => events.push("outline"),
            }),
    });
    app.mount(host);

    const footer = host.querySelector(".status-bar");
    expect(footer?.firstElementChild?.getAttribute("aria-label")).toBe("隐藏工作区");
    expect(footer?.lastElementChild?.getAttribute("aria-label")).toBe("当前文档没有目录");
    expect(footer?.lastElementChild).toHaveProperty("disabled", true);
    (footer?.firstElementChild as HTMLButtonElement | null)?.click();
    expect(events).toEqual(["workspace"]);
    expect(footer?.getAttribute("aria-live")).toBeNull();
    expect(host.querySelector(".status-right")?.textContent?.trim()).toBe(
        "10 字 10 字符",
    );
});

it("keeps an error visible, opens full details, and lets the user dismiss it", async () => {
    const state = reactive({ error: "保存失败\n磁盘空间不足，请释放空间后重试。" });
    const host = document.createElement("div");
    document.body.append(host);
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
        configurable: true,
        value: vi.fn(function (this: HTMLDialogElement) {
            this.setAttribute("open", "");
        }),
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
        configurable: true,
        value: vi.fn(function (this: HTMLDialogElement) {
            this.removeAttribute("open");
        }),
    });
    app = createApp({
        render: () =>
            h(StatusBar, {
                errorMessage: state.error,
                statusMessage: "保存成功",
                wordCount: 12,
                workspaceVisible: true,
                outlineVisible: false,
                outlineAvailable: false,
                onDismissMessage: () => {
                    state.error = "";
                },
            }),
    });
    app.mount(host);
    expect(host.querySelector('[role="status"]')?.textContent).toContain("磁盘空间不足");
    const details = host.querySelector<HTMLButtonElement>('[aria-label="查看提示详情"]');
    expect(details).not.toBeNull();
    details!.click();
    await nextTick();
    expect(host.querySelector("dialog[open]")?.textContent).toContain(state.error);
    host.querySelector<HTMLButtonElement>('[aria-label="关闭详情"]')!.click();
    host.querySelector<HTMLButtonElement>('[aria-label="关闭提示"]')!.click();
    await nextTick();
    expect(host.querySelector('[role="status"]')?.textContent).not.toContain(
        "磁盘空间不足",
    );
    expect(host.querySelector(".path")).toBeNull();
});

it("displays cursor position and word/character counts without a separator dot", async () => {
    const previousLocale = locale.value;
    locale.value = "zh-CN";
    const state = reactive({
        cursor: {
            line: 4,
            column: 60,
            selectedLines: 0,
            selectedWords: 0,
            selectedChars: 0,
            allSelected: false,
        },
    });
    const host = document.createElement("div");
    document.body.append(host);
    app = createApp({
        render: () =>
            h(StatusBar, {
                errorMessage: "",
                statusMessage: "",
                cursor: state.cursor,
                wordCount: 138,
                charCount: 150,
                workspaceVisible: true,
                outlineVisible: false,
                outlineAvailable: false,
            }),
    });
    try {
        app.mount(host);

        const cells = Array.from(host.querySelectorAll(".status-right .status-cell"));
        expect(cells.map((cell) => cell.textContent?.trim())).toEqual([
            "4行60列",
            "138 字 150 字符",
        ]);
        expect(cells[0]?.getAttribute("title")).toBe("第 4 行，第 60 列");
        expect(cells[1]?.getAttribute("title")).toBe("全文 138 字 150 字符");

        state.cursor = {
            line: 2,
            column: 15,
            selectedLines: 2,
            selectedWords: 20,
            selectedChars: 24,
            allSelected: false,
        };
        await nextTick();
        expect(cells.map((cell) => cell.textContent?.trim())).toEqual([
            "2行15列（已选 2 行）",
            "20 字 24 字符",
        ]);
        expect(cells[0]?.getAttribute("title")).toBe("第 2 行，第 15 列，已选 2 行");
        expect(cells[1]?.getAttribute("title")).toBe(
            "已选 20 字 24 字符 / 全文 138 字 150 字符",
        );

        state.cursor = {
            line: 5,
            column: 1,
            selectedLines: 5,
            selectedWords: 136,
            selectedChars: 150,
            allSelected: true,
        };
        await nextTick();
        expect(cells.map((cell) => cell.textContent?.trim())).toEqual([
            "5行1列（共 5 行）",
            "138 字 150 字符",
        ]);
        expect(cells[0]?.getAttribute("title")).toBe("第 5 行，第 1 列，共 5 行");
        expect(cells[1]?.getAttribute("title")).toBe("全文 138 字 150 字符");

        locale.value = "en";
        state.cursor = {
            line: 1,
            column: 2,
            selectedLines: 1,
            selectedWords: 1,
            selectedChars: 1,
            allSelected: false,
        };
        await nextTick();
        expect(cells.map((cell) => cell.textContent?.trim())).toEqual([
            "Ln 1, Col 2 (1 line selected)",
            "1 word, 1 char",
        ]);

        state.cursor = {
            line: 5,
            column: 1,
            selectedLines: 5,
            selectedWords: 136,
            selectedChars: 150,
            allSelected: true,
        };
        await nextTick();
        expect(cells.map((cell) => cell.textContent?.trim())).toEqual([
            "Ln 5, Col 1 (5 lines total)",
            "138 words, 150 chars",
        ]);
    } finally {
        locale.value = previousLocale;
    }
});
