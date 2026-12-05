import type {
  LGraphNode,
  LGraph as TLGraph,
  LGraphCanvas as TLGraphCanvas,
  Size,
  LGraphGroup,
  Point,
} from "@comfyorg/frontend";

import {app} from "scripts/app.js";
import {RgthreeBaseVirtualNode} from "./base_node.js";
import {rgthree} from "./rgthree.js";
import {NodeTypesString} from "./constants.js";
import {SERVICE as FAST_GROUPS_SERVICE} from "./services/fast_groups_service.js";
import { ROW_MARK } from "./node_mode_toggle_row.js";
import { changeModeOfNodes, getGroupNodes } from "./utils.js";

const PROPERTY_SORT = "sort";
const PROPERTY_SORT_CUSTOM_ALPHA = "customSortAlphabet";
const PROPERTY_MATCH_COLORS = "matchColors";
const PROPERTY_MATCH_TITLE = "matchTitle";
const PROPERTY_SHOW_NAV = "showNav";
const PROPERTY_SHOW_ALL_GRAPHS = "showAllGraphs";
const PROPERTY_RESTRICTION = "toggleRestriction";

function getFastGroupKey(group: LGraphGroup) {
  const graphId = group.graph?.id ?? app.graph.id;
  return `${graphId}:${(group as any).id ?? group.title}`;
}

/**
 * Fast Muter implementation that looks for groups in the workflow and adds toggles to mute them.
 */
export abstract class BaseFastGroupsModeChanger extends RgthreeBaseVirtualNode {
  static override type = NodeTypesString.FAST_GROUPS_MUTER;
  static override title = NodeTypesString.FAST_GROUPS_MUTER;

  static override exposedActions = ["Mute all", "Enable all", "Toggle all"];

  readonly modeOn: number = LiteGraph.ALWAYS;
  readonly modeOff: number = LiteGraph.NEVER;

  private debouncerTempWidth: number = 0;
  tempSize: Point | null = null;

  // We don't need to serizalize since we'll just be checking group data on startup anyway
  override serialize_widgets = false;

  protected helpActions = "mute and unmute";

  static "@matchColors" = {
    type: "combo",
    values: ["red", "brown", "green", "blue", "pale_blue", "cyan", "purple", "yellow", "black"],
    // ComfyUI's combo widget supports multi-select; the value stays a string so
    // existing workflows (comma-separated hex or names) keep working.
    multi_select: true,
  };
  static "@matchTitle" = {type: "string"};
  static "@showNav" = {type: "boolean"};
  static "@showAllGraphs" = {type: "boolean"};
  static "@sort" = {
    type: "combo",
    values: ["position", "alphanumeric", "custom alphabet"],
  };
  static "@customSortAlphabet" = {type: "string"};

  // 🤮 Can't define property types as override any longer.
  // override properties!: RgthreeBaseVirtualNode["properties"] & {
  //   [PROPERTY_MATCH_COLORS]: string;
  //   [PROPERTY_MATCH_TITLE]: string;
  //   [PROPERTY_SHOW_NAV]: boolean;
  //   [PROPERTY_SHOW_ALL_GRAPHS]: boolean;
  //   [PROPERTY_SORT]: string;
  //   [PROPERTY_SORT_CUSTOM_ALPHA]: string;
  //   [PROPERTY_RESTRICTION]: string;
  // };

  static "@toggleRestriction" = {
    type: "combo",
    values: ["default", "max one", "always one"],
  };

  constructor(title = FastGroupsMuter.title) {
    super(title);
    this.properties[PROPERTY_MATCH_COLORS] = "";
    this.properties[PROPERTY_MATCH_TITLE] = "";
    this.properties[PROPERTY_SHOW_NAV] = true;
    this.properties[PROPERTY_SHOW_ALL_GRAPHS] = true;
    this.properties[PROPERTY_SORT] = "position";
    this.properties[PROPERTY_SORT_CUSTOM_ALPHA] = "";
    this.properties[PROPERTY_RESTRICTION] = "default";
  }

