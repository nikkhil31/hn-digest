"use client";
import { useSyncExternalStore } from "react";
import { scheduleText } from "@/lib/newsletter/schedule";

const subscribe = () => () => {};
const local = () => scheduleText(Intl.DateTimeFormat().resolvedOptions().timeZone);
const server = () => scheduleText("UTC");

/** Send times in the reader's own zone, worked out in the browser. UTC until then. */
export function ScheduleText() {
  return <>{useSyncExternalStore(subscribe, local, server)}</>;
}
