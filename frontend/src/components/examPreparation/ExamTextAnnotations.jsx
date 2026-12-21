/* eslint-disable react-hooks/set-state-in-effect */

import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useId,
} from "react";

import {
  applyAnnotationStyle,
  clearAnnotationScope,
  clearAnnotationStyles,
  findAnnotationSegmentAtOffset,
  getAnnotationStyleState,
  getAnnotationToolbarPosition,
  loadAnnotationState,
  removeAnnotationStyle,
  saveAnnotationState,
  selectionToAnnotationRanges,
  textOffsetToDomPoint,
} from "../../utils/examTextAnnotations.js";

import "./ExamTextAnnotations.css";
import DictionaryLookupOverlay from "./DictionaryLookupOverlay.jsx";
import { useDictionaryPreference } from "../dictionary/DictionaryPreference.jsx";

const EMPTY_STATE = { version: 1, regions: {} };
const AnnotationContext = createContext(null);
const INTERACTIVE_SELECTOR = "button,a,label,[role=button]";
const SUPPORTED_EXAM_DICTIONARY_COLLECTIONS = new Set([
  "exam:TELC:B1",
  "exam:TELC:B2",
  "exam:TELC:C1",
  "exam:GOETHE:B1",
]);

function customHighlightsAvailable() {
  try {
    return typeof window !== "undefined"
      && typeof window.Highlight === "function"
      && window.CSS?.highlights
      && typeof window.CSS.highlights.set === "function"
      && typeof window.CSS.highlights.delete === "function";
  } catch {
    return false;
  }
}
function rangeRect(range, root) {
  if (typeof range?.getBoundingClientRect === "function") {
    return range.getBoundingClientRect();
  }
  return root?.getBoundingClientRect?.() || { left: 0, right: 0, top: 0, bottom: 0 };
}

function sameScope(left, right) {
  return left === right || (left == null && right == null);
}

function selectionSignature(selection) {
  if (!selection) return null;
  return {
    ranges: selection.ranges.map((range) => ({
      regionId: range.regionId,
      root: range.root,
      start: range.start,
      end: range.end,
    })),
  };
}

function sameSelectionSignature(left, right) {
  return Boolean(left && right)
    && left.ranges.length === right.ranges.length
    && left.ranges.every((range, index) => {
      const other = right.ranges[index];
      return range.regionId === other.regionId
        && range.root === other.root
        && range.start === other.start
        && range.end === other.end;
    });
}

function aggregateStyleState(ranges, state, style) {
  const states = ranges.map((range) => getAnnotationStyleState(
    state.regions[range.regionId] || [],
    range,
    style,
  ));
  if (states.some((value) => value === "mixed")
    || (states.includes("active") && states.includes("inactive"))) return "mixed";
  return states.every((value) => value === "active") ? "active" : "inactive";
}

function pointerIdOf(event) {
  return Number.isFinite(event?.pointerId) ? event.pointerId : null;
}

function samePointerGesture(gesture, event) {
  if (!gesture) return false;
  const pointerId = pointerIdOf(event);
  return gesture.pointerId === null || pointerId === null || gesture.pointerId === pointerId;
}

function closestInteractive(node) {
  return node?.closest?.(INTERACTIVE_SELECTOR) || null;
}

