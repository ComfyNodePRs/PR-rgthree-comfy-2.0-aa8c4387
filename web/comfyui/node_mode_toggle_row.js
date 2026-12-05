import { app } from "../../scripts/app.js";
import { changeModeOfNodes } from "./utils.js";
export const ROW_MARK = "rgthree-mode-row";
function installRowCss() {
    if (typeof document === "undefined" || document.getElementById("rgthree-mode-row-css"))
        return;
    const style = document.createElement("style");
    style.id = "rgthree-mode-row-css";
    style.textContent =
        `[data-testid="node-widgets"]:has(.${ROW_MARK}){align-content:start!important;row-gap:4px!important;}`;
    (document.head || document.documentElement).appendChild(style);
}
installRowCss();
export function createNodeModeToggleRowWidget(targetNode, controller, nodeKey) {
    const element = document.createElement("div");
    element.classList.add(ROW_MARK);
    Object.assign(element.style, {
        display: "flex",
        alignItems: "center",
        boxSizing: "border-box",
        width: "100%",
        height: "24px",
        flex: "0 0 auto",
        userSelect: "none",
        cursor: "pointer",
    });
    element.addEventListener("pointerdown", (event) => event.stopPropagation());
    element.addEventListener("dblclick", (event) => event.stopPropagation());
    const bar = document.createElement("div");
    Object.assign(bar.style, {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        boxSizing: "border-box",
        flex: "1 1 auto",
        minWidth: "0",
        width: "100%",
        height: "24px",
        padding: "0 8px",
        borderRadius: "6px",
        background: "var(--input, #313235)",
        color: "var(--foreground, #eee)",
        font: "12px Arial",
        cursor: "pointer",
    });
    const labelEl = document.createElement("span");
    Object.assign(labelEl.style, {
        flex: "1",
        minWidth: "0",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        pointerEvents: "auto",
    });
    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    Object.assign(toggleEl.style, {
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "6px",
        width: "52px",
        minWidth: "52px",
        maxWidth: "52px",
        height: "18px",
        minHeight: "18px",
        maxHeight: "18px",
        flex: "0 0 52px",
        padding: "0",
        boxSizing: "border-box",
        borderRadius: "999px",
        border: "1px solid transparent",
        background: "transparent",
        cursor: "pointer",
        font: "11px Arial",
        transition: "filter .12s ease",
    });
    const toggleText = document.createElement("span");
    toggleText.style.pointerEvents = "none";
    const toggleDot = document.createElement("span");
    Object.assign(toggleDot.style, {
        width: "10px",
        height: "10px",
        borderRadius: "50%",
        flex: "0 0 auto",
        pointerEvents: "none",
        transition: "background .12s ease",
    });
    toggleEl.append(toggleText, toggleDot);
    const navEl = document.createElement("button");
    navEl.type = "button";
    navEl.textContent = "➜";
    navEl.title = "Go to node";
    Object.assign(navEl.style, {
        width: "18px",
        height: "18px",
        padding: "0 0 0 6px",
        border: "0",
        background: "transparent",
        fontSize: "13px",
        lineHeight: "18px",
        cursor: "pointer",
        transition: "filter .12s ease",
    });
    for (const btn of [toggleEl, navEl]) {
        btn.addEventListener("pointerenter", () => (btn.style.filter = "brightness(1.35)"));
        btn.addEventListener("pointerleave", () => (btn.style.filter = ""));
    }
    bar.append(labelEl, toggleEl, navEl);
    element.append(bar);
    const state = { label: "", toggled: false };
    const widget = controller.addDOMWidget(`RGTHREE_TOGGLE_AND_NAV_${nodeKey}`, "RGTHREE_FAST_GROUP", element, {
        serialize: true,
        getMinHeight: () => 24,
        getValue: () => state.toggled,
        setValue: (value) => {
            if (typeof value === "boolean")
                state.toggled = value;
        },
    });
    widget.computeSize = (width) => [width, 24];
    widget.nodeKey = nodeKey;
    widget.targetNode = targetNode;
    const isVueRenderer = !!document.querySelector("[data-node-id]");
    const setStyle = (el, property, value, applied) => {
        if (applied.get(property) === value)
            return;
        el.style.setProperty(property, value);
        applied.set(property, value);
    };
    const barStyles = new Map();
    const labelStyles = new Map();
    const toggleStyles = new Map();
    const navStyles = new Map();
    const dotStyles = new Map();
    const textStyles = new Map();
    const applyRendererStyles = (isVue) => {
        if (isVue) {
            setStyle(bar, "background", "var(--input, #313235)", barStyles);
            setStyle(bar, "border", "0", barStyles);
            setStyle(bar, "border-radius", "6px", barStyles);
            setStyle(navEl, "color", "var(--muted-foreground, #9ca3af)", navStyles);
            setStyle(navEl, "border-left", "1px solid var(--border, #3c3d42)", navStyles);
        }
        else {
            setStyle(bar, "background", LiteGraph.WIDGET_BGCOLOR, barStyles);
            setStyle(bar, "border", `1px solid ${LiteGraph.WIDGET_OUTLINE_COLOR}`, barStyles);
            setStyle(bar, "border-radius", "12px", barStyles);
            setStyle(navEl, "color", "#89A", navStyles);
            setStyle(navEl, "border-left", `1px solid ${LiteGraph.WIDGET_OUTLINE_COLOR}`, navStyles);
        }
        setStyle(labelEl, "color", isVue ? "var(--foreground, #eee)" : LiteGraph.WIDGET_TEXT_COLOR, labelStyles);
    };
    applyRendererStyles(isVueRenderer);
    const api = {
        state,
        get label() { return state.label; },
        set label(v) { state.label = v; },
        get toggled() { return state.toggled; },
        set toggled(v) {
            state.toggled = v;
            api.updateView();
        },
        updateView: () => {
            var _a;
            const isVue = isVueRenderer;
            applyRendererStyles(isVue);
            if (labelEl.textContent !== state.label)
                labelEl.textContent = state.label;
            if (element.title !== state.label)
                element.title = state.label;
            const value = state.toggled ? "yes" : "no";
            if (toggleText.textContent !== value)
                toggleText.textContent = value;
            setStyle(toggleText, "color", state.toggled
                ? (isVue ? "var(--foreground, #eee)" : LiteGraph.WIDGET_TEXT_COLOR)
                : (isVue ? "var(--muted-foreground, #b6bcc6)" : LiteGraph.WIDGET_SECONDARY_TEXT_COLOR), textStyles);
            setStyle(toggleEl, "background", state.toggled
                ? (isVue ? "rgba(137,153,170,.22)" : "rgba(137,153,170,.25)")
                : (isVue ? "rgba(0,0,0,.28)" : "rgba(0,0,0,.35)"), toggleStyles);
            setStyle(toggleEl, "border-color", state.toggled
                ? "#89A"
                : (isVue ? "var(--border, #3c3d42)" : LiteGraph.WIDGET_OUTLINE_COLOR), toggleStyles);
            setStyle(toggleDot, "background", state.toggled ? "#9fc0e8" : "#6b7280", dotStyles);
            setStyle(toggleDot, "box-shadow", state.toggled ? "0 0 6px rgba(159,192,232,.8)" : "none", dotStyles);
            const pressed = String(state.toggled);
            if (toggleEl.getAttribute("aria-pressed") !== pressed)
                toggleEl.setAttribute("aria-pressed", pressed);
            const navDisplay = ((_a = controller.properties) === null || _a === void 0 ? void 0 : _a["showNav"]) === false ? "none" : "";
            if (navEl.style.display !== navDisplay)
                navEl.style.display = navDisplay;
        },
        doModeChange: (force, skipOtherNodeCheck) => {
            var _a, _b, _c, _d, _e, _f;
            var _g;
            let newValue = force == null ? targetNode.mode === controller.modeOff : force;
            if (skipOtherNodeCheck !== true) {
                const restriction = String((_g = (_a = controller.properties) === null || _a === void 0 ? void 0 : _a["toggleRestriction"]) !== null && _g !== void 0 ? _g : "");
                if (newValue && restriction.includes(" one")) {
                    for (const other of controller.widgets) {
                        if (other === widget)
                            continue;
                        if ((_c = (_b = other.element) === null || _b === void 0 ? void 0 : _b.rgthreeApi) === null || _c === void 0 ? void 0 : _c.toggled)
                            (_e = (_d = other.element.rgthreeApi).doModeChange) === null || _e === void 0 ? void 0 : _e.call(_d, false, true);
                    }
                }
                else if (!newValue && restriction === "always one") {
                    newValue = controller.widgets.every((other) => { var _a, _b; return other === widget || !((_b = (_a = other.element) === null || _a === void 0 ? void 0 : _a.rgthreeApi) === null || _b === void 0 ? void 0 : _b.toggled); });
                }
            }
            changeModeOfNodes(targetNode, newValue ? controller.modeOn : controller.modeOff);
            api.toggled = newValue;
            (_f = targetNode.graph) === null || _f === void 0 ? void 0 : _f.setDirtyCanvas(true, false);
        },
        toggle: (value) => {
            value = value == null ? !state.toggled : value;
            if (value !== state.toggled)
                api.doModeChange();
        },
        serializeValue: () => state.toggled,
    };
    element.rgthreeApi = api;
    widget.serializeValue = api.serializeValue;
    Object.defineProperty(widget, "label", {
        get: () => state.label,
        set: (v) => { state.label = v; },
        configurable: true,
    });
    Object.defineProperty(widget, "toggled", {
        get: () => state.toggled,
        set: (v) => { api.toggled = v; },
        configurable: true,
    });
    toggleEl.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        api.toggle();
    });
    element.addEventListener("click", (event) => {
        if (event.target === navEl || navEl.contains(event.target))
            return;
        event.preventDefault();
        event.stopPropagation();
        api.toggle();
    });
    element.addEventListener("pointerenter", () => {
        element.style.filter = "brightness(1.08)";
    });
    element.addEventListener("pointerleave", () => {
        element.style.filter = "";
    });
    navEl.addEventListener("click", (event) => {
        var _a;
        event.preventDefault();
        event.stopPropagation();
        const canvas = app.canvas;
        canvas.centerOnNode(targetNode);
        const zoomCurrent = ((_a = canvas.ds) === null || _a === void 0 ? void 0 : _a.scale) || 1;
        const zoomX = canvas.canvas.width / targetNode.size[0] - 0.02;
        const zoomY = canvas.canvas.height / targetNode.size[1] - 0.02;
        canvas.setZoom(Math.min(zoomCurrent, zoomX, zoomY), [
            canvas.canvas.width / 2,
            canvas.canvas.height / 2,
        ]);
        canvas.setDirty(true, true);
    });
    api.updateView();
    return widget;
}
