import type {LGraphGroup as TLGraphGroup} from "@comfyorg/frontend";
import type {BaseFastGroupsModeChanger} from "../fast_groups_muter.js";

import {app} from "scripts/app.js";
import {getGraphDependantNodeKey, getGroupNodes, reduceNodesDepthFirst} from "../utils.js";
import {watchGraphChanges} from "../utils_graph_change.js";

type Vector4 = [number, number, number, number];



/**
 * A service that keeps global state that can be shared by multiple FastGroupsMuter or
 * FastGroupsBypasser nodes rather than calculate it on it's own.
 */
class FastGroupsService {
  private msThreshold = 400;
  private msLastUnsorted = 0;
  private msLastAlpha = 0;
  private msLastPosition = 0;

  private groupsUnsorted: TLGraphGroup[] = [];
  private groupsSortedAlpha: TLGraphGroup[] = [];
  private groupsSortedPosition: TLGraphGroup[] = [];

  private readonly fastGroupNodes: BaseFastGroupsModeChanger[] = [];

  private runScheduledForMs: number | null = null;
  private runScheduleTimeout: number | null = null;
  private runScheduleAnimation: number | null = null;

  private cachedNodeBoundings: {[key: string]: Vector4} | null = null;

  /** Graphs currently watched for `change`, and their unsubscribe handles. */
  private watchedGraphs = new Set<any>();
  private unsubscribers: Array<() => void> = [];

  constructor() {
    // Listeners live on the controller nodes themselves; see refreshNow().
  }

  /** Recompute group membership and refresh every controller immediately. */
  refreshNow() {
    if (!this.fastGroupNodes.length) return;
    this.invalidateGroups();
    for (const node of this.fastGroupNodes) {
      node.refreshWidgets();
    }
  }

  addFastGroupNode(node: BaseFastGroupsModeChanger) {
    this.fastGroupNodes.push(node);
    // A newly added node may belong to a different workflow. Invalidate once and coalesce the
    // registrations from a graph load into a single refresh on the next frame.
    this.invalidateGroups();
    this.subscribeGraphChanges();
    this.scheduleRun(32);
  }

  removeFastGroupNode(node: BaseFastGroupsModeChanger) {
    const index = this.fastGroupNodes.indexOf(node);
    if (index > -1) {
      this.fastGroupNodes.splice(index, 1);
    }
    // If we have no more group nodes, then clear out data; it could be because of a canvas clear.
    if (!this.fastGroupNodes?.length) {
      this.clearScheduledRun();
      this.unsubscribeGraphChanges();
    }
    this.invalidateGroups();
    this.scheduleRun(32);
  }

  /**
   * Watch `graph.change` on the current graph (and its subgraphs) so any mutation
   * — including dragging a node into or out of a group — schedules a refresh.
   */
  private subscribeGraphChanges() {
    if (this.unsubscribers.length) return;
    const addGraph = (graph: any) => {
      if (!graph || this.watchedGraphs.has(graph)) return;
      this.watchedGraphs.add(graph);
      this.unsubscribers.push(
        watchGraphChanges(graph, () => this.scheduleRun(30)),
      );
    };
    addGraph(app.graph);
    // Subgraphs are separate LGraph instances with their own change hook.
    const subgraphs = (app.graph as any)?.subgraphs;
    if (subgraphs?.values) {
      for (const sub of subgraphs.values()) addGraph(sub);
    }
  }

  private unsubscribeGraphChanges() {
    for (const off of this.unsubscribers) {
      try {
        off();
      } catch (e) {
        console.error(e);
      }
    }
    this.unsubscribers.length = 0;
    this.watchedGraphs.clear();
  }

  private invalidateGroups() {
    this.groupsUnsorted = [];
    this.groupsSortedAlpha = [];
    this.groupsSortedPosition = [];
    this.cachedNodeBoundings = null;
    this.msLastUnsorted = 0;
    this.msLastAlpha = 0;
    this.msLastPosition = 0;
  }

  private run() {
    // We only run if we're scheduled, so if we're not, then bail.
    if (!this.runScheduledForMs) {
      return;
    }
    this.clearScheduledRun();
    // Re-subscribe so a workflow switch (new graph object) keeps firing events.
    if (this.fastGroupNodes.length) this.subscribeGraphChanges();
    for (const node of this.fastGroupNodes) {
      node.refreshWidgets();
    }
  }

  private scheduleRun(ms = 500) {
    // If we got a request for an immediate schedule and already have on scheduled for longer, then
    // cancel the long one to expediate a fast one.
    if (this.runScheduledForMs && ms < this.runScheduledForMs) {
      this.clearScheduledRun();
    }
    if (!this.runScheduledForMs && this.fastGroupNodes.length) {
      this.runScheduledForMs = ms;
      this.runScheduleTimeout = setTimeout(() => {
        this.runScheduleAnimation = requestAnimationFrame(() => this.run());
      }, ms);
    }
  }

  private clearScheduledRun() {
    this.runScheduleTimeout && clearTimeout(this.runScheduleTimeout);
    this.runScheduleAnimation && cancelAnimationFrame(this.runScheduleAnimation);
    this.runScheduleTimeout = null;
    this.runScheduleAnimation = null;
    this.runScheduledForMs = null;
  }