function installHighlightStyles(providerId) {
  try {
    if (typeof document === "undefined") return null;
    const style = document.createElement("style");
    style.dataset.examTextAnnotationStyle = providerId;
    style.textContent = "::highlight(exam-text-highlight-" + providerId + "){"
      + "background: #fff1a8; color: inherit;}"
      + "::highlight(exam-text-underline-" + providerId + "){"
      + "text-decoration-line: underline; text-decoration-color: #b45309;"
      + " text-decoration-thickness: 0.12em; text-underline-offset: 0.12em;}";
    document.head?.appendChild(style);
    return style;
  } catch {
    return null;
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export function examDictionaryCollectionKey(exercise, scope) {
  const level = String(exercise?.exercise_base?.level || scope?.level || "").trim().toUpperCase();
  const examType = String(exercise?.exercise_base?.exam_type || scope?.examType || "").trim().toUpperCase();
  const collectionKey = `exam:${examType}:${level}`;
  return SUPPORTED_EXAM_DICTIONARY_COLLECTIONS.has(collectionKey) ? collectionKey : null;
}

export function ExamTextAnnotationProvider({
  scope,
  children,
  dictionaryCollectionKey = null,
  dictionaryEnabled = false,
}) {
  const { enabled: dictionaryPreferenceEnabled } = useDictionaryPreference();
  const providerId = useId().replace(/:/g, "");

  const [state, setState] = useState(() => (typeof scope === "string"
    ? loadAnnotationState(scope)
    : EMPTY_STATE));
  const stateRef = useRef(state);
  const scopeRef = useRef(scope);
  const regionsRef = useRef(new Map());
  const observersRef = useRef(new Map());

  const commitState = useCallback((nextState) => {
    stateRef.current = nextState;
    setState(nextState);
    if (typeof scopeRef.current === "string") {
      saveAnnotationState(scopeRef.current, nextState);
    }
  }, []);

  useEffect(() => {
    if (sameScope(scopeRef.current, scope)) return;
    scopeRef.current = scope;
    const nextState = typeof scope === "string" ? loadAnnotationState(scope) : EMPTY_STATE;
    commitState(nextState);
  }, [commitState, scope]);

  const rebuildHighlights = useCallback(() => {
    const regionEntries = [...regionsRef.current.entries()];
    const nextRegions = { ...stateRef.current.regions };
    let droppedStaleRanges = false;
    const highlightRanges = [];
    const underlineRanges = [];

    regionEntries.forEach(([regionId, root]) => {
      const textLength = (root.textContent || "").length;
      const sourceSegments = stateRef.current.regions[regionId] || [];
      const validSegments = [];
      sourceSegments.forEach((segment) => {
        if (!Number.isInteger(segment.start)
          || !Number.isInteger(segment.end)
          || segment.start < 0
          || segment.end <= segment.start
          || segment.end > textLength) {
          droppedStaleRanges = true;
          return;
        }
        const start = textOffsetToDomPoint(root, segment.start);
        const end = textOffsetToDomPoint(root, segment.end);
        if (!start || !end) {
          droppedStaleRanges = true;
          return;
        }
        const range = root.ownerDocument.createRange();
        try {
          range.setStart(start.node, start.offset);
          range.setEnd(end.node, end.offset);
        } catch {
          droppedStaleRanges = true;
          return;
        }
        validSegments.push(segment);
        if (segment.highlight) highlightRanges.push(range);
        if (segment.underline) underlineRanges.push(range.cloneRange());
      });
      if (validSegments.length) nextRegions[regionId] = validSegments;
      else delete nextRegions[regionId];
    });

    if (droppedStaleRanges) {
      const nextState = { version: 1, regions: nextRegions };
      commitState(nextState);
    }

    if (!customHighlightsAvailable()) return;
    const highlightKey = "exam-text-highlight-" + providerId;
    const underlineKey = "exam-text-underline-" + providerId;
    try {
      const highlights = new window.Highlight(...highlightRanges);
      const underlines = new window.Highlight(...underlineRanges);
      highlights.priority = 0;
      underlines.priority = 1;
      window.CSS.highlights.set(highlightKey, highlights);
      window.CSS.highlights.set(underlineKey, underlines);
    } catch {
      try {
        window.CSS.highlights.delete(highlightKey);
        window.CSS.highlights.delete(underlineKey);
      } catch {
        // Annotation rendering is optional and must not interrupt the page.
      }
    }
  }, [commitState, providerId]);

  const registerRegion = useCallback((regionId, root) => {
    if (!regionId || !root) return () => {};
    regionsRef.current.set(regionId, root);
    const observer = typeof MutationObserver === "function"
      ? new MutationObserver(() => rebuildHighlights())
      : null;
    observer?.observe(root, { childList: true, characterData: true, subtree: true });
    observersRef.current.set(regionId, observer);
    rebuildHighlights();
    return () => {
      if (regionsRef.current.get(regionId) === root) regionsRef.current.delete(regionId);
      const registeredObserver = observersRef.current.get(regionId);
      registeredObserver?.disconnect();
      observersRef.current.delete(regionId);
      rebuildHighlights();
    };
  }, [rebuildHighlights]);

  const clearAnnotations = useCallback(() => {
    commitState(EMPTY_STATE);
    if (typeof scopeRef.current === "string") clearAnnotationScope(scopeRef.current);
    rebuildHighlights();
  }, [commitState, rebuildHighlights]);

  const value = useMemo(() => ({
    registerRegion,
    clearAnnotations,
    commitState,
    scope,
    state,
  }), [clearAnnotations, commitState, registerRegion, scope, state]);

  useEffect(() => {
    const highlightKey = "exam-text-highlight-" + providerId;
    const underlineKey = "exam-text-underline-" + providerId;
    const canUseHighlights = customHighlightsAvailable();
    const observers = observersRef.current;
    const regions = regionsRef.current;
    const highlightStyle = canUseHighlights ? installHighlightStyles(providerId) : null;
    return () => {
      observers.forEach((observer) => observer?.disconnect());
      observers.clear();
      regions.clear();
      try {
        highlightStyle?.remove();
      } catch {
        // Best-effort style cleanup.
      }
      try {
        if (canUseHighlights && window.CSS?.highlights) {
          window.CSS.highlights.delete(highlightKey);
          window.CSS.highlights.delete(underlineKey);
        }
      } catch {
        // Best-effort registry cleanup.
      }
    };
  }, [providerId]);

  useLayoutEffect(() => {
    rebuildHighlights();
  }, [rebuildHighlights, state]);

  return (
    <AnnotationContext.Provider value={value}>
      <AnnotationController
        dictionaryCollectionKey={dictionaryCollectionKey}
        dictionaryEnabled={dictionaryEnabled && dictionaryPreferenceEnabled}
      >
        {children}
      </AnnotationController>
    </AnnotationContext.Provider>
  );
}
// eslint-disable-next-line react-refresh/only-export-components
export function useExamTextAnnotations() {
  const context = useContext(AnnotationContext);
  if (!context) throw new Error("useExamTextAnnotations must be used inside ExamTextAnnotationProvider");
  return context;
}

export const AnnotatableTextRegion = forwardRef(function AnnotatableTextRegion({
  regionId,
  as: elementType = "span",
  flowId,
  children,
  ...props
}, forwardedRef) {
  const elementRef = useRef(null);
  const { registerRegion } = useExamTextAnnotations();

  useLayoutEffect(() => registerRegion(regionId, elementRef.current), [registerRegion, regionId, children]);
  useEffect(() => {
    if (!forwardedRef) return undefined;
    if (typeof forwardedRef === "function") {
      forwardedRef(elementRef.current);
      return () => forwardedRef(null);
    }
    forwardedRef.current = elementRef.current;
    return () => { forwardedRef.current = null; };
  }, [forwardedRef]);

  const RegionElement = elementType;
  return (
    <RegionElement
      {...props}
      ref={elementRef}
      data-exam-annotation-region={regionId}
      data-exam-annotation-flow={flowId || undefined}
    >
      {children}
    </RegionElement>
  );
});

function findRegisteredRegion(node, regions) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  const root = element?.closest?.("[data-exam-annotation-region]");
  if (!root) return null;
  const regionId = root.dataset.examAnnotationRegion;
  return regions.get(regionId) === root ? { regionId, root } : null;
}

function getCaretPoint(event, root) {
  const doc = root.ownerDocument;
  if (typeof doc.caretPositionFromPoint === "function") {
    const point = doc.caretPositionFromPoint(event.clientX, event.clientY);
    if (point) return { node: point.offsetNode, offset: point.offset };
  }
  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(event.clientX, event.clientY);
    if (range) return { node: range.startContainer, offset: range.startOffset };
  }
  return null;
}

