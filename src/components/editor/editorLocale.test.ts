/** @vitest-environment jsdom */

import { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { getMarkdown } from "@milkdown/kit/utils";
import { expect, it } from "vitest";
import { applyEditorLanguage, editorLanguageConfig } from "./editorLocale";

it("Crepe 注入本地化配置后可创建空白编辑器并修改正文", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const crepe = new Crepe({ root, featureConfigs: editorLanguageConfig() });
    crepe.editor.config(applyEditorLanguage);
    try {
        await crepe.create();
        crepe.editor.action((ctx) => {
            const view = ctx.get(editorViewCtx);
            expect(view.editable).toBe(true);
            view.dispatch(view.state.tr.insertText("新建正文"));
        });
        expect(crepe.editor.action(getMarkdown())).toContain("新建正文");
    } finally {
        await crepe.destroy();
        root.remove();
    }
});