  override onConstructed(): boolean {
    this.addOutput("OPT_CONNECTION", "*");
    this.hookPropertyChanges();
    return super.onConstructed();
  }

  /**
   * Re-render as soon as a relevant property changes. The properties panel writes
   * through `setProperty`; a plain `properties.x = y` assignment fires nothing in
   * this LiteGraph build, so that method is wrapped here.
   */
  private hookPropertyChanges() {
    const watched = new Set([
      PROPERTY_MATCH_COLORS,
      PROPERTY_MATCH_TITLE,
      PROPERTY_SHOW_NAV,
      PROPERTY_SHOW_ALL_GRAPHS,
      PROPERTY_SORT,
      PROPERTY_SORT_CUSTOM_ALPHA,
      PROPERTY_RESTRICTION,
    ]);
    const original = (this as any).setProperty;
    if (typeof original !== "function" || (this as any).__rgthreePropsHooked) return;
    (this as any).__rgthreePropsHooked = true;
    (this as any).setProperty = (name: string, value: unknown) => {
      const result = original.call(this, name, value);
      if (watched.has(name)) {
        FAST_GROUPS_SERVICE.refreshNow();
      }
      return result;
    };
  }

  override onAdded(graph: TLGraph): void {
    FAST_GROUPS_SERVICE.addFastGroupNode(this);
  }

  override onRemoved(): void {
    FAST_GROUPS_SERVICE.removeFastGroupNode(this);
  }