function activateExistingMark(event, regions, annotationState, onActivate) {
  const region = findRegisteredRegion(event.target, regions);
  if (!region) return false;
  const point = getCaretPoint(event, region.root);
  if (!point || (point.node !== region.root && !region.root.contains(point.node))) return false;
  const range = region.root.ownerDocument.createRange();
  try {
    range.setStart(point.node, point.offset);
    range.collapse(true);
  } catch {
    return false;
  }
  const offsetRange = region.root.ownerDocument.createRange();
  try {
    offsetRange.selectNodeContents(region.root);
    offsetRange.setEnd(point.node, point.offset);
  } catch {
    return false;
  }
  const offset = offsetRange.toString().length;
  const segment = findAnnotationSegmentAtOffset(annotationState.regions[region.regionId] || [], offset)
    || findAnnotationSegmentAtOffset(annotationState.regions[region.regionId] || [], Math.max(0, offset - 1));
  if (!segment) return false;
  const start = textOffsetToDomPoint(region.root, segment.start);
  const end = textOffsetToDomPoint(region.root, segment.end);
  if (!start || !end) return false;
  const selectedRange = region.root.ownerDocument.createRange();
  selectedRange.setStart(start.node, start.offset);
  selectedRange.setEnd(end.node, end.offset);
  const text = selectedRange.toString();
  onActivate({
    ranges: [{
      regionId: region.regionId,
      root: region.root,
      start: segment.start,
      end: segment.end,
      text,
    }],
    text,
    rect: rangeRect(selectedRange, region.root),
  });
  return true;
}

