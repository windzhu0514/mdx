/** @vitest-environment jsdom */
import { createApp, h, nextTick, ref } from "vue";
import { afterEach, expect, it } from "vitest";
import SourceEditor from "./SourceEditor.vue";
import type { MoraEditorHandle } from "./editorTypes";
import { transformMarkdownText } from "../../utils/markdownTypography";

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

it("源码排版通过公开更新链路进入历史，撤销和重做同步规范正文", async () => {
    const original = "---\ntitle: 中文API\n---\n\n正文API\n\n![图](assets/中文API.png)";
    const content = ref(original);
    const handle = ref<MoraEditorHandle | null>(null);
    const host = document.createElement("div");
    document.body.append(host);
    const app = createApp({
        setup: () => () =>
            h(SourceEditor, {
                ref: handle,
                documentId: "typography",
                modelValue: content.value,
                "onUpdate:modelValue": (value: string) => {
                    content.value = value;
                },
            }),
    });
    app.mount(host);
    cleanup = () => {
        app.unmount();
        host.remove();
    };
    content.value = transformMarkdownText(content.value, "cjk");
    await nextTick();
    expect(content.value).toBe(
        "---\ntitle: 中文API\n---\n\n正文 API\n\n![图](assets/中文API.png)",
    );
    handle.value!.execute({ name: "undo" });
    await nextTick();
    expect(content.value).toBe(original);
    handle.value!.execute({ name: "redo" });
    await nextTick();
    expect(content.value).toContain("正文 API");
});