  refreshWidgets() {
    const canvas = app.canvas as TLGraphCanvas;
    let sort = this.getPropString(PROPERTY_SORT, '') || "position";
    let customAlphabet: string[] | null = null;
    if (sort === "custom alphabet") {
      const customAlphaStr = this.getPropString(PROPERTY_SORT_CUSTOM_ALPHA, '').replace(/\n/g, "");
      if (customAlphaStr && customAlphaStr.trim()) {
        customAlphabet = customAlphaStr.includes(",")
          ? customAlphaStr.toLocaleLowerCase().split(",")
          : customAlphaStr.toLocaleLowerCase().trim().split("");
      }
      if (!customAlphabet?.length) {
        sort = "alphanumeric";
        customAlphabet = null;
      }
    }

    const groups = [...FAST_GROUPS_SERVICE.getGroups(sort)];
    // The service will return pre-sorted groups for alphanumeric and position. If this node has a
    // custom sort, then we need to sort it manually.
    if (customAlphabet?.length) {
      groups.sort((a, b) => {
        let aIndex = -1;
        let bIndex = -1;
        // Loop and find indexes. As we're finding multiple, a single for loop is more efficient.
        for (const [index, alpha] of customAlphabet!.entries()) {
          aIndex =
            aIndex < 0 ? (a.title.toLocaleLowerCase().startsWith(alpha) ? index : -1) : aIndex;
          bIndex =
            bIndex < 0 ? (b.title.toLocaleLowerCase().startsWith(alpha) ? index : -1) : bIndex;
          if (aIndex > -1 && bIndex > -1) {
            break;
          }
        }
        // Now compare.
        if (aIndex > -1 && bIndex > -1) {
          const ret = aIndex - bIndex;
          if (ret === 0) {
            return a.title.localeCompare(b.title);
          }
          return ret;
        } else if (aIndex > -1) {
          return -1;
        } else if (bIndex > -1) {
          return 1;
        }
        return a.title.localeCompare(b.title);
      });
    }

    // See if we're filtering by colors, and match against the built-in keywords and actuial hex
    // values.
    let filterColors = (
      (this.properties?.[PROPERTY_MATCH_COLORS] as string)?.split(",") || []
    ).filter((c) => c.trim());
    if (filterColors.length) {
      filterColors = filterColors.map((color) => {
        color = color.trim().toLocaleLowerCase();
        if (LGraphCanvas.node_colors[color]) {
          color = LGraphCanvas.node_colors[color]!.groupcolor;
        }
        color = color.replace("#", "").toLocaleLowerCase();
        if (color.length === 3) {
          color = color.replace(/(.)(.)(.)/, "$1$1$2$2$3$3");
        }
        return `#${color}`;
      });
    }

    // Go over the groups
    let index = 0;
    for (const group of groups) {
      if (filterColors.length) {
        let groupColor = group.color?.replace("#", "").trim().toLocaleLowerCase();
        if (!groupColor) {
          continue;
        }
        if (groupColor.length === 3) {
          groupColor = groupColor.replace(/(.)(.)(.)/, "$1$1$2$2$3$3");
        }
        groupColor = `#${groupColor}`;
        if (!filterColors.includes(groupColor)) {
          continue;
        }
      }
      const matchTitle = this.getPropString(PROPERTY_MATCH_TITLE, '').trim();
      if (matchTitle) {
        try {
          if (!new RegExp(matchTitle, "i").exec(group.title)) {
            continue;
          }
        } catch (e) {
          console.error(e);
          continue;
        }
      }
      const showAllGraphs = this.properties?.[PROPERTY_SHOW_ALL_GRAPHS];
      if (!showAllGraphs && group.graph !== app.canvas.getCurrentGraph()) {
        continue;
      }
      let isDirty = false;
      const widgetLabel = `Enable ${group.title}`;
      const groupKey = getFastGroupKey(group);
      let widget = this.widgets.find(
        (w) => (w as FastGroupsToggleRowWidget).fastGroupKey === groupKey,
      ) as FastGroupsToggleRowWidget;
      if (!widget) {
        this.tempSize = [...this.size] as Size;
        widget = createFastGroupsToggleRowWidget(group, this, groupKey);
        this.setSize(this.computeSize());
        isDirty = true;
      }
      widget.group = group;
      if (widget.label != widgetLabel) {
        widget.label = widgetLabel;
        isDirty = true;
      }
      if (
        group.rgthree_hasAnyActiveNode != null &&
        widget.toggled != group.rgthree_hasAnyActiveNode
      ) {
        widget.toggled = group.rgthree_hasAnyActiveNode;
        isDirty = true;
      }
      if (this.widgets[index] !== widget) {
        const oldIndex = this.widgets.findIndex((w) => w === widget);
        this.widgets.splice(index, 0, this.widgets.splice(oldIndex, 1)[0]!);
        isDirty = true;
      }
      // Only touch the DOM when this row actually changed. Calling updateView()
      // unconditionally made every poll pass repaint all rows.
      if (isDirty) {
        widget.element?.rgthreeApi?.updateView();
        this.setDirtyCanvas(true, false);
      }
      index++;
    }

    // Remove everything past the rows we just kept. `index` must not advance here:
    // each removal shifts the array left, so a post-increment would skip entries.
    while ((this.widgets || [])[index]) {
      this.removeWidget(index);
    }
  }

  override computeSize(out?: Point) {
    let size = super.computeSize(out) as [number, number];
    if (this.tempSize) {
      size[0] = Math.max(this.tempSize[0], size[0]);
      // We sometimes get repeated calls to compute size, so debounce before clearing.
      this.debouncerTempWidth && clearTimeout(this.debouncerTempWidth);
      this.debouncerTempWidth = setTimeout(() => {
        this.tempSize = null;
      }, 32);
    }
    // Preserve a taller, user-resized node. Without this, computeSize returns just
    // the content height and the node snaps back to its default size on reload.
    if (!this.flags?.collapsed) {
      size[1] = Math.max(size[1], this.size?.[1] ?? 0);
    }
    setTimeout(() => {
      this.graph?.setDirtyCanvas(true, true);
    }, 16);
    return size;
  }

