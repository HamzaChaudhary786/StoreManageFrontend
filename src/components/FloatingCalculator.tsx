"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Calculator, X } from "lucide-react";

function applyOp(a: number, b: number, op: string): number {
  if (op === "+") return a + b;
  if (op === "-") return a - b;
  if (op === "*") return a * b;
  if (op === "/") return b === 0 ? NaN : a / b;
  return b;
}

function formatCalcResult(val: number): string {
  if (!Number.isFinite(val)) return "Error";
  return String(Number(val.toPrecision(12)));
}

export function FloatingCalculator() {
  const [isOpen, setIsOpen] = useState(false);
  const [display, setDisplay] = useState("0");
  const [pendingValue, setPendingValue] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<string | null>(null);
  const [freshEntry, setFreshEntry] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const constraintsRef = useRef<HTMLDivElement>(null);

  const handleNumber = useCallback((num: string) => {
    setDisplay((prev) => {
      if (prev === "Error" || freshEntry) {
        setFreshEntry(false);
        return num === "." ? "0." : num;
      }
      if (num === "." && prev.includes(".")) return prev;
      return prev === "0" && num !== "." ? num : prev + num;
    });
  }, [freshEntry]);

  const handleOperator = useCallback((op: string) => {
    const current = parseFloat(display);
    if (Number.isNaN(current)) return;

    if (pendingValue !== null && pendingOp && !freshEntry) {
      const next = applyOp(pendingValue, current, pendingOp);
      setDisplay(formatCalcResult(next));
      setPendingValue(Number.isFinite(next) ? next : null);
    } else {
      setPendingValue(current);
    }
    setPendingOp(op);
    setFreshEntry(true);
  }, [display, pendingValue, pendingOp, freshEntry]);

  const handleEqual = useCallback(() => {
    if (pendingValue === null || !pendingOp) {
      setFreshEntry(true);
      return;
    }
    const current = parseFloat(display);
    const result = applyOp(pendingValue, Number.isNaN(current) ? pendingValue : current, pendingOp);
    setDisplay(formatCalcResult(result));
    setPendingValue(null);
    setPendingOp(null);
    setFreshEntry(true);
  }, [display, pendingValue, pendingOp]);

  const handleClear = useCallback(() => {
    setDisplay("0");
    setPendingValue(null);
    setPendingOp(null);
    setFreshEntry(true);
  }, []);

  const handleDelete = useCallback(() => {
    setDisplay((prev) => {
      if (prev === "Error" || freshEntry) return "0";
      return prev.length > 1 ? prev.slice(0, -1) : "0";
    });
  }, [freshEntry]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (/^[0-9.]$/.test(e.key)) handleNumber(e.key);
      else if (["+", "-", "*", "/"].includes(e.key)) {
        e.preventDefault();
        handleOperator(e.key);
      } else if (e.key === "Enter" || e.key === "=") {
        e.preventDefault();
        handleEqual();
      } else if (e.key === "Backspace") {
        handleDelete();
      } else if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, handleNumber, handleOperator, handleEqual, handleDelete]);

  const opSymbol = pendingOp === "*" ? "×" : pendingOp === "/" ? "÷" : pendingOp;
  const equationPreview =
    pendingValue !== null && opSymbol ? `${pendingValue} ${opSymbol}` : "";

  return (
    <>
      <div ref={constraintsRef} className="fixed inset-4 pointer-events-none z-[9998] no-print" />
      <motion.div
        drag
        dragConstraints={constraintsRef}
        dragMomentum={false}
        onDragStart={() => setIsDragging(true)}
        onDragEnd={() => setTimeout(() => setIsDragging(false), 100)}
        className="fixed z-[9999] no-print"
        style={{ bottom: 28, right: 28 }}
      >
        {!isOpen ? (
          <button
            type="button"
            aria-label="Open Calculator"
            onClick={() => {
              if (!isDragging) setIsOpen(true);
            }}
            className="bg-primary text-primary-foreground rounded-full p-4 shadow-2xl glow-primary hover:bg-primary/90 transition-transform hover:scale-105 active:scale-95 flex items-center justify-center cursor-move"
            title="Open Calculator (Drag to move)"
          >
            <Calculator size={24} />
          </button>
        ) : (
          <div className="bg-card text-foreground rounded-3xl shadow-2xl border border-border/60 w-72 overflow-hidden cursor-move backdrop-blur-xl">
            <div className="flex justify-between items-center px-4 py-3 bg-muted/40 border-b border-border/40">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Calculator size={16} />
                <span className="text-xs font-black uppercase tracking-widest select-none">Calculator</span>
              </div>
              <button
                type="button"
                aria-label="Close Calculator"
                onClick={() => setIsOpen(false)}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-muted"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 select-none cursor-default">
              <div className="bg-background border border-border/50 p-3 rounded-2xl mb-3 text-right">
                <div className="text-muted-foreground text-xs h-4 overflow-hidden">{equationPreview}</div>
                <div className="text-2xl font-black text-foreground overflow-hidden text-ellipsis whitespace-nowrap">
                  {display}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <button type="button" onClick={handleClear} className="col-span-2 p-2.5 bg-rose-500/15 text-rose-400 rounded-xl font-black text-xs hover:bg-rose-500/25">AC</button>
                <button type="button" onClick={handleDelete} className="p-2.5 bg-muted/60 text-foreground rounded-xl font-bold text-xs hover:bg-muted">DEL</button>
                <button type="button" onClick={() => handleOperator("/")} className="p-2.5 bg-primary/15 text-primary rounded-xl font-black hover:bg-primary/25">÷</button>

                {["7", "8", "9"].map((n) => (
                  <button key={n} type="button" onClick={() => handleNumber(n)} className="p-2.5 bg-background border border-border/40 rounded-xl font-bold hover:bg-muted">{n}</button>
                ))}
                <button type="button" onClick={() => handleOperator("*")} className="p-2.5 bg-primary/15 text-primary rounded-xl font-black hover:bg-primary/25">×</button>

                {["4", "5", "6"].map((n) => (
                  <button key={n} type="button" onClick={() => handleNumber(n)} className="p-2.5 bg-background border border-border/40 rounded-xl font-bold hover:bg-muted">{n}</button>
                ))}
                <button type="button" onClick={() => handleOperator("-")} className="p-2.5 bg-primary/15 text-primary rounded-xl font-black hover:bg-primary/25">-</button>

                {["1", "2", "3"].map((n) => (
                  <button key={n} type="button" onClick={() => handleNumber(n)} className="p-2.5 bg-background border border-border/40 rounded-xl font-bold hover:bg-muted">{n}</button>
                ))}
                <button type="button" onClick={() => handleOperator("+")} className="p-2.5 bg-primary/15 text-primary rounded-xl font-black hover:bg-primary/25">+</button>

                <button type="button" onClick={() => handleNumber("0")} className="col-span-2 p-2.5 bg-background border border-border/40 rounded-xl font-bold hover:bg-muted">0</button>
                <button type="button" onClick={() => handleNumber(".")} className="p-2.5 bg-background border border-border/40 rounded-xl font-bold hover:bg-muted">.</button>
                <button type="button" onClick={handleEqual} className="p-2.5 bg-primary text-white rounded-xl font-black hover:opacity-90">=</button>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </>
  );
}
