import type { FlowBlock, FlowScope, FlowchartLabelMode } from "../types";

export type NodeShape = "pill" | "rect" | "parallelogram" | "diamond" | "subroutine";

export type LayoutNode = {
  id: string;
  kind:
    | "start"
    | "end"
    | "action"
    | "io"
    | "subroutine"
    | "branch"
    | "loop"
    | "return"
    | "jump"
    | "try";
  role?: "loop_init" | "loop_step";
  shape: NodeShape;
  label: string;
  fullLabel: string;
  line: number | null;
  endLine: number | null;
  cx: number;
  cy: number;
  boxW: number;
  boxH: number;
};

export type LayoutPoint = {
  x: number;
  y: number;
};

export type LayoutEdge = {
  id: string;
  fromId: string;
  toId: string;
  points: LayoutPoint[];
  label?: string;
  labelPos?: LayoutPoint;
  kind: "normal" | "true" | "false" | "loop_back" | "jump";
};

export type FlowDiagramLayout = {
  scopeId: string;
  scopeLabel: string;
  totalW: number;
  totalH: number;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
};

type Port = {
  nodeId: string;
  x: number;
  y: number;
  kind: LayoutEdge["kind"];
  label?: string;
};

type Fragment = {
  minX: number;
  maxX: number;
  spanY: number;
  entryId: string;
  entryX: number;
  entryY: number;
  exits: Port[];
  returnPorts: Port[];
  breakPorts: Port[];
  continuePorts: Port[];
  nodes: LayoutNode[];
  edges: LayoutEdge[];
};

const NODE_H = 44;
const DIAMOND_H = 58;
const PILL_H = 38;
const V_SPACE = 32;
const H_COL_SPACE = 44;
const RAIL_MARGIN = 30;
const LOOP_ENTRY_GAP = 16;
const CANVAS_PAD = 28;

function pickLabel(block: FlowBlock, labelMode: FlowchartLabelMode): string {
  if (labelMode === "code" && block.rawLabel) {
    return block.rawLabel;
  }
  return block.label;
}

function estimateTextW(text: string): number {
  let w = 0;
  for (const ch of text) {
    w += ch.charCodeAt(0) > 127 ? 13 : 7.6;
  }
  return w;
}

function clampBoxW(label: string, minW = 140, maxW = 340, extra = 36): number {
  return Math.round(Math.min(maxW, Math.max(minW, estimateTextW(label) + extra)));
}

function fitLabelToBox(text: string, boxW: number, horizontalPad: number): string {
  const maxTextW = Math.max(40, boxW - horizontalPad);
  if (estimateTextW(text) <= maxTextW) return text;
  let w = 0;
  let out = "";
  for (const ch of text) {
    const cw = ch.charCodeAt(0) > 127 ? 13 : 7.6;
    if (w + cw > maxTextW - 10) {
      return `${out}…`;
    }
    w += cw;
    out += ch;
  }
  return out;
}

function shiftFragment(frag: Fragment, dx: number, dy: number): Fragment {
  if (dx === 0 && dy === 0) return frag;
  const shiftPort = (p: Port): Port => ({ ...p, x: p.x + dx, y: p.y + dy });
  return {
    ...frag,
    minX: frag.minX + dx,
    maxX: frag.maxX + dx,
    entryX: frag.entryX + dx,
    entryY: frag.entryY + dy,
    exits: frag.exits.map(shiftPort),
    returnPorts: frag.returnPorts.map(shiftPort),
    breakPorts: frag.breakPorts.map(shiftPort),
    continuePorts: frag.continuePorts.map(shiftPort),
    nodes: frag.nodes.map((n) => ({ ...n, cx: n.cx + dx, cy: n.cy + dy })),
    edges: frag.edges.map((e) => ({
      ...e,
      points: e.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })),
      labelPos: e.labelPos ? { x: e.labelPos.x + dx, y: e.labelPos.y + dy } : undefined,
    })),
  };
}

function orthoPoints(x1: number, y1: number, x2: number, y2: number): LayoutPoint[] {
  if (Math.abs(x1 - x2) < 0.5) {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ];
  }
  const midY = Math.round((y1 + y2) / 2);
  return [
    { x: x1, y: y1 },
    { x: x1, y: midY },
    { x: x2, y: midY },
    { x: x2, y: y2 },
  ];
}

function segIntersectsBox(p1: LayoutPoint, p2: LayoutPoint, node: LayoutNode): boolean {
  const x1 = node.cx - node.boxW / 2 + 2;
  const x2 = node.cx + node.boxW / 2 - 2;
  const y1 = node.cy - node.boxH / 2 + 2;
  const y2 = node.cy + node.boxH / 2 - 2;

  if (Math.abs(p1.x - p2.x) < 0.5) {
    const x = p1.x;
    const sy1 = Math.min(p1.y, p2.y);
    const sy2 = Math.max(p1.y, p2.y);
    return x > x1 && x < x2 && sy2 > y1 && sy1 < y2;
  }
  if (Math.abs(p1.y - p2.y) < 0.5) {
    const y = p1.y;
    const sx1 = Math.min(p1.x, p2.x);
    const sx2 = Math.max(p1.x, p2.x);
    return y > y1 && y < y2 && sx2 > x1 && sx1 < x2;
  }
  return false;
}