function ExamTextAnnotationToolbar({ active, dictionaryEnabled, onAction, onDismiss }) {
  const toolbarRef = useRef(null);
  const [position, setPosition] = useState({ left: 8, top: 8, placement: "above" });

  const recalculatePosition = useCallback(() => {
    if (!active) return;
    const rect = toolbarRef.current?.getBoundingClientRect?.() || { width: 0, height: 0 };
    let selectionRect = active.rect;
    const rangeRects = active.ranges.map((logicalRange) => {
      const start = textOffsetToDomPoint(logicalRange.root, logicalRange.start);
      const end = textOffsetToDomPoint(logicalRange.root, logicalRange.end);
      if (!start || !end) return null;
      const range = logicalRange.root.ownerDocument.createRange();
      try {
        range.setStart(start.node, start.offset);
        range.setEnd(end.node, end.offset);
        return rangeRect(range, logicalRange.root);
      } catch {
        return null;
      }
    }).filter(Boolean);
    if (rangeRects.length) {
      selectionRect = {
        left: Math.min(...rangeRects.map((range) => range.left)),
        right: Math.max(...rangeRects.map((range) => range.right)),
        top: Math.min(...rangeRects.map((range) => range.top)),
        bottom: Math.max(...rangeRects.map((range) => range.bottom)),
      };
    }
    setPosition(getAnnotationToolbarPosition(
      selectionRect,
      rect,
      { width: window.innerWidth, height: window.innerHeight },
    ));
  }, [active]);

  useLayoutEffect(() => {
    recalculatePosition();
  }, [recalculatePosition]);

  useEffect(() => {
    if (!active) return undefined;
    window.addEventListener("resize", recalculatePosition);
    window.addEventListener("scroll", recalculatePosition, true);
    return () => {
      window.removeEventListener("resize", recalculatePosition);
      window.removeEventListener("scroll", recalculatePosition, true);
    };
  }, [active, recalculatePosition]);

  if (!active) return null;

  const pressed = (style) => (active.styleState[style] === "mixed"
    ? "mixed"
    : active.styleState[style] === "active");

  return (
    <div
      ref={toolbarRef}
      className="exam-text-annotation-toolbar"
      data-placement={position.placement}
      style={{ left: `${position.left}px`, top: `${position.top}px` }}
      role="toolbar"
      onPointerDown={(event) => {
        if (event.target.closest("button")) event.preventDefault();
      }}
      onClick={(event) => {
        const button = event.target.closest("button");
        if (button) onAction(button.dataset.annotationAction);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onDismiss();
      }}
    >
      {dictionaryEnabled
        ? <button type="button" data-annotation-action="dictionary" aria-pressed={false}>查词</button>
        : null}
      <button type="button" data-annotation-action="highlight" aria-pressed={pressed("highlight")}>高亮</button>
      <button type="button" data-annotation-action="underline" aria-pressed={pressed("underline")}>下划线</button>
      <button type="button" data-annotation-action="clear" aria-pressed={false}>清除</button>
    </div>
  );
}

