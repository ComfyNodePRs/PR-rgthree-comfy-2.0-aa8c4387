import { app } from "../../scripts/app.js";
import { RgthreeBaseVirtualNode } from "./base_node.js";
import { NodeTypesString } from "./constants.js";
import { SERVICE as FAST_GROUPS_SERVICE } from "./services/fast_groups_service.js";
import { ROW_MARK } from "./node_mode_toggle_row.js";
import { changeModeOfNodes, getGroupNodes } from "./utils.js";
const PROPERTY_SORT = "sort";
const PROPERTY_SORT_CUSTOM_ALPHA = "customSortAlphabet";
const PROPERTY_MATCH_COLORS = "matchColors";
const PROPERTY_MATCH_TITLE = "matchTitle";
const PROPERTY_SHOW_NAV = "showNav";
const PROPERTY_SHOW_ALL_GRAPHS = "showAllGraphs";
const PROPERTY_RESTRICTION = "toggleRestriction";
function getFastGroupKey(group) {
    var _a;
    var _b, _c;
    const graphId = (_b = (_a = group.graph) === null || _a === void 0 ? void 0 : _a.id) !== null && _b !== void 0 ? _b : app.graph.id;
    return `${graphId}:${(_c = group.id) !== null && _c !== void 0 ? _c : group.title}`;
}
export class BaseFastGroupsModeChanger extends RgthreeBaseVirtualNode {
    constructor(title = FastGroupsMuter.title) {
        super(title);
        this.modeOn = LiteGraph.ALWAYS;
        this.modeOff = LiteGraph.NEVER;
        this.debouncerTempWidth = 0;
        this.tempSize = null;
        this.serialize_widgets = false;
        this.helpActions = "mute and unmute";
        this.properties[PROPERTY_MATCH_COLORS] = "";
        this.properties[PROPERTY_MATCH_TITLE] = "";
        this.properties[PROPERTY_SHOW_NAV] = true;
        this.properties[PROPERTY_SHOW_ALL_GRAPHS] = true;
        this.properties[PROPERTY_SORT] = "position";
        this.properties[PROPERTY_SORT_CUSTOM_ALPHA] = "";
        this.properties[PROPERTY_RESTRICTION] = "default";
    }
    onConstructed() {
        this.addOutput("OPT_CONNECTION", "*");
        this.hookPropertyChanges();
        return super.onConstructed();
    }
    hookPropertyChanges() {
        const watched = new Set([
            PROPERTY_MATCH_COLORS,
            PROPERTY_MATCH_TITLE,
            PROPERTY_SHOW_NAV,
            PROPERTY_SHOW_ALL_GRAPHS,
            PROPERTY_SORT,
            PROPERTY_SORT_CUSTOM_ALPHA,
            PROPERTY_RESTRICTION,
        ]);
        const original = this.setProperty;
        if (typeof original !== "function" || this.__rgthreePropsHooked)
            return;
        this.__rgthreePropsHooked = true;
        this.setProperty = (name, value) => {
            const result = original.call(this, name, value);
            if (watched.has(name)) {
                FAST_GROUPS_SERVICE.refreshNow();
            }
            return result;
        };
    }
    onAdded(graph) {
        FAST_GROUPS_SERVICE.addFastGroupNode(this);
    }
    onRemoved() {
        FAST_GROUPS_SERVICE.removeFastGroupNode(this);
    }
    refreshWidgets() {
        var _a, _b, _c, _d, _e, _f;
        const canvas = app.canvas;
        let sort = this.getPropString(PROPERTY_SORT, '') || "position";
        let customAlphabet = null;
        if (sort === "custom alphabet") {
            const customAlphaStr = this.getPropString(PROPERTY_SORT_CUSTOM_ALPHA, '').replace(/\n/g, "");
            if (customAlphaStr && customAlphaStr.trim()) {
                customAlphabet = customAlphaStr.includes(",")
                    ? customAlphaStr.toLocaleLowerCase().split(",")
                    : customAlphaStr.toLocaleLowerCase().trim().split("");
            }
            if (!(customAlphabet === null || customAlphabet === void 0 ? void 0 : customAlphabet.length)) {
                sort = "alphanumeric";
                customAlphabet = null;
            }
        }
        const groups = [...FAST_GROUPS_SERVICE.getGroups(sort)];
        if (customAlphabet === null || customAlphabet === void 0 ? void 0 : customAlphabet.length) {
            groups.sort((a, b) => {
                let aIndex = -1;
                let bIndex = -1;
                for (const [index, alpha] of customAlphabet.entries()) {
                    aIndex =
                        aIndex < 0 ? (a.title.toLocaleLowerCase().startsWith(alpha) ? index : -1) : aIndex;
                    bIndex =
                        bIndex < 0 ? (b.title.toLocaleLowerCase().startsWith(alpha) ? index : -1) : bIndex;
                    if (aIndex > -1 && bIndex > -1) {
                        break;
                    }
                }
                if (aIndex > -1 && bIndex > -1) {
                    const ret = aIndex - bIndex;
                    if (ret === 0) {
                        return a.title.localeCompare(b.title);
                    }
                    return ret;
                }
                else if (aIndex > -1) {
                    return -1;
                }
                else if (bIndex > -1) {
                    return 1;
                }
                return a.title.localeCompare(b.title);
            });
        }
        let filterColors = (((_b = (_a = this.properties) === null || _a === void 0 ? void 0 : _a[PROPERTY_MATCH_COLORS]) === null || _b === void 0 ? void 0 : _b.split(",")) || []).filter((c) => c.trim());
        if (filterColors.length) {
            filterColors = filterColors.map((color) => {
                color = color.trim().toLocaleLowerCase();
                if (LGraphCanvas.node_colors[color]) {
                    color = LGraphCanvas.node_colors[color].groupcolor;
                }
                color = color.replace("#", "").toLocaleLowerCase();
                if (color.length === 3) {
                    color = color.replace(/(.)(.)(.)/, "$1$1$2$2$3$3");
                }
                return `#${color}`;
            });
        }
        let index = 0;
        for (const group of groups) {
            if (filterColors.length) {
                let groupColor = (_c = group.color) === null || _c === void 0 ? void 0 : _c.replace("#", "").trim().toLocaleLowerCase();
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
                }
                catch (e) {
                    console.error(e);
                    continue;
                }
            }
            const showAllGraphs = (_d = this.properties) === null || _d === void 0 ? void 0 : _d[PROPERTY_SHOW_ALL_GRAPHS];
            if (!showAllGraphs && group.graph !== app.canvas.getCurrentGraph()) {
                continue;
            }
            let isDirty = false;
            const widgetLabel = `Enable ${group.title}`;
            const groupKey = getFastGroupKey(group);
            let widget = this.widgets.find((w) => w.fastGroupKey === groupKey);
            if (!widget) {
                this.tempSize = [...this.size];
                widget = createFastGroupsToggleRowWidget(group, this, groupKey);
                this.setSize(this.computeSize());
                isDirty = true;
            }
            widget.group = group;
            if (widget.label != widgetLabel) {
                widget.label = widgetLabel;
                isDirty = true;
            }
            if (group.rgthree_hasAnyActiveNode != null &&
                widget.toggled != group.rgthree_hasAnyActiveNode) {
                widget.toggled = group.rgthree_hasAnyActiveNode;
                isDirty = true;
            }
            if (this.widgets[index] !== widget) {
                const oldIndex = this.widgets.findIndex((w) => w === widget);
                this.widgets.splice(index, 0, this.widgets.splice(oldIndex, 1)[0]);
                isDirty = true;
            }
            if (isDirty) {
                (_f = (_e = widget.element) === null || _e === void 0 ? void 0 : _e.rgthreeApi) === null || _f === void 0 ? void 0 : _f.updateView();
                this.setDirtyCanvas(true, false);
            }
            index++;
        }
        while ((this.widgets || [])[index]) {
            this.removeWidget(index);
        }
    }
    computeSize(out) {
        var _a, _b;
        var _c;
        let size = super.computeSize(out);
        if (this.tempSize) {
            size[0] = Math.max(this.tempSize[0], size[0]);
            this.debouncerTempWidth && clearTimeout(this.debouncerTempWidth);
            this.debouncerTempWidth = setTimeout(() => {
                this.tempSize = null;
            }, 32);
        }
        if (!((_a = this.flags) === null || _a === void 0 ? void 0 : _a.collapsed)) {
            size[1] = Math.max(size[1], (_c = (_b = this.size) === null || _b === void 0 ? void 0 : _b[1]) !== null && _c !== void 0 ? _c : 0);
        }
        setTimeout(() => {
            var _a;
            (_a = this.graph) === null || _a === void 0 ? void 0 : _a.setDirtyCanvas(true, true);
        }, 16);
        return size;
    }
    async handleAction(action) {
        var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o;
        if (action === "Mute all" || action === "Bypass all") {
            const alwaysOne = ((_a = this.properties) === null || _a === void 0 ? void 0 : _a[PROPERTY_RESTRICTION]) === "always one";
            for (const [index, widget] of this.widgets.entries()) {
                (_c = (_b = widget === null || widget === void 0 ? void 0 : widget.element) === null || _b === void 0 ? void 0 : _b.rgthreeApi) === null || _c === void 0 ? void 0 : _c.doModeChange(alwaysOne && !index ? true : false, true);
            }
        }
        else if (action === "Enable all") {
            const onlyOne = this.getPropString(PROPERTY_RESTRICTION, '').includes(" one");
            for (const [index, widget] of this.widgets.entries()) {
                (_e = (_d = widget === null || widget === void 0 ? void 0 : widget.element) === null || _d === void 0 ? void 0 : _d.rgthreeApi) === null || _e === void 0 ? void 0 : _e.doModeChange(onlyOne && index > 0 ? false : true, true);
            }
        }
        else if (action === "Toggle all") {
            const onlyOne = this.getPropString(PROPERTY_RESTRICTION, '').includes(" one");
            let foundOne = false;
            for (const [index, widget] of this.widgets.entries()) {
                let newValue = onlyOne && foundOne ? false : !((_g = (_f = widget.element) === null || _f === void 0 ? void 0 : _f.rgthreeApi) === null || _g === void 0 ? void 0 : _g.toggled);
                foundOne = foundOne || newValue;
                (_j = (_h = widget === null || widget === void 0 ? void 0 : widget.element) === null || _h === void 0 ? void 0 : _h.rgthreeApi) === null || _j === void 0 ? void 0 : _j.doModeChange(newValue, true);
            }
            if (!foundOne && ((_k = this.properties) === null || _k === void 0 ? void 0 : _k[PROPERTY_RESTRICTION]) === "always one") {
                (_o = (_m = (_l = this.widgets[this.widgets.length - 1]) === null || _l === void 0 ? void 0 : _l.element) === null || _m === void 0 ? void 0 : _m.rgthreeApi) === null || _o === void 0 ? void 0 : _o.doModeChange(true, true);
            }
        }
    }
    getHelp() {
        return `
      <p>The ${this.type.replace("(rgthree)", "")} is an input-less node that automatically collects all groups in your current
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
BaseFastGroupsModeChanger.type = NodeTypesString.FAST_GROUPS_MUTER;
BaseFastGroupsModeChanger.title = NodeTypesString.FAST_GROUPS_MUTER;
BaseFastGroupsModeChanger.exposedActions = ["Mute all", "Enable all", "Toggle all"];
BaseFastGroupsModeChanger["@matchColors"] = {
    type: "combo",
    values: ["red", "brown", "green", "blue", "pale_blue", "cyan", "purple", "yellow", "black"],
    multi_select: true,
};
BaseFastGroupsModeChanger["@matchTitle"] = { type: "string" };
BaseFastGroupsModeChanger["@showNav"] = { type: "boolean" };
BaseFastGroupsModeChanger["@showAllGraphs"] = { type: "boolean" };
BaseFastGroupsModeChanger["@sort"] = {
    type: "combo",
    values: ["position", "alphanumeric", "custom alphabet"],
};
BaseFastGroupsModeChanger["@customSortAlphabet"] = { type: "string" };
BaseFastGroupsModeChanger["@toggleRestriction"] = {
    type: "combo",
    values: ["default", "max one", "always one"],
};
export class FastGroupsMuter extends BaseFastGroupsModeChanger {
    constructor(title = FastGroupsMuter.title) {
        super(title);
        this.comfyClass = NodeTypesString.FAST_GROUPS_MUTER;
        this.helpActions = "mute and unmute";
        this.modeOn = LiteGraph.ALWAYS;
        this.modeOff = LiteGraph.NEVER;
        this.onConstructed();
    }
}
FastGroupsMuter.type = NodeTypesString.FAST_GROUPS_MUTER;
FastGroupsMuter.title = NodeTypesString.FAST_GROUPS_MUTER;
FastGroupsMuter.exposedActions = ["Bypass all", "Enable all", "Toggle all"];
function createFastGroupsToggleRowWidget(group, node, fastGroupKey) {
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
    const widget = node.addDOMWidget(`RGTHREE_TOGGLE_AND_NAV_${fastGroupKey}`, "RGTHREE_FAST_GROUP", element, { serialize: false, getMinHeight: () => 24 });
    widget.computeSize = (width) => [width, 24];
    widget.fastGroupKey = fastGroupKey;
    widget.group = group;
    const state = { label: "", toggled: false };
    const isVueRenderer = !!document.querySelector("[data-node-id]");
    const api = {
        state,
        get label() {
            return state.label;
        },
        set label(v) {
            state.label = v;
        },
        get toggled() {
            return state.toggled;
        },
        set toggled(v) {
            state.toggled = v;
            api.updateView();
        },
        updateView: () => {
            var _a;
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
            }
            else {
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
            navEl.style.display = ((_a = node.properties) === null || _a === void 0 ? void 0 : _a[PROPERTY_SHOW_NAV]) === false ? "none" : "";
        },
        doModeChange: (force, skipOtherNodeCheck) => {
            var _a, _b, _c;
            widget.group.recomputeInsideNodes();
            const hasAnyActiveNodes = getGroupNodes(widget.group).some((n) => n.mode === LiteGraph.ALWAYS);
            let newValue = force != null ? force : !hasAnyActiveNodes;
            if (skipOtherNodeCheck !== true) {
                if (newValue && node.getPropString(PROPERTY_RESTRICTION, "").includes(" one")) {
                    for (const other of node.widgets) {
                        const otherApi = (_a = other.element) === null || _a === void 0 ? void 0 : _a.rgthreeApi;
                        if (typeof (otherApi === null || otherApi === void 0 ? void 0 : otherApi.doModeChange) === "function")
                            otherApi.doModeChange(false, true);
                    }
                }
                else if (!newValue && ((_b = node.properties) === null || _b === void 0 ? void 0 : _b[PROPERTY_RESTRICTION]) === "always one") {
                    newValue = node.widgets.every((other) => { var _a, _b; return other === widget || !((_b = (_a = other.element) === null || _a === void 0 ? void 0 : _a.rgthreeApi) === null || _b === void 0 ? void 0 : _b.toggled); });
                }
            }
            changeModeOfNodes(getGroupNodes(widget.group), newValue ? node.modeOn : node.modeOff);
            widget.group.rgthree_hasAnyActiveNode = newValue;
            api.toggled = newValue;
            (_c = widget.group.graph) === null || _c === void 0 ? void 0 : _c.setDirtyCanvas(true, false);
        },
        toggle: (value) => {
            value = value == null ? !state.toggled : value;
            if (value !== state.toggled)
                api.doModeChange();
        },
        serializeValue: () => ({ toggled: state.toggled }),
    };
    element.rgthreeApi = api;
    Object.defineProperty(widget, "label", {
        get: () => state.label,
        set: (v) => {
            state.label = v;
        },
        configurable: true,
    });
    Object.defineProperty(widget, "toggled", {
        get: () => state.toggled,
        set: (v) => {
            api.toggled = v;
        },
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
        canvas.centerOnNode(widget.group);
        const zoomCurrent = ((_a = canvas.ds) === null || _a === void 0 ? void 0 : _a.scale) || 1;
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
    loadedGraphNode(node) {
        if (node.type == FastGroupsMuter.title) {
            node.tempSize = [...node.size];
        }
    },
});