  override async handleAction(action: string) {
    if (action === "Mute all" || action === "Bypass all") {
      const alwaysOne = this.properties?.[PROPERTY_RESTRICTION] === "always one";
      for (const [index, widget] of this.widgets.entries()) {
        (widget as any)?.element?.rgthreeApi?.doModeChange(alwaysOne && !index ? true : false, true);
      }
    } else if (action === "Enable all") {
      const onlyOne = this.getPropString(PROPERTY_RESTRICTION,'').includes(" one");
      for (const [index, widget] of this.widgets.entries()) {
        (widget as any)?.element?.rgthreeApi?.doModeChange(onlyOne && index > 0 ? false : true, true);
      }
    } else if (action === "Toggle all") {
      const onlyOne = this.getPropString(PROPERTY_RESTRICTION,'').includes(" one");
      let foundOne = false;
      for (const [index, widget] of this.widgets.entries()) {
        // If you have only one, then we'll stop at the first.
        let newValue: boolean = onlyOne && foundOne ? false : !(widget as any).element?.rgthreeApi?.toggled;
        foundOne = foundOne || newValue;
        (widget as any)?.element?.rgthreeApi?.doModeChange(newValue, true);
      }
      // And if you have always one, then we'll flip the last
      if (!foundOne && this.properties?.[PROPERTY_RESTRICTION] === "always one") {
        (this.widgets[this.widgets.length - 1] as any)?.element?.rgthreeApi?.doModeChange(true, true);
      }
    }
  }

  override getHelp() {
    return `
      <p>The ${this.type!.replace(
        "(rgthree)",
        "",
      )} is an input-less node that automatically collects all groups in your current
      workflow and allows you to quickly ${this.helpActions} all nodes within the group.</p>
      <ul>
        <li>
          <p>
            <strong>Properties.</strong> You can change the following properties (by right-clicking
            on the node, and select "Properties" or "Properties Panel" from the menu):
          </p>
          <ul>
            <li><p>
              <code>${PROPERTY_MATCH_COLORS}</code> - Only add groups that match the provided
              colors. Can be ComfyUI colors (red, pale_blue) or hex codes (#a4d399). Multiple can be
              added, comma delimited.
            </p></li>
            <li><p>
              <code>${PROPERTY_MATCH_TITLE}</code> - Filter the list of toggles by title match
              (string match, or regular expression).
            </p></li>
            <li><p>
              <code>${PROPERTY_SHOW_NAV}</code> - Add / remove a quick navigation arrow to take you
              to the group. <i>(default: true)</i>
            </p></li>
            <li><p>
              <code>${PROPERTY_SHOW_ALL_GRAPHS}</code> - Show groups from all [sub]graphs in the
              workflow. <i>(default: true)</i>
            </p></li>
            <li><p>
              <code>${PROPERTY_SORT}</code> - Sort the toggles' order by "alphanumeric", graph
              "position", or "custom alphabet". <i>(default: "position")</i>
            </p></li>
            <li>
              <p>
                <code>${PROPERTY_SORT_CUSTOM_ALPHA}</code> - When the
                <code>${PROPERTY_SORT}</code> property is "custom alphabet" you can define the
                alphabet to use here, which will match the <i>beginning</i> of each group name and
                sort against it. If group titles do not match any custom alphabet entry, then they
                will be put after groups that do, ordered alphanumerically.
              </p>
              <p>
                This can be a list of single characters, like "zyxw..." or comma delimited strings
                for more control, like "sdxl,pro,sd,n,p".
              </p>
              <p>
                Note, when two group title match the same custom alphabet entry, the <i>normal
                alphanumeric alphabet</i> breaks the tie. For instance, a custom alphabet of
                "e,s,d" will order groups names like "SDXL, SEGS, Detailer" eventhough the custom
                alphabet has an "e" before "d" (where one may expect "SE" to be before "SD").
              </p>
              <p>
                To have "SEGS" appear before "SDXL" you can use longer strings. For instance, the
                custom alphabet value of "se,s,f" would work here.
              </p>
            </li>
            <li><p>
              <code>${PROPERTY_RESTRICTION}</code> - Optionally, attempt to restrict the number of
              widgets that can be enabled to a maximum of one, or always one.
              </p>
              <p><em><strong>Note:</strong> If using "max one" or "always one" then this is only
              enforced when clicking a toggle on this node; if nodes within groups are changed
              outside of the initial toggle click, then these restriction will not be enforced, and
              could result in a state where more than one toggle is enabled. This could also happen
              if nodes are overlapped with multiple groups.
            </p></li>

          </ul>
        </li>
      </ul>`;
  }
}