function AnnotationController({ children, dictionaryCollectionKey, dictionaryEnabled }) {
  const context = useExamTextAnnotations();
  const { state } = context;
  const [active, setActive] = useState(null);
  const [lookupRequest, setLookupRequest] = useState(null);
  const activeRef = useRef(active);
  const lookupRequestIdRef = useRef(0);
  const pointerMovingRef = useRef(false);
  const pointerGestureRef = useRef(null);
  const suppressClickRef = useRef(null);
  const regionsRef = useRef(new Map());

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    if (!dictionaryEnabled) setLookupRequest(null);
  }, [dictionaryEnabled]);

  useEffect(() => {
    const supported = customHighlightsAvailable();
    if (!supported) return undefined;
    const openSelection = () => {
      if (pointerMovingRef.current) return;
      const selected = selectionToAnnotationRanges(window.getSelection(), regionsRef.current);
      if (!selected) {
        setActive(null);
        return;
      }
      setActive({
        ...selected,
        rect: rangeRect(window.getSelection().getRangeAt(0), selected.ranges[0].root),
        styleState: {
          highlight: aggregateStyleState(selected.ranges, state, "highlight"),
          underline: aggregateStyleState(selected.ranges, state, "underline"),
        },
      });
    };
    const onSelectionSignal = () => {
      const gesture = pointerGestureRef.current;
      if (pointerMovingRef.current && gesture && !gesture.selectionChanged) {
        const selected = selectionToAnnotationRanges(window.getSelection(), regionsRef.current);
        if (!selected || !sameSelectionSignature(gesture.selection, selectionSignature(selected))) {
          gesture.selectionChanged = true;
        }
      }
      openSelection();
    };
    const onPointerDown = (event) => {
      if (event.target.closest?.(".exam-text-annotation-toolbar")) {
        pointerMovingRef.current = false;
        pointerGestureRef.current = null;
        return;
      }
      pointerMovingRef.current = true;
      pointerGestureRef.current = {
        interactive: closestInteractive(event.target),
        pointerId: pointerIdOf(event),
        selection: selectionSignature(
          selectionToAnnotationRanges(window.getSelection(), regionsRef.current),
        ),
        selectionChanged: false,
        dismissesSelection: !findRegisteredRegion(event.target, regionsRef.current),
      };
      suppressClickRef.current = null;
    };
    const onPointerUp = (event) => {
      pointerMovingRef.current = false;
      if (event.target.closest?.(".exam-text-annotation-toolbar")) return;
      const selected = selectionToAnnotationRanges(window.getSelection(), regionsRef.current);
      const gesture = pointerGestureRef.current;
      const selectionDismissed = gesture?.dismissesSelection
        && sameSelectionSignature(gesture.selection, selectionSignature(selected));
      if (!selectionDismissed) openSelection();
      const interactive = closestInteractive(event.target);
      const pointerMatches = samePointerGesture(gesture, event);
      const targetMatches = gesture?.interactive && gesture.interactive === interactive;
      const selectionChanged = Boolean(selected
        && (gesture?.selectionChanged
          || !sameSelectionSignature(gesture?.selection, selectionSignature(selected))));
      const sameInteractiveTarget = !gesture?.interactive || targetMatches;
      if (selected && pointerMatches && interactive && sameInteractiveTarget && selectionChanged) {
        suppressClickRef.current = { target: interactive };
      } else {
        suppressClickRef.current = null;
      }
      pointerGestureRef.current = null;
      const currentSelection = window.getSelection();
      if (!selected && (!currentSelection || currentSelection.rangeCount === 0 || currentSelection.isCollapsed)) {
        activateExistingMark(event, regionsRef.current, state, (next) => {
          setActive({
            ...next,
            styleState: {
              highlight: aggregateStyleState(next.ranges, state, "highlight"),
              underline: aggregateStyleState(next.ranges, state, "underline"),
            },
          });
        });
      }
    };
    const onClickCapture = (event) => {
      const suppression = suppressClickRef.current;
      if (!suppression) return;
      const interactive = closestInteractive(event.target);
      suppressClickRef.current = null;
      if (interactive === suppression.target) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setActive(null);
    };
    const onPointerOutside = (event) => {
      if (!event.target.closest?.(".exam-text-annotation-toolbar")) setActive(null);
    };
    document.addEventListener("selectionchange", onSelectionSignal);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("click", onClickCapture, true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerOutside);
    return () => {
      document.removeEventListener("selectionchange", onSelectionSignal);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("click", onClickCapture, true);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerOutside);
    };
  }, [state]);

  const registerWithController = useCallback((regionId, root) => {
    regionsRef.current.set(regionId, root);
    const unregister = context.registerRegion(regionId, root);
    return () => {
      regionsRef.current.delete(regionId);
      unregister();
    };
  }, [context]);

  const handleAction = useCallback((action) => {
    const selection = activeRef.current;
    if (!selection) return;
    if (action === "dictionary") {
      setLookupRequest({
        id: ++lookupRequestIdRef.current,
        text: selection.text.trim(),
        anchor: selection.rect,
      });
      setActive(null);
      window.getSelection()?.removeAllRanges();
      return;
    }
    const nextRegions = { ...state.regions };
    const style = action === "clear" ? null : action;
    const isActive = style && selection.styleState[style] === "active";
    selection.ranges.forEach((range) => {
      const segments = nextRegions[range.regionId] || [];
      const nextSegments = action === "clear"
        ? clearAnnotationStyles(segments, range)
        : isActive
          ? removeAnnotationStyle(segments, range, style)
          : applyAnnotationStyle(segments, range, style);
      nextRegions[range.regionId] = nextSegments;
    });
    const nextState = {
      version: 1,
      regions: nextRegions,
    };
    context.commitState(nextState);
    setActive(null);
    window.getSelection()?.removeAllRanges();
  }, [context, state]);

  const controllerContext = useMemo(() => ({
    ...context,
    registerRegion: registerWithController,
  }), [context, registerWithController]);

  return (
    <AnnotationContext.Provider value={controllerContext}>
      {children}
      {dictionaryEnabled ? (
        <DictionaryLookupOverlay
          collectionKey={dictionaryCollectionKey}
          lookupRequest={lookupRequest}
          pointRegionSelector="[data-dictionary-region]"
        />
      ) : null}
      <ExamTextAnnotationToolbar
        active={active}
        dictionaryEnabled={dictionaryEnabled}
        onAction={handleAction}
        onDismiss={() => setActive(null)}
      />
    </AnnotationContext.Provider>
  );
}