function pathCrossesNodes(
  points: LayoutPoint[],
  nodes: LayoutNode[],
  ignoreIds: Set<string>,
): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    for (const node of nodes) {
      if (ignoreIds.has(node.id)) continue;
      if (segIntersectsBox(p1, p2, node)) return true;
    }
  }
  return false;
}

function makeEdge(
  id: string,
  fromId: string,
  toId: string,
  points: LayoutPoint[],
  kind: LayoutEdge["kind"],
  label?: string,
  labelPos?: LayoutPoint,
): LayoutEdge {
  return { id, fromId, toId, points, kind, label, labelPos };
}

function layoutBlock(
  block: FlowBlock,
  edgeCounter: { n: number },
  labelMode: FlowchartLabelMode,
): Fragment {
  const nextEdgeId = () => `e_${++edgeCounter.n}`;
  const label = pickLabel(block, labelMode);

  if (block.kind === "action" || block.kind === "io" || block.kind === "subroutine") {
    const shape: NodeShape =
      block.kind === "io"
        ? "parallelogram"
        : block.kind === "subroutine"
          ? "subroutine"
          : "rect";
    const isPara = shape === "parallelogram";
    const boxW = clampBoxW(label, isPara ? 148 : 144, 340, isPara ? 56 : 36);
    const displayLabel = fitLabelToBox(label, boxW, isPara ? 52 : 28);
    const node: LayoutNode = {
      id: block.id,
      kind: block.kind,
      shape,
      label: displayLabel,
      fullLabel: block.fullLabel,
      line: block.line,
      endLine: block.endLine,
      cx: 0,
      cy: NODE_H / 2,
      boxW,
      boxH: NODE_H,
    };
    return {
      minX: -boxW / 2,
      maxX: boxW / 2,
      spanY: NODE_H,
      entryId: node.id,
      entryX: 0,
      entryY: 0,
      exits: [{ nodeId: node.id, x: 0, y: NODE_H, kind: "normal" }],
      returnPorts: [],
      breakPorts: [],
      continuePorts: [],
      nodes: [node],
      edges: [],
    };
  }

  if (block.kind === "return") {
    const boxW = clampBoxW(label, 136, 300, 36);
    const displayLabel = fitLabelToBox(label, boxW, 28);
    const node: LayoutNode = {
      id: block.id,
      kind: "return",
      shape: "rect",
      label: displayLabel,
      fullLabel: block.fullLabel,
      line: block.line,
      endLine: block.endLine,
      cx: 0,
      cy: NODE_H / 2,
      boxW,
      boxH: NODE_H,
    };
    return {
      minX: -boxW / 2,
      maxX: boxW / 2,
      spanY: NODE_H,
      entryId: node.id,
      entryX: 0,
      entryY: 0,
      exits: [],
      returnPorts: [{ nodeId: node.id, x: 0, y: NODE_H, kind: "jump" }],
      breakPorts: [],
      continuePorts: [],
      nodes: [node],
      edges: [],
    };
  }

  if (block.kind === "jump") {
    const boxW = clampBoxW(label, 148, 260, 34);
    const displayLabel = fitLabelToBox(label, boxW, 26);
    const node: LayoutNode = {
      id: block.id,
      kind: "jump",
      shape: "rect",
      label: displayLabel,
      fullLabel: block.fullLabel,
      line: block.line,
      endLine: block.endLine,
      cx: 0,
      cy: PILL_H / 2,
      boxW,
      boxH: PILL_H,
    };
    const port: Port = { nodeId: node.id, x: 0, y: PILL_H, kind: "jump" };
    return {
      minX: -boxW / 2,
      maxX: boxW / 2,
      spanY: PILL_H,
      entryId: node.id,
      entryX: 0,
      entryY: 0,
      exits: [],
      returnPorts: [],
      breakPorts: block.jumpKind === "break" ? [port] : [],
      continuePorts: block.jumpKind === "continue" ? [port] : [],
      nodes: [node],
      edges: [],
    };
  }

  if (block.kind === "branch") {
    const boxW = clampBoxW(label, 178, 336, 78);
    const displayLabel = fitLabelToBox(label, boxW, 74);
    const diamondCy = DIAMOND_H / 2;
    const diamond: LayoutNode = {
      id: block.id,
      kind: "branch",
      shape: "diamond",
      label: displayLabel,
      fullLabel: block.fullLabel,
      line: block.line,
      endLine: block.endLine,
      cx: 0,
      cy: diamondCy,
      boxW,
      boxH: DIAMOND_H,
    };

    const hasElse = block.elseBody.length > 0;
    const thenFragRaw = layoutBlocks(block.thenBody, edgeCounter, labelMode);

    if (!hasElse) {
      // 单分支 if：then 保持在中心主轴，否沿右侧包绕到底部汇合
      const thenTop = DIAMOND_H + V_SPACE;
      const thenFrag = thenFragRaw ? shiftFragment(thenFragRaw, 0, thenTop) : null;
      const bodyBottom = thenFrag ? thenTop + thenFrag.spanY : DIAMOND_H + V_SPACE;
      const rightRailX = Math.max(boxW / 2, thenFrag ? thenFrag.maxX : 0) + RAIL_MARGIN;

      const joinNodeY = bodyBottom + 18;
      const allNodes = [diamond, ...(thenFrag?.nodes ?? [])];
      const outEdges: LayoutEdge[] = [];
      if (thenFrag) {
        outEdges.push(
          makeEdge(
            nextEdgeId(),
            diamond.id,
            thenFrag.entryId,
            [
              { x: 0, y: DIAMOND_H },
              { x: thenFrag.entryX, y: thenFrag.entryY },
            ],
            "true",
            "是",
            { x: 14, y: Math.round((DIAMOND_H + thenTop) / 2) },
          ),
        );
        outEdges.push(...thenFrag.edges);
        for (const ex of thenFrag.exits) {
          outEdges.push(
            makeEdge(
              nextEdgeId(),
              ex.nodeId,
              diamond.id,
              [
                { x: ex.x, y: ex.y },
                { x: ex.x, y: joinNodeY },
                ...(Math.abs(ex.x) > 0.5 ? [{ x: 0, y: joinNodeY }] : []),
              ],
              ex.kind,
              ex.label,
            ),
          );
        }
      } else {
        outEdges.push(
          makeEdge(
            nextEdgeId(),
            diamond.id,
            diamond.id,
            [
              { x: 0, y: DIAMOND_H },
              { x: 0, y: joinNodeY },
            ],
            "true",
            "是",
            { x: 14, y: Math.round((DIAMOND_H + joinNodeY) / 2) },
          ),
        );
      }

      outEdges.push(
        makeEdge(
          nextEdgeId(),
          diamond.id,
          diamond.id,
          [
            { x: boxW / 2, y: diamondCy },
            { x: rightRailX, y: diamondCy },
            { x: rightRailX, y: joinNodeY },
            { x: 0, y: joinNodeY },
          ],
          "false",
          "否",
          { x: Math.round((boxW / 2 + rightRailX) / 2), y: diamondCy - 10 },
        ),
      );

      return {
        minX: Math.min(-boxW / 2, thenFrag ? thenFrag.minX : -boxW / 2),
        maxX: rightRailX + 10,
        spanY: joinNodeY,
        entryId: diamond.id,
        entryX: 0,
        entryY: 0,
        exits: [{ nodeId: diamond.id, x: 0, y: joinNodeY, kind: "normal" }],
        returnPorts: thenFrag?.returnPorts ?? [],
        breakPorts: thenFrag?.breakPorts ?? [],
        continuePorts: thenFrag?.continuePorts ?? [],
        nodes: allNodes,
        edges: outEdges,
      };
    }

    // 双分支 if / else (含 elif 级联)
    const elseFragRaw = layoutBlocks(block.elseBody, edgeCounter, labelMode);
    const leftW = thenFragRaw ? thenFragRaw.maxX - thenFragRaw.minX : 80;
    const rightW = elseFragRaw ? elseFragRaw.maxX - elseFragRaw.minX : 80;

    let colGap = H_COL_SPACE;
    const minOuterSpread = boxW / 2 + 24;
    let totalColsW = leftW + colGap + rightW;
    let thenShiftX = -totalColsW / 2 - (thenFragRaw ? thenFragRaw.minX : -40);
    let elseShiftX = thenShiftX + (thenFragRaw ? thenFragRaw.maxX : 40) + colGap - (elseFragRaw ? elseFragRaw.minX : -40);

    // 保证左侧入口 <= -minOuterSpread 且右侧入口 >= +minOuterSpread，避免连线折返
    if (thenShiftX > -minOuterSpread || elseShiftX < minOuterSpread) {
      const extraLeft = Math.max(0, thenShiftX + minOuterSpread);
      const extraRight = Math.max(0, minOuterSpread - elseShiftX);
      colGap += extraLeft + extraRight;
      totalColsW = leftW + colGap + rightW;
      thenShiftX = -totalColsW / 2 - (thenFragRaw ? thenFragRaw.minX : -40);
      elseShiftX = thenShiftX + (thenFragRaw ? thenFragRaw.maxX : 40) + colGap - (elseFragRaw ? elseFragRaw.minX : -40);
    }

    const branchTopY = DIAMOND_H + V_SPACE;
    const thenFrag = thenFragRaw ? shiftFragment(thenFragRaw, thenShiftX, branchTopY) : null;
    const elseFrag = elseFragRaw ? shiftFragment(elseFragRaw, elseShiftX, branchTopY) : null;

    const thenBottom = thenFrag ? branchTopY + thenFrag.spanY : branchTopY;
    const elseBottom = elseFrag ? branchTopY + elseFrag.spanY : branchTopY;
    const maxBottom = Math.max(thenBottom, elseBottom);

    const edges: LayoutEdge[] = [];
    if (thenFrag) {
      edges.push(
        makeEdge(
          nextEdgeId(),
          diamond.id,
          thenFrag.entryId,
          [
            { x: -boxW / 2, y: diamondCy },
            { x: thenFrag.entryX, y: diamondCy },
            { x: thenFrag.entryX, y: thenFrag.entryY },
          ],
          "true",
          "是",
          { x: Math.round((-boxW / 2 + thenFrag.entryX) / 2), y: diamondCy - 10 },
        ),
      );
      edges.push(...thenFrag.edges);
    }

    if (elseFrag) {
      edges.push(
        makeEdge(
          nextEdgeId(),
          diamond.id,
          elseFrag.entryId,
          [
            { x: boxW / 2, y: diamondCy },
            { x: elseFrag.entryX, y: diamondCy },
            { x: elseFrag.entryX, y: elseFrag.entryY },
          ],
          "false",
          "否",
          { x: Math.round((boxW / 2 + elseFrag.entryX) / 2), y: diamondCy - 10 },
        ),
      );
      edges.push(...elseFrag.edges);
    }

    const openThenExits = thenFrag?.exits ?? [];
    const openElseExits = elseFrag?.exits ?? [];
    const allOpen = [...openThenExits, ...openElseExits];
    const exits: Port[] = [];
    let finalSpanY = maxBottom;

    if (allOpen.length > 0) {
      const joinY = maxBottom + 20;
      finalSpanY = joinY;
      for (const ex of allOpen) {
        edges.push(
          makeEdge(
            nextEdgeId(),
            ex.nodeId,
            diamond.id,
            [
              { x: ex.x, y: ex.y },
              { x: ex.x, y: joinY },
              ...(Math.abs(ex.x) > 0.5 ? [{ x: 0, y: joinY }] : []),
            ],
            ex.kind,
            ex.label,
          ),
        );
      }
      exits.push({ nodeId: diamond.id, x: 0, y: joinY, kind: "normal" });
    }

    const minX = Math.min(-boxW / 2, thenFrag ? thenFrag.minX : -boxW / 2);
    const maxX = Math.max(boxW / 2, elseFrag ? elseFrag.maxX : boxW / 2);

    return {
      minX,
      maxX,
      spanY: finalSpanY,
      entryId: diamond.id,
      entryX: 0,
      entryY: 0,
      exits,
      returnPorts: [...(thenFrag?.returnPorts ?? []), ...(elseFrag?.returnPorts ?? [])],
      breakPorts: [...(thenFrag?.breakPorts ?? []), ...(elseFrag?.breakPorts ?? [])],
      continuePorts: [...(thenFrag?.continuePorts ?? []), ...(elseFrag?.continuePorts ?? [])],
      nodes: [diamond, ...(thenFrag?.nodes ?? []), ...(elseFrag?.nodes ?? [])],
      edges,
    };
  }

  if (block.kind === "loop") {
    const showInit = labelMode === "textbook" && Boolean(block.initLabel);
    const showStep = labelMode === "textbook" && Boolean(block.stepLabel);
    const initW = showInit ? clampBoxW(block.initLabel!, 128, 280, 34) : 0;
    const stepW = showStep ? clampBoxW(block.stepLabel!, 128, 280, 34) : 0;
    const boxW = clampBoxW(label, 178, 336, 78);
    const displayLabel = fitLabelToBox(label, boxW, 74);

    const initNode: LayoutNode | null = showInit
      ? {
          id: `${block.id}__init`,
          kind: "action",
          role: "loop_init",
          shape: "rect",
          label: fitLabelToBox(block.initLabel!, initW, 26),
          fullLabel: block.initLabel!,
          line: block.line,
          endLine: block.line,
          cx: 0,
          cy: NODE_H / 2,
          boxW: initW,
          boxH: NODE_H,
        }
      : null;

    const diamondTop = initNode ? NODE_H + V_SPACE : LOOP_ENTRY_GAP;
    const loopMergeY = initNode ? NODE_H + Math.round(V_SPACE / 2) : 0;
    const diamondCy = diamondTop + DIAMOND_H / 2;
    const diamondBottom = diamondTop + DIAMOND_H;

    const diamond: LayoutNode = {
      id: block.id,
      kind: "loop",
      shape: "diamond",
      label: displayLabel,
      fullLabel: block.fullLabel,
      line: block.line,
      endLine: block.endLine,
      cx: 0,
      cy: diamondCy,
      boxW,
      boxH: DIAMOND_H,
    };

    const bodyFragRaw = layoutBlocks(block.body, edgeCounter, labelMode);
    const bodyTop = diamondBottom + V_SPACE;
    const bodyFrag = bodyFragRaw ? shiftFragment(bodyFragRaw, 0, bodyTop) : null;
    const bodyBottom = bodyFrag ? bodyTop + bodyFrag.spanY : diamondBottom;

    const hasLoopBackTargets = bodyFrag
      ? bodyFrag.exits.length > 0 || bodyFrag.continuePorts.length > 0
      : true;
    const stepTop = bodyFrag ? bodyBottom + V_SPACE : diamondBottom + V_SPACE;
    const stepNode: LayoutNode | null =
      showStep && hasLoopBackTargets
        ? {
            id: `${block.id}__step`,
            kind: "action",
            role: "loop_step",
            shape: "rect",
            label: fitLabelToBox(block.stepLabel!, stepW, 26),
            fullLabel: block.stepLabel!,
            line: block.line,
            endLine: block.line,
            cx: 0,
            cy: stepTop + NODE_H / 2,
            boxW: stepW,
            boxH: NODE_H,
          }
        : null;

    const leftRailX =
      Math.min(
        -boxW / 2,
        initNode ? -initW / 2 : 0,
        stepNode ? -stepW / 2 : 0,
        bodyFrag ? bodyFrag.minX : -boxW / 2,
      ) - RAIL_MARGIN;
    const rightRailX =
      Math.max(
        boxW / 2,
        initNode ? initW / 2 : 0,
        stepNode ? stepW / 2 : 0,
        bodyFrag ? bodyFrag.maxX : boxW / 2,
      ) + RAIL_MARGIN;

    const backBusY = stepNode
      ? stepTop + NODE_H + 18
      : bodyFrag
        ? bodyBottom + 18
        : diamondBottom + V_SPACE + 16;
    const exitJoinY = backBusY + 22;

    const nodes: LayoutNode[] = [
      ...(initNode ? [initNode] : []),
      diamond,
      ...(bodyFrag?.nodes ?? []),
      ...(stepNode ? [stepNode] : []),
    ];
    const edges: LayoutEdge[] = [];

    if (initNode) {
      edges.push(
        makeEdge(
          nextEdgeId(),
          initNode.id,
          diamond.id,
          [
            { x: 0, y: NODE_H },
            { x: 0, y: diamondTop },
          ],
          "normal",
        ),
      );
    }

    let loopMinX = leftRailX - 12;
    let loopMaxX = rightRailX + 12;

    if (bodyFrag) {
      edges.push(
        makeEdge(
          nextEdgeId(),
          diamond.id,
          bodyFrag.entryId,
          [
            { x: 0, y: diamondBottom },
            { x: bodyFrag.entryX, y: bodyFrag.entryY },
          ],
          "true",
          "是",
          { x: 14, y: Math.round((diamondBottom + bodyTop) / 2) },
        ),
      );
      edges.push(...bodyFrag.edges);

      if (stepNode) {
        const preStepPorts = [...bodyFrag.exits, ...bodyFrag.continuePorts];
        for (const p of preStepPorts) {
          edges.push(
            makeEdge(
              nextEdgeId(),
              p.nodeId,
              stepNode.id,
              orthoPoints(p.x, p.y, 0, stepTop),
              p.kind === "normal" ? "normal" : "jump",
              p.label,
            ),
          );
        }
        edges.push(
          makeEdge(
            nextEdgeId(),
            stepNode.id,
            diamond.id,
            [
              { x: 0, y: stepTop + NODE_H },
              { x: 0, y: backBusY },
              { x: leftRailX, y: backBusY },
              { x: leftRailX, y: loopMergeY },
              { x: 0, y: loopMergeY },
            ],
            "loop_back",
          ),
        );
      } else {
        for (const ex of bodyFrag.exits) {
          edges.push(
            makeEdge(
              nextEdgeId(),
              ex.nodeId,
              diamond.id,
              [
                { x: ex.x, y: ex.y },
                { x: ex.x, y: backBusY },
                { x: leftRailX, y: backBusY },
                { x: leftRailX, y: loopMergeY },
                { x: 0, y: loopMergeY },
              ],
              "loop_back",
            ),
          );
        }

        for (const cont of bodyFrag.continuePorts) {
          const ignore = new Set([cont.nodeId, diamond.id]);
          const directLeft: LayoutPoint[] = [
            { x: cont.x, y: cont.y },
            { x: cont.x, y: cont.y + 12 },
            { x: leftRailX, y: cont.y + 12 },
            { x: leftRailX, y: loopMergeY },
            { x: 0, y: loopMergeY },
          ];
          const dropBus: LayoutPoint[] = [
            { x: cont.x, y: cont.y },
            { x: cont.x, y: backBusY },
            { x: leftRailX, y: backBusY },
            { x: leftRailX, y: loopMergeY },
            { x: 0, y: loopMergeY },
          ];
          let contPoints = directLeft;
          if (pathCrossesNodes(directLeft, bodyFrag.nodes, ignore)) {
            if (!pathCrossesNodes(dropBus, bodyFrag.nodes, ignore)) {
              contPoints = dropBus;
            } else {
              const altRight = rightRailX + 12;
              loopMaxX = Math.max(loopMaxX, altRight + 12);
              contPoints = [
                { x: cont.x, y: cont.y },
                { x: cont.x, y: cont.y + 12 },
                { x: altRight, y: cont.y + 12 },
                { x: altRight, y: loopMergeY },
                { x: 0, y: loopMergeY },
              ];
            }
          }
          edges.push(
            makeEdge(nextEdgeId(), cont.nodeId, diamond.id, contPoints, "loop_back"),
          );
        }
      }

      let leftBreakLane = 0;
      for (const brk of bodyFrag.breakPorts) {
        const ignore = new Set([brk.nodeId, diamond.id]);
        const candRight: LayoutPoint[] = [
          { x: brk.x, y: brk.y },
          { x: brk.x, y: brk.y + 12 },
          { x: rightRailX, y: brk.y + 12 },
          { x: rightRailX, y: exitJoinY },
          { x: 0, y: exitJoinY },
        ];
        const candStraight: LayoutPoint[] = [
          { x: brk.x, y: brk.y },
          { x: brk.x, y: exitJoinY },
          { x: 0, y: exitJoinY },
        ];
        let brkPoints = candRight;
        if (pathCrossesNodes(candRight, bodyFrag.nodes, ignore)) {
          if (!pathCrossesNodes(candStraight, bodyFrag.nodes, ignore)) {
            brkPoints = candStraight;
          } else {
            const laneX = leftRailX - 14 - leftBreakLane * 12;
            leftBreakLane += 1;
            loopMinX = Math.min(loopMinX, laneX - 12);
            brkPoints = [
              { x: brk.x, y: brk.y },
              { x: brk.x, y: brk.y + 12 },
              { x: laneX, y: brk.y + 12 },
              { x: laneX, y: exitJoinY },
              { x: 0, y: exitJoinY },
            ];
          }
        }
        edges.push(
          makeEdge(nextEdgeId(), brk.nodeId, diamond.id, brkPoints, "jump"),
        );
      }
    } else if (stepNode) {
      edges.push(
        makeEdge(
          nextEdgeId(),
          diamond.id,
          stepNode.id,
          [
            { x: 0, y: diamondBottom },
            { x: 0, y: stepTop },
          ],
          "true",
          "是",
          { x: 14, y: Math.round((diamondBottom + stepTop) / 2) },
        ),
      );
      edges.push(
        makeEdge(
          nextEdgeId(),
          stepNode.id,
          diamond.id,
          [
            { x: 0, y: stepTop + NODE_H },
            { x: 0, y: backBusY },
            { x: leftRailX, y: backBusY },
            { x: leftRailX, y: loopMergeY },
            { x: 0, y: loopMergeY },
          ],
          "loop_back",
        ),
      );
    } else {
      edges.push(
        makeEdge(
          nextEdgeId(),
          diamond.id,
          diamond.id,
          [
            { x: 0, y: diamondBottom },
            { x: 0, y: backBusY },
            { x: leftRailX, y: backBusY },
            { x: leftRailX, y: loopMergeY },
            { x: 0, y: loopMergeY },
          ],
          "loop_back",
          "是",
          { x: 14, y: diamondBottom + 14 },
        ),
      );
    }

    // 循环条件不满足（否）沿右侧外包通道绕至底部汇合点
    edges.push(
      makeEdge(
        nextEdgeId(),
        diamond.id,
        diamond.id,
        [
          { x: boxW / 2, y: diamondCy },
          { x: rightRailX, y: diamondCy },
          { x: rightRailX, y: exitJoinY },
          { x: 0, y: exitJoinY },
        ],
        "false",
        "否",
        { x: Math.round((boxW / 2 + rightRailX) / 2), y: diamondCy - 10 },
      ),
    );

    return {
      minX: loopMinX,
      maxX: loopMaxX,
      spanY: exitJoinY,
      entryId: initNode ? initNode.id : diamond.id,
      entryX: 0,
      entryY: initNode ? 0 : diamondTop,
      exits: [{ nodeId: diamond.id, x: 0, y: exitJoinY, kind: "normal" }],
      returnPorts: bodyFrag?.returnPorts ?? [],
      breakPorts: [],
      continuePorts: [],
      nodes,
      edges,
    };
  }

  // try / except
  const boxW = clampBoxW(label, 148, 280, 40);
  const headerH = NODE_H;
  const tryNode: LayoutNode = {
    id: block.id,
    kind: "try",
    shape: "rect",
    label: fitLabelToBox(label, boxW, 30),
    fullLabel: block.fullLabel,
    line: block.line,
    endLine: block.endLine,
    cx: 0,
    cy: headerH / 2,
    boxW,
    boxH: headerH,
  };
  const tryFragRaw = layoutBlocks(block.tryBody, edgeCounter, labelMode);
  const handlerFragRaw = layoutBlocks(block.handlerBody, edgeCounter, labelMode);
  const colTop = headerH + V_SPACE;

  if (!handlerFragRaw) {
    const tf = tryFragRaw ? shiftFragment(tryFragRaw, 0, colTop) : null;
    const edges: LayoutEdge[] = [];
    if (tf) {
      edges.push(
        makeEdge(
          nextEdgeId(),
          tryNode.id,
          tf.entryId,
          [
            { x: 0, y: headerH },
            { x: tf.entryX, y: tf.entryY },
          ],
          "normal",
        ),
        ...tf.edges,
      );
    }
    return {
      minX: Math.min(-boxW / 2, tf ? tf.minX : -boxW / 2),
      maxX: Math.max(boxW / 2, tf ? tf.maxX : boxW / 2),
      spanY: tf ? colTop + tf.spanY : headerH,
      entryId: tryNode.id,
      entryX: 0,
      entryY: 0,
      exits: tf ? tf.exits : [{ nodeId: tryNode.id, x: 0, y: headerH, kind: "normal" }],
      returnPorts: tf?.returnPorts ?? [],
      breakPorts: tf?.breakPorts ?? [],
      continuePorts: tf?.continuePorts ?? [],
      nodes: [tryNode, ...(tf?.nodes ?? [])],
      edges,
    };
  }

  const leftW = tryFragRaw ? tryFragRaw.maxX - tryFragRaw.minX : 80;
  const rightW = handlerFragRaw.maxX - handlerFragRaw.minX;
  const totalColsW = leftW + H_COL_SPACE + rightW;
  const leftShiftX = -totalColsW / 2 - (tryFragRaw ? tryFragRaw.minX : -40);
  const rightShiftX = leftShiftX + (tryFragRaw ? tryFragRaw.maxX : 40) + H_COL_SPACE - handlerFragRaw.minX;

  const tf = tryFragRaw ? shiftFragment(tryFragRaw, leftShiftX, colTop) : null;
  const hf = shiftFragment(handlerFragRaw, rightShiftX, colTop);
  const maxBottom = Math.max(tf ? colTop + tf.spanY : colTop, colTop + hf.spanY);
  const joinY = maxBottom + 20;

  const edges: LayoutEdge[] = [];
  if (tf) {
    edges.push(
      makeEdge(
        nextEdgeId(),
        tryNode.id,
        tf.entryId,
        orthoPoints(-boxW / 4, headerH, tf.entryX, tf.entryY),
        "normal",
        "正常",
      ),
      ...tf.edges,
    );
  }
  edges.push(
    makeEdge(
      nextEdgeId(),
      tryNode.id,
      hf.entryId,
      orthoPoints(boxW / 4, headerH, hf.entryX, hf.entryY),
      "false",
      "异常",
    ),
    ...hf.edges,
  );

  const openExits = [...(tf?.exits ?? []), ...hf.exits];
  for (const ex of openExits) {
    edges.push(
      makeEdge(
        nextEdgeId(),
        ex.nodeId,
        tryNode.id,
        [
          { x: ex.x, y: ex.y },
          { x: ex.x, y: joinY },
          ...(Math.abs(ex.x) > 0.5 ? [{ x: 0, y: joinY }] : []),
        ],
        ex.kind,
      ),
    );
  }

  return {
    minX: Math.min(-boxW / 2, tf ? tf.minX : -boxW / 2),
    maxX: Math.max(boxW / 2, hf.maxX),
    spanY: joinY,
    entryId: tryNode.id,
    entryX: 0,
    entryY: 0,
    exits: openExits.length > 0 ? [{ nodeId: tryNode.id, x: 0, y: joinY, kind: "normal" }] : [],
    returnPorts: [...(tf?.returnPorts ?? []), ...hf.returnPorts],
    breakPorts: [...(tf?.breakPorts ?? []), ...hf.breakPorts],
    continuePorts: [...(tf?.continuePorts ?? []), ...hf.continuePorts],
    nodes: [tryNode, ...(tf?.nodes ?? []), ...hf.nodes],
    edges,
  };
}