/**
 * Fast Bypasser implementation that looks for groups in the workflow and adds toggles to mute them.
 */
export class FastGroupsMuter extends BaseFastGroupsModeChanger {
  static override type = NodeTypesString.FAST_GROUPS_MUTER;
  static override title = NodeTypesString.FAST_GROUPS_MUTER;
  override comfyClass = NodeTypesString.FAST_GROUPS_MUTER;

  static override exposedActions = ["Bypass all", "Enable all", "Toggle all"];

  protected override helpActions = "mute and unmute";

  override readonly modeOn: number = LiteGraph.ALWAYS;
  override readonly modeOff: number = LiteGraph.NEVER;

  constructor(title = FastGroupsMuter.title) {
    super(title);
    this.onConstructed();
  }
}

/**
 * The PowerLoraLoaderHeaderWidget that renders a toggle all switch, as well as some title info
 * (more necessary for the double model & clip strengths to label them).
 */
type FastGroupsToggleRowWidget = any;

function createFastGroupsToggleRowWidget(
  group: LGraphGroup,
  node: BaseFastGroupsModeChanger,
  fastGroupKey: string,
): FastGroupsToggleRowWidget {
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

  // Row capsule matches native 2.0 input geometry exactly: h-6 (24px), rounded-md
  // (6px), flush with the widget grid cell (grid provides the 12px edge padding
  // and 4px row gap). Fixed heights keep stretching from fattening rows. The
  // default surface is the Vue input token; updateView swaps to the LiteGraph
  // palette when mounted on the classic canvas.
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

  // Toggle is a readable inset pill (segmented-control feel) so the state is
  // obvious on the lighter 2.0 surface instead of a near-invisible dot. Width is
  // locked because "yes"/"no" differ in width and used to resize the pill.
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
  navEl.title = "Go to group";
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

  const widget = node.addDOMWidget(
    `RGTHREE_TOGGLE_AND_NAV_${fastGroupKey}`,
    "RGTHREE_FAST_GROUP",
    element,
    {serialize: false, getMinHeight: () => 24},
  ) as FastGroupsToggleRowWidget;
  // Classic LiteGraph positions DOM widgets by computeSize height; give a real row
  // height so rows don't collapse/overlap. Vue ignores this and uses the grid.
  (widget as any).computeSize = (width: number) => [width, 24];
  widget.fastGroupKey = fastGroupKey;
  widget.group = group;

  const state = {label: "", toggled: false};
  // Decided once. Re-checking on every update meant the first frame (row not yet
  // attached) used the classic palette and then flipped to the Vue one.
  const isVueRenderer = !!document.querySelector("[data-node-id]");
  const api = {
    state,
    get label() {
      return state.label;
    },
    set label(v: string) {
      state.label = v;
    },
    get toggled() {
      return state.toggled;
    },
    set toggled(v: boolean) {
      state.toggled = v;
      api.updateView();
    },
    updateView: () => {
      const isVue = isVueRenderer;
      if (isVue) {
        bar.style.background = "var(--input, #313235)";
        bar.style.border = "0";
        bar.style.borderRadius = "6px";
        labelEl.style.color = "var(--foreground, #eee)";
        navEl.style.color = "var(--muted-foreground, #9ca3af)";
        navEl.style.borderLeft = "1px solid var(--border, #3c3d42)";
        toggleEl.style.background = state.toggled ? "rgba(137,153,170,.22)" : "rgba(0,0,0,.28)";
        toggleEl.style.borderColor = state.toggled ? "#89A" : "var(--border, #3c3d42)";
      } else {
        bar.style.background = LiteGraph.WIDGET_BGCOLOR;
        bar.style.border = `1px solid ${LiteGraph.WIDGET_OUTLINE_COLOR}`;
        bar.style.borderRadius = "12px";
        labelEl.style.color = LiteGraph.WIDGET_TEXT_COLOR;
        navEl.style.color = "#89A";
        navEl.style.borderLeft = `1px solid ${LiteGraph.WIDGET_OUTLINE_COLOR}`;
        toggleEl.style.background = state.toggled ? "rgba(137,153,170,.25)" : "rgba(0,0,0,.35)";
        toggleEl.style.borderColor = state.toggled ? "#89A" : LiteGraph.WIDGET_OUTLINE_COLOR;
      }
      labelEl.textContent = state.label;
      element.title = state.label;
      toggleText.textContent = state.toggled ? "yes" : "no";
      toggleText.style.color = state.toggled
        ? (isVue ? "var(--foreground, #eee)" : LiteGraph.WIDGET_TEXT_COLOR)
        : (isVue ? "var(--muted-foreground, #b6bcc6)" : LiteGraph.WIDGET_SECONDARY_TEXT_COLOR);
      toggleDot.style.background = state.toggled ? "#9fc0e8" : "#6b7280";
      toggleDot.style.boxShadow = state.toggled ? "0 0 6px rgba(159,192,232,.8)" : "none";
      toggleEl.setAttribute("aria-pressed", String(state.toggled));
      navEl.style.display = node.properties?.[PROPERTY_SHOW_NAV] === false ? "none" : "";
    },
    doModeChange: (force?: boolean, skipOtherNodeCheck?: boolean) => {
      widget.group.recomputeInsideNodes();
      const hasAnyActiveNodes = getGroupNodes(widget.group).some(
        (n) => n.mode === LiteGraph.ALWAYS,
      );
      let newValue = force != null ? force : !hasAnyActiveNodes;
      if (skipOtherNodeCheck !== true) {
        if (newValue && node.getPropString(PROPERTY_RESTRICTION, "").includes(" one")) {
          for (const other of node.widgets) {
            const otherApi = (other as any).element?.rgthreeApi;
            if (typeof otherApi?.doModeChange === "function") otherApi.doModeChange(false, true);
          }
        } else if (!newValue && node.properties?.[PROPERTY_RESTRICTION] === "always one") {
          newValue = node.widgets.every(
            (other) => other === widget || !(other as any).element?.rgthreeApi?.toggled,
          );
        }
      }
      changeModeOfNodes(
        getGroupNodes(widget.group),
        newValue ? node.modeOn : node.modeOff,
      );
      widget.group.rgthree_hasAnyActiveNode = newValue;
      api.toggled = newValue;
      widget.group.graph?.setDirtyCanvas(true, false);
    },
    toggle: (value?: boolean) => {
      value = value == null ? !state.toggled : value;
      if (value !== state.toggled) api.doModeChange();
    },
    serializeValue: () => ({toggled: state.toggled}),
  };
  (element as any).rgthreeApi = api;
  Object.defineProperty(widget, "label", {
    get: () => state.label,
    set: (v: string) => {
      state.label = v;
    },
    configurable: true,
  });
  Object.defineProperty(widget, "toggled", {
    get: () => state.toggled,
    set: (v: boolean) => {
      api.toggled = v;
    },
    configurable: true,
  });

  toggleEl.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    api.toggle();
  });
  // Clicking anywhere on the row toggles the group; nav keeps its own action.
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
    canvas.centerOnNode(widget.group);
    const zoomCurrent = canvas.ds?.scale || 1;
    const zoomX = canvas.canvas.width / widget.group._size[0] - 0.02;
    const zoomY = canvas.canvas.height / widget.group._size[1] - 0.02;
    canvas.setZoom(Math.min(zoomCurrent, zoomX, zoomY), [
      canvas.canvas.width / 2,
      canvas.canvas.height / 2,
    ]);
    canvas.setDirty(true, true);
  });

  api.updateView();
  return widget;
}

app.registerExtension({
  name: "rgthree.FastGroupsMuter",
  registerCustomNodes() {
    FastGroupsMuter.setUp();
  },
  loadedGraphNode(node: LGraphNode) {
    if (node.type == FastGroupsMuter.title) {
      (node as FastGroupsMuter).tempSize = [...node.size] as Point;
    }
  },
});
