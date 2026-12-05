import type {LGraphNode, LGraphCanvas as TLGraphCanvas} from "@comfyorg/frontend";
import {app} from "scripts/app.js";
import {changeModeOfNodes} from "./utils.js";

type NodeModeToggleRowWidget = any;

/** Marks a row element so the stylesheet below can target its grid. */
export const ROW_MARK = "rgthree-mode-row";

/**
 * ComfyUI's widget grid defaults to `align-content: normal` (= stretch), so when a
 * node is taller than its rows the leftover height is split across them and the
 * row spacing grows. Pinning `align-content: start` keeps spacing fixed and leaves
 * the extra space at the bottom. Declared as CSS (not set from JS after mount) so
 * the browser's first layout is already correct and no frame is wrong.
 */
function installRowCss() {
  if (typeof document === "undefined" || document.getElementById("rgthree-mode-row-css")) return;
  const style = document.createElement("style");
  style.id = "rgthree-mode-row-css";
  style.textContent =
    `[data-testid="node-widgets"]:has(.${ROW_MARK}){align-content:start!important;row-gap:4px!important;}`;
  (document.head || document.documentElement).appendChild(style);
}
installRowCss();

export function createNodeModeToggleRowWidget(
  targetNode: LGraphNode,
  controller: any,
  nodeKey: string,
): NodeModeToggleRowWidget {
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
    // Must accept clicks so the whole row is a hit area.
    pointerEvents: "auto",
  });

  const toggleEl = document.createElement("button");
  toggleEl.type = "button";
  // Fixed width/height: "yes" and "no" render at different widths, which used to
  // make the pill resize when toggled. Lock every box dimension instead.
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

  const state = {label: "", toggled: false};

  const widget = controller.addDOMWidget(
    `RGTHREE_TOGGLE_AND_NAV_${nodeKey}`,
    "RGTHREE_FAST_GROUP",
    element,
    {
      serialize: true,
      getMinHeight: () => 24,
      // LiteGraph serializes DOM widgets through widget.value, which reads these.
      getValue: () => state.toggled,
      setValue: (value: unknown) => {
        if (typeof value === "boolean") state.toggled = value;
      },
    },
  ) as NodeModeToggleRowWidget;
  (widget as any).computeSize = (width: number) => [width, 24];
  widget.nodeKey = nodeKey;
  widget.targetNode = targetNode;

  // Decided once, from the document, before the row is attached. Re-checking
  // `closest("[data-node-id]")` on every update meant the first frame (row not yet
  // attached) took the classic palette and then flipped to the Vue palette, which
  // is the one-frame style jump on refresh.
  const isVueRenderer = !!document.querySelector("[data-node-id]");
  const setStyle = (el: HTMLElement, property: string, value: string, applied: Map<string, string>) => {
    if (applied.get(property) === value) return;
    el.style.setProperty(property, value);
    applied.set(property, value);
  };
  const barStyles = new Map<string, string>();
  const labelStyles = new Map<string, string>();
  const toggleStyles = new Map<string, string>();
  const navStyles = new Map<string, string>();
  const dotStyles = new Map<string, string>();
  const textStyles = new Map<string, string>();

  const applyRendererStyles = (isVue: boolean) => {
    if (isVue) {
      setStyle(bar, "background", "var(--input, #313235)", barStyles);
      setStyle(bar, "border", "0", barStyles);
      setStyle(bar, "border-radius", "6px", barStyles);
      setStyle(navEl, "color", "var(--muted-foreground, #9ca3af)", navStyles);
      setStyle(navEl, "border-left", "1px solid var(--border, #3c3d42)", navStyles);
    } else {
      setStyle(bar, "background", LiteGraph.WIDGET_BGCOLOR, barStyles);
      setStyle(bar, "border", `1px solid ${LiteGraph.WIDGET_OUTLINE_COLOR}`, barStyles);
      setStyle(bar, "border-radius", "12px", barStyles);
      setStyle(navEl, "color", "#89A", navStyles);
      setStyle(navEl, "border-left", `1px solid ${LiteGraph.WIDGET_OUTLINE_COLOR}`, navStyles);
    }
    setStyle(labelEl, "color", isVue ? "var(--foreground, #eee)" : LiteGraph.WIDGET_TEXT_COLOR, labelStyles);
  };
  // Apply before the element is ever attached, so the very first paint is correct.
  applyRendererStyles(isVueRenderer);

  const api = {
    state,
    get label() { return state.label; },
    set label(v: string) { state.label = v; },
    get toggled() { return state.toggled; },
    set toggled(v: boolean) {
      state.toggled = v;
      api.updateView();
    },
    updateView: () => {
      const isVue = isVueRenderer;
      applyRendererStyles(isVue);
      if (labelEl.textContent !== state.label) labelEl.textContent = state.label;
      if (element.title !== state.label) element.title = state.label;
      const value = state.toggled ? "yes" : "no";
      if (toggleText.textContent !== value) toggleText.textContent = value;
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
      if (toggleEl.getAttribute("aria-pressed") !== pressed) toggleEl.setAttribute("aria-pressed", pressed);
      const navDisplay = controller.properties?.["showNav"] === false ? "none" : "";
      if (navEl.style.display !== navDisplay) navEl.style.display = navDisplay;
    },
    doModeChange: (force?: boolean, skipOtherNodeCheck?: boolean) => {
      let newValue = force == null ? targetNode.mode === controller.modeOff : force;
      if (skipOtherNodeCheck !== true) {
        const restriction = String(controller.properties?.["toggleRestriction"] ?? "");
        if (newValue && restriction.includes(" one")) {
          // Honour the same "max one" / "always one" rule as the group controller.
          for (const other of controller.widgets) {
            if (other === widget) continue;
            if (other.element?.rgthreeApi?.toggled) other.element.rgthreeApi.doModeChange?.(false, true);
          }
        } else if (!newValue && restriction === "always one") {
          newValue = controller.widgets.every(
            (other: any) => other === widget || !other.element?.rgthreeApi?.toggled,
          );
        }
      }
      changeModeOfNodes(targetNode, newValue ? controller.modeOn : controller.modeOff);
      api.toggled = newValue;
      targetNode.graph?.setDirtyCanvas(true, false);
    },
    toggle: (value?: boolean) => {
      value = value == null ? !state.toggled : value;
      if (value !== state.toggled) api.doModeChange();
    },
    // Keep the original boolean value format so existing workflows stay compatible.
    serializeValue: () => state.toggled,
  };
  (element as any).rgthreeApi = api;
  (widget as any).serializeValue = api.serializeValue;
  Object.defineProperty(widget, "label", {
    get: () => state.label,
    set: (v: string) => { state.label = v; },
    configurable: true,
  });
  Object.defineProperty(widget, "toggled", {
    get: () => state.toggled,
    set: (v: boolean) => { api.toggled = v; },
    configurable: true,
  });

  toggleEl.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    api.toggle();
  });
  // Clicking anywhere on the row toggles it; the nav arrow keeps its own action.
  element.addEventListener("click", (event) => {
    if (event.target === navEl || navEl.contains(event.target as Node)) return;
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
    event.preventDefault();
    event.stopPropagation();
    const canvas = app.canvas as TLGraphCanvas;
    canvas.centerOnNode(targetNode);
    const zoomCurrent = canvas.ds?.scale || 1;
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