function layoutBlocks(
  blocks: FlowBlock[],
  edgeCounter: { n: number },
  labelMode: FlowchartLabelMode,
): Fragment | null {
  if (blocks.length === 0) return null;

  let acc: Fragment | null = null;
  for (const block of blocks) {
    const raw = layoutBlock(block, edgeCounter, labelMode);
    if (!acc) {
      acc = raw;
      continue;
    }

    if (acc.exits.length === 0) {
      // 前面已全部 return / break / continue，不再串联后续死代码节点
      break;
    }

    const placed = shiftFragment(raw, 0, acc.spanY + V_SPACE);
    const nextEdges: LayoutEdge[] = [...acc.edges, ...placed.edges];
    for (const ex of acc.exits) {
      nextEdges.push(
        makeEdge(
          `e_${++edgeCounter.n}`,
          ex.nodeId,
          placed.entryId,
          orthoPoints(ex.x, ex.y, placed.entryX, placed.entryY),
          ex.kind,
          ex.label,
        ),
      );
    }

    acc = {
      minX: Math.min(acc.minX, placed.minX),
      maxX: Math.max(acc.maxX, placed.maxX),
      spanY: acc.spanY + V_SPACE + placed.spanY,
      entryId: acc.entryId,
      entryX: acc.entryX,
      entryY: acc.entryY,
      exits: placed.exits,
      returnPorts: [...acc.returnPorts, ...placed.returnPorts],
      breakPorts: [...acc.breakPorts, ...placed.breakPorts],
      continuePorts: [...acc.continuePorts, ...placed.continuePorts],
      nodes: [...acc.nodes, ...placed.nodes],
      edges: nextEdges,
    };
  }
  return acc;
}

