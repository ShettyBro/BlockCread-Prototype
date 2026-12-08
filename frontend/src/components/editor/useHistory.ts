/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { useCallback, useRef, useState } from "react";

// A committed-snapshot history stack: callers push a new entry only when an interaction
// finishes (drag end, resize end, a field added/removed, an inspector value changed),
// never per-pixel during a drag. That keeps undo/redo meaningful ("undo that move") rather
// than replaying hundreds of intermediate frames.
export function useHistory<T>(initial: T) {
  const [present, setPresent] = useState(initial);
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const [, forceRender] = useState(0);

  const set = useCallback((next: T) => {
    past.current = [...past.current, present].slice(-50);
    future.current = [];
    setPresent(next);
  }, [present]);

  const undo = useCallback(() => {
    if (past.current.length === 0) return;
    const previous = past.current[past.current.length - 1];
    past.current = past.current.slice(0, -1);
    future.current = [present, ...future.current];
    setPresent(previous);
  }, [present]);

  const redo = useCallback(() => {
    if (future.current.length === 0) return;
    const next = future.current[0];
    future.current = future.current.slice(1);
    past.current = [...past.current, present];
    setPresent(next);
  }, [present]);

  // past/future are refs (mutating them doesn't re-render), so canUndo/canRedo need this
  // to reflect their latest length right after undo()/redo()/set() run.
  const bump = useCallback(() => forceRender((n) => n + 1), []);

  return {
    value: present,
    set: useCallback((next: T) => { set(next); bump(); }, [set, bump]),
    undo: useCallback(() => { undo(); bump(); }, [undo, bump]),
    redo: useCallback(() => { redo(); bump(); }, [redo, bump]),
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}
