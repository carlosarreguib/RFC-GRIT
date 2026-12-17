"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

/** Native <dialog>: modal, focus handling and Escape come for free (and it is accessible). */
export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** "destructive" (default) for deletions; "default" for a positive action */
  variant?: "destructive" | "default";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) d.showModal();
    if (!props.open && d.open) d.close();
  }, [props.open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        props.onCancel();
      }}
      className="bg-card text-card-foreground m-auto w-full max-w-sm rounded-lg border p-5 shadow-lg backdrop:bg-black/40"
    >
      <h2 className="text-base font-semibold">{props.title}</h2>
      <p className="text-muted-foreground mt-2 text-sm">{props.body}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={props.onCancel}>
          {props.cancelLabel}
        </Button>
        <Button variant={props.variant ?? "destructive"} size="sm" onClick={props.onConfirm}>
          {props.confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