export type LayoutFlowScopeOptions = {
  labelMode?: FlowchartLabelMode;
};

export function layoutFlowScope(
  scope: FlowScope,
  options: LayoutFlowScopeOptions = {},
): FlowDiagramLayout {
  const labelMode = options.labelMode ?? "textbook";
  const edgeCounter = { n: 0 };
  const startLabel = scope.id === "<module>" ? "开始" : scope.label;
  const startW = clampBoxW(startLabel, 112, 280, 36);
  const endW = 112;

  const startNode: LayoutNode = {
    id: "__start__",
    kind: "start",
    shape: "pill",
    label: fitLabelToBox(startLabel, startW, 28),
    fullLabel: startLabel,
    line: scope.startLine,
    endLine: scope.startLine,
    cx: 0,
    cy: PILL_H / 2,
    boxW: startW,
    boxH: PILL_H,
  };

  const bodyRaw = layoutBlocks(scope.blocks, edgeCounter, labelMode);
  const bodyTop = PILL_H + V_SPACE;
  const body = bodyRaw ? shiftFragment(bodyRaw, 0, bodyTop) : null;

  const endTop = body ? bodyTop + body.spanY + V_SPACE : PILL_H + V_SPACE;
  const endNode: LayoutNode = {
    id: "__end__",
    kind: "end",
    shape: "pill",
    label: "结束",
    fullLabel: "结束",
    line: null,
    endLine: null,
    cx: 0,
    cy: endTop + PILL_H / 2,
    boxW: endW,
    boxH: PILL_H,
  };

  const nodes: LayoutNode[] = [startNode, ...(body?.nodes ?? []), endNode];
  const edges: LayoutEdge[] = [];

  let rawMinX = Math.min(-startW / 2, -endW / 2, body ? body.minX : -startW / 2);
  let rawMaxX = Math.max(startW / 2, endW / 2, body ? body.maxX : startW / 2);

  if (body) {
    edges.push(
      makeEdge(
        `e_${++edgeCounter.n}`,
        startNode.id,
        body.entryId,
        orthoPoints(0, PILL_H, body.entryX, body.entryY),
        "normal",
      ),
    );
    edges.push(...body.edges);

    const terminalPorts = [...body.exits, ...body.returnPorts];
    const mergeY = endTop - 14;
    let outerLeftLane = rawMinX - 18;
    let outerRightLane = rawMaxX + 18;

    for (const ex of terminalPorts) {
      const ignore = new Set([ex.nodeId, endNode.id]);
      const directPoints: LayoutPoint[] =
        Math.abs(ex.x) < 0.5
          ? [
              { x: ex.x, y: ex.y },
              { x: 0, y: endTop },
            ]
          : [
              { x: ex.x, y: ex.y },
              { x: ex.x, y: mergeY },
              { x: 0, y: mergeY },
              { x: 0, y: endTop },
            ];

      let chosen = directPoints;
      if (pathCrossesNodes(directPoints, body.nodes, ignore)) {
        const leftCand: LayoutPoint[] = [
          { x: ex.x, y: ex.y },
          { x: ex.x, y: ex.y + 14 },
          { x: outerLeftLane, y: ex.y + 14 },
          { x: outerLeftLane, y: mergeY },
          { x: 0, y: mergeY },
          { x: 0, y: endTop },
        ];
        const rightCand: LayoutPoint[] = [
          { x: ex.x, y: ex.y },
          { x: ex.x, y: ex.y + 14 },
          { x: outerRightLane, y: ex.y + 14 },
          { x: outerRightLane, y: mergeY },
          { x: 0, y: mergeY },
          { x: 0, y: endTop },
        ];
        const leftOk = !pathCrossesNodes(leftCand, body.nodes, ignore);
        const rightOk = !pathCrossesNodes(rightCand, body.nodes, ignore);
        if (leftOk && (!rightOk || ex.x <= 0)) {
          chosen = leftCand;
          rawMinX = Math.min(rawMinX, outerLeftLane - 12);
          outerLeftLane -= 14;
        } else if (rightOk) {
          chosen = rightCand;
          rawMaxX = Math.max(rawMaxX, outerRightLane + 12);
          outerRightLane += 14;
        } else {
          chosen = leftCand;
          rawMinX = Math.min(rawMinX, outerLeftLane - 12);
          outerLeftLane -= 14;
        }
      }

      edges.push(
        makeEdge(
          `e_${++edgeCounter.n}`,
          ex.nodeId,
          endNode.id,
          chosen,
          ex.kind,
          ex.label,
        ),
      );
    }
  } else {
    edges.push(
      makeEdge(
        `e_${++edgeCounter.n}`,
        startNode.id,
        endNode.id,
        orthoPoints(0, PILL_H, 0, endTop),
        "normal",
      ),
    );
  }

  const shiftX = CANVAS_PAD - rawMinX;
  const shiftY = CANVAS_PAD;

  return {
    scopeId: scope.id,
    scopeLabel: scope.label,
    totalW: Math.round(rawMaxX - rawMinX + CANVAS_PAD * 2),
    totalH: Math.round(endTop + PILL_H + CANVAS_PAD * 2),
    nodes: nodes.map((n) => ({
      ...n,
      cx: Math.round(n.cx + shiftX),
      cy: Math.round(n.cy + shiftY),
    })),
    edges: edges.map((e) => ({
      ...e,
      points: e.points.map((pt) => ({
        x: Math.round(pt.x + shiftX),
        y: Math.round(pt.y + shiftY),
      })),
      labelPos: e.labelPos
        ? {
            x: Math.round(e.labelPos.x + shiftX),
            y: Math.round(e.labelPos.y + shiftY),
          }
        : undefined,
    })),
  };
}