  /**
   * Returns the boundings for all nodes on the graph, then clears it after a short delay. This is
   * to increase efficiency by caching the nodes' boundings when multiple groups are on the page.
   */
  getBoundingsForAllNodes() {
    if (!this.cachedNodeBoundings) {
      this.cachedNodeBoundings = reduceNodesDepthFirst(
        app.graph._nodes,
        (node, acc) => {
          let bounds = node.getBounding();
          // If the bounds are zero'ed out, then we could be a subgraph that hasn't rendered yet and
          // need to update them.
          if (bounds[0] === 0 && bounds[1] === 0 && bounds[2] === 0 && bounds[3] === 0) {
            const ctx = node.graph?.primaryCanvas?.canvas.getContext("2d");
            if (ctx) {
              node.updateArea(ctx);
              bounds = node.getBounding();
            }
          }
          acc[getGraphDependantNodeKey(node)] = bounds as Vector4;
        },
        {} as {[key: string]: Vector4},
      );
      setTimeout(() => {
        this.cachedNodeBoundings = null;
      }, 50);
    }
    return this.cachedNodeBoundings;
  }

  /**
   * This overrides `TLGraphGroup.prototype.recomputeInsideNodes` to be much more efficient when
   * calculating for many groups at once (only compute all nodes once in `getBoundingsForAllNodes`).
   */
  recomputeInsideNodesForGroup(group: TLGraphGroup) {
    // If the canvas is currently being dragged (includes if a group is being dragged around) then
    // don't recompute anything.
    if (app.canvas.isDragging) return;
    const cachedBoundings = this.getBoundingsForAllNodes();
    const nodes = group.graph!.nodes;
    group._children.clear();
    group.nodes.length = 0;

    for (const node of nodes) {
      const nodeBounding = cachedBoundings[getGraphDependantNodeKey(node)];
      const nodeCenter =
        nodeBounding &&
        ([nodeBounding[0] + nodeBounding[2] * 0.5, nodeBounding[1] + nodeBounding[3] * 0.5] as [
          number,
          number,
        ]);
      if (nodeCenter) {
        const grouBounds = group._bounding as unknown as [number, number, number, number];
        if (
          nodeCenter[0] >= grouBounds[0] &&
          nodeCenter[0] < grouBounds[0] + grouBounds[2] &&
          nodeCenter[1] >= grouBounds[1] &&
          nodeCenter[1] < grouBounds[1] + grouBounds[3]
        ) {
          group._children.add(node);
          group.nodes.push(node);
        }
      }
    }
  }

  /**
   * Everything goes through getGroupsUnsorted, so we only get groups once. However, LiteGraph's
   * `recomputeInsideNodes` is inefficient when calling multiple groups (it iterates over all nodes
   * each time). So, we'll do our own dang thing, once.
   */
  private getGroupsUnsorted(now: number) {
    const canvas = app.canvas;
    const graph = canvas.getCurrentGraph() ?? app.graph;

    if (
      // Don't recalculate nodes if we're moving a group (added by ComfyUI in app.js)
      // TODO: This doesn't look available anymore... ?
      !canvas.selected_group_moving &&
      (!this.groupsUnsorted.length || now - this.msLastUnsorted > this.msThreshold)
    ) {
      this.groupsUnsorted = [...graph._groups];
      const subgraphs = graph.subgraphs?.values();
      if (subgraphs) {
        let s;
        while ((s = subgraphs.next().value)) this.groupsUnsorted.push(...(s.groups ?? []));
      }
      for (const group of this.groupsUnsorted) {
        this.recomputeInsideNodesForGroup(group);
        group.rgthree_hasAnyActiveNode = getGroupNodes(group).some(
          (n) => n.mode === LiteGraph.ALWAYS,
        );
      }
      this.msLastUnsorted = now;
    }
    return this.groupsUnsorted;
  }

  private getGroupsAlpha(now: number) {
    if (!this.groupsSortedAlpha.length || now - this.msLastAlpha > this.msThreshold) {
      this.groupsSortedAlpha = [...this.getGroupsUnsorted(now)].sort((a, b) => {
        return a.title.localeCompare(b.title);
      });
      this.msLastAlpha = now;
    }
    return this.groupsSortedAlpha;
  }

  private getGroupsPosition(now: number) {
    if (!this.groupsSortedPosition.length || now - this.msLastPosition > this.msThreshold) {
      this.groupsSortedPosition = [...this.getGroupsUnsorted(now)].sort((a, b) => {
        // Sort by y, then x, clamped to 30.
        const aY = Math.floor(a._pos[1] / 30);
        const bY = Math.floor(b._pos[1] / 30);
        if (aY == bY) {
          const aX = Math.floor(a._pos[0] / 30);
          const bX = Math.floor(b._pos[0] / 30);
          return aX - bX;
        }
        return aY - bY;
      });
      this.msLastPosition = now;
    }
    return this.groupsSortedPosition;
  }

  getGroups(sort?: string) {
    const now = +new Date();
    if (sort === "alphanumeric") {
      return this.getGroupsAlpha(now);
    }
    if (sort === "position") {
      return this.getGroupsPosition(now);
    }
    return this.getGroupsUnsorted(now);
  }
}

/** The FastGroupsService singleton. */
export const SERVICE = new FastGroupsService();
